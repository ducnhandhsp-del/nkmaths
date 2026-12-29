import type { DocumentReference, DocumentSnapshot, Firestore, QueryDocumentSnapshot, Transaction } from 'firebase-admin/firestore'

// All reads stay in the caller's transaction (including retries). Preserve
// request order and missing snapshots when joining marks or report versions.
export async function readDocuments(
  db: Firestore, tx: Transaction | undefined, refs: DocumentReference[], fields?: string[],
) {
  const result: DocumentSnapshot[] = []
  for (let i = 0; i < refs.length; i += 100) {
    const chunk = refs.slice(i, i + 100)
    const options = fields ? [{ fieldMask: fields }] : []
    const docs = tx ? await tx.getAll(...chunk, ...options) : await db.getAll(...chunk, ...options)
    result.push(...docs)
  }
  return result
}

export const enrollmentFields = ['studentId', 'classId', 'startDate', 'endDate', 'status']
export const studentFields = ['name', 'currentClassId', 'status', 'startDate', 'endDate']

// Include every registration of a selected student, even in other classes.
// The overlap and missing-registration checks depend on that distinction.
export async function readStudents(
  db: Firestore, tx: Transaction | undefined, ids: string[], existingRoster?: QueryDocumentSnapshot[],
) {
  const unique = [...new Set(ids)]
  const loadRoster = async () => {
    if (existingRoster) return existingRoster
    const roster: QueryDocumentSnapshot[] = []
    for (let i = 0; i < unique.length; i += 30) {
      const query = db.collection('enrollments').where('studentId', 'in', unique.slice(i, i + 30)).select(...enrollmentFields)
      roster.push(...(await (tx ? tx.get(query) : query.get())).docs)
    }
    return roster
  }
  const [students, roster] = await Promise.all([
    readDocuments(db, tx, unique.map(id => db.collection('students').doc(id)), studentFields),
    loadRoster(),
  ])
  return { students, roster }
}
