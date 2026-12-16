import {calculateStudent360,isBusinessDay360,type Inputs360,type Exam360} from './student360'
import {defaults,effective,type Config} from './attention'
import type {PeriodRunState} from './monthlyAutomation'

type Period={start:string;end:string}
type Enrollment={studentId:string;classId:string;startDate:string;endDate?:string;status:string}
type Exam=Exam360 & {comparisonGroup?:string}
export type MonthlyInput=Omit<Inputs360,'enrollments'|'exams'> & {
  enrollments:Enrollment[]; exams?:Exam[]
  names:Map<string,string>; config?:Config
}
export type Metric={key:string;label:string;before:string;current:string;change:string;proof:string[];highlight:boolean}
export type Draft={
  key:string; studentId:string; name:string; classId:string; month:string; periods:Period[]
  status:'Nháp'|'Cần xem'|'Chưa đủ dữ liệu'|'Cần xác minh'|'Đã duyệt'|'Đã gửi'
  workflow?:import('./monthlyPublication').Workflow
  warnings:string[]; missing:string[]; metrics:Metric[]; comment:string; provisional:string
}
export type MonthlyResult={month:string;previous:string;generated:number;version:number;rows:Draft[];runState?:PeriodRunState}
export function bounds(month:string,today:string) {
  if (!isBusinessDay360(today)||!isBusinessDay360(month+'-01')||month>today.slice(0,7)||month<'1901-01')
    throw Error('Kỳ báo cáo không hợp lệ')
  const first=new Date(month+'-01T00:00:00Z')
  const iso=(offset:number,day:number)=>new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+offset,day)).toISOString().slice(0,10)
  return {current:{start:month+'-01',end:month===today.slice(0,7)?today:iso(1,0)},
    previous:{start:iso(-1,1),end:iso(0,0)},provisional:month===today.slice(0,7)?today:''}
}
const valid=(e:Enrollment)=>isBusinessDay360(e.startDate) && (!e.endDate||isBusinessDay360(e.endDate)&&e.endDate>=e.startDate)
  && (e.status==='active'||e.status==='closed'&&!!e.endDate)
