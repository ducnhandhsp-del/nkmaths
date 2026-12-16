/**
 * SettingsTab.tsx — v28.2
 * Redesigned UI (v27.1) + bug fixes:
 * ✅ [v28.1] Khai báo type GradeFees
 * ✅ [v28.1] Fix insertVar stale closure
 * ✅ [v28.1] Font size applied on mount
 * ✅ [v28.2] Fix: thêm lại Trash2 + Eye (bị xóa nhầm khỏi import)
 * ✅ [v28.2] Fix: schoolYear validation YYYY-YYYY trước khi lưu
 * ✅ [v28.4] Tinh gọn thành cấu hình học phí, thanh toán, Zalo và hệ thống
 * ✅ [v28.2] Xóa accentColor + uniqueBranches khỏi props (accepted nhưng không dùng)
 * ✅ [v28.3] Ẩn cài đặt chưa có tác dụng thật: showId, darkMode
 */
import React, { useState, useEffect, useRef } from 'react';

import toast from 'react-hot-toast';
import { RefreshCw, Save, Plus, Edit3, Check, Eye, Trash2, DollarSign, MessageSquare, DatabaseZap, ExternalLink } from 'lucide-react';
import { loadSettings, saveSettings, makeVietQR, getCacheSize, fmtVND, formatDate } from './helpers';
import { useConfirm } from './UIComponents';
import { Button, Input } from './dsComponents';
import { DetailModal, ModalForm, useIsMobileViewport } from './uiSystem';
import type { CacheMeta, CoreIntegritySummary, DataSyncState, Expense, Payment, Student, TeachingLog, TechnicalIssueTarget } from './types';
import { buildDataHealthReport } from './measures';

interface Props {
  attention?: React.ReactNode;
  bankId: string;        setBankId: (v: string) => void;
  accountNo: string;     setAccountNo: (v: string) => void;
  accountName: string;   setAccountName: (v: string) => void;
  scriptUrl: string;
  adminToken: string;
  requiresAdminToken?: boolean;
  dataSource?: 'firebase' | 'sheets';
  gsOk: boolean | null;  saving: boolean; loadData: () => void;
  cacheMeta?: CacheMeta | null; syncState?: DataSyncState;
  baseTuition: number;   setBaseTuition: (v: number) => void;
  schoolYear: string;    setSchoolYear: (v: string) => void;
  tuitionDueDay: number; setTuitionDueDay: (v: number) => void;
  setZaloTpl: (v: string) => void;
  sharedZaloTemplate?: string;
  firebaseSettingsVersion?: number;
  firebaseSettingsWritable?: boolean;
  onSaveFirebaseSettings?: (payload: Record<string, unknown>, expectedVersion: number) => Promise<void>;
  attendanceHistory?: { load: (full: boolean) => Promise<void> } | null;
  students?: Student[]; payments?: Payment[]; expenses?: Expense[]; tlogs?: TeachingLog[]; uClasses?: any[]; integrity?: CoreIntegritySummary;
  monthlySummaries?: Array<Record<string, any>>;
  onTechnicalIssueTarget?: (target: TechnicalIssueTarget) => void;
}

interface ZaloTemplate { id: string; name: string; content: string; }
const TEMPLATE_KEY = 'ltn-message-templates';
const DEFAULT_TEMPLATE: ZaloTemplate = {
  id: 'tuition', name: 'Nhắc phí Zalo',
  content: 'Chào phụ huynh em [Ten], LỚP TOÁN NK thông báo học phí theo chu kỳ học hiện tại của em đang cần thu [SoTien]. Phụ huynh vui lòng kiểm tra và thanh toán giúp lớp. Em cảm ơn ạ.',
};
const DEFAULT_TEMPLATES: ZaloTemplate[] = [
  DEFAULT_TEMPLATE,
  {
    id: 'absence',
    name: 'Vắng học Zalo',
    content: 'Chào phụ huynh em [Ten], hôm nay em vắng buổi học lớp [Lop]. Phụ huynh vui lòng phản hồi giúp lớp lý do vắng để giáo viên theo dõi. Em cảm ơn ạ.',
  },
  {
    id: 'schedule',
    name: 'Thông báo lịch Zalo',
    content: 'Chào phụ huynh em [Ten], LỚP TOÁN NK nhắc lịch học lớp [Lop] vào ngày [Ngay]. Phụ huynh vui lòng nhắc em đi học đúng giờ. Em cảm ơn ạ.',
  },
];
const VARS = ['[Ten]','[Lop]','[Thang]','[Nam]','[SoTien]','[Ngay]'];
function loadTemplates(): ZaloTemplate[] {
  try {
    const s = localStorage.getItem(TEMPLATE_KEY);
    if (s) {
      const saved = JSON.parse(s) as ZaloTemplate[];
      const ids = new Set(saved.map(t => t.id));
      return [...saved, ...DEFAULT_TEMPLATES.filter(t => !ids.has(t.id))];
    }
  } catch {}
  return DEFAULT_TEMPLATES;
}
function saveTemplates(ts: ZaloTemplate[]) {
  try { localStorage.setItem(TEMPLATE_KEY, JSON.stringify(ts)); } catch {}
}

