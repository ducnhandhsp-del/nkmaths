import { Component, createContext, createElement, lazy, useContext, type ComponentType, type ReactNode } from 'react';

const RetryContext = createContext({});

export function isChunkLoadError(error: unknown) {
  const message = error instanceof Error ? error.name + ' ' + error.message : typeof error === 'string' ? error : '';
  return /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message);
}

// React.lazy caches rejected imports. Keep a stable component across Suspense
// renders, but give the failing boundary a fresh import on explicit retry.
export function retryableLazy<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const attempts = new WeakMap<object, ComponentType<P>>();
  return function Retryable(props: P) {
    const attempt = useContext(RetryContext);
    let View = attempts.get(attempt);
    if (!View) {
      View = lazy(load) as ComponentType<P>;
      attempts.set(attempt, View);
    }
    return createElement(View, props);
  };
}

type Failure = 'chunk' | 'runtime' | null;
const button = { minHeight: 44, padding: '8px 16px', borderRadius: 10, fontWeight: 700, cursor: 'pointer' };

export class AppErrorBoundary extends Component<{ children: ReactNode; fallbackLabel?: string }> {
  state = { failure: null as Failure, attempt: {} };

  static getDerivedStateFromError(error: unknown) {
    return { failure: isChunkLoadError(error) ? 'chunk' : 'runtime' };
  }

  render() {
    const { failure, attempt } = this.state;
    if (!failure) return <RetryContext.Provider value={attempt}>{this.props.children}</RetryContext.Provider>;
    return (
      <section role="alert" ref={node => { node?.scrollIntoView({ block: 'nearest' }); }} style={{ boxSizing: 'border-box', maxWidth: 420, margin: '20px auto', padding: 18, borderRadius: 14, background: '#fff', border: '1px solid #e2e8f0', color: '#0f172a' }}>
        <strong>{failure === 'chunk' ? 'Không tải được nội dung' : 'Đã xảy ra lỗi'}{this.props.fallbackLabel && ` · ${this.props.fallbackLabel}`}</strong>
        <p style={{ fontSize: 14, lineHeight: 1.5, color: '#475569', margin: '8px 0 14px' }}>
          {failure === 'chunk' ? 'Kiểm tra kết nối mạng rồi thử lại.' : 'Vui lòng thử lại.'} Tải lại trang có thể làm mất dữ liệu chưa lưu.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" style={{ ...button, background: '#4f46e5', border: 0, color: '#fff' }}
            onClick={() => this.setState({ failure: null, attempt: {} })}>Thử lại</button>
          <button type="button" style={{ ...button, background: '#fff', border: '1px solid #cbd5e1', color: '#334155' }}
            onClick={() => window.location.reload()}>Tải lại trang</button>
        </div>
      </section>
    );
  }
}