const intersects=(e:Enrollment,p:Period)=>e.startDate<=p.end&&(!e.endDate||e.endDate>=p.start)
function periods(rows:Enrollment[],p:Period) {
  const merged:Period[]=[]
  for(const e of rows.filter(r=>valid(r)&&intersects(r,p)).sort((a,b)=>a.startDate.localeCompare(b.startDate))) {
    const start=e.startDate>p.start?e.startDate:p.start
    const end=e.endDate&&e.endDate<p.end?e.endDate:p.end
    const prev=merged.at(-1)
    if(!prev||Date.parse(start)-Date.parse(prev.end)>86400000) merged.push({start,end})
    else if (end>prev.end) prev.end=end
  }
  return merged
}
const full=(parts:Period[],period:Period)=>parts.length===1&&parts[0].start===period.start&&parts[0].end===period.end
const fmt=(n:number)=>n.toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1})
const date=(s:string)=>s.split('-').reverse().join('/')
const unavailable='Chưa đủ dữ liệu để so sánh'
function delta(value:number,unit:string,integer=false) {
  if(Math.abs(value)<0.05-1e-9)return 'Ổn định ở mức hiển thị'
  const sign=value>0?'Tăng +':'Giảm −'
  return sign+(integer?Math.abs(value):fmt(Math.abs(value)))+' '+unit
}
function calculate(input:MonthlyInput,studentId:string,classId:string,p:Period,parts:Period[]) {
  const enrollments=parts.map(({start,end})=>({studentId,classId,startDate:start,endDate:end,status:'closed'}))
  const data=calculateStudent360({studentId,classId,from:p.start,through:p.end},{...input,enrollments})
  const dates=new Map(data.attendance.records.map(a=>[a.id,a.date]))
  const nk=data.scores.records.filter(s=>s.source==='nk') as Exam[]
  const groups=[...new Set(nk.map(s=>s.comparisonGroup))]
  const group=groups.length===1?groups[0]:undefined
  const average=groups.length>1?null:data.scores.nkAverage
  const attendance=data.attendance.records.map(a=>date(a.date)+' · '+({present:'Có mặt',absent:'Vắng',excused:'Có phép'}[a.status]||'')+' · '+a.id)
  const checks=(rows:{lessonId:string}[])=>rows.map(r=>date(dates.get(r.lessonId)!)+' · '+r.lessonId)
  const grades=nk.map(s=>date(s.date)+' · '+s.name+' · '+s.score+'/'+s.maxScore+' · Trọng số '+s.weight)
  return {data,group,average,attendance,grades,checks}
}
export function drafts(month:string,today:string,input:MonthlyInput):Draft[] {
  const {current,previous,provisional}=bounds(month,today)
  const keys=new Map<string,Enrollment>()
  for(const e of input.enrollments) if(!valid(e)||intersects(e,current))
    keys.set(JSON.stringify([month,e.classId,e.studentId]),e)
  const rows:Draft[]=[]
  for(const [key,{studentId,classId}] of keys) {
    const same=input.enrollments.filter(e=>e.studentId===studentId)
    const roster=same.filter(e=>e.classId===classId)
    const parts=periods(roster,current), prior=periods(roster,previous)
    const row:Draft={key,studentId,classId,name:input.names.get(studentId)||studentId,month,periods:parts,
      status:'Nháp',warnings:[],missing:[],metrics:[],comment:'',provisional}
    rows.push(row)
    if(!parts.length || !input.names.has(studentId) || roster.some(e=>!valid(e))) {
      row.status='Cần xác minh'
      row.warnings.push('Kiểm tra hồ sơ và khoảng đăng ký trước khi lập phiếu.')
      continue
    }
    if(same.some(e=>e.classId!==classId&&valid(e)&&intersects(e,current)))row.warnings.push('Có nhiều lớp trong tháng. Kiểm tra riêng từng phiếu.')
    if(!full(parts,current))row.warnings.push('Học không trọn kỳ. Kiểm tra khoảng học trước khi so sánh.')
    if(prior.length&&!full(prior,previous))row.warnings.push('Tháng trước học không trọn kỳ.')
    const now=calculate(input,studentId,classId,current,parts)
    const old=calculate(input,studentId,classId,previous,prior)
    const a=now.data,b=old.data
    const metrics=row.metrics
    const proof=(before:string[],after:string[])=>[...after,...before]
    const ratio=(key:'attendance'|'homework'|'formula'|'practice',label:string,evidence:string[])=>{
      const x=a[key],y=b[key]
      if (!x.denominator&&!y.denominator){row.missing.push(label);return}
      const render=(m:typeof x)=>m.denominator?m.numerator+'/'+m.denominator:'—'
      const compare=x.fraction!=null&&y.fraction!=null&&x.state==='ready'&&y.state==='ready'
      metrics.push({key,label,before:render(y),current:render(x),change:compare?delta((x.fraction!-y.fraction!)*100,'điểm %'):unavailable,
        proof:evidence,highlight:false})
    }
    const count=(key:'late'|'praise',label:string,unit:string,evidence:string[])=>{
      const x=a[key],y=b[key]
      const n=x.count,m=prior.length?y.count:null
      if(n===null&&m===null){row.missing.push(label);return}
      const render=(v:number|null)=>v===null?'—':v+' '+unit
      metrics.push({key,label,before:render(m),current:render(n),change:n!=null&&m!=null&&x.state!=='partial'&&y.state!=='partial'
        ?delta(n-m,unit,true):unavailable,proof:evidence,highlight:false})
    }
    ratio('attendance','Chuyên cần',proof(old.attendance,now.attendance))
    count('late','Đi trễ','buổi',proof(b.late.ids,a.late.ids))
    ratio('homework','Hoàn thành BTVN',proof(old.checks(b.homework.records),now.checks(a.homework.records)))
    ratio('formula','Thuộc công thức',proof(old.checks(b.formula.records),now.checks(a.formula.records)))
    ratio('practice','Hoàn thành đề luyện',proof(b.practice.ids,a.practice.ids))

    const rule=input.config?effective(input.config,classId).TB01:defaults.TB01
    const sample=Math.min(a.scores.nkIds.length,b.scores.nkIds.length)
    const comparable=now.group && now.group===old.group && now.average!=null && old.average!=null &&
      a.scores.state==='ready' && b.scores.state==='ready'
    const diff=comparable?now.average!-old.average!:null
    const score=(m:typeof now)=>m.average===null?'—':fmt(m.average)+' · '+m.grades.length+' bài'
    if(now.average!=null||old.average!=null)metrics.push({key:'score',label:'TB kiểm tra NK',before:score(old),current:score(now),
      change:diff===null?unavailable:delta(diff,'điểm'),proof:proof(old.grades,now.grades),
      highlight:!provisional && diff!==null && rule.enabled && sample>=rule.extra! && diff>=rule.value})
    else row.missing.push('TB kiểm tra NK')
    if(a.scores.nkIds.length && !now.group)row.warnings.push('Chưa xác minh nhóm bài kiểm tra tương đương.')
    if(diff!==null && sample<2)row.warnings.push('Có tháng dưới hai bài kiểm tra. Chưa kết luận xu hướng.')
    const praiseDates=new Map((Array.isArray(input.praise)?input.praise:[])
      .filter(p=>p.studentId===studentId&&p.classId===classId).map(p=>[p.id,p.date]))
    count('praise','Tuyên dương','lần',proof(b.praise.ids,a.praise.ids).map(id=>'Tuyên dương · '+date(praiseDates.get(id)!)))
    if(a.issues.length || (prior.length&&b.issues.length))row.warnings.push('Một số bản ghi cần đối chiếu nguồn.')
    if(Object.values(input).includes('error')||Object.values(input).includes('loading'))row.warnings.push('Nguồn chưa tải xong. Cần tải lại.')
    if(!a.attendance.denominator && now.average===null && !a.practice.denominator && !a.praise.count){
      row.status='Chưa đủ dữ liệu'
      row.metrics=[]
      continue
    }
    if(row.warnings.length)row.status='Cần xem'
    const comments:string[]=[]
    if(now.average!==null){
      if(diff!==null && Math.abs(diff)>=0.05 && sample>=2 && !provisional && full(parts,current) && full(prior,previous))
        comments.push(diff>0?'Điểm trung bình kiểm tra NK của em tăng từ '+fmt(old.average!)+' lên '+fmt(now.average)+'.':
          'Điểm trung bình kiểm tra NK của em là '+fmt(now.average)+', giảm '+fmt(-diff)+' điểm so với tháng trước.')
      else comments.push('Em đạt trung bình '+fmt(now.average)+'/10 qua '+now.grades.length+' bài kiểm tra NK.')
    } else if(a.attendance.denominator) comments.push('Em có mặt '+a.attendance.numerator+'/'+a.attendance.denominator+' buổi đã ghi nhận.')
    if(a.homework.denominator)comments.push('Em hoàn thành đầy đủ '+a.homework.numerator+'/'+a.homework.denominator+' lần kiểm tra bài tập về nhà.')
    if(a.praise.count)comments.push('Em được tuyên dương '+a.praise.count+' lần trong tháng.')
    if(a.late.count)comments.push('Em đi trễ '+a.late.count+' buổi. Thầy mong em chú ý đến lớp đúng giờ.')
    if(!comments.length&&a.practice.denominator)comments.push('Em đã hoàn thành '+a.practice.numerator+'/'+a.practice.denominator+' đề luyện.')
    row.comment=comments.join(' ')
  }
  return rows.sort((a,b)=>a.name.localeCompare(b.name,'vi')||a.classId.localeCompare(b.classId)||a.studentId.localeCompare(b.studentId))
}
export default {bounds,drafts}
