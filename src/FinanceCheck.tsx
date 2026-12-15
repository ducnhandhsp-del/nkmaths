import React, { useEffect, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { Button } from './dsComponents';
import { DetailModal } from './uiSystem';
import { TechnicalIssueCard } from './SettingsTab';
import { groupFinanceIssues } from './measures';
import { formatDate } from './helpers';
import type { FinanceReconciliationSummary, TechnicalIssueTarget } from './types';

function stamp(value?: string) {
  if (!value) return 'Chưa rõ thời điểm';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
    : formatDate(value);
}

export function FinanceCheck({ report, busy, ready, cachedAt, run, onOpen }: {
  report?: FinanceReconciliationSummary;
  busy?: boolean;
  ready: boolean;
  cachedAt?: string;
  run: () => Promise<{ id: string; issueCount: number }>;
  onOpen: (target: TechnicalIssueTarget) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [last, setLast] = useState<{ id: string; issueCount: number }>();
  const lock = useRef(false);
  useEffect(() => { setLast(undefined); }, [report?.id]);
  const pending = last && last.id !== report?.id ? last : undefined;
  const count = pending?.issueCount ?? report?.issueCount ?? 0;
  const check = async () => {
    if (lock.current || busy || !ready) return;
    if (!window.confirm('Chạy đối soát toàn bộ kỳ học phí và phiếu thu của tất cả các lớp? Bộ lọc hiện tại không áp dụng. Hệ thống lưu kết quả và không tự sửa công nợ.')) return;
    lock.current = true;
    setError(false);
    try { setLast(await run()); }
    catch { setError(true); }
    finally { lock.current = false; }
  };
  return <>
    <button type="button" title="Kiểm tra học phí" aria-haspopup="dialog"
      aria-label={count ? `Kiểm tra học phí · ${count} mục cần xem` : 'Kiểm tra học phí'}
      onClick={() => setOpen(true)}
      style={{ display:'grid', placeItems:'center', flexShrink:0, width:36, height:36, cursor:'pointer',
        borderRadius:10, background:count?'#fff7ed':'#f8fafc', color:count?'#9a3412':'#334155', border:'1px solid #e2e8f0', fontWeight:800 }}>
      {count ? (count > 99 ? '99+' : count) : <Ellipsis size={18}/>}
    </button>
    {open && <DetailModal title="Kiểm tra học phí" subtitle="Đối soát toàn bộ các lớp và kỳ học phí"
      width={620} busy={busy} onClose={() => setOpen(false)}
      footer={<Button size="sm" variant="outline" disabled={!ready || !!busy} loading={busy} onClick={check}>Chạy đối soát toàn bộ</Button>}>
      <div style={{ display:'grid', gap:12, fontSize:14, lineHeight:1.5 }}>
        {cachedAt && <p role="status">Bản lưu tạm lúc {stamp(cachedAt)}</p>}
        {!ready && <p>Chỉ có thể chạy khi dữ liệu mới đã tải đủ và quyền ghi đang hoạt động.</p>}
        {error && <p role="alert">Không thể hoàn tất đối soát. Kết quả bên dưới vẫn là lần trước.</p>}
        {pending ? <p role="status">Đã kiểm tra xong · {count} mục cần xem. Chờ tải lại để xem chi tiết.</p>
          : report ? <>
            <p>Lần kiểm tra gần nhất · {stamp(report.reconciledAt || report.createdAt)}</p>
            <strong>{count ? `${count} mục cần kiểm tra` : 'Không phát hiện chênh lệch trong lần kiểm tra này.'}</strong>
            {count > (report.issues?.length ?? 0) && <p>Biên bản có chi tiết của {report.issues?.length ?? 0}/{count} mục.</p>}
            {groupFinanceIssues(report).map(issue => <TechnicalIssueCard key={issue.key} issue={issue}
              onOpen={target => { setOpen(false); onOpen(target); }} />)}
          </> : <p>Chưa chạy đối soát.</p>}
      </div>
    </DetailModal>}
  </>;
}
