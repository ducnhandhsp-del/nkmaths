import assert from 'node:assert/strict'
import { rules, type Code, type Sources, prepare, list, changes } from '../src/attentionData'
import { cases, today, settings, event, absences, grade, declining, rising, homework } from './fixtures/studentAttention'

const {defaults, evaluate,validRule,effective} = rules
const has = (code:Code, source:Partial<Sources>, patch:Partial<typeof defaults[Code]>={}) =>
  evaluate({...defaults,[code]:{...defaults[code],...patch}},{today,...source},true).some(s=>s.code===code)

for (const code of rules.codes) {
  assert.ok(validRule(code,defaults[code]))
  assert.ok(!validRule(code,{...defaults[code],value:-1}))
  assert.ok(!has(code,{}))
}
assert.equal(validRule('DS02',{...defaults.DS02,value:2}),false)
assert.equal(validRule('BT02',{...defaults.BT02,extra:0}),false)
assert.equal(validRule('CC01',{...defaults.CC01,value:2.5}),false)
assert.equal(validRule('DS01',{...defaults.DS01,value:11}),false)
assert.equal(validRule('TB01',{...defaults.TB01,value:0}),false)
assert.equal(validRule('CC01',{...defaults.CC01,level:0}),false)

assert.ok(has('CC01',{attendance:absences}))
assert.ok(!has('CC01',{attendance:absences},{enabled:false}))
assert.ok(!has('CC01',{attendance:absences},{value:3}))
for (const status of ['missing','excused','present'] as const) {
  const attendance = [...absences,{...event('x','2026-12-01'),status}]
  assert.ok(!has('CC01',{attendance}))
  assert.equal(has('CC01',{attendance},{include:true}),status==='excused')
}
const late = [1,2,3].map(n=>({...event('l'+n,'2026-12-0'+n),status:'present' as const,late:true}))
assert.ok(!has('CC02',{attendance:late.slice(1)}))
assert.ok(has('CC02',{attendance:late}))
assert.ok(!has('CC02',{attendance:late,today:'2027-01-01'}))
assert.ok(has('BT01',{checks:[...homework,event('gap','2026-12-11')]}))
const partial = [...homework,{...event('m'),homework:'partial' as const}]
assert.ok(!has('BT01',{checks:partial}))
assert.ok(has('BT01',{checks:partial},{include:true}))
const full = [1,2].map(n=>({...event(String(n)),homework:'full' as const}))
assert.ok(!has('BT02',{checks:partial}))
assert.ok(has('BT02',{checks:[...homework,...full]}))
assert.ok(!has('BT02',{checks:[...homework,...full]},{value:50}))
const formulas = homework.map(row=>({...row,formula:'unknown' as const}))
assert.ok(has('CT01',{checks:formulas}))
assert.ok(!has('CT01',{checks:[...formulas,{...event('f'),formula:'weak'}]}))
for (const score of [0,4.9,5,5.1]) assert.equal(has('DS01',{scores:[grade('g',today,score)]}),score<5)
assert.ok(!has('DS01',{scores:[{...grade('z',today,4),scale:20}]}))
assert.ok(has('DS02',{scores:declining}))
const small = declining.map((g,i)=>({...g,value:[8,7.8,7.5][i]}))
assert.ok(!has('DS02',{scores:small}))
assert.ok(has('DS02',{scores:small},{extra:0.5}))
assert.ok(!has('DS02',{scores:declining.map(g=>({...g,date:today}))}))
assert.ok(!has('DS02',{scores:declining.map((g,i)=>i===2?{...g,value:7}:g)}))
assert.ok(has('LT01',{pending:[event('p'),event('q')]}))
assert.ok(!has('LT01',{pending:[event('p'),event('p'),event('q',today)]}))
const mistakes = [1,2,3].map(i=>({...event('e'+i),question:'Q'+i,topic:'T'}))
assert.ok(has('KT01',{mistakes}))
assert.ok(!has('KT01',{mistakes:mistakes.map(m=>({...m,question:'Q1'}))}))
assert.ok(!has('KT01',{mistakes:mistakes.map(m=>({...m,date:'2026-11-16'}))}))
assert.ok(has('TB01',{scores:rising}))
assert.ok(!has('TB01',{scores:rising.slice(1)}))
assert.ok(!has('TB01',{scores:rising},{value:1.1}))
assert.ok(!evaluate(defaults,{today,overdue:[event('private')]},false).length)
for (const count of [1,2,3,4]) {
  const events = Array.from({length:count},(_,i)=>event('x'+i,'2026-12-0'+(i+1)))
  assert.equal(has('CC01',{attendance:events.map(e=>({...e,status:'absent'}))}),count>=2)
  assert.equal(has('CC02',{attendance:events.map(e=>({...e,status:'present',late:true}))}),count>=3)
  assert.equal(has('BT01',{checks:events.map(e=>({...e,homework:'none'}))}),count>=2)
  assert.equal(has('CT01',{checks:events.map(e=>({...e,formula:'unknown'}))}),count>=2)
  assert.equal(has('DS02',{scores:events.map((e,i)=>grade(e.id,e.date,9-i))}),count>=3)
  assert.equal(has('LT01',{pending:events}),count>=2)
  assert.equal(has('KT01',{mistakes:events.map(e=>({...e,question:e.id,topic:'T'}))}),count>=3)
  assert.ok(has('HP01',{overdue:events}))
}
assert.ok(!has('BT02',{checks:[...homework,...full]},{value:49}))
assert.ok(has('TB01',{scores:rising},{value:0.9}))
const before = list(cases,settings.config,true)
assert.equal(before.attention.length,6)
assert.equal(before.positive.length,1)
assert.equal(before.attention[0].reasons.length,2)
assert.equal(list(cases,settings.config,false).attention.length,5)
const config = {...settings.config,classes:{'12A':{CC01:{...defaults.CC01,value:3}}}}
assert.equal(effective(config,'12B').CC01.value,2)
assert.equal(effective(config,'12A').DS01.value,5)
const after = list(cases,config,true)
assert.deepEqual(changes(before.attention,after.attention),{joined:0,retained:5,left:1})
assert.equal(after.attention.find(r=>r.student.id==='HS001')?.reasons[0].code,'BT01')

