# Gate S5 - Controlled Apply

Ngay: 26/07/2026
Trang thai: **DAT**

## Ket qua

- Dev va staging dung cung manifest checksum.
- Apply bat buoc preview verified, approval hash, actor owner va global write lock.
- Staging bat buoc managed backup evidence.
- Preflight doc lai Firestore ngay truoc transaction; neu counts khac preview thi dung.
- Toi da 100 mutation nen domain writes, job va audit nam trong mot transaction.
- Khong co delete operation.
- Job va audit co requestId, actor, before/after, result, manifest checksum va approval hash.

## Lan chay 26/07

Snapshot da giong Firestore:

```text
dev applied:       0
staging applied:   0
unchanged:      1606
conflict/rejected/delete: 0
```

Dev va staging deu tao mot job/audit hop le. Replay cung requestId tra ve `replayed=true`, `applied=0`, khong tao ghi trung.

Managed export staging `gs://ltnk-staging-20260715-firestore-backup/ready-20260726T0549` duoc kiem tra tren Firestore Operations voi state `SUCCESSFUL`.

Post-apply parity:

```text
dev      12/12
staging  12/12
write lock: true
```

Emulator E2E dat; recovery drill khoi phuc va verify `8/8`.

Gate tiep theo: S6 mo pilot ghi staging theo pham vi co the void/cleanup, smoke desktop/mobile va relock sau pilot.
