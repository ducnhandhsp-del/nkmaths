# Documentation Index


> Trang thai production moi nhat: [Baseline 03/10/2026](RELEASE_BASELINE_2026_10_03.md). Code Functions + Hosting da deploy: `d3ad655`; audit: `008ad41`. Cac so lieu/gate 26/07 ben duoi la lich su, khong phai snapshot production hien tai.

Cap nhat: 26/07/2026

## Canonical - doc dau tien

| Tai lieu | Vai tro |
| --- | --- |
| `AGENTS.md` | Quy tac bat buoc khi sua code/tai lieu |
| `docs/project/AI_HANDOFF_CURRENT.md` | Trang thai hien tai cho AI/cuoc tro chuyen moi |
| `docs/project/FIREBASE_STANDALONE_PLAN.md` | Kien truc Standalone, import policy va gates S1-S7 |
| `PROJECT_CONTEXT.md` | San pham, kien truc va business rules |
| `docs/project/PROJECT_STATUS.md` | Tom tat tien do hien tai |
| `docs/project/TASKS.md` | Backlog va thu tu cong viec hien tai |
| `docs/project/QA_RELEASE_CHECKLIST.md` | Checklist Standalone release/pilot |
| `docs/project/FIREBASE_STANDALONE_RUNBOOK.md` | Van hanh hang ngay, import theo yeu cau, khoa ghi va phuc hoi |
| `docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md` | Bang chung Gate AG moi nhat |
| `docs/specs/FIREBASE_GATE_S1_STANDALONE_BOUNDARY_REPORT_2026_07_26.md` | Bang chung Gate S1 Standalone boundary |
| `docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md` | Bang chung Gate S2 Firestore data authority |
| `docs/specs/FIREBASE_GATE_S3_IMPORT_PREVIEW_REPORT_2026_07_26.md` | Bang chung Gate S3 import preview khong mutation |
| `docs/specs/FIREBASE_GATE_S4_CONFLICT_SAFETY_REPORT_2026_07_26.md` | Bang chung Gate S4 conflict/no-delete/threshold guards |
| `docs/specs/FIREBASE_GATE_S5_CONTROLLED_APPLY_REPORT_2026_07_26.md` | Bang chung Gate S5 controlled apply/backup/audit/replay |
| `docs/specs/FIREBASE_GATE_S6_STANDALONE_USAGE_PILOT_REPORT_2026_07_26.md` | Bang chung Gate S6 staging write pilot, cleanup, deploy va responsive smoke |
| `docs/specs/FIREBASE_GATE_S7_REGULAR_USE_READINESS_REPORT_2026_07_26.md` | Bang chung Gate S7 regular-use routing va final readiness |

Neu tai lieu khac mau thuan voi nhom tren, dung nhom canonical va kiem tra code/Git/runtime.

## Kien truc Firebase

- [Spec kiểm thử cơ chế ghi và đồng bộ chéo màn 03/10/2026](../specs/FIREBASE_WRITE_AND_CROSS_SCREEN_CONSISTENCY_TEST_SPEC_2026_10_03.md) — tiêu chí kiểm thử toàn Admin; chưa phải báo cáo kết quả.
- [Báo cáo triển khai kiểm thử cơ chế ghi 03/10/2026](../specs/FIREBASE_WRITE_CONSISTENCY_EXECUTION_REPORT_2026_10_03.md) — kết quả audit tự động, findings và coverage chưa hoàn tất; chưa đạt gate đồng bộ toàn app.
- `docs/specs/FIREBASE_FOUNDATION_SPEC.md`
- `docs/specs/FIREBASE_DATA_MODEL_INDEX_SPEC.md`
- `docs/specs/FIREBASE_CONTRACT_REPOSITORY_SPEC.md`
- `docs/specs/FIREBASE_IDENTITY_SECURITY_SPEC.md`
- `docs/specs/FIREBASE_MIGRATION_TOOLING_SPEC.md`
- `docs/specs/FIREBASE_OBSERVABILITY_RECOVERY_SPEC.md`
- `docs/specs/FIREBASE_TEST_RELEASE_SPEC.md`

## Domain

