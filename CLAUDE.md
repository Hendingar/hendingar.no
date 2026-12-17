# hendingar.no — agent contract

Open-source event aggregation for local communities. Read `README.md` for what this product is and
[what it deliberately is not](README.md#what-it-will-never-be) — the non-goals are binding, not
aspirational.

## The one command

```bash
pnpm verify        # typecheck (incl. svelte-check) → lint → test. Exits non-zero on any failure.
```

`pnpm verify` does not see `services/verifier` — it is Python. For that:

```bash
cd services/verifier && ruff check . && ruff format --check . && pytest -q
```

**Run it before claiming a task is done.** If it passes, you are done; if it fails, you are not.
Nothing else is evidence — not "it looks right", not a passing subset of tests.

```bash
pnpm db:pull       # copy the DEPLOYED database into the local one. Under a minute, no upstreams
pnpm db:bootstrap  # up + migrate + seed + ingest. The same rows the slow way — 13 min, 15 sources
pnpm dev           # http://localhost:5173
pnpm test:e2e      # Playwright, headless
pnpm db:psql       # a shell in the database
pnpm db:reset      # wipe and re-migrate (local only; it refuses otherwise)
pnpm ingest        # fetch every source — RUN THIS AFTER ANY RESET
```

**`db:seed` gives sixteen events; `pnpm ingest` gives a hundred.** The seed is deliberately
representative — several days, several categories, and six events carrying a poster — because day
grouping and thumbnails are not observable without them, and the listing e2e specs assert both.
Posters in the seed are a local same-origin file: a seed that hotlinked the source's CDN would
make the browser specs depend on a third party's uptime.

**Reach for `pnpm db:pull` before `pnpm db:bootstrap`.** Both end with a realistic database;
bootstrap gets there by asking fifteen third parties for rows that already exist in a database we
own. The pull needs `az login` and one `Key Vault Secrets User` grant (infra/BOOTSTRAP.md) — the
password comes from the vault the deploy writes, not from a `.env`. It rewrites the two browser
bearer tokens on the way in rather than copying them, and applies any migration newer than the
deployment.
The e2e specs are the exception and still need the seed state — `.claude/skills/local-data/SKILL.md`
is the whole decision.

**A seed-only database misreports the product, and it does so quietly.** It holds one source, so
`/datasamling` lists a single collected row and the front page's coverage line says "1 kjelde";
almost nothing has a poster, so the listing fills with generated tiles. Both look exactly like a
regression in code that is in fact fine — this has already been reported as one. `pnpm db:reset`
now prints what to run next, and `pnpm db:bootstrap` gets the whole picture in one command.

## Worktrees: one workspace, one database, one set of ports

Several agents work this repo at once, each in its own git worktree, on one machine. Three things
are global to that machine and collide, and all three have cost real time:

- **The database.** `scripts/db.sh` defaults to the container `hendingar-db` and the volume
  `hendingar-pgdata`, so `pnpm db:reset` in any worktree destroys every other one's data. It
  happened twice on 2026-09-06.
- **The ports.** Two dev servers want :5173; two Playwright runs want :4173. Without `CI` set,
  `reuseExistingServer` attaches the second suite to the first one's build against the first one's
  database — 126 of 136 specs failed that way, loudly enough to look like a regression.
- **`pnpm`.** PATH has 9.x, `package.json` pins 11.20.0, and there is no corepack. A bare
  `pnpm install` offers to delete every worktree's `node_modules` and, non-interactively, answers
  itself — then rewrites `pnpm-lock.yaml` in the old format, dropping the `overrides` block.

`.superset/setup.sh` settles all three, and Superset runs it on workspace creation
(`.superset/config.json` wires setup, teardown and run). It gives the worktree a slug derived from
its path, writes `DB_CONTAINER_NAME`, `DB_VOLUME`, `DB_PORT`, `DEV_PORT` and `E2E_PORT` into `.env`
— which is where `db.sh`, the importer CLIs, vite and `playwright.config.ts` all read them — then
installs with the pinned pnpm and brings up that worktree's own migrated, seeded database. It takes
about twenty seconds and is idempotent; re-running it keeps the ports it already handed out.

**In a worktree that has been through setup, the plain commands are the right ones.** `pnpm dev`,
`pnpm db:reset` and `pnpm test:e2e` each act on this worktree alone. `DATABASE_URL=…` in front of
the suite is no longer needed — the config loads `.env` itself — and neither is `CI=true`, which
was only ever there to stop Playwright reusing _another_ session's server on the shared :4173. On
your own port the only thing `reuseExistingServer` can attach to is your own, so keep `CI=true`
when a stale build would mislead you, and drop it when you want the fast loop. Outside a
configured worktree the old hazards are all still there.

**Deleting the workspace deletes its database.** `.superset/teardown.sh` runs `db:down --wipe` on
the container named in _this_ `.env`, and refuses the shared defaults.

That only fires for workspaces Superset created. A worktree made by hand leaves its container
running and its volume on disk with nothing to clean it up, and you cannot tell from
`container ls` which of those is still wanted — the slug is a hash of a path. So ask the worktrees:

```bash
pnpm db:ls          # every hendingar database, and which worktree claims it
pnpm db:reap        # remove the ones no worktree claims (prints the plan; --yes to act)
```

`db:ls` is also how you see the hazard itself, because a worktree that never ran setup claims the
shared `hendingar-db` — several worktrees on one row is a `db:reset` away from losing all of them.
And it lists worktrees whose branch has landed or gone from the remote, which is what you close
down when you are finished: `git worktree remove <path> && pnpm db:reap --yes`. The reaper only
ever touches what no worktree claims — "finished" is a judgement, so it is reported, never acted
on.

If a worktree was not created by Superset, run `./.superset/setup.sh` in it by hand. The one thing
never to do is leave `.env` as a verbatim copy of `.env.example` — that is the shared database,
and the reset that wipes it looks entirely routine.

## Shipping

Every change lands as **one branch → one PR → merged on green → branch deleted**, and merging
without asking is authorised. The `ship` skill (`.claude/skills/ship/SKILL.md`) is that workflow
written down, including the two things that have actually gone wrong: branching off an unmerged
branch, which conflicts against everything the parent touched once it squash-merges, and running
the e2e specs against a database CI does not use.

Deploy and ingest are not yours to trigger. Deploy runs on merge to `main`; ingest runs at 05:00
UTC as an Azure Container Apps job (`infra/ingest.bicep`, ADR 0025) against the live database, and
`.github/workflows/ingest.yml` is only the button that starts that job early. **A deploy ships code, not data** — a newly merged importer imports
nothing until the next scheduled run.

## Layout

```
app/                SvelteKit — UI and *.remote.ts server functions
packages/core/      THE source of truth: Drizzle schema, migrations, Zod schemas, taxonomy
importers/          Deterministic source importers (see docs/event-sources.md)
services/verifier/  Python. The ONLY place a language model is called (ADR 0008)
infra/              Bicep. main = platform, app/verifier = the two Container Apps
docs/decisions/     ADRs — read before re-opening a settled question
```

This is a **fullstack monolith on purpose**. See `docs/decisions/0001-fullstack-monolith.md`.
Don't propose splitting the frontend from the backend; the reasoning is recorded there.

## Where things go

There was no component directory and no stated rule, so the landing page grew to 660 lines and the
event card was written twice. The convention now:

```
app/src/lib/
  components/            reusable across routes — EventTile, EventGrid, SiteFooter
  components/landing/    single-use sections owned by `/`
  content/               copy as named, typed data — not string arrays inside layout code
  styles/brand.css       tokens AND cross-route primitives (.btn, .display--*, .fineprint)
  server/                server-only. Never importable from the client
  events.remote.ts       the listing, search and the front page — the main client↔server boundary
  calendar.remote.ts     /kalender, the day pages and the weekend pages
  event.remote.ts        one event: its page, related events, a film's screenings
app/e2e/                 Playwright specs

app/src/lib/components/submit/   single-use sections owned by `/send-inn`. DescriptionHelp is
                                 the suggested-text panel — it never writes to the form itself
app/src/lib/submit.remote.ts     the submission boundary — photo, form, verification, and the
                                 contribution path: a submission that matches an event we already
                                 have fills that row's gaps instead of being refused (ADR 0014).
                                 The rule for what counts as a gap is pure, in
                                 packages/core/src/contribution.ts — never inline a second copy

app/src/lib/server/kurator.ts     the nightly selection: candidates, the call, the write.
                                 `POST /api/kurator` is the only thing that triggers it, and it
                                 is idempotent per day — see ADR 0018 for why that is the whole
                                 security argument

app/src/lib/church-art.ts          the images for church events with no picture — art and
                                   churches. A row with `licence` MUST be credited wherever shown
app/src/lib/server/church-art-cache.ts  fetches a painting from Wikimedia ONCE, keeps source and
                                   renditions (AVIF + WebP) in the poster container. Served by
                                   /church-art/v1/…; never hotlink Wikimedia — it 429s phones
app/src/lib/server/church-art-service.ts  the one cache per process (route, share card, warmer).
                                   Encodes run one at a time, visitors first — the app has 0.25
                                   vCPU — and `init` in hooks.server.ts warms every rendition

app/src/lib/components/haugen/     the pile on `/haugen`. Pile.svelte is the DOM; the motion is
                                   pile-physics.ts (matter-js, client only, loaded on mount)
app/src/lib/haugen.remote.ts       the pile, text answers by GET, and the one `command` that may
                                   reach Jev. Cache, budget and fallback: server/pile-answer.ts

app/src/lib/stats.remote.ts        everything /statistikk draws: sums over anonymous counters only
app/src/lib/traffic.remote.ts      the page-view/visit counter. Counts in buckets, one facet per row,
                                   never a combination and never an identifier — the argument is in
                                   packages/core/src/traffic.ts. A new facet value is a change there
app/src/lib/counting.svelte.ts     the browser side: gates (live host, not automated, /meg switch,
                                   Global Privacy Control) and the one date it keeps for "returning"

app/src/lib/components/hendingar/  single-use sections owned by `/hendingar`
app/src/lib/listing-url.ts         filters ↔ URL. The page, the tokens and the suggestions all
                                   compose addresses through it, so they cannot disagree

app/src/lib/server/mcp/            the read-only MCP server at /mcp (ADR 0024). Tools read through
                                   `liveCatalogue` — the site's own remote queries — and return
                                   `toPublicEvent` from packages/core/src/public-event.ts. A new
                                   tool is a public API change: contract.spec.ts pins the names
app/src/lib/mcp-view/              the MCP App `show_events` is drawn with. NOT part of the site:
                                   view-plugin.ts bundles it into one inline page. Never import
                                   `$app/*` here — it does not exist outside SvelteKit

services/verifier/src/verifier/
  llm.py                   Entra credential → Agent Framework client. EVERY agent is built here
  extract.py               the vision call. Nynorsk prompt, strict json_schema
  crop.py                  the small vision call: where to cut a thumbnail, or nothing
  improve.py               the ONLY place that writes prose: a writer and a fact-checker,
                           as a group chat. An unapproved draft is thrown away (ADR 0017)
  kurator.py               the weekend's picks. A judgement, audited by a second agent, and
                           told nothing about hearts or views on purpose (ADR 0018)
  verify.py                the five checks. Rules and model calls deliberately mixed
  jev.py                   TypeSafe's Jev: the ONLY holder of its key, one POST, no Agent
  haugen.py                /haugen's question, in Nynorsk because it measured better (ADR 0022)
  app.py                   FastAPI. create_app(config, factory) so tests inject a stub
  tests/test_contract.py   asserts the check names still match packages/core

importers/<source>/      one deterministic importer per source, or per *platform*:
                         `mec/` reads every Modern Events Calendar site from one parser, with
                         the sites as data in src/instances.ts. Adding one is a config entry.
  src/api.ts               upstream schema + paginator. Validates every response
  src/map.ts               PURE upstream -> our shape. No I/O, no clock, no randomness
  src/ingest.ts            orchestration, upsert, and the ingest_runs row
  test/fixtures/           committed real responses. No test touches the network
```

**Every importer run writes an `ingest_runs` row**, including failures. That table is what
`/datasamling` renders — the page can only say a source is collected because a run says so. If you
add an importer, record its runs the same way or it will be invisible when it silently stops.

**An event its source deletes leaves the site with it.** `recordRun` sweeps after every successful
run: rows the source no longer lists get `removed_upstream_at`, which every listing hides, and the
mark clears if they come back (`packages/core/src/gone-upstream.ts`). By default a run vouches only
for the stretch from now to the latest start it saw, which is safe for any read in date order from
today. If your importer's read is NOT in date order, set `run.sweep = 'off'` and say why; pass the
external id to `run.reject` whenever you have it, because an anonymous rejection turns the sweep off
for that run.

**The night as a whole is an `ingest_jobs` row**, written by `pnpm ingest:job` and nothing else:
await migrations, every importer, expire, consolidate, the kurator — in that order, each a child
process, with the "keep going after a failure" rules in `packages/core/scripts/ingest-job.ts`.
The scheduler runs that one command — a Container Apps job built from `Dockerfile.ingest`. `/datasamling` reads the latest row, which is the only place a
night that never ran shows up at all; `jobHealth` in `packages/core/src/ingest-job.ts` is the rule
for "interrupted" and "late".

**A package under `importers/` IS the registration.** `pnpm ingest` is
`pnpm -r --filter "./importers/*" --no-bail ingest`, and the nightly job runs that one command — so
a new importer needs no entry in `package.json` and nothing in `infra/` or the workflows. It
needs an `ingest` script, and `/kjelder` groups it automatically if its source slug carries a
platform prefix (`platformOf` in `packages/core/src/directory.ts`).

`--no-bail` is deliberate: the chain used to be `a && b && c`, so one rate-limited upstream stopped
every importer after it and six healthy sources silently did not run. Each source now reports its
own row and a failure costs only itself.

A style rule used by more than one route belongs in `brand.css`, not in a route's `<style>`.
Scoped in a component, the next agent cannot see it and writes a second one.

## Rules

1. **`packages/core` is the only place** schema, taxonomy and validation live. If you find yourself
   redefining a category list or an event shape in `app/` or `importers/`, import it instead.
2. **Never hand-edit generated migrations, and keep every migration additive.** Change
   `packages/core/src/schema.ts`, then `pnpm db:generate` **and `pnpm db:migrate`**. A hand-edited
   migration desynchronises schema from database silently — and generating without applying breaks
   writes to that table immediately, because Drizzle names the new column in its INSERT. That
   failure surfaces somewhere unrelated (a form that no longer returns a result), so it costs more
   to diagnose than to avoid.

   Migrations run **before** the new revision is healthy, so the old code meets the new schema.
   Dropping, renaming or tightening anything takes the site down for the rollout window, and a
   migration that succeeds before a failing deploy leaves the database permanently ahead of the
   code with nothing to roll back to. Remove things in a _later_ release, once nothing deployed
   reads them. `pnpm verify` fails on a subtractive migration — see
   [ADR 0010](docs/decisions/0010-expand-contract-migrations.md).

3. **`services/verifier` is the only place a model runs.** No model SDK in `app/` or
   `importers/`. The service authenticates to Azure with a managed identity, through Microsoft
   Agent Framework (ADR 0016), so a model that writes is an `Agent` built by `llm.AgentFactory`,
   never a hand-assembled request. The one exception to "no API keys" is TypeSafe's Jev, a
   classifier rather than a writer: reached only through `jev.py`, with its key a secret on the
   verifier and nowhere else (ADR 0022). Importers are `fetch → parse → validate → upsert`, deterministic and replayable;
   verification happens later, on already-structured data, and anything uncertain is reported back
   to whoever sent it in so they can correct it (ADR 0012). See `docs/decisions/0004-deterministic-importers.md` and
   `docs/decisions/0008-verification-service.md`.
4. **No `any`, no `as` escape hatches.** If a type is fighting you, the type is telling you
   something. `as unknown as T` in a PR is a red flag, not a fix.
5. **No barrel files.** No `index.ts` that only re-exports. They defeat grep, which is how both
   humans and agents find things here. Import from the defining module.
6. **Tests are hermetic.** No network, no wall-clock dependence, no ordering dependence. Importer
   tests run against committed fixtures. A flaky test is worse than no test: it makes failure
   ambiguous, and ambiguous failure breaks the whole loop this repo is built around.
7. **Server-only code stays server-only.** Database access lives behind `*.remote.ts` or
   `$lib/server/**`. If a secret or a `pg` import can reach the client bundle, that's a bug.
8. **Verification failing must never mean submission failing.** `verifyEvent` does not throw; an
   unavailable verifier produces `recommendation: 'review'`, and the event is stored, declined, and
   shown to its sender in `/kø` so they can try again. It is never silently published, and never
   lost — but it is deleted after 48 hours if nobody comes back to it (ADR 0012).
   The same applies to the photo shortcut: it is hidden when `VERIFIER_URL` is unset, never shown
   as a button that cannot work.

## Client↔server: remote functions

We use SvelteKit **remote functions** (`query` / `form` / `command` in `*.remote.ts`), validated
with Zod. The validator _is_ the wire type — there are no hand-written request/response types and
there should never be a hand-written `fetch` to our own API.

These are **experimental**, enabled in `app/vite.config.ts` (there is no `svelte.config.js` — this
is SvelteKit `3.0.0-next`, where config moved into the `sveltekit()` Vite plugin). That is
deliberate and the exit path is documented — read `docs/decisions/0002-remote-functions.md` before
changing it.

## Svelte MCP

`.mcp.json` gives you the official Svelte MCP server, and `.claude/` carries the official Svelte
skills plus a `svelte-file-editor` subagent. Both were generated by `sv add ai-tools` — regenerate
rather than hand-editing them.

The tool instructions live in @AGENTS.md — imported here so there is one copy, not two.

> Alternatives to the committed stdio server: the remote server at `https://mcp.svelte.dev/mcp`, or
> the full Claude Code plugin (`/plugin marketplace add sveltejs/ai-tools`, then
> `/plugin install svelte`).

## Framework specifics worth knowing

This scaffold is on **SvelteKit `3.0.0-next`**, which differs from most training data and most blog
posts. Concretely:

- **There is no `svelte.config.js`.** Config lives in the `sveltekit()` plugin in `app/vite.config.ts`.
- **`$lib` does not exist here.** There is a `#lib` subpath mapping, but it only works for
  **assets** (`import favicon from '#lib/assets/favicon.svg'`). It cannot address TypeScript
  modules: `moduleResolution` is `bundler` and `rewriteRelativeImportExtensions` is on, so an
  extensionless `#lib/x` doesn't resolve and a non-relative `#lib/x.ts` is a hard error. **Use
  relative imports for code** (`./server/db`, `../lib/events.remote`) — which is what the scaffold
  itself does.
- **`$env/*` does not exist here.** Environment variables are declared in `app/src/env.ts` via
  `defineEnvVars`, with a Standard Schema validator, and imported from `$app/env/private` (or
  `$app/env/public`). They are validated at startup, so a bad `DATABASE_URL` fails by name
  immediately. Adding a variable means editing `src/env.ts` — nothing reads `process.env` directly.
- `app/src/lib/index.ts` must stay empty. It exists only to back the bare `#lib` specifier — do not
  grow it into a barrel (rule 5).
- Unit tests are split into two vitest projects: `server` (node) and `client` (real browser via
  Playwright). `pnpm verify` runs only `server`, to stay hermetic and fast. Component tests are
  `*.svelte.spec.ts` and run under `pnpm test:unit`.

When in doubt about Svelte 5 or SvelteKit API, use the MCP `list-sections` / `get-documentation`
tools rather than recalling — this area has changed recently and confidently-wrong is the failure
mode here.

### Data must reach the server-rendered HTML

**Use top-level `await` in `<script>`, never a query's `.loading` flag.** A remote query's
`loading` is always true during SSR, and a `<svelte:boundary>` `pending` snippet renders whenever
the boundary is first created — which on the server is always. Both put a placeholder in the HTML
and ship zero data, which on an event-discovery site means crawlers and no-JS visitors see
"Lastar…" and nothing else. `await` at the top of the script suspends the component so SvelteKit
waits for it. Put a boundary with only a `failed` snippet around the component if you need an
error path.

### A server-rendered form is live before it is hydrated

A remote form is real HTML and submits without JavaScript, so people can type into it from the
moment the markup lands. Hydration then spreads the form's field state back over every input —
`{...f.title.as('text')}` carries a `value` — and that state knows nothing about what is already in
the boxes, so it **erases everything typed in the gap**, silently.

The gap is unavoidable: SvelteKit hydrates from a dynamic `import()`, which runs after `load`.
Measured at 20ms idle and 320ms with the machine busy. It cost four e2e specs a week of ambiguous
failures — Playwright types the instant `page.goto` resolves, which is `load`, which is before
hydration — and it costs a real visitor on a slow phone their first sentence.

`app/src/lib/typed-before-hydration.ts` is the fix: read what the rendered form holds from the
component's `<script>`, which runs before that component's template is hydrated, and put it back.
**Any new remote form needs the same treatment**, and the same goes for anything else that reads a
value out of state on mount and writes it to an input.

### Never call `toLocaleString` directly

Use `formatEventTime` from `@hendingar/core/datetime`. Two reasons, both measured:

- **`nn-NO` does not exist in browser ICU.** Node resolves it; Chromium returns `[]` from
  `supportedLocalesOf` and silently falls back to the _visitor's_ locale, so an English browser
  renders `9/12/2026` for 12 September. Server and client then disagree on the same row.
- **A `timestamptz` is an instant, not a wall clock.** Always format with the venue's `timezone`.
  Assuming Oslo renders a 20:00 Helsinki concert as 19:00.

### A source's stated offset is not evidence

`2026-09-07T18:00:00+02:00` looks like a fact and is a claim. Modern Events Calendar adds the
site's offset to the wall clock and then also writes the offset it just added, so Bømlo
folkebibliotek's 16:00 Pokémontreff published as an 18:00 event — on the page, in the JSON-LD, and
in the `.ics` people put in their calendars. Nothing was malformed and nothing failed; the number
was simply two hours out, for months. `importers/allevents` found the same class of bug in an
"epoch" that was really a wall clock.

So when an importer reads a time, **cross-check it against something the source shows a human** —
the clock rendered on the card, a `time_display` string, the event's own page — and prefer that
where they disagree. Then resolve the wall clock against the venue's IANA zone with
`zonedWallClockToInstant`, never against the offset in the string: an offset is a fact about one
moment, a zone is a fact about a place, and only the second is still true after the clocks change.

**And never key an importer's `external_id` on the start instant.** Correcting a time then changes
the key, which inserts a second row and abandons the first — still published, still wrong, and
beyond the reach of every later run. Key on the day (`<upstream id>@2026-09-07`) so a re-timed
event updates in place. `importers/mec` carries the full story in `src/map.ts`.

### A component rule on a bare element beats brand.css

Svelte rewrites `input { … }` to `input.svelte-hash { … }` — specificity (0,1,1), which outranks a
shared single-class utility like `.visually-hidden` at (0,1,0). A component that styles an element
type therefore silently overrides `brand.css` for every such element inside it, including ones it
never meant to touch. This gave two visually-hidden radios `inline-size: 100%` and pushed
`/send-inn` 25px past the viewport at 320px. **Select on a wrapper class** (`.field input`), not on
the element type.

### Display type is sized in `cqw`, never `vw`

A shared `vw` step overflowed the hero on desktop and clipped the CTA at 320px — the same bug at
both ends. Size display text against its own container. `ch` does not constrain an expanded face.

## Conventions

- TypeScript `strict`. Tabs, single quotes, 100 columns (`pnpm format`).
- **Styling: tokens in `app/src/lib/styles/brand.css`**, consumed as CSS custom properties. No
  colour literals in components. UnoCSS is still listed in the README as intended, but is not
  installed — the design is bespoke poster layout that utility classes wouldn't shorten, so it was
  not worth the machinery yet. Read `docs/brand.md` before touching visual design; it records the
  measured contrast ratios, why display type is sized in `cqw` rather than `vw`, and the rule that
  rotated text is decorative only.
- Timestamps: store `timestamptz`, which records an **instant** — it does not retain the source's
  written offset, and cannot. `2026-09-12T20:00:00+02:00` and `18:00Z` are the same row. That is
  correct, but it means the wall-clock time a user should see is only recoverable with a timezone:
  keep one on the venue (`Europe/Oslo` for the pilot) and format with it. Never format an event
  time in the server's or browser's local zone — that silently shifts concerts by an hour.
- Every imported event keeps a link to its source. We are an index, not a replacement.
