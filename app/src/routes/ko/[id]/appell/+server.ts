import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { and, eq, gte, isNotNull, isNull, ne } from 'drizzle-orm';
import { classifyCoverage, coveredMunicipalitiesSentence } from '@hendingar/core/coverage';
import { events, venues } from '@hendingar/core/schema';
import { submissionCutoff } from '@hendingar/core/submissions';
import { db } from '../../../../lib/server/db';
import { enforce } from '../../../../lib/server/limits';
import {
	appealPanel,
	judgeAppeal,
	verifierEnabled,
	type JurorVerdict
} from '../../../../lib/server/verifier';
import { clientIdSchema, eventIdSchema } from '@hendingar/core/validation';
import { eventStream } from '../../../../lib/server/sse.ts';
import type { RequestHandler } from './$types';

/**
 * An appeal, streamed as the panel votes.
 *
 * Server-sent events rather than a remote function, because the whole point is that the reader
 * watches three opinions arrive one at a time. A request/response call would make them stare at a
 * spinner for the length of the slowest juror and then dump everything at once — which is the
 * experience this replaces, not an acceptable version of it.
 *
 * The three jurors are asked concurrently and each is written out the moment it lands, so the order
 * on screen is the order they finished rather than the order they were asked.
 */

/** Bounded here as well as in the service: this text reaches a model. */
const MIN_APPEAL = 10;
const MAX_APPEAL = 2000;

/** Shapes only; the length rules below answer in sentences rather than in a schema error. */
const appealSchema = z.object({ clientId: z.unknown(), appeal: z.unknown() });

