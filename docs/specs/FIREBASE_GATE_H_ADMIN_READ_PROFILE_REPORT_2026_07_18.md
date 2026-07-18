# Gate H - Admin Firebase Read Profile, Shadow va Rollback

Ngay: 18/07/2026

## Da hoan thanh

- Them entry Admin Firebase day du cho `/app`; Google Login + App Check duoc khoi tao truoc khi tai du lieu.
- Profile `legacy` giu GAS lam nguon doc; `hybrid` doc Firebase va tai GAS song song de doi soat; `firebase` doc Firebase don thuan.
- Admin hybrid ket noi cac man Hoc sinh, Lop/Giao vien, Van hanh, Diem so, Hoc phi/Thu chi, Bao cao va Thue phong voi Firestore read model.
- Tat ca mutation trong dev/staging duoc khoa tap trung tai `useDomains`; Diem so va Thue phong cung giu read-only.
- Them banner nguon du lieu, khong doi layout hay business flow cua cac man.
- Shadow observation CLI doi soat 12/12 chi so tren dev va staging, global write lock va 7/7 domain lock deu dat.
- Tombstone ky thuat va 3 attendance duplicate identical da duoc loai tru dung theo hardening Gate D khi doi soat/UI read.
- Rollback drill artifact: legacy hash duoc phuc hoi dung sau mo phong promote va rollback.

## Kiem thu dat

- `npm.cmd run lint`: dat.
- Production legacy build, Admin dev build, Admin staging build: dat.
- Contract/unit Functions: dat.
- Emulator full suite da dat o Gate G; trong Gate H, lan chay lai bi gian doan do tien trinh Emulator bi sot sau interruption, khong phai test assertion failure.
- Kiem tra local desktop 1440x900 va mobile 390x844: login gate khong tran ngang, heading va Google Login button hien thi day du.

## Chua ket thuc trong phien

- Deploy Hosting staging-admin va browser smoke sau deploy can duoc thuc hien/kiem tra lai, vi lenh deploy bi ngat va sau do he thong phe duyet command cloud het han muc.
- Production khong bi deploy va Parent Portal khong bi thay doi.

## Lenh handoff

```powershell
cd C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE
npm.cmd run build:admin:staging
firebase.cmd deploy --only hosting:staging-admin --project ltnk-staging-20260715
```

Sau deployment, mo `https://ltnk-staging-20260715.web.app/app`, dang nhap Google owner/admin, nhap admin token cho shadow GAS, kiem tra banner `Firebase staging · đọc Firebase + đối soát Sheets song song · ghi dữ liệu đang khóa`.
