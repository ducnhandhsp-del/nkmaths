# LOP TOAN NK Manager

Internal operations app for Lop Toan NK: students, classes, teachers, lessons, attendance, tuition, expenses, and reports.

## Current Status

- Worktree nay la ban migration Firebase tach khoi app Vercel/GAS production.
- Gate AG da dat readiness ky thuat tren Firebase dev/staging.
- Staging parity `12/12`, nhung ghi dang khoa va chua cutover production.
- Khong deploy Vercel hoac mo production Firebase neu chua co lenh owner.

AI/cuoc tro chuyen moi doc theo thu tu:

1. `AGENTS.md`
2. `docs/project/AI_HANDOFF_CURRENT.md`
3. `PROJECT_CONTEXT.md`
4. `docs/project/DOCUMENTATION_INDEX.md`
5. Spec domain lien quan

## Run Locally

```bash
npm install
npm.cmd run dev
```

## Build Checks

Run these before handing off meaningful changes:

```bash
npm.cmd run lint
npm.cmd run build
```

## Repository Map

- `src/` - React/Vite application source.
- `docs/project/` - project status, QA checklist, tasks, and management notes.
- `docs/gas/` - Google Apps Script, Sheet template, and GAS/Sheet contracts.
- `docs/specs/` - focused UI/data specs and implementation notes.
- `docs/archive/` - old prototypes and temporary notes kept for reference.
- `AGENTS.md` and `PROJECT_CONTEXT.md` - current working instructions and product context.
- `docs/project/AI_HANDOFF_CURRENT.md` - canonical runtime/migration status.
- `docs/project/DOCUMENTATION_INDEX.md` - current, domain and historical documentation map.