export const POST: RequestHandler = async (event) => {
	const { params, request } = event;
	if (!verifierEnabled()) error(503, 'Appellpanelet er ikkje tilgjengeleg i dette miljøet.');
	enforce('appeal', event);

	const id = Number(params.id);
	if (!eventIdSchema.safeParse(id).success) error(404, 'Fann ikkje innsendinga');

	const body = appealSchema.safeParse(await request.json().catch(() => null));
	const clientId = body.success ? clientIdSchema.safeParse(body.data.clientId).data : undefined;
	const appeal = body.success ? body.data.appeal : null;

	if (!clientId) {
		error(403, 'Denne innsendinga er ikkje di.');
	}
	if (typeof appeal !== 'string' || appeal.trim().length < MIN_APPEAL) {
		error(400, `Skriv litt meir — minst ${MIN_APPEAL} teikn.`);
	}
	if (appeal.length > MAX_APPEAL) error(400, 'Det blei for langt.');

	const database = db();
	const [row] = await database
		.select({
			id: events.id,
			title: events.title,
			description: events.description,
			category: events.category,
			categories: events.categories,
			startsAt: events.startsAt,
			sourceUrl: events.sourceUrl,
			notes: events.verificationNotes,
			outcome: events.submissionOutcome,
			appealedAt: events.appealedAt,
			venueName: venues.name,
			venueMunicipality: venues.municipality
		})
		.from(events)
		.leftJoin(venues, eq(events.venueId, venues.id))
		.where(
			and(
				eq(events.id, id),
				// Yours, and only yours.
				eq(events.submitterClientId, clientId),
				// Never a published event: an appeal is a way onto the site, not a way to edit it.
				ne(events.status, 'published'),
				// A decided submission, not an import.
				isNotNull(events.submissionOutcome),
				// One appeal per submission. Without this the panel is a retry button, and a
				// retry button on a model is a way to roll dice until you win.
				isNull(events.appealedAt),
				// Still inside its two days. An expired submission is gone as far as /kø is
				// concerned, and appealing something the next sweep deletes helps nobody.
				gte(events.updatedAt, submissionCutoff())
			)
		)
		.limit(1);

	if (!row) error(404, 'Fann ikkje ei innsending du kan appellere.');

	/*
	 * Coverage is not appealable, and this is the only place that has to say so.
	 *
	 * The panel is three models weighing whether somebody is telling the truth about a real event
	 * in their town, and it can publish. That is the right instrument for "is this spam" and the
	 * wrong one for "is this in Bømlo": the second has an answer, the checks already applied it,
	 * and an appeal against a fact is a licence to argue a model into publishing an event 90km
	 * outside the area — which is precisely the failure the coverage check was added for. Refusing
	 * here costs nothing and asks no juror to be firm about geography.
	 *
	 * Only `outside` is refused. An event whose kommune was merely left blank has something to
	 * appeal about, and its sender is likelier to fix the field than to write a case for it.
	 */
	const coverage = classifyCoverage({
		municipality: row.venueMunicipality,
		venueName: row.venueName
	});
	if (coverage.state === 'outside') {
		error(
			400,
			`«${coverage.stated}» ligg utanfor området vi dekkjer, og det er ikkje noko eit appellpanel kan gjere om på. hendingar.no legg ut hendingar i ${coveredMunicipalitiesSentence()}.`
		);
	}

	const { jurors, quorum } = await appealPanel();

	/*
	 * The one appeal is claimed here, atomically, before a single juror is asked.
	 *
	 * The SELECT above checks `appealed_at is null`, but the verdicts take seconds and used to be
	 * written only at the end — so twenty requests sent at once all passed the check and sat twenty
	 * panels, and the first one to reach a quorum published. That is the dice-rolling the check
	 * exists to prevent, reached by sending the rolls in parallel. Re-asserting the condition in the
	 * UPDATE's WHERE makes exactly one request the winner; the rest match no row and are refused.
	 */
	const claimed = await database
		.update(events)
		.set({ appealText: appeal.trim(), appealedAt: new Date(), updatedAt: new Date() })
		.where(
			and(
				eq(events.id, row.id),
				eq(events.submitterClientId, clientId),
				ne(events.status, 'published'),
				isNull(events.appealedAt)
			)
		)
		.returning({ id: events.id });
	if (claimed.length === 0) error(404, 'Fann ikkje ei innsending du kan appellere.');

	return eventStream(async (sendToClient) => {
		/*
		 * The client may leave while the jurors deliberate — a phone locking is enough. After that
		 * every send throws, and a throw here would skip the vote count and the write below: the
		 * one appeal spent, the outcome lost, and the retry refused because it is already claimed.
		 * The verdict is the sender's whether or not they are still watching.
		 */
		const send = (event: string, data: unknown) => {
			try {
				sendToClient(event, data);
			} catch {
				// Nobody is listening any more; the database write below is what counts.
			}
		};

		send('panel', { jurors, quorum });

		const input = {
			title: row.title,
			description: row.description,
			category: row.category,
			categories: row.categories,
			startsAt: row.startsAt.toISOString(),
			venueName: row.venueName,
			municipality: row.venueMunicipality,
			organizerName: null,
			sourceUrl: row.sourceUrl,
			rejectionReason: row.notes,
			appeal: appeal.trim()
		};

		const verdicts: JurorVerdict[] = [];

		/*
		 * All three at once, each written out as it lands.
		 *
		 * `Promise.all` would work and would show nothing until the slowest one finished, which
		 * defeats the point. `judgeAppeal` never throws for a juror-level problem — the service
		 * turns that into a no vote with a reason — so a rejection here is a transport failure
		 * and is reported as one rather than silently counting as a vote against.
		 */
		await Promise.all(
			jurors.map(async (juror) => {
				try {
					const verdict = await judgeAppeal({ ...input, juror: juror.id });
					verdicts.push(verdict);
					send('verdict', verdict);
				} catch {
					const failed: JurorVerdict = {
						juror: juror.id,
						name: juror.name,
						publish: false,
						confidence: 0,
						reasoning: 'Denne juroren svarte ikkje.',
						model: null
					};
					verdicts.push(failed);
					send('verdict', failed);
				}
			})
		);

		const forPublishing = verdicts.filter((v) => v.publish).length;
		const passed = forPublishing >= quorum;

		/*
		 * Written before the decision is announced.
		 *
		 * If the connection drops between the last verdict and the client acting on it, the
		 * database still holds the outcome — the alternative is a panel that sat, decided, and
		 * left no trace, which the sender would experience as their appeal vanishing.
		 */
		await database
			.update(events)
			.set({
				appealVerdicts: JSON.stringify(verdicts),
				...(passed
					? {
							status: 'published' as const,
							submissionOutcome: 'approved' as const,
							verificationNotes: `Publisert etter appell: ${forPublishing} av ${jurors.length} jurorar sa ja.`
						}
					: {}),
				updatedAt: new Date()
			})
			.where(eq(events.id, row.id));

		send('decision', {
			passed,
			forPublishing,
			of: jurors.length,
			quorum,
			eventId: row.id
		});
	});
};
