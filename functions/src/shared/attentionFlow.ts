import type { Signal, Code, Rules } from './attention'
import { isBusinessDay360 } from './student360'

export const actions = {
  student:'Đã nhắc học sinh', parent:'Đã trao đổi phụ huynh',
  follow:'Tiếp tục theo dõi', improved:'Đã cải thiện',
}
export type Action = keyof typeof actions
export type Update = {
  id:string; action:Action; date:string; author:string; by:string; due:string; assigned:string; person:string
}
export type Episode = {
  id:string; signal:Signal; opened:string; closed:string; why:string; updates:Update[]
}
export type RecordSet = {studentId:string; classId:string; name:string; episodes:Episode[]}
export type Person = {uid:string; name:string; classes:string[] | null}
export type Board = {
  uid:string; owner:boolean; writable:string[] | null; people:Person[]; rows:RecordSet[]
  weeks:string[]; version:number; closedAt:number; adjusted:string[]
}
export type Command = {
  requestId:string; classId:string; studentId:string; ids:string[]; action:Action; note:string; due:string; assigned:string
}
export function shift(day:string, delta:number) {
  if (!isBusinessDay360(day)) throw Error('Ngày không hợp lệ')
  return new Date(Date.parse(day)+delta*86400000).toISOString().slice(0,10)
}
export const monday = (day:string) => shift(day,-((new Date(day).getUTCDay()+6)%7))
export const last = (e:Episode) => e.updates.at(-1)
export const pending = (e:Episode) => last(e)?.action==='follow' ? last(e)!.due : ''
export const due = (e:Episode, day:string) => !!pending(e) && pending(e)<=day
export const stage = (e:Episode) => {
  const u=last(e)
  return !u ? 'Chưa xử lý' : u.action==='follow' ? 'Đang theo dõi' : u.action==='improved' ? 'Đã cải thiện' : 'Đã liên hệ'
}
export const visible = (e:Episode, finance:boolean) => finance || e.signal.code!=='HP01'
export function reconcile(previous:Episode[], signals:Signal[], rules:Rules, day:string, enrolled=true) {
  const active = new Map<Code,Signal>()
  if (enrolled) for (const s of signals) if (s.code!=='TB01' && rules[s.code].enabled) active.set(s.code,s)
  const episodes = previous.map(e=>{
    if (e.closed) return e
    const signal = active.get(e.signal.code)
    if (signal && signal.evidence.some(a=>e.signal.evidence.some(b=>a.id===b.id))) {
      active.delete(signal.code)
      return {...e,signal}
    }
    const why = !enrolled ? 'Kết thúc đăng ký' : !rules[e.signal.code].enabled ? 'Tắt quy tắc' :
      signal ? 'Chuỗi trước đã kết thúc' : 'Nguồn thay đổi hoặc hết ngưỡng'
    return {...e,closed:day,why}
  })
  for (const signal of active.values()) {
    const seq=1+episodes.reduce((max,e)=>e.signal.code===signal.code?Math.max(max,Number(e.id.split('-')[1])):max,0)
    episodes.push({id:signal.code+'-'+seq,signal,opened:day,closed:'',why:'',updates:[]})
  }
  return episodes
}
export function atWeek(episodes:Episode[], start:string) {
  const end=shift(start,6)
  return episodes.filter(e=>e.opened<=end).map(e=>({...e,
    updates:e.updates.filter(u=>u.date<=end),closed:e.closed<=end?e.closed:'',why:e.closed<=end?e.why:''}))
    .filter(e=>!e.closed || e.closed>=start || pending(e) || e.updates.some(u=>u.date>=start))
}
export default {actions, monday, shift, last, pending, due, stage, visible, reconcile, atWeek}
