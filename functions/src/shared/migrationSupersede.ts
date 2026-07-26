import type { Firestore } from 'firebase-admin/firestore';

type PlannedDocument = { path: string };
type SupersedeOptions = {
  allowVerifiedSupersede: boolean;
  expectedDomain: string;
  environment: 'dev' | 'staging';
  projectId: string;
};

export async function assertSafeMigrationTargets(
  db: Firestore,
  documents: PlannedDocument[],
  snapshotId: string,
  options: SupersedeOptions,
): Promise<void> {
  const previousBatchIds = new Set<string>();
  for (let offset = 0; offset < documents.length; offset += 100) {
    const snapshots = await db.getAll(...documents.slice(offset, offset + 100).map(item => db.doc(item.path)));
    for (const snapshot of snapshots) {
      if (!snapshot.exists) continue;
      const batchId = String(snapshot.get('migrationBatchId') || '');
      if (batchId === snapshotId) continue;
      if (!options.allowVerifiedSupersede) {
        throw new Error(`Target đã có dữ liệu ngoài batch hiện tại: ${snapshot.ref.path}.`);
      }
      if (!batchId) throw new Error(`Target không thuộc migration batch: ${snapshot.ref.path}.`);
      previousBatchIds.add(batchId);
    }
  }

  if (!previousBatchIds.size) return;
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  if (routing.globalWriteLocked !== true) throw new Error('Chỉ được supersede migration khi toàn bộ ghi đang khóa.');

  const batchSnapshots = await db.getAll(...[...previousBatchIds].map(id => db.doc(`migrationBatches/${id}`)));
  for (const batchSnapshot of batchSnapshots) {
    const batch = batchSnapshot.data() || {};
    if (
      !batchSnapshot.exists
      || batch.status !== 'verified'
      || batch.domain !== options.expectedDomain
      || batch.environment !== options.environment
      || batch.projectId !== options.projectId
    ) {
      throw new Error(`Batch cũ không đủ điều kiện supersede: ${batchSnapshot.id}.`);
    }
  }
}