const student = cases[0].student
const logs = absences.map(a=>({id:a.id,rawDate:a.date,classId:'12A',content:'Toán',caDay:'18:00',
  profileLessonStatus:'recorded',profileAttendanceState:'complete',
  attendanceList:[{maHS:student.id,profileStatus:'absent',profileType:'regular'}]}))
const data = {students:[student],logs:[...logs,{...logs[0],id:'off',rawDate:'2026-12-01',content:'Lớp nghỉ'}],
  enrollments:[{studentId:student.id,classId:'12A',startDate:'2026-08-01',endDate:'',status:'active'}],
  agreements:[],periods:[],payments:[],expenses:[]} as unknown as Parameters<typeof prepare>[0]
const actual = prepare(data,settings,today)
assert.equal(list(actual.cases,settings.config,true).attention[0].reasons[0].code,'CC01')
assert.equal(prepare(data,{...settings,scope:['12B']},today).cases.length,0)
data.logs[2].content='Toán'
data.logs[2].attendanceList=[]
assert.equal(list(prepare(data,settings,today).cases,settings.config,true).attention.length,0)
const debtData = {...data,students:[{...student,startDate:'2026-08-01'}],
  agreements:[{id:'A',studentId:student.id,classId:'12A',amount:500000,effectiveFrom:'2026-08-01',status:'active',anchorDay:1,version:1}],
  periods:[{id:'P',studentId:student.id,agreementId:'A',periodStart:'2026-11-01',periodEndExclusive:'2026-12-01',
    amountDue:500000,originalAmountDue:500000,status:'unpaid',version:1}]} as unknown as typeof data
assert.equal(prepare(debtData,settings,today).cases[0].data.overdue?.[0]?.date,'2026-12-01')
assert.equal(prepare(debtData,{...settings,finance:false},today).cases[0].data.overdue,undefined)
debtData.payments=[{id:'pay',studentId:student.id,tuitionPeriodId:'P',amount:500000,date:'2026-12-02',status:'confirmed',version:1}] as typeof data.payments
assert.deepEqual(prepare(debtData,settings,today).cases[0].data.overdue,[])
console.log('Attention: 11 rules, source gaps, permissions, grouping and preview passed')
