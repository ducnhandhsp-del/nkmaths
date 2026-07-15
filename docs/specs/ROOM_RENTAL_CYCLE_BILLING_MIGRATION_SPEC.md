# Thue phong - Chu ky 8/12 buoi va migration an toan

## 1. Muc tieu

Chuyen nghiep vu tu thu theo tung ca sang thu theo **ky thue**.

- Lich 2 buoi/tuan: ky chuan 8 buoi.
- Lich 3 buoi/tuan: ky chuan 12 buoi.
- So buoi thuc te trong thang chi de van hanh va doi chieu; khong tu dong thay the so buoi cua ky.
- Module van doc lap voi HocPhi, ChiPhi va bao cao tai chinh trung tam.

## 2. Nguyen tac tinh tien

### Ky thue

Mot ky thue thuoc mot lich thue (`MaLichThue`) va gom cac ca theo thu tu ngay.

| Tan suat lich | So buoi ky chuan |
| --- | ---: |
| 2 buoi/tuan | 8 |
| 3 buoi/tuan | 12 |

Tien phai thu cua ky = `soBuoiKy * donGiaBuoi`.

Ky cuoi cung co the it hon 8/12 buoi khi lich ket thuc. Khi do `soBuoiKy` bang so ca con lai, khong tu them ca hay tinh tien cho ca khong ton tai.

### So buoi trong thang

Voi thang dang xem, hien rieng:

- Ca theo lich trong thang: ca chua huy co ngay trong thang.
- Ca hoan thanh: ca co trang thai `completed`.
- Ca huy: khong tinh vao du thu va khong tinh vao so buoi ky.
- Tien du kien thang: ca theo lich trong thang * don gia cua tung ca.

Mot thang co the co 9/13 buoi; day la so lieu doi chieu, khong lam thay doi dinh nghia ky 8/12.

### Phieu thu va hoan tien

- Phieu thu moi gan `MaKyThue`.
- Tong thu rong ky = tong cac giao dich duong va am.
- Chan thu vuot tien phai thu cua ky.
- Chan hoan vuot tong thu rong cua ky.
- Khong xoa phieu thu; hoan tien la giao dich am rieng.

## 3. Mo hinh du lieu

Them sheet `KyThuePhong`:

`MaKyThue, MaLichThue, MaKhachThue, TenLich, NguoiThue, SDT, TuNgay, DenNgay, SoBuoiKy, SoBuoiDaXep, DonGiaBuoi, PhaiThu, TrangThai, GhiChu, CreatedAt, UpdatedAt`

Them cot `MaKyThue` vao `ThuThuePhong`.

`MaCaThue` van duoc giu trong `ThuThuePhong` de tuong thich du lieu cu. Phieu moi bat buoc co `MaKyThue`; `MaCaThue` la tuy chon va chi dung tham chieu ca neu can.

Khong xoa `LichThuePhong`, `LichThuePhongSeries`, `ThuThuePhong` hay du lieu cu.

## 4. Sinh ky

1. Lay cac ca cung `MaLichThue`, bo ca huy, sap xep theo ngay/gio.
2. Xac dinh tan suat tu quy tac lap hoac so thu trong tuan.
3. Chia lien tiep thanh nhom 8 hoac 12 ca.
4. Tao ky moi chi khi chua co `MaKyThue` tuong ung; khong tao trung khi chay lai.
5. Ca da gan ky khong duoc tu dong chuyen sang ky khac khi sua lich cu. Dieu chinh nay phai la thao tac quan tri co xac nhan.

## 4.1. Cau hinh da xac nhan cho du lieu hien co

Migration khong coi moi khung gio la mot lich logic rieng. Cac ca hien co duoc gom theo cau hinh sau:

| Lich logic | So buoi/tuan | Ky chuan | Khung gio thuoc lich |
| --- | ---: | ---: | --- |
| Van 6 | 2 | 8 | Thu 3, Thu 7 09:15-10:45 |
| Van 10 | 2 | 8 | Thu 2 13:30-15:00; Thu 7 15:30-17:00 |
| Van 9 | 3 | 12 | Thu 3/5 07:30-09:00; Thu 4 13:30-15:00 |
| Hoa | 3 | 12 | Thu 3/5 19:30-21:00; Thu 7 13:45-15:15 |

Ngay ket thuc mac dinh cua cac lich moi la `31/05/2027`.

## 5. Migration du lieu hien co

### Pha A - dry run bat buoc

- Chi doc lich/thu hien co, tao bao cao du kien: so lich, so ky, ca moi ky, phieu thu khong map duoc.
- Khong ghi Sheets.
- Neu mot phieu cu gan ca ma khong tim thay ky, dua vao danh sach can xu ly; khong tu dong gan sai.

### Pha B - xac nhan va ghi

- Chi chay sau khi nguoi dung xem dry run.
- Append `KyThuePhong`; cap nhat `MaKyThue` cho phieu map duoc.
- Ghi `migrationBatchId`/nhat ky he thong cho tung dong thay doi.
- Idempotent: chay lai cung batch khong tao ky hay sua phieu lan hai.

### Pha C - doi soat

- Tong `PhaiThu`, tong giao dich va tong con no truoc/sau migration phai bao cao ro.
- Neu sai lech, dung rollout UI ky thue; khong xoa du lieu.
- Rollback chi go MaKyThue/cac ky duoc tao boi batch do, khong xoa phieu giao dich.

## 6. UI 3 sub-tab

### Ca thue

- Bang desktop la trung tam: ngay/gio, ten lich, nguoi thue, ky hien tai, don gia, so buoi thang, trang thai.
- Mobile card giu cac thao tac Thu ky, Sua/Hoan thanh, Huy ca, Huy chuoi.
- Form chi tao lich lap den ngay ket thuc nam hoc; khong co ca le phat sinh.

### Tien thue

- Bang phieu thu theo ky: ky, nguoi thue, han thu, phai thu, da thu, con no.
- Hanh dong Them phieu thu chon ky con no; Hoan tien la action rieng.
- Filter: thang, nguoi thue, con no/da du.

### Bao cao

- Thang chon: so buoi theo lich, so buoi hoan thanh, du thu thang, thu rong thang.
- Ky: phai thu, da thu, con no; bang cac ky qua han/con no.

## 7. Kiem thu va an toan

- 2 buoi/tuan 17 ca phai ra 8 + 8 + 1 buoi.
- 3 buoi/tuan 25 ca phai ra 12 + 12 + 1 buoi.
- Thu vuot/hoan vuot phai bi GAS chan, khong chi chan tren UI.
- Ca huy khong duoc tinh vao ky moi; ky da thu can canh bao truoc khi huy ca.
- Lint, build, GAS bundle check va dry-run migration phai thanh cong truoc deploy.
