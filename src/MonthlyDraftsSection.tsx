import { AppErrorBoundary, retryableLazy as lazy } from './AppErrorBoundary';
import { Suspense } from 'react';
import type { MonthlyNoticeModalProps } from './MonthlyNoticeModal';

export type { MonthlyReader } from './MonthlyDrafts';

// Student 360 opens a notice instead of an embedded monthly report.
const Notice = lazy(() => import('./MonthlyNoticeModal').then(m => ({ default: m.MonthlyNoticeModal })));

export function MonthlyNoticeModal(props: MonthlyNoticeModalProps) {
  return <AppErrorBoundary fallbackLabel="Phiếu cuối tháng">
    <Suspense fallback={<div role="status">Đang tải phiếu cuối tháng…</div>}><Notice {...props} /></Suspense>
  </AppErrorBoundary>;
}
