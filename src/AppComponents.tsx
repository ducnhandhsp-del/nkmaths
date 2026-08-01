import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { colors } from './ds';

export type MobileActionFabAction = {
  key: string;
  label: string;
  icon?: React.ReactNode;
  tone?: 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'zalo';
  onClick: () => void;
};

const FAB_TONES: Record<NonNullable<MobileActionFabAction['tone']>, { bg: string; color: string; border: string }> = {
  primary: { bg: colors.primary[50], color: colors.primary[500], border: colors.primary[200] },
  success: { bg: colors.success[50], color: colors.success[600], border: colors.success[200] },
  warning: { bg: colors.warning[50], color: colors.warning[600], border: colors.warning[200] },
  danger: { bg: colors.danger[50], color: colors.danger[500], border: colors.danger[200] },
  neutral: { bg: colors.neutral[50], color: colors.neutral[700], border: colors.neutral[200] },
  zalo: { bg: '#ecfeff', color: '#0891b2', border: '#a5f3fc' },
};

export function MobileActionFab({
  actions,
  label = 'Thao tác nhanh',
  variant = 'floating',
}: {
  actions: MobileActionFabAction[];
  label?: string;
  variant?: 'floating' | 'inline';
}) {
  const [open, setOpen] = useState(false);
  const activeActions = actions.filter(action => typeof action.onClick === 'function');

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (activeActions.length === 0) return null;

  if (variant === 'inline') {
    return (
      <div className="ltn-mobile-action-inline print:hidden" aria-label={label}>
        {activeActions.map(action => {
          const tone = FAB_TONES[action.tone || 'primary'];
          return (
            <button
              key={action.key}
              type="button"
              className="ltn-mobile-inline-action"
              onClick={action.onClick}
              style={{ borderColor: tone.border, color: tone.color, background: tone.bg }}
            >
              <span className="ltn-mobile-fab-action-icon">{action.icon}</span>
              <span>{action.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="ltn-mobile-action-fab print:hidden">
      {open && (
        <button
          type="button"
          className="ltn-mobile-fab-backdrop"
          aria-label="Đóng thao tác nhanh"
          onClick={() => setOpen(false)}
        />
      )}
      <div className={`ltn-mobile-fab-menu ${open ? 'open' : ''}`} aria-hidden={!open}>
        {activeActions.map(action => {
          const tone = FAB_TONES[action.tone || 'primary'];
          return (
            <button
              key={action.key}
              type="button"
              className="ltn-mobile-fab-action"
              onClick={() => {
                setOpen(false);
                action.onClick();
              }}
              style={{ borderColor: tone.border, color: tone.color, background: tone.bg }}
            >
              <span className="ltn-mobile-fab-action-icon">{action.icon}</span>
              <span>{action.label}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="ltn-mobile-fab-main"
        aria-label={open ? 'Đóng thao tác nhanh' : label}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        {open ? <X size={22} /> : <Plus size={24} />}
      </button>
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallbackLabel?: string },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div style={{ padding: '32px 20px', textAlign: 'center', background: '#FFF1F2', border: '1.5px solid #FECACA', borderRadius: 12 }}>
        <p style={{ fontSize: 24, margin: '0 0 8px' }}>⚠️</p>
        <p style={{ fontSize: 14, fontWeight: 700, color: '#BE123C', margin: '0 0 6px' }}>
          {this.props.fallbackLabel || 'Lỗi'} — Đã xảy ra lỗi
        </p>
        <p style={{ fontSize: 12, color: '#64748B', margin: 0 }}>{this.state.message}</p>
        <button
          type="button"
          onClick={() => this.setState({ hasError: false, message: '' })}
          style={{ marginTop: 14, padding: '7px 16px', background: '#4F46E5', color: 'white', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
        >
          Thử lại
        </button>
      </div>
    );
  }
}
