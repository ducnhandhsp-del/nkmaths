import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = resolve('output/audits/prod-staging-copy-2026-10-04');
const input = JSON.parse(readFileSync(resolve(dir, 'field-snapshot.private.json'), 'utf8'));
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function diff(a,b,prefix='') {
  if (eq(a,b)) return [];
  if (a && b && typeof a==='object' && typeof b==='object' && !Array.isArray(a) && !Array.isArray(b)) return [...new Set([...Object.keys(a),...Object.keys(b)])].sort().flatMap(k=>diff(a[k],b[k],prefix?`${prefix}.${k}`:k));
  return [{ field:prefix, production:a===undefined?{missing:true}:a, staging:b===undefined?{missing:true}:b }];
}
const conflicts = input.rows.flatMap(r=>r.different.map(path=>({ path,scope:r.scope, changes:diff(input.source.documents[path].data,input.target.documents[path].data) })));
function reconcile(side) {
  const docs = input[side].documents;
  const rows = root=>Object.entries(docs).filter(([p])=>p.split('/')[0]===root && p.split('/').length===2).map(([path,v])=>({path,id:path.split('/')[1],...v.data}));
  const issues=[];
  const has=p=>!!docs[p];
  const num=(v,path,field)=>{if(!Number.isSafeInteger(Number(v)) || v==null){issues.push({type:'INVALID_MONEY',path,field,value:v??null});return 0;}return Number(v);};
  const payments=rows('payments'), expenses=rows('expenses');
  for(const [path,v] of Object.entries(docs)) {
    const root=path.split('/')[0],p=v.data;
    if(['students','classes','enrollments','lessonSessions','scheduleOccurrences','assessments'].includes(root)){
      for(const [field,collection] of [['currentClassId','classes'],['classId','classes'],['teacherId','teachers'],['studentId','students'],['lessonSessionId','lessonSessions']])
        if(p[field]&&!has(`${collection}/${p[field]}`))issues.push({type:'DOMAIN_REFERENCE_MISSING',path,field,target:`${collection}/${p[field]}`});
      for(const sid of p.rosterStudentIds||[])if(!has(`students/${sid}`))issues.push({type:'ROSTER_STUDENT_MISSING',path,studentId:sid});
    }
  }
  const confirmed=p=>(p.status||'confirmed')==='confirmed';
  const cash=(items,dateField)=>{
    const buckets={};
    for(const p of items){
      const month=/^\d{4}-\d{2}-\d{2}/.test(String(p[dateField]||''))?p[dateField].slice(0,7):'UNCLASSIFIED_DATE';
      const key=`${p.status||'confirmed'}:${month}`;
      const b=buckets[key] ||= {count:0,amount:0};b.count++;b.amount+=num(p.amount,p.path,'amount');
    }return buckets;
  };
  for(const p of payments){
    if(!has(`students/${p.studentId}`))issues.push({type:'PAYMENT_STUDENT_MISSING',path:p.path,studentId:p.studentId??null});
    if(p.classId && !has(`classes/${p.classId}`))issues.push({type:'PAYMENT_CLASS_MISSING',path:p.path,classId:p.classId});
    const period=p.tuitionPeriodId?`tuitionAccounts/${p.studentId}/periods/${p.tuitionPeriodId}`:null;
    const cycle=p.effectiveTuitionCycleId||p.tuitionCycleId;
    if(period&&!has(period))issues.push({type:'PAYMENT_PERIOD_MISSING',path:p.path,target:period});
    if(!period&&cycle&&!has(`tuitionAccounts/${p.studentId}/cycles/${cycle}`))issues.push({type:'PAYMENT_CYCLE_MISSING',path:p.path,cycle});
    if(!period&&!cycle)issues.push({type:'PAYMENT_NO_PERIOD_OR_CYCLE',path:p.path,status:p.status||'confirmed'});
  }
  const periodChecks=[];
  for(const [path,v] of Object.entries(docs).filter(([p])=>/^tuitionAccounts\/[^/]+\/periods\/[^/]+$/.test(p))){
    const p=v.data,sid=path.split('/')[1],pid=path.split('/')[3];
    if(p.studentId!==sid)issues.push({type:'PERIOD_STUDENT_PATH_MISMATCH',path,studentId:p.studentId??null});
    if(!has(`students/${sid}`))issues.push({type:'PERIOD_STUDENT_MISSING',path});
    if(!p.agreementId||!has(`tuitionAgreements/${p.agreementId}`))issues.push({type:'PERIOD_AGREEMENT_MISSING',path,agreementId:p.agreementId??null});
    else if(docs[`tuitionAgreements/${p.agreementId}`].data.studentId!==sid)issues.push({type:'PERIOD_AGREEMENT_STUDENT_MISMATCH',path});
    const paid=payments.filter(x=>x.studentId===sid&&x.tuitionPeriodId===pid&&confirmed(x)).reduce((s,x)=>s+num(x.amount,x.path,'amount'),0);
    const due=num(p.amountDue,path,'amountDue'),storedPaid=num(p.amountPaid,path,'amountPaid'),refund=Number(p.refundedAmount||0),balance=num(p.balance,path,'balance');
    const expectedBalance=Math.max(0,due-paid+refund);
    const check={path,amountDue:due,originalAmountDue:p.originalAmountDue??null,receiptPaid:paid,storedPaid,refund,storedBalance:balance,expectedBalance,status:p.status,paidMatches:paid===storedPaid,balanceMatches:balance===expectedBalance};
    periodChecks.push(check);
    if(!check.paidMatches||!check.balanceMatches)issues.push({type:'PERIOD_MONEY_DRIFT',...check});
    if(p.originalAmountDue!=null&&due!==Number(p.originalAmountDue)+Number(p.adjustmentTotal||0))issues.push({type:'PERIOD_DUE_ADJUSTMENT_DRIFT',path});
  }
  for(const a of rows('tuitionAgreements')) if(!has(`students/${a.studentId}`))issues.push({type:'AGREEMENT_STUDENT_MISSING',path:a.path});
  const rental=rows('rentalPayments');
  for(const p of rental)if(p.periodId&&!has(`rentalPeriods/${p.periodId}`))issues.push({type:'RENTAL_PAYMENT_PERIOD_MISSING',path:p.path,periodId:p.periodId});
  const rentalChecks=rows('rentalPeriods').map(p=>{
    if(p.slotId&&!has(`rentalSlots/${p.slotId}`))issues.push({type:'RENTAL_PERIOD_SLOT_MISSING',path:p.path});
    const paid=rental.filter(x=>x.periodId===p.id&&confirmed(x)&&x.transactionType==='collection').reduce((s,x)=>s+num(x.amount,x.path,'amount'),0);
    const expectedBalance=Math.max(0,Number(p.amountDue||0)-paid);
    const check={path:p.path,receiptPaid:paid,storedPaid:Number(p.amountPaid||0),storedBalance:Number(p.balance||0),expectedBalance,status:p.status};
    if(paid!==check.storedPaid||expectedBalance!==check.storedBalance)issues.push({type:'RENTAL_MONEY_DRIFT',...check});
    if(p.paymentId&&!has(`rentalPayments/${p.paymentId}`))issues.push({type:'RENTAL_PERIOD_PAYMENT_MISSING',path:p.path});
    return check;
  });
  const rates=Object.fromEntries([500000,600000].map(rate=>[rate,{periods:periodChecks.filter(p=>p.originalAmountDue===rate).length,fullyPaidByReceipts:periodChecks.filter(p=>p.originalAmountDue===rate&&p.expectedBalance===0).length}]));
  const summaries=rows('monthlySummaries').filter(p=>p.path.endsWith('-finance')).map(p=>{
    const month=p.monthKey||p.id.slice(0,7);
    const receipts=payments.filter(x=>confirmed(x)&&String(x.paidDate||'').slice(0,7)===month);
    const costs=expenses.filter(x=>confirmed(x)&&String(x.expenseDate||'').slice(0,7)===month);
    const check={path:p.path,month,receiptTotal:receipts.reduce((s,x)=>s+Number(x.amount||0),0),storedPaymentTotal:p.paymentTotal??null,expenseTotal:costs.reduce((s,x)=>s+Number(x.amount||0),0),storedExpenseTotal:p.expenseTotal??null};
    if(check.storedPaymentTotal!==null&&check.receiptTotal!==check.storedPaymentTotal)issues.push({type:'SUMMARY_RECEIPT_TOTAL_DRIFT',...check});
    return check;
  });
  const issueCounts=Object.fromEntries([...new Set(issues.map(x=>x.type))].map(t=>[t,issues.filter(x=>x.type===t).length]));
  return {cash:{payments:cash(payments,'paidDate'),expenses:cash(expenses,'expenseDate'),rentalPayments:cash(rental,'paidDate')},rates,periodCount:periodChecks.length,periodChecks,rentalChecks,summaries,issues,issueCounts,limitations:['Period refund uses stored refundedAmount; refund/adjustment chain not independently reconstructed.', 'Cash totals separate raw receipts and expenses; refund adjustments not added to expense totals.', 'Rental monetary check sums confirmed collection only; inspect any other transaction types before acceptance.', 'Legacy cycles and attendance not independently reconciled; summary comparison excludes adjustments.', 'Missing status uses existing finance contract confirmed fallback; UNCLASSIFIED_DATE never assigned to a guessed month.']};
}
const output={generatedAt:new Date().toISOString(),applyReady:false,conflicts,stagingOnly:input.rows.flatMap(r=>r.stagingOnly.map(path=>({path,data:input.target.documents[path].data}))),source:reconcile('source'),target:reconcile('target')};
writeFileSync(resolve(dir,'field-diff-and-reconciliation.private.json'),JSON.stringify(output,null,2));
console.log(JSON.stringify({conflicts:conflicts.length,stagingOnly:output.stagingOnly.length,sourceIssues:output.source.issueCounts,targetIssues:output.target.issueCounts,sourceCash:output.source.cash,targetCash:output.target.cash,applyReady:false},null,2));
