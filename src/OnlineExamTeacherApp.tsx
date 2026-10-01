import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ClipboardCheck, GraduationCap, LogOut, Menu, RefreshCw, X } from 'lucide-react';
import type { User } from 'firebase/auth';

import { invokeAdminCallable } from './firebase/callable';
import type { FirebaseClientConfig } from './firebase/config';

export type OnlineExamClass = { id: string; name: string };
export type OnlineExamAccess = {
  enabled: true;
  teacherId: string;
  classes: OnlineExamClass[];
  origin: string;
};

type AccessResponse = {
  enabled?: unknown;
  teacherId?: unknown;
  classes?: unknown;
  origin?: unknown;
};

type TicketResponse = {
  ticket?: unknown;
  origin?: unknown;
  expiresAtMs?: unknown;
};

function isExactSecureOrigin(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value;
  } catch {
    return false;
  }
}

export async function getOnlineExamAccess(config: FirebaseClientConfig): Promise<OnlineExamAccess | null> {
  if (config.environment !== 'staging') return null;
  const result = await invokeAdminCallable<Record<string, never>, AccessResponse>(config, 'getOnlineExamAccess', {});
  if (result.enabled !== true) return null;
  if (typeof result.teacherId !== 'string' || !result.teacherId || !isExactSecureOrigin(result.origin) || !Array.isArray(result.classes)) {
    throw new Error('Quyền Thi trực tuyến không hợp lệ.');
  }
  const classes = result.classes.map(item => {
    const value = item as Partial<OnlineExamClass> | null;
    if (!value || typeof value.id !== 'string' || !value.id || typeof value.name !== 'string' || !value.name) {
      throw new Error('Danh sách lớp Thi trực tuyến không hợp lệ.');
    }
    return { id: value.id, name: value.name };
  });
  if (classes.length === 0) return null;
  return { enabled: true, teacherId: result.teacherId, classes, origin: result.origin };
}

async function issueOnlineExamTicket(config: FirebaseClientConfig, expectedOrigin: string): Promise<string> {
  const result = await invokeAdminCallable<Record<string, never>, TicketResponse>(config, 'issueOnlineExamTicket', {});
  if (typeof result.ticket !== 'string' || !result.ticket || result.origin !== expectedOrigin ||
    typeof result.expiresAtMs !== 'number' || result.expiresAtMs <= Date.now() + 1000) {
    throw new Error('Vé đăng nhập Thi trực tuyến không hợp lệ.');
  }
  return result.ticket;
}

