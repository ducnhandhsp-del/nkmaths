# LOP TOAN NK Manager

Internal operations app for Lop Toan NK: students, classes, teachers, lessons, attendance, tuition, expenses, and reports.

## Current Status

- Worktree nay la app **Firebase Standalone**, doc lap voi Vercel/GAS.
- Gate AG da dat readiness ky thuat tren Firebase dev/staging.
- Firestore la source of truth cua app Firebase khi bat dau van hanh.
- Google Sheets chi duoc doc/import khi owner ra lenh; khong dong bo nen va khong ghi nguoc.
- Khong deploy hoac thay doi Vercel tu worktree nay.

AI/cuoc tro chuyen moi doc theo thu tu:

1. `AGENTS.md`
2. `docs/project/AI_HANDOFF_CURRENT.md`
3. `docs/project/FIREBASE_STANDALONE_PLAN.md`
4. `PROJECT_CONTEXT.md`
5. `docs/project/DOCUMENTATION_INDEX.md`
6. Spec domain lien quan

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
- `docs/project/AI_HANDOFF_CURRENT.md` - canonical runtime/standalone status.
- `docs/project/FIREBASE_STANDALONE_PLAN.md` - architecture, import policy, gates and completion criteria.
- `docs/project/DOCUMENTATION_INDEX.md` - current, domain and historical documentation map.
