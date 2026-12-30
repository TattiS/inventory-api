## Agent skills

### Issue tracker

Issues live in GitHub Issues of TattiS/inventory-api, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

- After `/implement`, the ticket waits for the user's review. Do not mark it done, commit, push or close it yet.
- Mark a ticket done only when the user says the review has passed. Then, in this order:
  1. Commit all uncommitted changes of the ticket.
  2. Markdown ticket (local tracker): set its status to `done`, commit this change, then push the commits.
  3. GitHub issue: push the commits first, then close the issue.
- Commit messages: English, Conventional Commits.
- Reference the ticket in each of its commits:
  - Markdown ticket: its number and name, e.g. `feat: add user registration (01-register)`.
  - GitHub issue: the issue number, e.g. `feat: add user registration (#12)`.

## Specs of completed features

- Do not read the specs of completed features: closed GitHub issues and their sub-issues, or Markdown tickets with status `done`. They describe past work and can be out of date.
- To learn how a completed feature works now, read the code, `README.md`, `GLOSSARY.md` and `docs/adr/`.
- Read a completed spec only when the user asks for it.
