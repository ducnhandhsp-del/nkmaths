# Firebase Operational Repair Report - 26/07/2026

## Ket luan

DAT. Firebase Standalone da mo lai che do su dung thuong xuyen tai:

`https://ltnk-staging-20260715.web.app/app`

## Noi dung da sua

### Thue phong

- Man Thue phong dang doc/ghi Firebase va duoc dua vao hoat dong.
- Bo nhan pilot `Tu khoa khi het han`.
- Nhan moi: `Thue phong dang hoat dong - Doc va ghi Firebase`.

### Hoc phi

- Nguong nua chu ky 4/6 buoi chi con dung de nhac den han/cong no.
- Khong con khoa nut thu phi truoc nguong.
- Hoc sinh dang hoat dong co the tao phieu thu o bat ky tien do chu ky nao.
- Pilot tao phieu thu truoc khi co buoi hoc da dat; replay, void va cleanup deu dat.

### Diem so

- Lich su khao sat duoc scope theo lop hien tai cua hoc sinh.
- Chi hien bai khi hoc sinh thuoc roster hoac co ket qua ghi nhan.
- Test chong ro ri: hoc sinh lop 6A khong thay bai lop 10A du roster cu con ma hoc sinh.

### Bao cao

- Nguyen nhan canh bao la hai the he document ID monthly summary cung ton tai.
- UI gio uu tien ban `firebase-live/rebuiltAt`, khong de ban migration cu ghi de trong Map.
- Da rebuild T7/2026 tu Firestore live co audit:
  - 80 hoc sinh active;
  - 92 buoi hoc;
  - 779 luot chuyen can;
  - 56 phieu thu, 34.000.000 VND;
  - 3 phieu chi, 2.663.000 VND;
  - 2 khao sat, 2 bai da chot.

## Kiem thu

- TypeScript lint: DAT.
- Firebase Admin staging build: DAT.
- Contract va Functions tests: DAT.
- Firestore Rules va adapter integration: DAT.
- Emulator E2E tat ca domain: DAT.
- Reversible staging write pilot: DAT, khong con residue.
- Candidate QA Firebase Hosting: DAT.
- S7 final readiness: `verified=true`.
- Runtime: `readyRouting.mode=standalone`, 7/7 domain doc/ghi Firebase.
- Vercel/GAS khong bi deploy hoac thay doi.

## Artifact

- `output/ready/report-snapshot-staging-2026-07-preview.json`
- `output/ready/report-snapshot-staging-2026-07-apply.json`
- `output/standalone/system-repair-write-pilot-staging.json`
- `output/ready/candidate-qa-staging-system-repair.json`
- `output/standalone/s7-readiness-staging.json`