const ZALO_PREVIEW_DATA: Record<string, string> = {
  '[Ten]': 'Nguyễn An',
  '[Lop]': '6A1',
  '[Thang]': '5',
  '[Nam]': '2026',
  '[SoTien]': fmtVND(600_000),
  '[Ngay]': formatDate(new Date().toISOString()),
};

function renderZaloPreview(content: string): string {
  return Object.entries(ZALO_PREVIEW_DATA).reduce(
    (msg, [key, value]) => msg.split(key).join(value),
    content || DEFAULT_TEMPLATE.content
  );
}

/* ─── Design tokens ──────────────────────────────────────────────── */
const RADIUS = 10;
const INP: React.CSSProperties = {
  width: '100%', padding: '9px 12px',
  border: '1.5px solid #e2e8f0', borderRadius: 8,
  fontSize: 13, fontWeight: 500, color: '#0f172a',
  outline: 'none', background: 'white',
  boxSizing: 'border-box' as const, fontFamily: 'inherit',
  transition: 'border-color 0.15s',
};

/* ─── LField: label wrapper ──────────────────────────────────────── */
function LField({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
        {label}
      </label>
      {children}
      {hint && <p style={{ fontSize: 11, color: '#94a3b8', margin: 0, fontStyle: 'italic' }}>{hint}</p>}
    </div>
  );
}

/* ─── SCard: section card with colored accent bar ─────────────────── */
function SCard({ icon: Icon, title, accent = '#6366f1', children }: {
  icon: any; title: string; accent?: string; children: React.ReactNode;
}) {
  return (
    <div style={{
      borderRadius: RADIUS, border: '1px solid #e8edf2',
      overflow: 'hidden', background: 'white',
      boxShadow: 'none',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '11px 16px',
        background: '#F8FAFC',
        borderBottom: '1px solid #e8edf2',
        borderLeft: `3px solid ${accent}`,
      }}>
        <div style={{
          width: 28, height: 28, borderRadius: 7,
          background: accent + '15',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}>
          <Icon size={14} color={accent} />
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {title}
        </span>
      </div>
      <div style={{ padding: '18px 20px' }}>{children}</div>
    </div>
  );
}

/* ─── FormGrid ────────────────────────────────────────────────────── */
function FormGrid({ children, cols = 2 }: { children: React.ReactNode; cols?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${cols === 1 ? '100%' : '180px'}, 1fr))`, gap: 14 }}>
      {children}
    </div>
  );
}

function InfoPill({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'slate' | 'green' | 'amber' | 'blue' }) {
  const cfg = {
    slate: { bg: '#f8fafc', border: '#e2e8f0', color: '#475569' },
    green: { bg: '#ecfdf5', border: '#a7f3d0', color: '#047857' },
    amber: { bg: '#fffbeb', border: '#fde68a', color: '#92400e' },
    blue:  { bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
  }[tone];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 28, padding: '4px 10px', borderRadius: 999, background: cfg.bg, border: `1px solid ${cfg.border}`, color: cfg.color, fontSize: 12, fontWeight: 800 }}>
      {children}
    </span>
  );
}

/* ─── QR Modal ────────────────────────────────────────────────────── */
function QRModal({ open, onClose, bankId, accountNo, accountName }: {
  open: boolean; onClose: () => void; bankId: string; accountNo: string; accountName: string;
}) {
  const url = makeVietQR(bankId, accountNo, 1_000_000, 'Hoc phi mau', accountName);
  return (
    <DetailModal open={open} onClose={onClose} title="Thử QR VietQR" width={400}>
      <div style={{ textAlign: 'center', maxWidth: 320, margin: '0 auto' }}>
        <img src={url} alt="VietQR Preview" style={{ width: 180, height: 180, border: '1px solid #e2e8f0', borderRadius: 10, margin: '0 auto 12px', display: 'block' }} />
        <p style={{ fontSize: 12, color: '#64748b' }}>{bankId} · {accountNo}</p>
        <p style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', margin: '2px 0 12px' }}>{accountName}</p>
      </div>
    </DetailModal>
  );
}

export function TechnicalIssueCard({
  issue,
  onOpen,
}: {
  issue: ReturnType<typeof buildDataHealthReport>['issues'][number];
  onOpen?: (target: TechnicalIssueTarget) => void;
}) {
  const records = issue.records || [];
  const tone = issue.tone === 'danger' ? { text: '#991b1b', border: '#fecaca', bg: '#fffafa', count: '#dc2626' } : { text: '#92400e', border: '#fde68a', bg: '#fffbeb', count: '#d97706' };
  return (
    <div style={{ border: `1px solid ${tone.border}`, borderRadius: 10, background: tone.bg, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, padding: 12 }}>
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', color: tone.text, fontSize: 12 }}>{issue.label}</strong>
          <span style={{ display: 'block', marginTop: 4, color: '#57534e', fontSize: 11, lineHeight: 1.45 }}>{issue.detail}</span>
          <span style={{ display: 'block', marginTop: 5, color: '#44403c', fontSize: 11, lineHeight: 1.45 }}><strong>Cần làm:</strong> {issue.remedy}</span>
        </div>
        <strong style={{ color: tone.count, fontSize: 17, flexShrink: 0 }}>{issue.count}</strong>
      </div>
      {records.length > 0 && (
        <details style={{ borderTop: `1px solid ${tone.border}`, background: 'rgba(255,255,255,.55)' }}>
          <summary style={{ padding: '9px 12px', cursor: 'pointer', color: tone.text, fontSize: 11, fontWeight: 850 }}>
            Xem {records.length} bản ghi
          </summary>
          <div style={{ display: 'grid', gap: 6, padding: '0 12px 12px' }}>
            {records.map((record, index) => (
                <div key={`${record.path}-${index}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 9px', border: '1px solid #e7e5e4', borderRadius: 8, background: 'white' }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', color: '#334155', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.label}</strong>
                    <span style={{ display: 'block', marginTop: 3, color: '#78716c', fontSize: 10 }}>{record.target ? 'Mở hồ sơ này để bổ sung hoặc đối chiếu thông tin.' : 'Cần kiểm tra lại trong màn dữ liệu liên quan.'}</span>
                    <details style={{ marginTop: 3 }}>
                      <summary style={{ color: '#a8a29e', fontSize: 10, cursor: 'pointer' }}>Chi tiết hệ thống</summary>
                      <code style={{ display: 'block', marginTop: 2, color: '#78716c', fontSize: 10, overflowWrap: 'anywhere' }}>{record.path}</code>
                    </details>
                  </div>
                {record.target && onOpen && <button type="button" onClick={() => onOpen(record.target!)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 0, background: 'transparent', color: '#0369a1', fontSize: 11, fontWeight: 850, cursor: 'pointer', flexShrink: 0 }}>
                  Mở <ExternalLink size={12} />
                </button>}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/* ─── Template Modal ──────────────────────────────────────────────── */
