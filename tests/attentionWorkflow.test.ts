import assert from 'node:assert/strict'
import flow, { type Update } from '../functions/src/shared/attentionFlow'
import {rules,list} from '../src/attentionData'
import {cases,settings} from './fixtures/studentAttention'
const {reconcile,pending,due,stage,monday,shift,atWeek,visible}=flow
const {common}=settings.config
const signals=list(cases,settings.config,true).attention[0].reasons
const first=reconcile([],signals,common,'2026-12-06')
assert.equal(first.length,2)
assert.equal(stage(first[0]),'Chưa xử lý')
const update:Update={action:'follow',id:'one',date:'2026-12-07',due:'2026-12-10',assigned:'u',person:'A',by:'u',author:'A'}
first.forEach(e=>e.updates.push(update))
const changed=reconcile(first,signals.slice(1),common,'2026-12-09')
assert.ok(changed[0].closed)
assert.equal(changed[1].closed,'')
assert.equal(pending(changed[0]),update.due)
assert.ok(!due(changed[0],'2026-12-09'))
assert.ok(due(changed[0],'2026-12-10'))
const reopened=reconcile(changed,signals,common,'2026-12-14')
assert.equal(reopened.length,3)
assert.notEqual(reopened[2].id,reopened[0].id)
assert.equal(stage(reopened[2]),'Chưa xử lý')
reopened[2].updates.push({...update,action:'improved',date:'2026-12-15'})
assert.equal(reconcile(reopened,signals,common,'2026-12-16')[2].closed,'')
assert.equal(reconcile(reopened,[],{...common,CC01:{...common.CC01,enabled:false}},'2026-12-16')[2].why,'Tắt quy tắc')
assert.equal(monday('2027-01-03'),'2026-12-28')
assert.equal(shift(monday('2026-12-14'),-7),'2026-12-07')
assert.equal(atWeek(reopened,'2026-12-07').length,2)
assert.equal(atWeek(reopened,'2026-11-30')[0].updates.length,0)
assert.equal(atWeek(reopened,'2026-11-30')[0].closed,'')
assert.equal(visible({...first[0],signal:{...signals[0],code:'HP01'}},false),false)
assert.ok(rules.validRule('CC01',common.CC01))
console.log('Attention episodes, due dates, recurrence, closed week cutoff and visibility passed')
