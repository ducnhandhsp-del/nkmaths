import React, { useSyncExternalStore } from 'react';

export const MOBILE_VIEWPORT_QUERY = '(max-width: 767px)';

const listeners = new Set<() => void>();
let media: MediaQueryList | null = null;
let snapshot = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let focusedElement: Element | null = null;

const publish = () => {
  focusedElement?.removeEventListener('blur', publish);
  focusedElement = null;
  const next = media?.matches ?? false;
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach(listener => listener());
};

const schedulePublish = () => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const active = document.activeElement;
    const isEditing = active instanceof HTMLElement
      && (active.matches('input, select, textarea') || active.isContentEditable);
    if (isEditing) {
      focusedElement?.removeEventListener('blur', publish);
      focusedElement = active;
      focusedElement.addEventListener('blur', publish, { once: true });
      return;
    }
    publish();
  }, 120);
};

const ensureSource = () => {
  if (typeof window === 'undefined' || media) return;
  media = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  snapshot = media.matches;
  media.addEventListener('change', schedulePublish);
};

const subscribe = (listener: () => void) => {
  ensureSource();
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const getSnapshot = () => {
  if (typeof window === 'undefined') return false;
  ensureSource();
  return snapshot;
};

export function useIsMobileViewport() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

export function ResponsiveDataViews({
  desktop,
  mobile,
}: {
  desktop: React.ReactNode;
  mobile: React.ReactNode;
}) {
  return <>{useIsMobileViewport() ? mobile : desktop}</>;
}
