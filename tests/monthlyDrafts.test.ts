import assert from 'node:assert/strict'
import publication from '../functions/src/shared/monthlyPublication'
import monthly,{type MonthlyInput} from '../functions/src/shared/monthlyDrafts'
import {sample,studentId,classId} from './fixtures/monthlyData'
const month='2026-12'
const get=(data:MonthlyInput,today='2027-01-01')=>monthly.drafts(month,today,data).find(d=>d.studentId===studentId)!
const metric=(data:MonthlyInput,key:string)=>get(data).metrics.find(m=>m.key===key)!
const data=sample()
assert.equal(monthly.bounds('2027-01','2027-01-02').previous.start,'2026-12-01')
assert.equal(monthly.bounds('2024-02','2024-03-01').current.end,'2024-02-29')
assert.throws(()=>monthly.bounds('2027-01','2026-12-31'))
assert.equal(get(data).status,'Nháp')
assert.equal(metric(data,'score').change,'Tăng +1,3 điểm')
assert.equal(metric(data,'score').highlight,true)
assert.equal(metric(data,'homework').before,'8/10')
assert.equal(metric(data,'homework').current,'10/11')
assert.equal(metric(data,'homework').change,'Tăng +10,9 điểm %')
assert.equal(metric(data,'attendance').change,'Tăng +8,3 điểm %')
assert.equal(metric(data,'formula').change,'Tăng +23,3 điểm %')
assert.equal(metric(data,'practice').change,'Tăng +16,7 điểm %')
assert.equal(metric(data,'late').change,'Giảm −1 buổi')
assert.equal(metric(data,'praise').change,'Tăng +2 lần')
assert.match(get(data).comment,/tăng từ 6,5 lên 7,8/)
const provisional=get(data,'2026-12-04')
assert.equal(provisional.provisional,'2026-12-04')
assert.equal(provisional.metrics[0].current,'4/4')
assert.ok(!provisional.comment.includes('tăng'))
const rows=monthly.drafts(month,'2027-01-01',data)
assert.equal(rows.filter(d=>d.studentId==='HS002').length,2)
assert.equal(rows.find(d=>d.studentId==='HS003')?.status,'Cần xác minh')
assert.equal(rows.find(d=>d.studentId==='HS002')?.comment,'')
assert.equal(rows.find(d=>d.studentId==='HS002')?.status,'Chưa đủ dữ liệu')
const current={...data,enrollments:[{studentId,classId,status:'active',startDate:'2026-12-01'}],assignments:undefined}
assert.equal(metric(current,'score').change,'Chưa đủ dữ liệu để so sánh')
assert.ok(get(current).missing.includes('Hoàn thành đề luyện'))
assert.ok(!get(current).comment.includes('giảm'))
const changing={...data,exams:data.exams!.map(e=>({...e,comparisonGroup:e.date.slice(0,7)}))}
assert.equal(metric(changing,'score').change,'Chưa đủ dữ liệu để so sánh')
const test=data.exams![3]
const excluded={...data,exams:[...data.exams!,{...test,id:'draft',status:'draft',score:1},{...test,id:'absent',result:'absent',score:1},
  {...test,id:'practice',source:'practice' as const,score:1},{...test,id:'jan',date:'2027-01-01',score:1}]}
assert.equal(metric(excluded,'score').current,'7,8 · 2 bài')
const repeated={...data,enrollments:[{studentId,classId,status:'closed',startDate:'2026-12-01',endDate:'2026-12-04'},
  {studentId,classId,status:'closed',startDate:'2026-12-02',endDate:'2026-12-04'},
  {studentId,classId,status:'active',startDate:'2026-12-08'}]}
assert.equal(get(repeated).periods.length,2)
assert.equal(metric(repeated,'attendance').current,'8/9')
assert.equal(get(repeated).status,'Cần xem')
const approved=publication.familySheet(get(data),{comment:'Câu một.\nCâu hai.',topics:['Xác suất'],nextMonthPlan:'Ôn lại.'},'Thầy',2,1,123)
const text=publication.zalo(approved)
assert.ok(text.includes('Câu một.\nCâu hai.'))
assert.match(text,/10\/11/)
assert.match(text,/7,8 · 2 bài \(Tăng \+1,3 điểm\)/)
assert.ok(!/proof|warnings|history|private|account|evidence|workflow|HP01/.test(JSON.stringify(approved)))
assert.equal(approved.sent,undefined)
assert.equal(approved.previous,1)
console.log('Monthly drafts: month boundaries, comparison, scope, transfers, missing sources and deduplication passed')
