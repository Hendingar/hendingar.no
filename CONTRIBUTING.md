<p align="center">
  <img src="docs/assets/banner.jpg" alt="hendingar.no" width="100%" />
</p>

# Contributing to hendingar.no

Thanks for being here. This is a community project. Code, docs, design, bug reports and event data
are all welcome, and you don't need anyone's permission to start.

You don't have to write code to help. The single most useful contribution is telling us about a
calendar we aren't reading yet.

## Where things go

| I want to…                        | Do this                                                                                                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add one event                     | Send it in at [hendingar.no/send-inn](https://hendingar.no/send-inn). A photo of the poster is enough, and no account is needed                                         |
| Suggest a calendar to import      | [Propose an event source](https://github.com/Hendingar/hendingar.no/issues/new?template=event-source.yml), after reading [docs/event-sources.md](docs/event-sources.md) |
| Report something broken           | [Bug report](https://github.com/Hendingar/hendingar.no/issues/new?template=bug-report.yml)                                                                              |
| Request a change                  | [Feature request](https://github.com/Hendingar/hendingar.no/issues/new?template=feature-request.yml)                                                                    |
| Bring hendingar.no to your region | Open an issue naming the municipality. Coverage grows one place at a time                                                                                               |
| Ask a question                    | Open a blank issue                                                                                                                                                      |

## Before you propose a feature

Read [What it will never be](README.md#what-it-will-never-be). Ticketing, payments, ads, social
feeds and pay-to-rank are permanent non-goals. Proposals there are closed however well they're
argued: a non-goal is only worth having if it holds under pressure.

## Working on code

```bash
git clone https://github.com/Hendingar/hendingar.no
cd hendingar.no
pnpm install          # at the root: this is a pnpm workspace

pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev              # http://localhost:5173
```

Then, before you open a pull request:

```bash
pnpm verify           # typecheck → lint → test. If it fails, the PR isn't ready
```

A few things that save everyone time:

- **Small PRs, one concern each.** If a change is large or architectural, open an issue first so
  nobody spends a weekend on something that conflicts with the roadmap.
- **Read the ADRs before reopening a settled question.** [`docs/decisions/`](docs/decisions/)
  records why the stack is what it is, including why it's one SvelteKit app on purpose.
- **[`CLAUDE.md`](CLAUDE.md) is the working contract**, for humans and coding agents alike. It holds
  the rules (no `any`, no barrel files, hermetic tests) and the traps that have already cost time.
- **Importers are deterministic.** No language models in the import path. See
  [docs/event-sources.md](docs/event-sources.md#how-we-import) for why.
- **UI changes get an e2e run.** `pnpm test:e2e` runs the Playwright specs.

## Licence

Contributions are licensed under [AGPL-3.0](LICENSE), the same as the project.
