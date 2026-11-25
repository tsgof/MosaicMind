import { useSyncExternalStore } from 'react';

const breakpoint = '(max-width: 1050px)';
const isNarrow = () => window.matchMedia(breakpoint).matches;
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(breakpoint);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};

export const useNarrowLibrary = () => useSyncExternalStore(subscribe, isNarrow);

export function focusLibraryExit(documentOpened: boolean) {
  requestAnimationFrame(() => {
    if (document.querySelector('dialog[open]')) return;
    const tab = document.querySelector<HTMLElement>('.document-tab-select[aria-selected="true"]');
    const trigger = document.querySelector<HTMLElement>(
      '[aria-controls="workspace-navigation"][aria-expanded="false"]',
    );
    const search = document.querySelector<HTMLElement>('[data-project-library-search]');
    (documentOpened && tab?.getClientRects().length ? tab : trigger ?? search)?.focus();
  });
}
