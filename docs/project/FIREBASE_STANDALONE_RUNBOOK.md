# Firebase Standalone Runbook

Cap nhat: 26/07/2026

## Su dung hang ngay

- App Admin: `https://ltnk-staging-20260715.web.app/app`.
- Dang nhap bang tai khoan Google owner/admin da cap quyen.
- Firestore la source of truth. Khong can admin token va khong goi GAS/Sheets trong runtime.
- Cac thao tac ghi di qua Cloud Functions, role, App Check, expected version, idempotency va audit log.

## Kiem tra nhanh

```powershell
npm.cmd run firebase:candidate:qa -- --env staging --expect-routing standalone
npm.cmd run firebase:standalone:s7:verify
```

Neu can khoa ghi khan cap:

```powershell
npm.cmd run firebase:routing -- --env staging --mode lock --reason "incident containment" --approval CONFIRM-STAGING-LOCK
```

Khoa ghi khong xoa du lieu; app van doc Firebase. Chi mo lai sau khi da xac minh nguyen nhan va chay regression.

## Import Sheets theo yeu cau

Import khong chay nen va khong ghi nguoc ve Sheets.

1. Owner ra lenh lay snapshot moi.
2. Tao manifest va dry-run dev.
3. Xu ly `conflict/rejected`; khong hard-delete Firebase.
4. Khoa ghi staging.
5. Tao managed backup va doi trang thai `SUCCESSFUL`.
6. Dry-run staging dung dung manifest/checksum da duyet.
7. Owner phe duyet bang `approvalHash`.
8. Controlled apply, replay va post-import verification.
9. Chay smoke/readiness, sau do mo lai standalone.

Lenh khung:

```powershell
npm.cmd run firebase:standalone:manifest -- --sources <sources.json> --output <manifest.json>
npm.cmd run firebase:standalone:preview -- --env dev --manifest <manifest.json> --report <dev-preview.json>
npm.cmd run firebase:backup -- --env staging --approval CONFIRM-STAGING-BACKUP
npm.cmd run firebase:standalone:preview -- --env staging --manifest <manifest.json> --dev-preview <dev-preview.json> --report <staging-preview.json>
npm.cmd run firebase:standalone:apply -- --env staging --manifest <manifest.json> --preview <staging-preview.json> --backup-evidence <backup.json> --actor owner --approval <approvalHash>
```

Khong apply neu Firestore thay doi sau preview, backup chua dat, conflict vuot nguong hoac approval hash khong khop.

## Backup va phuc hoi

- Managed export phai nam trong bucket staging da cau hinh.
- Luu URI export, checksum/import artifact va Git checkpoint cung bao cao gate.
- Khi loi nghiem trong: khoa ghi, chup audit/log, xac dinh pham vi, phuc hoi artifact/export da xac minh, chay parity va smoke truoc khi mo lai.
- Recovery drill va artifact rollback la bang chung ky thuat; restore that chi thuc hien khi owner ra lenh ro rang.

## Dieu tra su co

Uu tien kiem tra:

1. Firebase Auth role owner/admin.
2. App Check va callable error.
3. `settings/backendRouting`.
4. Audit log theo `requestId`.
5. Idempotent replay truoc khi thu lai thao tac ghi.
6. Firestore count/monthly summaries va giao dien sau reload.

Khong chuyen runtime sang Vercel/GAS va khong sua Sheets de che loi Firebase.