function ExamFrame({ config, access, classId }: { config: FirebaseClientConfig; access: OnlineExamAccess; classId: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const activeRef = useRef(true);
  const readyRef = useRef(false);
  const issuingRef = useRef(false);
  const awaitingAckRef = useRef(false);
  const lastTicketSentAtRef = useRef(0);
  const ackTimerRef = useRef<number | null>(null);
  const readyTimerRef = useRef<number | null>(null);
  const [status, setStatus] = useState<'waiting' | 'authenticating' | 'ready' | 'error'>('waiting');
  const [generation, setGeneration] = useState(0);
  const [listening, setListening] = useState(false);

  const clearTimers = useCallback(() => {
    if (ackTimerRef.current !== null) window.clearTimeout(ackTimerRef.current);
    if (readyTimerRef.current !== null) window.clearTimeout(readyTimerRef.current);
    ackTimerRef.current = null;
    readyTimerRef.current = null;
  }, []);

  const failClosed = useCallback(() => {
    clearTimers();
    if (activeRef.current) setStatus('error');
  }, [clearTimers]);

  const sendTicket = useCallback(async () => {
    if (!readyRef.current || issuingRef.current || awaitingAckRef.current || !iframeRef.current?.contentWindow || Date.now() - lastTicketSentAtRef.current < 10000) return;
    issuingRef.current = true;
    try {
      const ticket = await issueOnlineExamTicket(config, access.origin);
      if (!activeRef.current || !readyRef.current || !iframeRef.current?.contentWindow) return;
      iframeRef.current.contentWindow.postMessage({ type: 'LTNK_EXAM_TICKET', ticket, classId }, access.origin);
      lastTicketSentAtRef.current = Date.now();
      awaitingAckRef.current = true;
      setStatus(current => current === 'ready' ? current : 'authenticating');
      if (ackTimerRef.current !== null) window.clearTimeout(ackTimerRef.current);
      ackTimerRef.current = window.setTimeout(failClosed, 15000);
    } catch {
      failClosed();
    } finally {
      issuingRef.current = false;
    }
  }, [access.origin, classId, config, failClosed]);

  useLayoutEffect(() => {
    activeRef.current = true;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== access.origin || event.source !== iframeRef.current?.contentWindow) return;
      const payload = event.data as { type?: unknown; ok?: unknown } | null;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'NK_EXAM_READY') {
        readyRef.current = true;
        if (readyTimerRef.current !== null) window.clearTimeout(readyTimerRef.current);
        readyTimerRef.current = null;
        void sendTicket();
      } else if (payload.type === 'NK_EXAM_REFRESH') {
        void sendTicket();
      } else if (payload.type === 'NK_EXAM_SSO_RESULT') {
        if (!awaitingAckRef.current) return;
        awaitingAckRef.current = false;
        if (ackTimerRef.current !== null) window.clearTimeout(ackTimerRef.current);
        ackTimerRef.current = null;
        if (payload.ok === true) setStatus('ready');
        else failClosed();
      }
    };
    window.addEventListener('message', onMessage);
    setListening(true);
    // The child requests a refresh near 40 seconds; this is a fallback if it does not.
    const refresh = window.setInterval(() => {
      if (Date.now() - lastTicketSentAtRef.current >= 46000) void sendTicket();
    }, 10000);
    return () => {
      activeRef.current = false;
      readyRef.current = false;
      awaitingAckRef.current = false;
      window.removeEventListener('message', onMessage);
      window.clearInterval(refresh);
      clearTimers();
    };
  }, [access.origin, clearTimers, sendTicket, failClosed, generation]);

  const retry = () => {
    readyRef.current = false;
    issuingRef.current = false;
    awaitingAckRef.current = false;
    lastTicketSentAtRef.current = 0;
    clearTimers();
    setListening(false);
    setStatus('waiting');
    setGeneration(value => value + 1);
  };

  return (
    <div style={{ position: 'relative', minHeight: 'min(75dvh, 700px)', border: '1px solid #dbe2ea', borderRadius: 12, background: '#fff', overflow: 'hidden' }}>
      {status !== 'error' && listening && <iframe
        key={generation}
        ref={iframeRef}
        title="NK EXAM"
        src={`${access.origin}/?embedded=loptoannk`}
        referrerPolicy="no-referrer"
        allow="clipboard-write"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
        onLoad={() => {
          if (!readyRef.current) {
            setStatus('waiting');
            readyTimerRef.current = window.setTimeout(failClosed, 20000);
          }
        }}
        style={{ width: '100%', minHeight: 'min(75dvh, 700px)', border: 0, visibility: status === 'ready' ? 'visible' : 'hidden' }}
      />}
      {status !== 'ready' && <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 20, background: '#fff' }}>
        <div style={{ maxWidth: 360, textAlign: 'center' }}>
          <ClipboardCheck size={28} color="#4f46e5" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 16, fontWeight: 850, color: '#0f172a' }}>{status === 'error' ? 'Không thể mở Thi trực tuyến' : 'Đang kết nối Thi trực tuyến'}</div>
          <p style={{ margin: '8px 0 0', color: '#64748b', fontSize: 13, lineHeight: 1.5 }}>{status === 'error' ? 'Quyền truy cập hoặc phiên đăng nhập cần được xác minh lại.' : 'Vui lòng chờ xác minh phiên giáo viên.'}</p>
          {status === 'error' && <button type="button" onClick={retry} style={{ marginTop: 16, minHeight: 38, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 8, border: '1px solid #c7d2fe', borderRadius: 8, background: '#eef2ff', color: '#3730a3', fontWeight: 800, cursor: 'pointer' }}><RefreshCw size={15} /> Thử lại</button>}
        </div>
      </div>}
    </div>
  );
}

