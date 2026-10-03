const assert = require('node:assert/strict');
const {harness} = require('./classSaveConsistency.audit.cjs');
const {mkdirSync,writeFileSync} = require('node:fs');
const {resolve,dirname} = require('node:path');
async function main() {
  const payment = {id:'PT_HOOK',docNum:'PT_HOOK',studentId:'HS_HOOK',amount:500000,method:'cash',date:'2001-01-05',thangHP:1,namHP:2001,tuitionPeriodId:'period-2001-01-01',maLop:'OLD_CLASS',collector:'',status:'confirmed',version:1,hidden:'keep',documentSnapshot:{className:'Frozen class'}};
  const expense = {id:'PC_HOOK',docNum:'PC_HOOK',amount:100000,date:'2001-01-05',category:'Fixture',description:'Before',status:'confirmed',version:1,hidden:'keep',documentSnapshot:{frozen:'keep'}};
  const results=[];
  for(const fail of [true,false]) {
    let payments=[payment],expenses=[expense];
    const h=harness(fail,{students:[{id:'HS_HOOK',name:'Fixture',classId:'NEW_CLASS',teacher:'NEW_TEACHER'}],payments,expenses,
      setPayments: fn=>{payments=fn(payments);},setExpenses:fn=>{expenses=fn(expenses);}});
    h.render().setEditPayment(payment); h.render().setEditExpense(expense);
    const fee={maHS:'HS_HOOK',maLop:'OLD_CLASS',date:'2001-02-05',soTien:550000,method:'bank',thangHP:1,namHP:2001,tuitionPeriodId:payment.tuitionPeriodId,description:'After',nguoiThu:'',note:'Note'};
    const cost={date:'2001-02-05',amount:120000,category:'Fixture',description:'After',spender:'After',method:'bank',note:'Expense note'};
    if(fail) {
      await assert.rejects(h.render().handleSaveFee(fee));
      await assert.rejects(h.render().handleSaveExpense(cost));
      assert.equal(JSON.stringify(payments[0]),JSON.stringify(payment));
      assert.equal(JSON.stringify(expenses[0]),JSON.stringify(expense));
      assert.equal(h.render().editPayment.id,payment.id); assert.equal(h.render().editExpense.id,expense.id);
      assert.equal(h.notifications.some(([type])=>type==='success'),false);
      results.push({name:'failed save rejects, restores old rows, retains edit context, no success toast',status:'PASS'});
    } else {
      await h.render().handleSaveFee(fee); await h.render().handleSaveExpense(cost);
      assert.equal(payments[0].hidden,'keep');assert.equal(expenses[0].hidden,'keep');
      assert.equal(payments[0].collector,'');assert.equal(payments[0].maLop,'OLD_CLASS');
      assert.equal(expenses[0].note,'Expense note');assert.equal(expenses[0].method,'bank');
      assert.equal(h.render().editPayment,null);assert.equal(h.render().editExpense,null);
      results.push({name:'success retains hidden fields and frozen class; blank collector not replaced; expense note/method retained',status:'PASS'});
    }
    assert.equal(h.calls[0].action,'updatePayment');assert.equal(h.calls[0].soCT,'PT_HOOK');assert.equal(h.calls[0].expectedVersion,1);
    assert.equal(h.calls[1].action,'updateExpense');assert.equal(h.calls[1].soCT,'PC_HOOK');assert.equal(h.calls[1].expectedVersion,1);
  }
  const report={layer:'production hook with deterministic React shim; not DOM/UI',checkedAt:new Date().toISOString(),results,verified:true};
  const output=resolve('output/audits/finance-2026-10-03/finance-hook-direct-edit.json');mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
