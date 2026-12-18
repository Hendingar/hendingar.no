/**
 * Server-side image validation and re-encoding for uploaded posters and share-card backdrops.
 *
 * Checking only the first three JPEG magic bytes (`FF D8 FF`) leaves three real hazards open:
 *
 * 1. **Decompression bombs.** A valid JPEG of 65 000×65 000 solid pixels compresses to well under
 *    2 MB and passes every byte-length cap, then allocates gigabytes of RGBA when rasterised into
 *    an OG card (`resvg-wasm`) on a 512 MiB container.
 * 2. **Polyglots.** Trailing bytes after `FF D9` survive a raw upload straight into public Azure
 *    Blob Storage, which serves blobs without `X-Content-Type-Options: nosniff`.
 * 3. **EXIF metadata.** The browser strips location data when it re-encodes on canvas, but a
 *    direct POST to `/ko/[id]/bilete` bypasses the browser.
 *
 * Decoding and re-encoding through `sharp` with `limitInputPixels` closes all three in one pass:
 * invalid or oversized-pixel files fail fast, EXIF/XMP/IPTC metadata is dropped (sharp omits it
 * unless `.withMetadata()` is called), and only freshly encoded JPEG bytes ever reach Blob Storage
 * or `resvg-wasm`.
 */

/** 25 MP (e.g. 5000×5000): comfortably above the 1600px capture, far below a decompression bomb. */
export const MAX_POSTER_PIXELS = 25_000_000;

/** Cap the longest edge server-side too, matching the browser's 1600px capture with headroom. */
export const MAX_POSTER_EDGE = 2000;

export type SanitizePosterResult =
	| { ok: true; jpeg: Uint8Array<ArrayBuffer> }
	| { ok: false; status: 400 | 413 | 415; message: string };

/**
 * Validate and re-encode a poster upload as a clean, metadata-free JPEG.
 *
 * `sharp` is imported lazily so a module-load issue in one environment cannot break unrelated
 * imports, matching `church-art-cache.ts`.
 */
export async function sanitizePosterJpeg(
	body: Uint8Array,
	maxBytes: number
): Promise<SanitizePosterResult> {
	if (body.byteLength === 0) {
		return { ok: false, status: 400, message: 'Tomt bilete.' };
	}
	if (body.byteLength > maxBytes) {
		return { ok: false, status: 413, message: 'Biletet er for stort.' };
	}
	// Fast reject before handing anything to libvips.
	if (!(body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff)) {
		return { ok: false, status: 415, message: 'Biletet må vere ein JPEG.' };
	}

	try {
		const { default: sharp } = await import('sharp');
		sharp.concurrency(1);
		const input = sharp(body, { limitInputPixels: MAX_POSTER_PIXELS });
		const meta = await input.metadata();
		if (meta.format !== 'jpeg' || !meta.width || !meta.height) {
			return { ok: false, status: 415, message: 'Biletet må vere ein gyldig JPEG.' };
		}

		// `.rotate()` honours EXIF orientation before sharp drops all metadata on output.
		const encoded = await sharp(body, { limitInputPixels: MAX_POSTER_PIXELS })
			.rotate()
			.resize({
				width: MAX_POSTER_EDGE,
				height: MAX_POSTER_EDGE,
				fit: 'inside',
				withoutEnlargement: true
			})
			.jpeg({ quality: 85 })
			.toBuffer();

		if (encoded.byteLength > maxBytes) {
			return { ok: false, status: 413, message: 'Biletet er for stort.' };
		}
		return { ok: true, jpeg: new Uint8Array(encoded) };
	} catch {
		return { ok: false, status: 415, message: 'Biletet kunne ikkje lesast som ein gyldig JPEG.' };
	}
}

/**
 * Downscale and re-encode a fetched poster (JPEG, PNG or WebP) into a small JPEG data URL sized
 * for the OG card.
 *
 * Bounds input pixels before decoding, converts WebP (which `resvg-wasm` cannot draw) into JPEG,
 * and shrinks a multi-megabyte source image into ~50 KB before it enters the SVG string.
 */
export async function preparePosterForCard(
	bytes: Uint8Array,
	size: { width: number; height: number }
): Promise<string | null> {
	try {
		const { default: sharp } = await import('sharp');
		sharp.concurrency(1);
		const jpeg = await sharp(bytes, { limitInputPixels: MAX_POSTER_PIXELS })
			.rotate()
			.resize({ ...size, fit: 'cover', position: 'attention' })
			.jpeg({ quality: 80 })
			.toBuffer();
		return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
	} catch {
		return null;
	}
}
