import type { Case, Settings, Sources } from '../../src/attentionData'
import { rules } from '../../src/attentionData'
import type { Student } from '../../src/types'

export const today = '2026-12-16'
export const settings: Settings = {version:1,scope:null,finance:true,updatedAt:0,config:{common:rules.defaults,classes:{}}}
export const event = (id:string,date='2026-12-15',label='Buổi học')=>({id,date,label})
export const absences: Sources['attendance'] = [
  { ...event('a','2026-11-30','Vắng · 18:00'), status:'absent' },
  { ...event('b','2026-12-02','Vắng · 18:00'), status:'absent' },
]
export function grade(id:string,date:string,value:number) {
  return {...event(id,date,'Kiểm tra · '+value+'/10'),value,scale:10,weight:1,group:'Định kỳ'}
}
export const declining = [grade('g1','2026-12-03',8),grade('g2','2026-12-08',7),grade('g3','2026-12-12',6)]
export const rising = [grade('t1','2026-10-02',6),grade('t2','2026-10-22',7),grade('n1','2026-11-02',7),grade('n2','2026-11-22',8)]
export const homework = [
  {...event('c','2026-12-09','Không làm'),homework:'none' as const},
  {...event('d','2026-12-12','Không làm'),homework:'none' as const},
]
export function fakeStudent(id:string,name:string,classId='12A'):Student {
  return { id,name,classId,status:'active',startDate:'2026-08-01',endDate:'',branch:'',teacher:'',school:'',grade:'12',
    dob:'',studentPhone:'',parentName:'',parentPhone:'',address:'',supportNeeded:'',goal:'',academicLevel:'' }
}
export const cases:Case[] = [
  {student:fakeStudent('HS001','Nguyễn Văn An'), data:{today,attendance:absences,checks:homework}},
  {student:fakeStudent('HS002','Trần Thị Minh Anh'), data:{today,scores:[grade('n','2026-12-14',4.5)]}},
  {student:fakeStudent('HS003','Lê Ngọc Châu','12B'), data:{today,scores:declining}},
  {student:fakeStudent('HS004','Võ Hoàng Nam','12B'), data:{today,pending:[event('p1','2026-12-08','Đề 1'),event('p2','2026-12-11','Đề 2')]}},
  {student:fakeStudent('HS005','Đỗ Minh Khang'), data:{today,attendance:absences}},
  {student:fakeStudent('HS006','Phạm Hà My'), data:{today,overdue:[event('f','2026-12-10','Kỳ tháng 12')]}},
  {student:fakeStudent('HS007','Trịnh Hải Đăng'), data:{today,scores:rising}},
]
