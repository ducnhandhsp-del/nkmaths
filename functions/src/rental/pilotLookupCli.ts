import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

function arg(name: string): string {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

async function main(): Promise<void> {
  const projectId = arg('--project');
  const pilotId = arg('--pilot-id');
  if (projectId !== 'ltnk-staging-20260715') throw new Error('Pilot lookup chỉ chạy trên staging đã duyệt.');
  if (!/^r1-staging-[a-z0-9-]{6,80}$/.test(pilotId)) throw new Error('Pilot ID không hợp lệ.');
  const app = initializeApp({ credential: applicationDefault(), projectId }, `rental-pilot-lookup-${Date.now()}`);
  try {
    const db = getFirestore(app);
    const routing = (await db.doc('settings/backendRouting').get()).data() || {};
    const rental = ((routing.domains as Record<string, unknown> | undefined)?.rental || {}) as Record<string, unknown>;
    if (routing.globalWriteLocked !== true || rental.writesEnabled !== false || rental.writeSource !== 'locked') {
      throw new Error('Phải khóa ghi staging trước khi lookup fixture.');
    }
    const snapshot = await db.collection('rentalSlots').where('note', '==', `[pilot:${pilotId}]`).get();
    if (snapshot.size !== 1) throw new Error(`Marker pilot phải khớp đúng 1 slot, hiện có ${snapshot.size}.`);
    console.log(`Rental pilot slot: ${snapshot.docs[0].id}`);
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental pilot lookup failed.');
  process.exitCode = 1;
});
