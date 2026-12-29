// Pure rules for one authorized student and class, through the given Vietnam business day.
// Callers supply only verified sources. No records for a missing source means no finding.
import { isBusinessDay360, weightedAverage } from './student360'

export const definitions = {
  CC01: ['Vắng liên tiếp', 'buổi', 2, 3],
  CC02: ['Đi trễ trong tháng', 'buổi', 3, 2],
  BT01: ['Không làm bài liên tiếp', 'lần', 2, 3],
  BT02: ['Làm đủ BTVN dưới', '%', 70, 2],
  CT01: ['Chưa thuộc công thức liên tiếp', 'lần', 2, 2],
  DS01: ['Kiểm tra NK dưới', 'điểm', 5, 3],
  DS02: ['Điểm giảm liên tiếp', 'bài', 3, 2],
  LT01: ['Đề quá hạn chưa nộp', 'đề', 2, 2],
  KT01: ['Sai cùng dạng bài', 'câu', 3, 1],
  HP01: ['Học phí quá hạn', '', 0, 3],
  TB01: ['Điểm trung bình tăng', 'điểm', 1, 0],
} as const
export type Code = keyof typeof definitions
export const codes = Object.keys(definitions) as Code[]
export const levels = ['Tích cực', 'Lưu ý', 'Theo dõi', 'Cao']
export type Rule = { enabled: boolean; level: number; value: number; extra?: number; include?: boolean }
export type Rules = Record<Code, Rule>
export type Config = { common: Rules; classes: Record<string, Partial<Rules>> }
export const defaults = Object.fromEntries(codes.map(code => [code, {
  enabled: true, value: definitions[code][2], level: definitions[code][3],
  ...(['CC01','BT01'].includes(code) ? { include: false } : {}),
  ...({ BT02: { extra: 4 }, DS02: { extra: 1 }, KT01: { extra: 30 }, TB01: { extra: 2 } } as Partial<Rules>)[code],
}])) as Rules
export function effective(config: Config, id: string): Rules {
  return { ...config.common, ...(Object.hasOwn(config.classes, id) ? config.classes[id] : {}) }
}
const positive = (n: number) => Number.isSafeInteger(n) && n > 0
export function validRule(code: Code, r: Rule) {
  if (!r || typeof r !== 'object' || !Object.hasOwn(defaults, code)) return false
  const shape = defaults[code]
  if (Object.keys(r).sort().join() !== Object.keys(shape).sort().join() || typeof r.enabled !== 'boolean'
      || !Number.isFinite(r.value) || typeof shape.include !== typeof r.include) return false
  if (code === 'TB01' ? r.level !== 0 : ![1,2,3].includes(r.level)) return false
  if (shape.extra !== undefined && !(code === 'DS02' ? Number.isFinite(r.extra) && r.extra! > 0 && r.extra! <= 10 : positive(r.extra!))) return false
  switch (code) {
    case 'HP01': return r.value === 0 && r.level === shape.level
    case 'BT02': return r.value >= 0 && r.value <= 100
    case 'DS01': return r.value >= 0 && r.value <= 10
    case 'TB01': return r.value > 0 && r.value <= 10
    default: return positive(r.value) && (code !== 'DS02' || r.value >= 3)
  }
}
export type Evidence = { id: string; date: string; label: string }
export type Signal = { code: Code; level: number; summary: string; evidence: Evidence[] }
type Mark = Evidence & { status: 'present'|'absent'|'excused'|'missing'; time?: string; late?: boolean }
type Check = Evidence & { homework?: 'full'|'partial'|'none'; formula?: 'known'|'weak'|'unknown' }
type Score = Evidence & { value: number; scale: number; weight: number; group: string; time?: string }
export type Sources = {
  today: string
  attendance?: Mark[]
  checks?: Check[]
  // Official, confirmed NK assessments only, with replacement attempts resolved upstream.
  scores?: Score[]
  pending?: Evidence[]
  mistakes?: (Evidence & { topic: string; question: string })[]
  overdue?: Evidence[]
}
function ordered<T extends Evidence & { time?: string }>(rows: T[] | undefined, today: string) {
  return [...new Map((rows || []).filter(r => r.id && isBusinessDay360(r.date) && r.date <= today)
    .map(r => [r.id, r])).values()].sort((a,b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''))
}
function consecutive<T>(items: T[], match: (item:T) => boolean) {
  const end = items.findIndex(item => !match(item))
  return end === -1 ? items : items.slice(0, end)
}
function ambiguous(a: Evidence & {time?: string}, b?: Evidence & {time?: string}) {
  return b && a.date === b.date && (!a.time || !b.time || a.time === b.time)
}
const number = (n:number) => n.toLocaleString('vi-VN', {maximumFractionDigits: 1})
const normalized = (s: Score) => s.value / s.scale * 10
const mean = (a: Score[]) => weightedAverage(a.map(s => ({ value: normalized(s), weight: s.weight }))) ?? NaN
export function evaluate(r: Rules, data: Sources, finance: boolean): Signal[] {
  const { today } = data
  if (!isBusinessDay360(today)) return []
  const out: Signal[] = []
  function emit(code: Code, summary: string, rows: Evidence[]) {
    if (r[code].enabled && rows.length) out.push({code, level:r[code].level, summary,
      evidence: rows.map(({id,date,label})=>({id,date,label}))})
  }
  const month = today.slice(0,7)
  const current = (e: Evidence) => e.date.startsWith(month)
  const marks = ordered(data.attendance,today)
  const streak = consecutive(marks, m => m.status==='absent' || (!!r.CC01.include && m.status==='excused'))
  if (streak.length >= r.CC01.value && !streak.some((m,i)=>ambiguous(m,marks[i+1]) && i===streak.length-1))
    emit('CC01','Nghỉ '+streak.length+' buổi liên tiếp',streak)
  const late = marks.filter(m=>current(m) && m.status==='present' && m.late===true)
  if (late.length>=r.CC02.value) emit('CC02','Đi trễ '+late.length+' buổi',late)
  const checks = ordered(data.checks,today)
  const hw = checks.filter(c=>c.homework)
  const missed = consecutive(hw,c=>c.homework==='none'||(!!r.BT01.include && c.homework==='partial'))
  if (missed.length>=r.BT01.value) emit('BT01','Chưa hoàn thành '+missed.length+' lần liên tiếp',missed)
  const tested = hw.filter(current)
  const full = tested.filter(c=>c.homework==='full').length
  if (tested.length>=r.BT02.extra! && full*100 < tested.length*r.BT02.value)
    emit('BT02','Làm đủ '+full+'/'+tested.length+' lần',tested)
  const weak = consecutive(checks.filter(c=>c.formula),c=>c.formula==='unknown')
  if (weak.length>=r.CT01.value) emit('CT01','Chưa thuộc '+weak.length+' lần liên tiếp',weak)

  const grades = ordered(data.scores,today).filter(s=>Number.isFinite(s.scale) && s.scale>0 && s.value>=0 && s.value<=s.scale
    && Number.isFinite(s.value) && s.weight>0 && Number.isFinite(s.weight))
  const ten = grades.filter(s=>s.scale===10)
  if (ten.length && !ambiguous(ten[0],ten[1]) && ten[0].value<r.DS01.value)
    emit('DS01','Bài gần nhất '+number(ten[0].value)+'/10',[ten[0]])
  const trends: Score[][] = []
  const progress: string[] = []
  const proof: Score[] = []
  const previousMonth = (n:number) => new Date(Date.UTC(Number(today.slice(0,4)), Number(today.slice(5,7))-1-n, 1)).toISOString().slice(0,7)
  for (const group of new Set(grades.map(g=>g.group).filter(Boolean))) {
    const comparable = grades.filter(g=>g.group===group)
    const recent = comparable.slice(0,r.DS02.value)
    if (recent.length===r.DS02.value && recent.every((s,i)=>!ambiguous(s,comparable[i+1]) &&
      (!i || normalized(s)>normalized(recent[i-1]))) &&
      normalized(recent[recent.length-1])-normalized(recent[0])>=r.DS02.extra!) trends.push(recent)
    const last = comparable.filter(s=>s.date.startsWith(previousMonth(1)))
    const before = comparable.filter(s=>s.date.startsWith(previousMonth(2)))
    if (Math.min(last.length,before.length)>=r.TB01.extra! && mean(last)-mean(before)>=r.TB01.value) {
      progress.push(group+' · '+previousMonth(2)+' → '+previousMonth(1)+' · +'+number(mean(last)-mean(before)))
      proof.push(...last,...before)
    }
  }
  if (trends.length) emit('DS02',trends.map(t=>t[0].group+' · '+[...t].reverse().map(g=>number(normalized(g))).join(' → ')).join(', '),trends.flat())
  if (proof.length) emit('TB01',progress.join(', '),proof)
  const pending = ordered(data.pending,today).filter(e=>e.date<today)
  if (pending.length>=r.LT01.value) emit('LT01',pending.length+' đề quá hạn chưa nộp',pending)
  const wrong = ordered(data.mistakes,today).filter(e=>e.topic && e.question &&
    Date.parse(today)-Date.parse(e.date)<r.KT01.extra!*86400000)
  const topics = new Map<string,Map<string,Evidence>>()
  for (const item of wrong) {
    const questions = topics.get(item.topic) || new Map<string,Evidence>()
    if (!questions.has(item.question)) questions.set(item.question,item)
    topics.set(item.topic,questions)
  }
  const repeated = [...topics].filter(([,q])=>q.size>=r.KT01.value)
  if (repeated.length) emit('KT01',repeated.map(([t,q])=>t+' · '+q.size+' câu sai').join(', '),repeated.flatMap(([,q])=>[...q.values()]))
  if (finance) {
    const debt = ordered(data.overdue,today)
    if (debt.length) emit('HP01',debt.length+' kỳ học phí quá hạn',debt)
  }
  return out.sort((a,b)=>b.level-a.level)
}
export default { definitions, codes, levels, defaults, validRule, evaluate, effective }
