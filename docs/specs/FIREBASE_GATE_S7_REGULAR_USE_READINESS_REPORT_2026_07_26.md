# Gate S7 - Ready for Regular Use

Ngay: 26/07/2026

Ket luan: **DAT - FIREBASE STANDALONE SAN SANG SU DUNG THUONG XUYEN**

## Trang thai runtime

- Admin URL: `https://ltnk-staging-20260715.web.app/app`.
- Project: `ltnk-staging-20260715`.
- Region: `asia-southeast1`.
- Routing: `readyRouting.mode = standalone`.
- `globalWriteLocked = false`.
- 7/7 domain doc va ghi Firebase; khong con thoi han pilot.
- `productionCutover = false`; Vercel/GAS khong bi deploy, sua hay dung lam fallback.
- Co lenh khoa ghi khan cap trong runbook.

## Bang chung bat buoc

| Kiem tra | Ket qua |
| --- | --- |
| Lint TypeScript | PASS |
| Vite build | PASS |
| Admin staging build | PASS |
| Contract va Functions tests | PASS |
| Firestore Rules | PASS |
| Emulator Auth -> domain writes -> replay -> reconcile | PASS |
| Recovery emulator | 8/8 PASS |
| Staging reversible write pilot | PASS |
| Pilot cleanup/count restore | PASS |
| Firebase Hosting `/` va `/app` | HTTP 200 |
| Functions health | HTTP 200, environment `staging` |
| Candidate QA voi routing Standalone | PASS |
| S7 readiness verifier | PASS |
| Desktop/mobile responsive login smoke | PASS |
| Managed backup | `SUCCESSFUL` |
| Import preview/conflict/apply/replay runbook | PASS |
| Cloud Logging `severity>=ERROR`, 30 phut gan nhat sau deploy/activation | 0 entry |

## S7 verifier

Artifact `output/standalone/s7-readiness-staging.json`:

```text
authorized owner/admin: 2
students: 86
teachers: 2
classes: 10
lessonSessions: 126
payments: 59
assessments: 3
monthlySummaries: 20
all checks: true
verified: true
```

`86` hoc sinh gom `85` row snapshot Sheets va `1` record Firebase-only duoc conflict policy bao ton; day khong phai du lieu pilot con sot. Pilot residue `S6*` da xoa het.

## Bao ve van hanh

- Google Auth owner/admin va registry `users` dang active.
- App Check van bat tren Admin Hosting.
- Cloud Functions kiem role, routing, contract, expected version va idempotency.
- Audit log co actor/action/requestId/result.
- Import Sheets bat buoc khoa ghi, preview dev, backup, preview staging, approval hash, apply/replay va post-check.
- Khi co su co: khoa ghi ngay, khong xoa du lieu, dieu tra theo `docs/project/FIREBASE_STANDALONE_RUNBOOK.md`.

## Pham vi ket luan

Gate S7 xac nhan Admin Firebase Standalone co the dung that cho cong viec hang ngay. Monitoring van tiep tuc trong qua trinh su dung; loi UI/nghiep vu moi neu phat sinh se xu ly nhu bao tri, khong lam thay doi ket luan ha tang hien tai.

Parent Portal va app Hoc tap/Bai tap ve nha van la giai doan rieng.

