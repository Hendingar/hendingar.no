<p align="center">
  <a href="https://hendingar.no">
    <img src="docs/assets/banner.jpg" alt="hendingar.no: a pile of real event posters from Sunnhordland under the site's wordmark" width="100%" />
  </a>
</p>

<h3 align="center">Everything that's on in your town, in one open place.</h3>

<p align="center">
  An open-source event index for local communities. It gathers every public calendar it can find,<br />
  reads the posters people send in, and links back to the source every time.<br />
  <b>No ads. No accounts. No ticket fees. No lock-in.</b>
</p>

<p align="center">
  <a href="https://hendingar.no"><img alt="Live at hendingar.no" src="https://img.shields.io/badge/live-hendingar.no-f7a98a?style=flat-square&labelColor=16223b" /></a>
  <a href="LICENSE"><img alt="Licence: AGPL-3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-f7a98a?style=flat-square&labelColor=16223b" /></a>
  <img alt="Svelte 5" src="https://img.shields.io/badge/Svelte-5-f7a98a?style=flat-square&logo=svelte&logoColor=f7a98a&labelColor=16223b" />
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-f7a98a?style=flat-square&logo=typescript&logoColor=f7a98a&labelColor=16223b" />
  <a href="https://hendingar.no/ki"><img alt="MCP server" src="https://img.shields.io/badge/MCP-hendingar.no%2Fmcp-f7a98a?style=flat-square&labelColor=16223b" /></a>
  <a href="CONTRIBUTING.md"><img alt="Contributions welcome" src="https://img.shields.io/badge/contributions-welcome-f7a98a?style=flat-square&labelColor=16223b" /></a>
</p>

<p align="center">
  <a href="https://hendingar.no"><b>Open the site</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#ask-your-assistant">MCP</a> ·
  <a href="#what-it-will-never-be">Non-goals</a> ·
  <a href="#run-it-locally">Run it</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<br />

## The noticeboard problem

Sunnhordland is three municipalities on the west coast of Norway: Stord, Bømlo and Fitjar. Something
is on almost every evening. There are pub concerts and church choirs, handball, film nights at the
kulturhus, library chess clubs, hikes, flea markets, and Christmas fairs in a barn.

Finding any of it meant checking a dozen Facebook pages, three council websites, the cinema, the
sports clubs, and the poster taped to the door of the shop. Most people simply missed things.

**hendingar.no** _(nynorsk for "events")_ is the one place they all end up. Today it holds
**575 upcoming events from 46 sources**, refreshed every night. Anyone can add an event without an
account, and every listing links back to whoever published it first.

<p align="center">
  <img src="docs/assets/front.jpg" alt="The front page: KVA SKJER I SUNNHORDLAND, with shortcuts for today, tomorrow and the weekend, and a search box over 575 events" width="100%" />
</p>