function TemplateModal({ open, onClose, initial, onSave }: {
  open: boolean; onClose: () => void; initial?: ZaloTemplate | null; onSave: (t: ZaloTemplate) => void;
}) {
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const { confirm, ConfirmDialog } = useConfirm();
  useEffect(() => { if (open) { setName(initial?.name || ''); setContent(initial?.content || ''); } }, [open, initial]);
  const initialSignature = JSON.stringify({ name: initial?.name || '', content: initial?.content || '' });
  const currentSignature = JSON.stringify({ name, content });
  const requestClose = async () => {
    if (currentSignature !== initialSignature) {
      const accepted = await confirm('Bỏ thay đổi mẫu Zalo?', 'Tên hoặc nội dung mẫu chưa được cập nhật vào bản nháp.', 'warning');
      if (!accepted) return;
    }
    onClose();
  };
  const insertVar = (v: string) => setContent(c => c + v);
  const submit = () => {
    if (!name.trim()) { toast.error('Nhập tên mẫu Zalo'); return; }
    onSave({ id: initial?.id || Date.now().toString(), name: name.trim(), content: content.trim() });
  };
  return <>
    <ModalForm
      open={open}
      onClose={() => void requestClose()}
      onSubmit={submit}
      title={initial ? 'Sửa mẫu Zalo' : 'Thêm mẫu Zalo'}
      subtitle="Thay đổi được đưa vào bản nháp; nhấn Lưu cài đặt để lưu bền vững."
      submitLabel={initial ? 'Cập nhật bản nháp' : 'Thêm vào bản nháp'}
      width={520}
    >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Input label="Tên mẫu" value={name} onChange={setName} placeholder="Thông báo học phí..." />
          <LField label="Nội dung">
            <textarea value={content} onChange={e => setContent(e.target.value)} rows={4} style={{ ...INP, resize: 'vertical' }} placeholder="Nội dung tin nhắn..." />
          </LField>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8' }}>Chèn biến:</span>
            {VARS.map(v => (
              <button key={v} type="button" onClick={() => insertVar(v)} style={{ fontSize: 12, fontWeight: 700, fontFamily: 'monospace', padding: '6px 12px', border: '1px solid #c7d2fe', cursor: 'pointer', background: '#f8fafc', color: '#4338ca', borderRadius: 5 }}>{v}</button>
            ))}
          </div>
        </div>
    </ModalForm>
    <ConfirmDialog />
  </>;
}