export function OnlineExamTab({ config, access }: { config: FirebaseClientConfig; access: OnlineExamAccess }) {
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const selectedClass = access.classes.find(item => item.id === selectedClassId);
  const accessKey = JSON.stringify([access.teacherId, access.origin, access.classes.map(item => item.id).sort()]);

  return <section style={{ maxWidth: 1500, margin: '0 auto', display: 'grid', gap: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>Lớp Toán NK / Thi trực tuyến{selectedClass ? ` / ${selectedClass.name}` : ''}</div>
        <h1 style={{ margin: '5px 0 0', fontSize: 22, fontWeight: 850, color: '#0f172a' }}>{selectedClass ? selectedClass.name : 'Thi trực tuyến'}</h1>
      </div>
      {selectedClass && <button type="button" onClick={() => setSelectedClassId(null)} style={{ minHeight: 38, display: 'inline-flex', alignItems: 'center', gap: 7, padding: '0 12px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', color: '#334155', fontWeight: 750, cursor: 'pointer' }}><ArrowLeft size={16} /> Danh sách lớp</button>}
    </div>
    {selectedClass ? <ExamFrame key={`${accessKey}:${selectedClass.id}`} config={config} access={access} classId={selectedClass.id} /> : <div style={{ background: '#fff', border: '1px solid #dbe2ea', borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid #e2e8f0', fontWeight: 800, color: '#334155' }}>Lớp được phân công</div>
      <div style={{ display: 'grid' }}>{access.classes.map(item => <button key={item.id} type="button" onClick={() => setSelectedClassId(item.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 54, padding: '10px 16px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', color: '#0f172a', textAlign: 'left', cursor: 'pointer' }}><GraduationCap size={18} color="#4f46e5" /><span style={{ flex: 1, fontWeight: 750 }}>{item.name}</span><span style={{ color: '#64748b', fontSize: 12 }}>Mở lớp →</span></button>)}</div>
    </div>}
  </section>;
}

export function OnlineExamTeacherApp({ user, config, access, onSignOut }: { user: User; config: FirebaseClientConfig; access: OnlineExamAccess; onSignOut: () => void | Promise<void> }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const name = user.displayName || user.email || 'Giáo viên';
  useEffect(() => {
    if (window.location.pathname !== '/app/thi-truc-tuyen') window.history.replaceState(null, '', '/app/thi-truc-tuyen');
  }, []);
  return <div style={{ minHeight: '100dvh', background: '#f0f2f8', color: '#0f172a', fontFamily: 'inherit' }}>
    <header style={{ minHeight: 62, padding: '0 18px', display: 'flex', alignItems: 'center', gap: 14, background: '#1e1b4b', color: '#fff' }}>
      <button type="button" onClick={() => setMenuOpen(value => !value)} aria-label="Mở menu" style={{ width: 38, height: 38, display: 'grid', placeItems: 'center', border: 0, borderRadius: 8, background: 'rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer' }}>{menuOpen ? <X size={19} /> : <Menu size={19} />}</button>
      <GraduationCap size={22} />
      <strong style={{ flex: 1, fontSize: 15, letterSpacing: '0.02em' }}>LỚP TOÁN NK</strong>
      <span style={{ fontSize: 12, fontWeight: 700, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      <button type="button" onClick={() => { void onSignOut(); }} title="Đăng xuất Google" aria-label="Đăng xuất Google" style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', border: 0, borderRadius: 8, background: 'rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer' }}><LogOut size={17} /></button>
    </header>
    {menuOpen && <nav style={{ position: 'absolute', zIndex: 10, top: 62, left: 16, width: 220, padding: 8, border: '1px solid #dbe2ea', borderRadius: 10, background: '#fff', boxShadow: '0 12px 30px rgba(15,23,42,0.14)' }}><button type="button" onClick={() => setMenuOpen(false)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, minHeight: 42, padding: '0 10px', border: 0, borderRadius: 7, background: '#eef2ff', color: '#3730a3', fontWeight: 800, cursor: 'pointer' }}><ClipboardCheck size={17} /> Thi trực tuyến</button></nav>}
    <main style={{ padding: '22px clamp(14px, 3vw, 30px) 36px' }}><OnlineExamTab config={config} access={access} /></main>
  </div>;
}