## What you can do with it

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>See what's on, four ways</h3>
      <p>
        A full list grouped by day. This weekend and next. A calendar with month, week and day views.
        <i>Poppis</i>, which ranks by what people actually opened and hearted. Every event has its own
        page, an <code>.ics</code> file for your calendar, and a share card with its poster.
      </p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/kalender.jpg" alt="The calendar page, with a bar chart of how many events are on in each week ahead" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/send-inn.jpg" alt="The submit page: VEIT DU OM NOKO SOM SKJER? Take a picture of the poster and we fill in the form for you" />
    </td>
    <td width="50%" valign="top">
      <h3>Send one in with a photo</h3>
      <p>
        Take a picture of a poster on a noticeboard, a screenshot of a Facebook event, or an advert
        in the paper. We read the event out of it and hand you a filled-in form to check. No account,
        and the image is shrunk in your browser, stripped of location data, read once and never
        stored. The plain form works without JavaScript.
      </p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Ask the pile</h3>
      <p>
        <a href="https://hendingar.no/haugen"><i>Haugen</i></a> drops the next few weeks onto the
        screen as a heap of posters. Type what you feel like doing ("noko for ungdom", "ting å gjere
        ute") and the pile answers.
      </p>
      <h3>Make it yours</h3>
      <p>
        Heart events to keep them, and set filters such as switching off church events. It all lives
        in your browser, and no account exists to put it in.
      </p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/phones.jpg" alt="Three phone screenshots: the front page, an event page with its poster, and the Haugen poster pile" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/datasamling.jpg" alt="The sources page: KJELDER, listing 46 calendars, when each was last collected, and which ones need attention" />
    </td>
    <td width="50%" valign="top">
      <h3>See exactly where it came from</h3>
      <p>
        <a href="https://hendingar.no/datasamling"><i>Kjelder</i></a> is a public status board for
        every calendar we read: how it's collected, how often, how many events it gave, and what
        went wrong last night. If a source goes quiet, you can see it. We're an index, not a
        replacement.
      </p>
      <h3>See how it's used</h3>
      <p>
        <a href="https://hendingar.no/statistikk"><i>Statistikk</i></a> shows anyone how the site
        grows, what people open, when they visit, where they come from and whether they come back.
        It's all anonymous counts in buckets: no cookies, no IP addresses, no identifiers, and an
        off switch for anyone who'd rather not be counted.
      </p>
    </td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  subgraph Sources["46 public calendars"]
    A[Councils & libraries]
    B[Kulturhus & cinema]
    C[Clubs & churches]
    D[Ticket sites]
  end
  P["📷 A reader's poster<br/>or the form"]

  Sources -->|every night, 05:00| I["25 deterministic importers<br/>fetch → parse → validate → upsert"]
  P --> V["Verifier<br/>4 rule checks + 2 model checks"]
  I --> DB[(PostgreSQL)]
  V -->|approved or filled a gap| DB
  V -.->|"declined: here's why, fix and resend"| P
  DB --> W["hendingar.no"]
  DB --> M["MCP server /mcp"]
  DB --> C2[".ics per event"]
```

**Importers are boring on purpose.** Each source has a small TypeScript package under
[`importers/`](importers/) that fetches, parses with a strict schema, and upserts. No language model
touches the import path, so a run can be replayed and tested against committed fixtures. When a
source deletes an event, the next run takes it off the site too.

**Submissions are checked by six questions, not by a moderator.** There's no review queue and nobody
sitting in it. Four checks are plain rules, and two need judgement and ask a model:

| Check          | How              | What it asks                                                  |
| -------------- | ---------------- | ------------------------------------------------------------- |
| Plausibility   | model            | Is this a real event, or spam, a test or an ad?               |
| Duplicate      | rule + shortlist | Do we already have it, across venue, time and title variants? |
| Normalisation  | rule             | Are time, place and required fields present and well-formed?  |
| Coverage       | rule             | Is it in a municipality we publish?                           |
| Categorisation | model            | Does the category match the content?                          |
| Corroboration  | rule             | Can it be confirmed against a cited source?                   |

A confident pass publishes at once. Anything else goes back to the sender, in Nynorsk, saying which
check stopped it and why, so they can fix it at `/kø` and send it again. **A duplicate isn't a
rejection:** if you send in an event we already have, your poster, ticket link or description fills
whatever that listing was missing, and you're credited on it.

<details>
<summary><b>More on verification</b>: the Bergen concert, deletion, and keys</summary>

<br />

**Coverage is the newest check, and it exists because we got it wrong.** A concert in Grieghallen,
Bergen, passed every check. That was correct: it was a real, well-formed, correctly categorised
concert. It then went live on a calendar for Sunnhordland, because none of the questions was "where
is this?" Coverage has three answers. A covered place publishes, another municipality is refused,
and _no place stated_ goes back to the sender as a question. See
[ADR 0015](docs/decisions/0015-coverage-area.md).

**Nothing is deleted on a model's say-so while it can still be corrected.** A rejected submission is
stored as rejected, so a wrong call can be undone and repeat spam has something to match against. A
submission nobody comes back to is deleted after 48 hours. See
[ADR 0012](docs/decisions/0012-no-review-queue.md).

**Reading a poster is transcription, not writing.** So it runs at temperature 0 with a fixed seed and
a strict JSON schema: two people photographing the same poster should get the same suggestion.

**No API keys for models.** The verifier is the only service that calls a model. It runs on a managed
identity against an account with key authentication disabled
([ADR 0008](docs/decisions/0008-verification-service.md)). The one exception is TypeSafe's Jev,
which ranks Haugen and has no keyless option. Its key lives on that one service, and without it the
page falls back to plain text matching ([ADR 0022](docs/decisions/0022-haugen-jev.md)).

</details>

## Ask your assistant

hendingar.no is also a read-only [MCP](https://modelcontextprotocol.io) server. Connect it to
Claude, ChatGPT or Cursor and ask _"what's on in Stord this weekend?"_. The answer comes from the
listing, with links and sources, instead of being guessed.

```bash
claude mcp add --transport http hendingar https://hendingar.no/mcp
```

<p align="center">
  <img src="docs/assets/ki.jpg" alt="The 'Spør assistenten din' page with the MCP address and setup steps for Claude, ChatGPT and Claude Code" width="80%" />
</p>

Setup for every client is at [hendingar.no/ki](https://hendingar.no/ki). The tool names are a public
API, and a contract test pins them ([ADR 0024](docs/decisions/0024-read-only-mcp.md)).

## What it will never be

Scope discipline is a feature. These are binding, not aspirational:

- **Not a ticket shop.** No checkout and no fees. We link to wherever tickets are actually sold.
- **Not a social network.** No follows, no feeds, and no notifications designed to pull you back.
- **Not an ad platform.** No ads and no data sales, ever. No pay-to-rank and no sponsored placement.
  If a feature only makes sense with a price attached, it doesn't belong here.
- **Not a walled garden.** Accounts stay optional, everything is exportable, and leaving is easy by
  design.

<details>
<summary><b>The one tracker we do run</b>, and exactly what it sees</summary>

<br />

There is one analytics collector, [d8a](https://d8a.tech), so we can tell whether anybody reads this
and whether it sends them anywhere. It runs **cookieless**: storage is denied before the tracker
starts, so it writes nothing to your browser and can't recognise a second visit. No Google-owned
script runs in the page. But a third party does receive a page view and an IP address, and saying
"no tracking" while that's true would be a lie.

These six events are the whole list (`app/src/lib/analytics.ts`):

| Event             | What it carries                                                      |
| ----------------- | -------------------------------------------------------------------- |
| `page_view`       | the page's URL and title                                             |
| `view_event`      | event id, category, source, how many days ahead                      |
| `select_content`  | event id, category, which listing it was opened from                 |
| `click`           | the **host** a link went to, and whether it was a ticket or a source |
| `add_to_calendar` | event id                                                             |
| `submit_result`   | how it was sent in, and which of the five outcomes                   |

Every parameter describes the _event_, never the reader. No search terms, no filter choices, no
scroll depth, no time on page. Automated browsers aren't counted, and they aren't blocked either: an
event index that turns crawlers away has failed at its job.

</details>

## Built with

|                |                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| **App**        | SvelteKit (`3.0.0-next`) and Svelte 5, TypeScript strict, remote functions for every client↔server call |
| **Data**       | PostgreSQL, Drizzle for schema and migrations, Zod schemas shared by the app and every importer         |
| **Verifier**   | Python, FastAPI and Microsoft Agent Framework: the only place a model runs                              |
| **Infra**      | Azure Container Apps (EU), Postgres Flexible Server, Bicep, GitHub Actions with OIDC                    |
| **Discipline** | `pnpm verify` is the whole truth: typecheck, lint, test. Every decision is an [ADR](docs/decisions/)    |

Much of this codebase is written with coding agents, so the stack was chosen partly for how quickly
it tells you you're wrong. Types cross every boundary, and each fact has exactly one source.
[`CLAUDE.md`](CLAUDE.md) is the working contract for humans and agents alike.

## Run it locally

Needs Node 22+, pnpm 11.20 and, for the local database, Apple's
[`container`](https://github.com/apple/container) CLI.

```bash
git clone https://github.com/Hendingar/hendingar.no
cd hendingar.no
pnpm install

pnpm db:up && pnpm db:migrate && pnpm db:seed   # sixteen representative events
pnpm dev                                        # http://localhost:5173
pnpm verify                                     # run before every PR
```

Want a realistic listing? `pnpm ingest` fetches every source, and maintainers with Azure access can
`pnpm db:pull` a copy of the deployed database in under a minute. Several checkouts at once? Run
`./.superset/setup.sh` in each, and every worktree gets its own database and ports.

## Contributing

This is a community project, and you don't need permission to start.

- **Know a local calendar we don't read?** That's the most useful thing you can give us.
  [Propose a source](https://github.com/Hendingar/hendingar.no/issues/new?template=event-source.yml),
  after a look at [docs/event-sources.md](docs/event-sources.md).
- **Found something broken?** [Report a bug](https://github.com/Hendingar/hendingar.no/issues/new?template=bug-report.yml).
- **Want to write code?** Read [CONTRIBUTING.md](CONTRIBUTING.md). Small PRs, one concern each.
- **Want it for your region?** Coverage grows one municipality at a time. Open an issue and tell us
  where.

## Why it's built this way

**Why open source?** Local event information is public-good infrastructure. It shouldn't belong to a
platform that optimises for engagement over community.<br />
**Why EU-hosted?** Your data should sit under strong privacy law, not a transfer agreement.<br />
**Why no payments?** Events bring people together. That shouldn't be a toll booth.<br />
**Why crowdsourced?** Local communities know their events best. We build the platform, and you bring
the knowledge.

## Licence

[GNU AGPL-3.0](LICENSE). If you run a modified hendingar.no as a service, you publish your changes,
so the platform stays community-owned by construction.

<br />

<p align="center">
  <sub>
    Made in Sunnhordland 🇳🇴 · Development infrastructure sponsored by <b>Nordlo</b><br />
    <i>hendingar</i> = "events" in nynorsk
  </sub>
</p>
