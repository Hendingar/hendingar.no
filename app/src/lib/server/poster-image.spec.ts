import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { MAX_POSTER_EDGE, preparePosterForCard, sanitizePosterJpeg } from './poster-image.ts';

async function sampleJpeg(width = 320, height = 200): Promise<Uint8Array> {
	const buf = await sharp({
		create: { width, height, channels: 3, background: { r: 30, g: 44, b: 74 } }
	})
		.jpeg({ quality: 80 })
		.toBuffer();
	return new Uint8Array(buf);
}

describe('sanitizePosterJpeg', () => {
	it('accepts a valid JPEG and returns a freshly encoded JPEG', async () => {
		const input = await sampleJpeg(400, 300);
		const result = await sanitizePosterJpeg(input, 2 * 1024 * 1024);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.jpeg[0]).toBe(0xff);
			expect(result.jpeg[1]).toBe(0xd8);
			expect(result.jpeg[2]).toBe(0xff);
			const meta = await sharp(result.jpeg).metadata();
			expect(meta.format).toBe('jpeg');
			expect(meta.width).toBe(400);
			expect(meta.height).toBe(300);
		}
	});

	it('strips trailing polyglot payloads appended after JPEG EOI', async () => {
		const jpeg = await sampleJpeg();
		const payload = new TextEncoder().encode('<script>alert("xss")</script>');
		const polyglot = new Uint8Array(jpeg.byteLength + payload.byteLength);
		polyglot.set(jpeg, 0);
		polyglot.set(payload, jpeg.byteLength);

		const result = await sanitizePosterJpeg(polyglot, 2 * 1024 * 1024);
		expect(result.ok).toBe(true);
		if (result.ok) {
			const text = Buffer.from(result.jpeg).toString('latin1');
			expect(text).not.toContain('<script>');
		}
	});

	it('strips EXIF metadata when a caller bypasses browser re-encoding', async () => {
		const withExif = await sharp({
			create: { width: 100, height: 100, channels: 3, background: { r: 247, g: 169, b: 138 } }
		})
			.withExif({ IFD0: { ImageDescription: 'secret-camera-tag' } })
			.jpeg()
			.toBuffer();
		expect((await sharp(withExif).metadata()).exif).toBeDefined();

		const result = await sanitizePosterJpeg(new Uint8Array(withExif), 2 * 1024 * 1024);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect((await sharp(result.jpeg).metadata()).exif).toBeUndefined();
		}
	});

	it('clamps oversized dimensions to MAX_POSTER_EDGE', async () => {
		const big = await sampleJpeg(MAX_POSTER_EDGE + 400, 1000);
		const result = await sanitizePosterJpeg(big, 2 * 1024 * 1024);
		expect(result.ok).toBe(true);
		if (result.ok) {
			const meta = await sharp(result.jpeg).metadata();
			expect(meta.width).toBe(MAX_POSTER_EDGE);
		}
	});

	it('rejects empty bodies, oversized bodies, non-JPEGs, and fake magic bytes', async () => {
		const empty = await sanitizePosterJpeg(new Uint8Array(0), 1024);
		expect(empty).toMatchObject({ ok: false, status: 400 });

		const tooBig = await sanitizePosterJpeg(new Uint8Array(2048), 1024);
		expect(tooBig).toMatchObject({ ok: false, status: 413 });

		const html = await sanitizePosterJpeg(new TextEncoder().encode('<html>hi</html>'), 1024);
		expect(html).toMatchObject({ ok: false, status: 415 });

		// Starts with FF D8 FF, but is not a decodable JPEG.
		const fake = await sanitizePosterJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01]), 1024);
		expect(fake).toMatchObject({ ok: false, status: 415 });
	});

	it('rejects a JPEG whose pixel count exceeds MAX_POSTER_PIXELS (decompression bomb)', async () => {
		// 6000×5000 = 30 MP (> 25 MP cap), yet compresses to a tiny solid-colour JPEG well under 2 MB.
		const bomb = await sharp({
			create: { width: 6000, height: 5000, channels: 3, background: { r: 0, g: 0, b: 0 } }
		})
			.jpeg({ quality: 50 })
			.toBuffer();
		expect(bomb.byteLength).toBeLessThan(2 * 1024 * 1024);

		const result = await sanitizePosterJpeg(new Uint8Array(bomb), 2 * 1024 * 1024);
		expect(result).toMatchObject({ ok: false, status: 415 });
	});
});

describe('preparePosterForCard', () => {
	it('re-encodes WebP and JPEG posters into a sized JPEG data URL and refuses bombs', async () => {
		const webp = await sharp({
			create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 44, b: 74 } }
		})
			.webp()
			.toBuffer();

		const url = await preparePosterForCard(new Uint8Array(webp), { width: 1200, height: 630 });
		expect(url?.startsWith('data:image/jpeg;base64,')).toBe(true);

		const bomb = await sharp({
			create: { width: 6000, height: 5000, channels: 3, background: { r: 0, g: 0, b: 0 } }
		})
			.jpeg({ quality: 50 })
			.toBuffer();
		expect(await preparePosterForCard(new Uint8Array(bomb), { width: 1200, height: 630 })).toBe(
			null
		);
	});
});
