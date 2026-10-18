import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeCaDayLabel } from '../src/helpers';
import { txPayments } from '../src/useAppData';
import { parseScheduleSlot, resolveScheduledLog } from '../src/scheduleClock';
import { paymentAssignedToTeacher } from '../src/teacherPaymentAttribution';
import { normalizeAdminTime } from '../src/data/adapters/firebase/adminWriteBridge';
import OperationsTab from '../src/OperationsTab';
import TeachersTab from '../src/TeachersTab';

const noop = () => {};
const classes = [
  { MaLop: '10A', MaGV: 'GV0001', GiaoVien: 'Teacher A', Buoi1: 'CN 9h30', status: 'active', HocPhiMacDinh: 600000 },
  { MaLop: '10B', MaGV: 'GV0002', GiaoVien: 'Teacher B', Buoi1: 'CN 19h15', status: 'active', HocPhiMacDinh: 600000 },
];
const student = { id: 'HS073', name: 'Student', status: 'active', classId: '10A', teacher: 'Teacher A', startDate: '2026-01-01' };
const raw = { MaPhieuThu: 'PT-TRANSFER', MaHS: 'HS073', MaLop: '10B', teacherId: 'GV0002', NgayThu: '01/10/2026', SoTien: 600000, status: 'confirmed' };
const checks: Array<[string, () => void]> = [
  ['normalization preserves exact times including legacy 09:00/13:30', () => {
    for (const [raw, expected] of [['09:00','9h'],['13:30','13h30'],['07:45','7h45'],['9h30','9h30'],['19:15','19h15']]) assert.equal(normalizeCaDayLabel(raw), expected);
  }],
  ['Operations renders exact schedule times', () => {
    const html=renderToStaticMarkup(<OperationsTab {...({sub:'schedule',setSub:noop,pgD:1,setPgD:noop,dCls:'',setDCls:noop,uClasses:classes,IPP:100,students:[],tlogs:[],leaveRequests:[],onViewDiary:noop,onEditDiary:noop,onAddDiary:noop,onMarkLessonOff:async()=>{},onApproveLeave:noop,onRejectLeave:noop,filtD:[],qD:'',setQD:noop} as any)}/>);
    assert.ok(html.includes('>9h30<'),'must show exact 9h30'); assert.ok(html.includes('>19h15<'),'must show exact 19h15'); assert.ok(!html.includes('>9h15<'),'must not snap to 9h15');
  }],
  ['payment transform preserves historical teacherId', () => {
    assert.equal(txPayments([raw],[student as any])[0].teacherId,'GV0002');
  }],
  ['teacher totals count transfer receipt once even when teacherId missing', () => {
    const html=renderToStaticMarkup(<TeachersTab {...({teachers:[{id:'GV0001',name:'Teacher A',status:'active'},{id:'GV0002',name:'Teacher B',status:'active'}],students:[student],payments:[{...txPayments([raw],[student as any])[0],teacherId:''}],uClasses:classes,tlogs:[],curMo:10,curYr:2026,baseTuition:600000,isSaving:false,onSave:noop} as any)}/>);
    assert.equal((html.match(/600\.000đ/g)||[]).length,1,'one receipt must contribute to only one teacher revenue cell');
  }],
];
checks.push(
  ['exact times survive helper and callable bridge without changing date/time identity',()=>{
    for(const raw of ['CN 7h45','CN 9h30','T5 19h15','T2 9h','T3 13h30']){
      const parsed=parseScheduleSlot(raw)!;assert(parsed);assert.equal(normalizeAdminTime(parsed.caDay),normalizeAdminTime(raw));
    }
    for(const raw of ['CN 25h','T2 9h99','CN no-time'])assert.equal(parseScheduleSlot(raw),null);
  }],
  ['legacy shifted time is review-only; exact occurrence wins; another date/class does not match',()=>{
    const slot={classId:'10A',isoDate:'2026-10-18',caDay:'9h30'};
    const shifted={id:'legacy',classId:'10A',date:'18/10/2026',rawDate:'2026-10-18',caDay:'9h15'} as any;
    assert.equal(resolveScheduledLog(slot,[shifted]).timeConflict,true);
    const exact={...shifted,id:'exact',caDay:'09:30'};
    assert.equal(resolveScheduledLog(slot,[shifted,exact]).log?.id,'exact');
    assert.equal(resolveScheduledLog(slot,[shifted,exact]).timeConflict,false);
    assert.equal(resolveScheduledLog(slot,[{...shifted,classId:'10B'}]).log,undefined);
    assert.equal(resolveScheduledLog(slot,[{...shifted,rawDate:'2026-10-17'}]).log,undefined);
    assert.equal(resolveScheduledLog(slot,[{...shifted,caDay:'19h30'}]).log,undefined);
  }],
  ['historical class blocks current-class fallback, unknown explicit teacher never falls back',()=>{
    const p=txPayments([raw],[student as any])[0];
    for(const candidate of [p,{...p,teacherId:''}]){
      assert.equal(paymentAssignedToTeacher(candidate,'GV0001',new Set(['10A']),student as any,true),false);
      assert.equal(paymentAssignedToTeacher(candidate,'GV0002',new Set(['10B']),student as any,false),true);
    }
    assert.equal(paymentAssignedToTeacher({...p,teacherId:'UNKNOWN'},'GV0002',new Set(['10B']),student as any),false);
    assert.equal(paymentAssignedToTeacher({...p,teacherId:'',maLop:'ARCHIVED'},'GV0001',new Set(['10A']),student as any,true),false);
  }],
  ['draft and voided receipts do not contribute to teacher revenue',()=>{
    const payments=['draft','voided'].map(status=>({...txPayments([raw],[student as any])[0],status}));
    const html=renderToStaticMarkup(<TeachersTab {...({teachers:[{id:'GV0002',name:'Teacher B',status:'active'}],students:[student],payments,uClasses:classes,tlogs:[],curMo:10,curYr:2026,baseTuition:600000,isSaving:false,onSave:noop} as any)}/>);
    assert.equal((html.match(/600\.000đ/g)||[]).length,0);
  }],
);
let failed=0;for(const [name,run]of checks){try{run();console.log('PASS '+name);}catch(error){failed++;console.log('FAIL '+name+': '+(error as Error).message);}}
console.log(JSON.stringify({total:checks.length,failed}));
if(process.argv.includes('--expect-red'))assert.equal(failed,4,'baseline must reproduce all four defects');else assert.equal(failed,0);
