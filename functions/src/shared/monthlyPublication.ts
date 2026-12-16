import type {Draft,Metric} from './monthlyDrafts'

export type Message={comment:string;topics:string[];nextMonthPlan:string}
export type Sheet=Message & Pick<Draft,'name'|'studentId'|'month'|'classId'|'periods'> & {
  metrics:Omit<Metric,'proof'>[]; number:number; previous:number; approvedAt:number; author:string
  sent?:{channel:string;date:string;by:string;at:number}
}
export type Permissions={edit:boolean;approve:boolean;publish:boolean;batch:boolean}
export type Workflow=Permissions & {
  revision:number; fingerprint:string; number:number; message:Message; changed:boolean
  original?:Draft; sent?:Sheet['sent']; approved:boolean
}
export type Ref={month:string;classId:string;studentId:string;revision:number;fingerprint:string}
export type ReportRequest=
  | {action:'save'|'approve'|'send';ref:Ref;requestId:string;message?:Message;channel?:string;date?:string}
  | {action:'export'|'batch';refs:Ref[]}
  | {action:'history';studentId:string;classId:string;month:string}
export type ReportResponse={sheets:Sheet[]}
export type ReportSummary={month:string;classId:string;studentId:string;date:string;number:number;sent:boolean}

export const channels=['Zalo','Email','Bản in','Khác']
export function reference(row:Draft):Ref {
  const {month,classId,studentId,workflow}=row
  if (!workflow)throw Error('Chưa tải trạng thái phiếu.')
  return {month,classId,studentId,revision:workflow.revision,fingerprint:workflow.fingerprint}
}
export const suggested=(row:Draft):Message=>({comment:row.comment,topics:[],nextMonthPlan:''})
export function familySheet(row:Draft,message:Message,author:string,number:number,previous:number,approvedAt:number):Sheet {
  const {studentId,classId,month,name,periods}=row
  return {studentId,classId,month,name,periods,number,previous,author,approvedAt,
    comment:message.comment,topics:message.topics,nextMonthPlan:message.nextMonthPlan,
    metrics:row.metrics.map(({key,label,current,before,change,highlight})=>({key,label,current,before,change,highlight}))}
}
export const monthLabel=(m:string)=>m.split('-').reverse().join('/')
export function zalo(sheet:Sheet) {
  return ['LỚP TOÁN NK · Tháng '+monthLabel(sheet.month),sheet.name+' · Lớp '+sheet.classId,
    ...sheet.metrics.filter(m=>['attendance','homework','score'].includes(m.key)&&m.current!=='—')
      .map(m=>m.label+' · '+m.current+(m.change.startsWith('Chưa')?'':' ('+m.change+')')),
    sheet.comment,sheet.topics.length?'Kiến thức cần củng cố · '+sheet.topics.join(', '):'',sheet.nextMonthPlan]
      .filter(Boolean).join('\n')
}
export default {reference,suggested,channels,monthLabel,zalo,familySheet}
