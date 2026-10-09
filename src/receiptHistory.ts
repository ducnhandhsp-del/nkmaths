import type { Payment, TuitionPeriodRecord } from './types';
import { periodLabel } from './monthlyTuition';
/** Canonical service period; receipt date never determines allocation. */
export function receiptHistoryTitle(payment:Payment,period?:TuitionPeriodRecord):string{
 if(period)return `Học phí kỳ ${periodLabel(period)}`;
 const description=String(payment.description||'').trim();
 return description&&!/chu kỳ|đối soát/i.test(description)?description:'Phiếu thu chưa gắn kỳ';
}
