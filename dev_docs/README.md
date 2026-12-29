# Anandhi Stores documentation

All project documentation lives in this folder. **Start with the three files at the top level**, then open a folder only when you need it.

## Start here

| Document | Purpose |
| --- | --- |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Product scope, data model, rules and owner decisions. Read before every task. |
| [BACKLOG.md](BACKLOG.md) | **The single live to-do list** — everything still open, with priority and file paths. |
| [README.md](README.md) | This index. |

## Folders

```
dev_docs/
├── PROJECT_CONTEXT.md      spec and owner decisions
├── BACKLOG.md              live to-do list
├── guides/                 how to set up and how the app was built
├── design/                 fonts, theme, components, screen templates
├── testing/                how to test and what is covered
├── release/                go-live checklist
├── history/                append-only logs (work done, reviews)
└── archive/                old reports kept for reference only
```

| Folder | Document | Purpose |
| --- | --- | --- |
| guides/ | [SETUP.md](guides/SETUP.md) | Environment file, Expo startup and maintenance commands |
| guides/ | [BUILD_GUIDE.md](guides/BUILD_GUIDE.md) | Build phases P0–P29 with prompts; add new features as P30+ |
| design/ | [README.md](design/README.md) | Typography, theme, components and screen guides |
| testing/ | [TESTING.md](testing/TESTING.md) | Per-role commands, expected effects, reports and build gate |
| testing/ | [REGRESSION.md](testing/REGRESSION.md) | Test coverage status and folder map |
| testing/ | [TESTING_NATIVE.md](testing/TESTING_NATIVE.md) | Maestro device setup and three-role testing options |
| testing/ | [PERSONAL_LAPTOP_TESTING.md](testing/PERSONAL_LAPTOP_TESTING.md) | Simple handoff for phone testing on a personal laptop |
| testing/ | [TEST_ACTIONS.md](testing/TEST_ACTIONS.md) | Generated list of every UI action (`npm run test:actions:update`) — do not edit by hand |
| release/ | [RELEASE_CHECKLIST.md](release/RELEASE_CHECKLIST.md) | Go-live checklist (previously CODEBASE_REVIEW_CHECKLIST.md) |
| history/ | [worklog.md](history/worklog.md) | What changed and when |
| history/ | [review.md](history/review.md) | Reviews by each tool (Cursor, Codex, Claude, …) |
| archive/ | [AUDIT-2026-09-30.md](archive/AUDIT-2026-09-30.md) | Old audit — out of date |
| archive/ | [codexsuggestions-2026-10-10.md](archive/codexsuggestions-2026-10-10.md) | Earlier Codex recommendations; open items now in BACKLOG.md |
| archive/ | [SYNC_REPORT-2026.md](archive/SYNC_REPORT-2026.md) | Old cross-role sync review |
| archive/ | [PERMISSIONS_TEST.md](archive/PERMISSIONS_TEST.md) | Old permissions matrix; check current rules before using |

## Where to write what

| You want to record… | Write it in | Rule |
| --- | --- | --- |
| A new to-do, bug or idea | [BACKLOG.md](BACKLOG.md) | Add under the right section with an ID, priority and file path |
| That you finished something | [BACKLOG.md](BACKLOG.md) + [history/worklog.md](history/worklog.md) | Tick it in the backlog, add a dated worklog entry |
| A code review | [history/review.md](history/review.md) | Append a new `## <Tool> — YYYY-MM-DD` section; never edit earlier ones. Copy open items into BACKLOG.md |
| A new feature plan | [guides/BUILD_GUIDE.md](guides/BUILD_GUIDE.md) | Add as P30, P31, … and a matching backlog item |
| A change to scope or an owner decision | [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Update the relevant section |
| A release step done | [release/RELEASE_CHECKLIST.md](release/RELEASE_CHECKLIST.md) | Tick the box |

Generated exports, runtime logs and local verification files belong in the ignored `.verify/` folder at the repository root. Credentials belong only in the ignored root `.env`. Neither belongs in documentation.

Older entries in `history/` and `archive/` mention the paths that existed at the time they were written (for example `dev_docs/worklog.md`); those were left unchanged as history.
