import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildDataHealthReport} from '../src/measures';
import ReportsTab from '../src/ReportsTab';
import ClassesTab from '../src/ClassesTab';
const noop=()=>{};
const health=buildDataHealthReport({students:[],classes:[],payments:[],tlogs:[],integrity:{financeReconciliation:{createdAt:'2026-10-18T00:00:00Z',issues:[{code:'PERIOD_OVERPAYMENT',studentId:'HS-LOCAL',tuitionPeriodId:'2026-10'},{code:'PERIOD_OVERPAYMENT',studentId:'HS-LOCAL',tuitionPeriodId:'2026-10'},{code:'UNKNOWN_CODE',studentId:'HS-LOCAL'}]}} as any});
const over=health.issues.find(i=>i.key==='finance-PERIOD_OVERPAYMENT')!;
assert.equal(over.label,'Kỳ học phí nộp vượt');assert.equal(over.count,2);assert.match(over.detail,/2 mục cảnh báo/);assert.match(over.remedy,/Owner chọn/);assert.equal(over.records?.[0].path,'tuitionAccounts/HS-LOCAL/periods/2026-10');assert.equal(over.records?.[0].target.type,'finance-student');assert.equal(health.issues.find(i=>i.key==='finance-UNKNOWN_CODE')?.label,'Dữ liệu học phí cần kiểm tra');
const common:any={students:[],payments:[],expenses:[],tlogs:[{id:'L1',date:'04/10/2026',rawDate:'2026-10-04',classId:'10A',status:'completed'},{id:'L2',date:'11/10/2026',rawDate:'2026-10-11',classId:'10A',content:'Lớp nghỉ',lessonStatus:'off',status:'off'}],uClasses:[{MaLop:'10A',MaGV:'GV-A',GiaoVien:'An',Buoi1:'CN 9h30'}],curMo:10,curYr:2026,baseTuition:600000};
const report=renderToStaticMarkup(<ReportsTab {...common}
  payments={[{id:'P1',studentId:'S1',amount:600000,date:'01/10/2026',status:'confirmed'}] as any}
  expenses={[{id:'E1',amount:120000,date:'12/10/2026',status:'confirmed'}] as any}
  summary={null} isPaid={()=>false}/>);
assert.match(report,/1 buổi dạy/);assert.match(report,/1 buổi nghỉ/);assert.match(report,/1\. Tài chính &amp; Dòng tiền T10\/2026/);assert.match(report,/2\. Công nợ học phí hiện tại/);assert.match(report,/3\. Đào tạo &amp; Chuyên cần T10\/2026/);
assert.doesNotMatch(report,/thuê phòng/i);
assert.match(report,/Thu ròng [\s\S]*?480\.000[\s\S]*?Học phí − Chi/);
assert.ok(!report.includes('Công nợ tính đến ngày'),'removed as-of debt picker must not render');
const cls=renderToStaticMarkup(<ClassesTab {...common} payments={[{id:'P1',maLop:'10A',studentId:'S1',amount:600000,date:'01/10/2026',status:'confirmed'},{id:'P2',maLop:'10A',studentId:'S1',amount:700000,date:'01/10/2026',status:'draft'}] as any} qCls="" setQCls={noop} fClsTeacher="" setFClsTeacher={noop} onEditClass={noop} onAddClass={noop} uniqueBranches={[]}/>);
assert.match(cls,/HS còn nợ/);assert.match(cls,/Đã thu T10\/2026/);assert.ok(!cls.includes('1.300.000'),'draft must not inflate class receipts');
console.log('PASS presentation: reconciliation labels/units/links, lesson/off count, 3-section unified report labels, confirmed class receipts');