- [Contract sửa trực tiếp confirmed thu/chi](../specs/FINANCE_CONFIRMED_DIRECT_EDIT_CONTRACT_2026_10_03.md).
- [Báo cáo triển khai và pilot staging direct edit](../audits/finance-2026-10-03/DIRECT_EDIT_STAGING_REPORT.md) — staging `edd98db`, monthly/S6 đạt; chưa thay baseline production hay chốt toàn màn PASS.

### Dao tao

- `docs/specs/FIREBASE_GATE_A_TRAINING_IDENTITY_CONTRACT.md`
- `docs/specs/FIREBASE_GATE_B_STUDENTS_REPORT_2026_07_18.md`
- `docs/specs/FIREBASE_GATE_C_TRAINING_ROSTER_REPORT_2026_07_18.md`
- `docs/specs/STUDENT_EXIT_HISTORICAL_ROSTER_AND_SEARCH_SPEC.md`

### Van hanh va thue phong

- `docs/specs/FIREBASE_GATE_D_OPERATIONS_REPORT_2026_07_18.md`
- `docs/specs/LESSON_RECORDING_CORE_TYPES_SPEC.md`
- `docs/specs/RENTAL_FIREBASE_R1_DEV_IMPLEMENTATION_REPORT_2026_07_16.md`
- `docs/specs/RENTAL_FIREBASE_R1_RECOVERY_RUNBOOK.md`
- `docs/specs/RENTAL_FIREBASE_PILOT_SPEC.md`

### Diem so

- `docs/specs/FIREBASE_GATE_E_SCORES_REPORT_2026_07_18.md`
- `docs/specs/FIREBASE_GATE_L_SCORES_WRITES_REPORT_2026_07_22.md`
- `docs/specs/SCORE_SPEC.md`
- `docs/specs/SCORES_SAFETY_AND_UX_SPEC.md`

### Tai chinh

- [Spec sửa Học phí, giữ UI production — 04/10/2026](../specs/FINANCE_PRODUCTION_UI_PRESERVATION_AND_WORKFLOW_FIX_SPEC_2026_10_04.md) — đặc tả hiện hành cho thuật ngữ/cơ chế, thay yêu cầu redesign staging; chưa phải release.

- `docs/specs/FINANCE_FULL_SCREEN_AUDIT_SPEC_2026_10_03.md` — Audit Công nợ/Phiếu thu/Phiếu chi, sửa phiếu trực tiếp và hồ sơ bàn giao model review.
- `docs/specs/FIREBASE_GATE_F_FINANCE_REPORT_2026_07_18.md`
- `docs/specs/TUITION_CYCLE_BUSINESS_DECISION_SPEC.md`
- `docs/specs/TUITION_CYCLE_RELEASE_HARDENING_SPEC.md`

### Bao cao

- `docs/specs/FIREBASE_GATE_G_REPORTS_REPORT_2026_07_18.md`

### Parent Portal

- `docs/specs/PARENT_PORTAL_FIREBASE_SPEC.md`
- `docs/specs/PARENT_PORTAL_MVP_V1_1_SPEC.md`

Parent Portal hien de sau Admin app; tai lieu tren la spec, khong co nghia da san sang su dung.

## Sheets import baseline

- `docs/gas/APPS_SCRIPT_CONTRACT_2026_2027.md`
- `docs/gas/SHEET_SPEC_2026_2027.md`
- `docs/gas/GAS_IMPLEMENTATION_NOTES.md`

Day la tai lieu nguon de doc snapshot cu va doi soat importer. GAS/Sheets khong phai runtime data source cua Firebase Standalone va khong phai ly do de deploy GAS trong worktree nay.

## Lich su va tham khao

- Bao cao Gate A-L ghi bang chung tai thoi diem tung gate.
- `docs/project/FIREBASE_READY_FOR_CUTOVER.md` la ho so readiness lich su truoc quyet dinh Standalone; khong con la ke hoach hien tai.
- `docs/project/BUSINESS_STATUS.md` va `docs/project/MANAGEMENT_REVIEW.md` la danh gia nghiep vu lich su tu thang 6.
- Cac spec UI cu van co gia tri cho quyet dinh chi tiet, nhung phai doi chieu UI/code hien tai.
- `docs/archive/` khong duoc dung lam source of truth.
