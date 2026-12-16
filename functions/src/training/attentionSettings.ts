import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import type { Actor } from '../shared/contracts'
import { codes, defaults, validRule, type Config, type Code, type Rules } from '../shared/attention'
import { requireDomainWritesEnabled } from '../shared/mutations'
import { hasCapability, requireCapability } from '../shared/permissions'

type Row = Record<string, unknown>
const invalid = () => new HttpsError('invalid-argument','Kiểm tra phạm vi và ngưỡng theo dõi.')
export async function attentionSettings(db: Firestore, actor: Actor, input: Row) {
  const current = db.doc('attentionSettings/current')
  if (input.action === 'read') {
    const snapshot = await current.get()
    const config = (snapshot.get('config') || { common: defaults, classes: {} }) as Config
    const owner = actor.role === 'owner'
    const raw = owner ? [] : (await db.collection('studentHistoryGrants').doc(actor.uid).get()).get('readClasses')
    const classes = Array.isArray(raw) ? raw.filter(x=>typeof x==='string') : []
    return { version: snapshot.get('version') || 0, updatedAt: snapshot.get('updatedAt')?.toMillis() || 0,
      scope: owner ? null : classes, finance: hasCapability(actor,'finance.view'),
      config: { common: config.common, classes: owner ? config.classes :
        Object.fromEntries(Object.entries(config.classes).filter(([id])=>classes.includes(id))) } }
  }
  if (input.action !== 'save') throw invalid()
  requireCapability(actor,'settings.manage')
  await requireDomainWritesEnabled(db,'reports','reports-v1')
  const id = input.classId
  const rules = input.rules as Partial<Rules>
  if (typeof id !== 'string' || id.length>120 || id.includes('/') || id.trim()!==id ||
    ['.','..','constructor','prototype','__proto__'].includes(id) ||
    !rules || typeof rules!=='object' || Array.isArray(rules) || (!id && Object.keys(rules).length!==codes.length) ||
    Object.entries(rules).some(([k,v])=>!codes.includes(k as Code) || !validRule(k as Code,v!))) throw invalid()
  return db.runTransaction(async tx=>{
    const doc = await tx.get(current)
    const version = Number(doc.get('version') || 0)
    if (version !== input.version) throw new HttpsError('aborted','Ngưỡng đã được thay đổi. Tải lại trước khi lưu.')
    if (id && !(await tx.get(db.collection('classes').doc(id))).exists) throw invalid()
    const config = (doc.get('config') || { common: defaults, classes:{} }) as Config
    if (!id) config.common = rules as Rules
    else if (Object.keys(rules).length) config.classes[id] = rules
    else delete config.classes[id]
    const metadata = {version:version+1,updatedBy:actor.uid,updatedAt:Timestamp.now()}
    tx.set(current,{...metadata,config})
    tx.create(current.collection('versions').doc(String(version+1)),{...metadata,classId:id,rules})
    return {version:version+1}
  })
}