/* ══════════════════════════════════════════════════════════════════
   SettingsTab
══════════════════════════════════════════════════════════════════ */
export default function SettingsTab({
  attention,
  bankId, setBankId, accountNo, setAccountNo, accountName, setAccountName,
  scriptUrl, adminToken, requiresAdminToken = true, dataSource = 'sheets', gsOk, saving, loadData, cacheMeta, syncState,
  baseTuition, setBaseTuition, schoolYear, setSchoolYear, tuitionDueDay, setTuitionDueDay, setZaloTpl, sharedZaloTemplate,
  firebaseSettingsVersion = 0, firebaseSettingsWritable = false, onSaveFirebaseSettings, students = [], payments = [], expenses = [], tlogs = [], uClasses = [], integrity, monthlySummaries = [], attendanceHistory, onTechnicalIssueTarget}: Props) {
  const { confirm, ConfirmDialog } = useConfirm();
  const [showQR,   setShowQR]   = useState(false);
  const [cacheSize, setCacheSize] = useState('');
  const [templates, setTemplates]         = useState<ZaloTemplate[]>(() => loadTemplates());
  const [activeTplId, setActiveTplId]     = useState<string>(templates[0]?.id || 'default');
  const [showTplModal, setShowTplModal]   = useState(false);
  const [editingTpl, setEditingTpl]       = useState<ZaloTemplate | null>(null);
  const [tplContent, setTplContent]       = useState<string>(dataSource === 'firebase' && sharedZaloTemplate !== undefined ? sharedZaloTemplate : templates[0]?.content || DEFAULT_TEMPLATE.content);
  const previousSharedTemplate = useRef(sharedZaloTemplate);
  const previousSelectedTemplate = useRef(activeTplId);
  const saveSettingsRef = useRef(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [copiedVar, setCopiedVar]         = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const isMobile = useIsMobileViewport();
  const isFirebase = dataSource === 'firebase';

  useEffect(() => { setCacheSize(getCacheSize()); }, []);
  useEffect(() => {
    const selectionChanged = previousSelectedTemplate.current !== activeTplId;
    previousSelectedTemplate.current = activeTplId;
    const t = templates.find(t => t.id === activeTplId);
    if (t && (!isFirebase || selectionChanged)) setTplContent(t.content);
  }, [activeTplId, templates, isFirebase]);
  useEffect(() => {
    const previous = previousSharedTemplate.current;
    previousSharedTemplate.current = sharedZaloTemplate;
    if (isFirebase && sharedZaloTemplate !== undefined) setTplContent(current => current === previous ? sharedZaloTemplate : current);
  }, [sharedZaloTemplate, isFirebase]);

  const currentSettingsKey = JSON.stringify({
    bankId, accountNo, accountName, scriptUrl: isFirebase ? '' : scriptUrl, baseTuition, schoolYear, tuitionDueDay,
    templates, tplContent,
  });
  const [lastSavedKey, setLastSavedKey] = useState(currentSettingsKey);
  const hasUnsavedChanges = currentSettingsKey !== lastSavedKey;

  type SettingIssue = { label: string; detail: string; tone: 'danger' | 'warning'; section: string };
  const settingIssues: SettingIssue[] = [];
  if (!isFirebase && requiresAdminToken && !adminToken.trim()) settingIssues.push({ label: 'Thiếu khóa quản trị', detail: 'Các thao tác quản trị cần mã xác thực hợp lệ.', tone: 'danger', section: 'system' });
  if (!isFirebase && !scriptUrl.trim()) settingIssues.push({ label: 'Thiếu nguồn đồng bộ', detail: 'App chưa có nguồn dữ liệu Google Sheets.', tone: 'danger', section: 'system' });
  else if (!isFirebase && !scriptUrl.trim().startsWith('https://script.google.com/macros/s/')) settingIssues.push({ label: 'Nguồn đồng bộ chưa chuẩn', detail: 'Cấu hình kết nối cần được kiểm tra lại.', tone: 'warning', section: 'system' });
  if (baseTuition <= 0) settingIssues.push({ label: 'Học phí chưa hợp lệ', detail: 'Mức học phí mặc định phải lớn hơn 0.', tone: 'danger', section: 'finance' });
  const schoolYearMatch = schoolYear.trim().match(/^(\d{4})-(\d{4})$/);
  const isValidSchoolYear = !!schoolYearMatch && Number(schoolYearMatch[2]) === Number(schoolYearMatch[1]) + 1;
  if (!isValidSchoolYear) settingIssues.push({ label: 'Niên khóa chưa hợp lệ', detail: 'Dùng hai năm liền kề, ví dụ 2026-2027.', tone: 'warning', section: 'finance' });
  if (tuitionDueDay < 1 || tuitionDueDay > 31) settingIssues.push({ label: 'Hạn đóng chưa hợp lệ', detail: 'Hạn đóng học phí phải từ ngày 1 đến 31.', tone: 'danger', section: 'finance' });
  if (!bankId.trim() || !accountNo.trim() || !accountName.trim()) settingIssues.push({ label: 'Thiếu thông tin ngân hàng', detail: 'QR/phiếu thu cần đủ mã ngân hàng, số tài khoản và chủ tài khoản.', tone: 'warning', section: 'finance' });

  /* ── Handlers ─────────────────────────────────────────────────── */
  const handleLoadData = () => {
    if (!isFirebase && !scriptUrl.trim().startsWith('https://script.google.com/macros/s/')) { toast.error('Script URL không hợp lệ'); return; }
    if (!isFirebase && requiresAdminToken && !adminToken.trim()) { toast.error('Khóa quản trị không hợp lệ'); return; }
    loadData();
  };
  const handleClearCache = async () => {
    if (!(await confirm('Xóa dữ liệu lưu tạm?', 'Dữ liệu tạm trong trình duyệt sẽ bị xóa, sau đó app tải lại dữ liệu mới nhất.', 'warning'))) return;
    try {
      if (isFirebase) {
        Object.keys(localStorage).filter(key => key.startsWith('ltn-cache-firebase-')).forEach(key => localStorage.removeItem(key));
      } else {
        localStorage.removeItem('ltn-cache');
      }
      setCacheSize(getCacheSize()); toast.success('Đã xóa dữ liệu lưu tạm'); loadData();
    }
    catch { toast.error('Không xóa được dữ liệu lưu tạm'); }
  };
  const handleResetSettings = async () => {
    if (!(await confirm('Đặt lại cài đặt ứng dụng?', 'Chỉ xóa cài đặt lưu trên trình duyệt này, không xóa dữ liệu chính.', 'danger'))) return;
    try {
      localStorage.removeItem('ltn-settings');
      toast.success('Đã reset cài đặt đã lưu. Tải lại trang để dùng mặc định.');
    } catch {
      toast.error('Không reset được cài đặt');
    }
  };
  // FIX: xoá silentLoadData — dead code (useCallback bao bọc loadData nhưng không dùng ở đâu)

  const handleSaveAll = async () => {
    if (saveSettingsRef.current) return;
    if (baseTuition <= 0)  { toast.error('Học phí phải lớn hơn 0'); return; }
    if (tuitionDueDay < 1 || tuitionDueDay > 31) { toast.error('Hạn đóng phải từ ngày 1 đến 31'); return; }
    if (!isValidSchoolYear) {
      toast.error('Niên khóa cần gồm hai năm liền kề, ví dụ 2026-2027'); return;
    }
    if (isFirebase && (!firebaseSettingsWritable || !onSaveFirebaseSettings)) {
      toast.error('Chỉ owner được lưu cài đặt sau khi dữ liệu live và capabilities đã sẵn sàng.');
      return;
    }
    saveSettingsRef.current = true;
    setSettingsSaving(true);
    try {
    const previousSettings = loadSettings() || {};
    const { adminToken: _legacyToken, scriptUrl: _legacyScriptUrl, ...safeSettings } = previousSettings as any;
    if (isFirebase && onSaveFirebaseSettings) {
      try {
        await onSaveFirebaseSettings({
          defaultTuition: baseTuition,
          schoolYear,
          tuitionDueDay,
          bankId,
          bankAccount: accountNo,
          bankAccountName: accountName,
          zaloTemplate: tplContent,
        }, firebaseSettingsVersion);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Không lưu được settings/app.');
        return;
      }
    }
    setZaloTpl(tplContent);
    saveSettings({
      ...safeSettings,
      baseTuition, schoolYear, tuitionDueDay, zaloTpl: tplContent, bankId, accountNo, accountName,
      ...(!isFirebase ? { scriptUrl } : {}),
    });
    saveTemplates(templates);
    setLastSavedKey(currentSettingsKey);
    toast.success('Đã lưu cài đặt');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Chưa lưu được cài đặt. Nội dung đang nhập vẫn được giữ.');
    } finally {
      saveSettingsRef.current = false;
      setSettingsSaving(false);
    }
  };

  const handleSaveTpl = (t: ZaloTemplate) => {
    const exists = templates.find(x => x.id === t.id);
    const next = exists ? templates.map(x => x.id === t.id ? t : x) : [...templates, t];
    setTemplates(next); setActiveTplId(t.id); setTplContent(t.content); setShowTplModal(false); setEditingTpl(null); toast.success('Đã cập nhật bản nháp — nhấn Lưu cài đặt để hoàn tất');
  };
  const handleDeleteTpl = async () => {
    if (templates.length <= 1) { toast.error('Cần ít nhất 1 mẫu Zalo'); return; }
    if (!(await confirm('Xóa mẫu Zalo?', `Mẫu "${activeTpl?.name || ''}" sẽ bị xóa khỏi bản nháp cài đặt.`, 'danger'))) return;
    const next = templates.filter(t => t.id !== activeTplId);
    setTemplates(next); setActiveTplId(next[0].id); setTplContent(next[0].content); toast.success('Đã cập nhật bản nháp — nhấn Lưu cài đặt để hoàn tất');
  };

  /**
   * FIX: insertVar stale closure bug
   * Bug cũ: setTemplates dùng `tplContent` từ closure cũ → lần chèn thứ 2+ bị mất ký tự lần trước.
   * Fix: tính `newContent` trước, dùng chung cho cả 2 state updates.
   */
  const insertVar = (v: string) => {
    const newContent = tplContent + v;
    setTplContent(newContent);
    setTemplates(ts => ts.map(t => t.id === activeTplId ? { ...t, content: newContent } : t));
    setCopiedVar(v);
    setTimeout(() => setCopiedVar(''), 1200);
  };

  const activeTpl = templates.find(t => t.id === activeTplId);
  // FIX: xoá activeNav — computed nhưng không dùng ở đâu trong JSX

  const connText  = gsOk === true ? 'Đã kết nối dữ liệu' : gsOk === false ? 'Chưa kết nối được' : 'Đang kiểm tra...';
  const cacheTimeText = cacheMeta?.cachedAt
    ? new Date(cacheMeta.cachedAt).toLocaleString('vi-VN')
    : 'Chưa có thời gian bản lưu';
  const syncText =
    syncState === 'syncing' ? 'Đang đồng bộ'
      : syncState === 'cache' ? 'Đang dùng dữ liệu lưu gần nhất'
        : syncState === 'error' ? 'Chưa đồng bộ được'
          : syncState === 'fresh' ? 'Dữ liệu mới nhất'
            : 'Sẵn sàng';

  const healthRef = useRef<HTMLDivElement>(null);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const checkAttendance = async () => {
    if (!attendanceHistory || checking) return;
    setChecking(true);
    setCheckFailed(false);
    try { await attendanceHistory.load(true); }
    catch { setCheckFailed(true); }
    finally { setChecking(false); }
  };
  // Deferred rows are unknown, never missing attendance.
  const dataHealth = buildDataHealthReport({ students, classes: uClasses, payments, tlogs: attendanceHistory ? [] : tlogs, integrity, monthlySummaries });
  const healthIssues = dataHealth.issues.filter(issue => issue.count > 0);
  const technicalIssues = [
    ...settingIssues.map(issue => ({ key: `settings-${issue.label}`, label: issue.label, count: 1, tone: issue.tone, detail: issue.detail, remedy: 'Mở đúng nhóm cài đặt bên trên và bổ sung giá trị hợp lệ.' })),
    ...healthIssues,
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: isMobile ? 84 : 0 }}>
      <style>{`
        .settings-command-grid{display:grid;grid-template-columns:minmax(220px,1fr) auto;gap:12px;align-items:center}
        .settings-zalo-grid{display:grid;grid-template-columns:240px minmax(0,1fr);gap:14px;align-items:start}
        .settings-advanced summary{cursor:pointer;list-style:none}.settings-advanced summary::-webkit-details-marker{display:none}
        @media(max-width:767px){.settings-command-grid,.settings-zalo-grid{grid-template-columns:1fr}.settings-command-actions{justify-content:stretch!important}.settings-command-actions button{flex:1}}
      `}</style>

      <header style={{ borderRadius: 12, border: '1px solid #e2e8f0', background: 'white', overflow: 'hidden' }}>
        <div className="settings-command-grid" style={{ padding: isMobile ? 14 : 16 }}>
          <div>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Vận hành ứng dụng</p>
            <h2 style={{ margin: '4px 0 0', fontSize: isMobile ? 21 : 24, fontWeight: 950, color: '#0f172a' }}>Cài đặt</h2>
          </div>
          <div className="settings-command-actions" style={{ display: 'flex', justifyContent: isMobile ? 'stretch' : 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <Button size="sm" variant="outline" intent="neutral" onClick={() => {
              healthRef.current?.focus({ preventScroll: true });
              healthRef.current?.scrollIntoView({ block: 'start' });
            }}>Dữ liệu cần kiểm tra{technicalIssues.length ? ' · ' + technicalIssues.length + ' nhóm' : ''}</Button>
            <InfoPill tone={gsOk === true ? 'green' : gsOk === false ? 'amber' : 'slate'}>{connText}</InfoPill>
            <InfoPill tone={syncState === 'cache' ? 'amber' : syncState === 'error' ? 'amber' : syncState === 'fresh' ? 'green' : 'blue'}>{syncText}</InfoPill>
            <Button intent="neutral" variant="outline" size="sm" icon={<RefreshCw size={13} />} loading={saving} onClick={handleLoadData}>Tải lại dữ liệu</Button>
            <Button intent={hasUnsavedChanges ? 'primary' : 'success'} size="sm" icon={<Save size={13} />} loading={saving || settingsSaving} disabled={isFirebase && !firebaseSettingsWritable} onClick={() => { void handleSaveAll(); }}>
              {saving ? 'Đang lưu...' : hasUnsavedChanges ? 'Lưu thay đổi' : 'Đã lưu'}
            </Button>
          </div>
        </div>
      </header>

      {attention}
      <SCard icon={DollarSign} title="Học phí & thanh toán" accent="#059669">
        <div style={{ display: 'grid', gap: 16 }}>
          <FormGrid>
            <LField label="Mức học phí mặc định"><input type="number" value={baseTuition} onChange={e => setBaseTuition(Number(e.target.value))} placeholder="600000" style={INP} min={0} /></LField>
            <LField label="Niên khóa"><input value={schoolYear} onChange={e => setSchoolYear(e.target.value)} placeholder="2026-2027" style={INP} /></LField>
            <LField label="Hạn đóng cũ (lưu tương thích)"><input type="number" value={tuitionDueDay} onChange={e => setTuitionDueDay(Number(e.target.value))} placeholder="15" style={INP} min={1} max={31} /></LField>
          </FormGrid>
          <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>Công nợ theo kỳ lấy ngày đến hạn trên từng kỳ học phí và thỏa thuận. Quy tắc đếm buổi chỉ dùng khi đối chiếu dữ liệu cũ chưa có kỳ học phí; hạn đóng cũ không thay đổi ngày đến hạn của kỳ đã tạo.</p>
          <div style={{ borderTop: '1px solid #eef2f7', paddingTop: 16, display: 'grid', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 900, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Tài khoản nhận tiền</p>
            <FormGrid>
            <LField label="Mã ngân hàng" hint="VD: VCB, MBBank, TCB"><input value={bankId} onChange={e => setBankId(e.target.value)} placeholder="VCB" style={INP} /></LField>
              <LField label="Số tài khoản"><input value={accountNo} onChange={e => setAccountNo(e.target.value)} placeholder="1234567890" style={INP} /></LField>
              <LField label="Tên tài khoản"><input value={accountName} onChange={e => setAccountName(e.target.value)} placeholder="LOP TOAN NK" style={{ ...INP, textTransform: 'uppercase' }} /></LField>
            </FormGrid>
            <div><Button variant="outline" intent="primary" size="sm" icon={<Eye size={13} />} onClick={() => setShowQR(true)}>Xem thử QR VietQR</Button></div>
          </div>
        </div>
        <QRModal open={showQR} onClose={() => setShowQR(false)} bankId={bankId} accountNo={accountNo} accountName={accountName} />
      </SCard>

      <SCard icon={MessageSquare} title="Mẫu tin nhắn Zalo" accent="#06b6d4">
        <div className="settings-zalo-grid">
          <section style={{ display: 'grid', gap: 8, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Mẫu đang dùng</p>
            {templates.map(t => {
              const active = t.id === activeTplId;
              return <button key={t.id} type="button" onClick={() => setActiveTplId(t.id)} style={{ width: '100%', padding: '9px 11px', borderRadius: 9, border: `1.5px solid ${active ? '#06b6d4' : '#e2e8f0'}`, background: active ? '#ecfeff' : 'white', textAlign: 'left', cursor: 'pointer' }}><span style={{ display: 'block', fontSize: 13, fontWeight: 900, color: active ? '#0e7490' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span></button>;
            })}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              <Button size="sm" intent="primary" icon={<Plus size={13} />} onClick={() => { setEditingTpl(null); setShowTplModal(true); }}>Thêm</Button>
              <Button size="sm" intent="warning" variant="outline" icon={<Edit3 size={13} />} onClick={() => { setEditingTpl(activeTpl || null); setShowTplModal(true); }}>Sửa</Button>
            </div>
            {templates.length > 1 && <Button size="sm" intent="danger" variant="outline" icon={<Trash2 size={13} />} onClick={() => void handleDeleteTpl()}>Xóa mẫu</Button>}
          </section>
          <section style={{ display: 'grid', gap: 10, minWidth: 0 }}>
            <LField label="Nội dung mẫu"><textarea value={tplContent} onChange={e => { setTplContent(e.target.value); setTemplates(ts => ts.map(t => t.id === activeTplId ? { ...t, content: e.target.value } : t)); }} rows={9} style={{ ...INP, resize: 'vertical', minHeight: 224, lineHeight: 1.55 }} placeholder="Nội dung tin nhắn..." /></LField>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '8px 10px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b', marginRight: 2 }}>Chèn biến</span>
              {VARS.map(v => <button key={v} onClick={() => insertVar(v)} style={{ fontSize: 11, fontWeight: 800, fontFamily: 'monospace', padding: '6px 10px', border: '1px solid', borderRadius: 7, cursor: 'pointer', background: copiedVar === v ? '#10b981' : '#f8fafc', color: copiedVar === v ? 'white' : '#4338ca', borderColor: copiedVar === v ? '#10b981' : '#c7d2fe' }}>{copiedVar === v ? <Check size={10} /> : null}{v}</button>)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>Nội dung chỉ được copy/mở Zalo ở tab Tài chính, chưa gửi hàng loạt tự động.</p>
              <Button size="sm" variant="outline" intent="neutral" onClick={() => setShowPreview(v => !v)}>{showPreview ? 'Ẩn xem trước' : 'Xem trước'}</Button>
            </div>
          </section>
          {showPreview && <section style={{ gridColumn: '1 / -1', padding: 14, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}><p style={{ fontSize: 11, fontWeight: 900, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 8px' }}>Xem trước tin nhắn</p><p style={{ fontSize: 13, lineHeight: 1.65, color: '#334155', margin: 0, whiteSpace: 'pre-wrap' }}>{renderZaloPreview(tplContent)}</p></section>}
          <TemplateModal open={showTplModal} onClose={() => { setShowTplModal(false); setEditingTpl(null); }} initial={editingTpl} onSave={handleSaveTpl} />
        </div>
      </SCard>

      <div tabIndex={-1} ref={healthRef} style={{ scrollMarginTop: 80 }}>
      <SCard icon={DatabaseZap} title="Dữ liệu cần kiểm tra" accent={dataHealth.tone === 'danger' ? '#dc2626' : dataHealth.tone === 'warning' ? '#d97706' : '#059669'}>
        <p style={{ margin: '0 0 12px', color: '#64748b', fontSize: 12, lineHeight: 1.5 }}>Các vấn đề dữ liệu được gom tại đây để không làm gián đoạn màn nghiệp vụ. Mở từng nhóm để xem bản ghi liên quan và cách xử lý.</p>
        {attendanceHistory && <div style={{ marginBottom: 12, fontSize: 13 }}>
          <p role="status">{checkFailed ? 'Chưa tải đủ lịch sử. Vui lòng thử lại.' : checking ? 'Đang tải lịch sử điểm danh…' : 'Chưa kiểm tra toàn bộ lịch sử điểm danh.'}</p>
          <Button size="sm" variant="outline" loading={checking} onClick={checkAttendance}>{checkFailed ? 'Thử lại' : 'Kiểm tra điểm danh'}</Button>
        </div>}
        {!integrity?.financeReconciliation && <p style={{ fontSize: 13 }}>Chưa có biên bản đối soát học phí.</p>}
        {technicalIssues.length === 0 ? <p style={{ margin: 0, color: '#047857', fontSize: 13, fontWeight: 800 }}>Chưa phát hiện vấn đề trong phần đã kiểm tra.</p> : <div style={{ display: 'grid', gap: 8 }}>{technicalIssues.map(issue => <TechnicalIssueCard key={issue.key} issue={issue} onOpen={onTechnicalIssueTarget} />)}</div>}
      </SCard>

      </div>
      <details className="settings-advanced" style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: 'white' }}>
        <summary style={{ padding: '12px 14px', fontSize: 13, fontWeight: 900, color: '#334155' }}>Hệ thống & dữ liệu</summary>
        <div style={{ borderTop: '1px solid #eef2f7', padding: 14, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
          <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 9, background: '#f8fafc' }}><p style={{ fontSize: 13, fontWeight: 800, color: '#374151', margin: 0 }}>Dữ liệu lưu tạm khi mất mạng</p><p style={{ fontSize: 11, color: '#64748b', margin: '4px 0 10px' }}>Cập nhật: {cacheTimeText} · {cacheSize || '…'}</p><Button intent="danger" variant="outline" size="sm" icon={<Trash2 size={13} />} onClick={handleClearCache}>Xóa dữ liệu lưu tạm</Button></div>
          <div style={{ padding: 12, border: '1px solid #fecaca', borderRadius: 9, background: '#fffafa' }}><p style={{ fontSize: 13, fontWeight: 800, color: '#374151', margin: 0 }}>Dữ liệu trình duyệt</p><p style={{ fontSize: 11, color: '#64748b', margin: '4px 0 10px' }}>Đặt lại chỉ xóa cài đặt trên máy này, không xóa dữ liệu chính.</p><Button intent="danger" variant="outline" size="sm" onClick={handleResetSettings}>Đặt lại cài đặt</Button></div>
        </div>
      </details>

      <ConfirmDialog />
    </div>
  );
}
