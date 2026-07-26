# Gate S4 - Conflict Safety

Ngay: 26/07/2026
Trang thai: **DAT**

## Co che bao ve

- `sourceContentHash` giong nhau: source khong doi, giu Firebase.
- Firebase co `updatedBy` ngoai migration hoac `updatedAt` moi hon source: danh dau `conflict`, khong tu ghi.
- Source moi hon va Firebase van o baseline migration: de xuat `update`.
- Tai lieu chi co tren Firebase duoc dem va giu nguyen; import engine khong co delete operation.
- Job dung neu co conflict/rejected, vuot 100 mutation hoac vuot 10% tai lieu.
- Approval hash rang buoc project, environment, manifest checksum, plan hashes va counts; preview khac phai xin approval moi.

## Ket qua dev

```text
create                   0
update                   0
unchanged             1606
conflict                 0
rejected                 0
delete                   0
Firebase-only preserved 98
mutation ratio            0%
```

Safety checks dat toan bo. Contract test da chung minh conflict, update an toan, threshold va manifest tamper guard.

Gate tiep theo: S5 controlled apply voi backup, audit, idempotency, parity va recovery rehearsal.

