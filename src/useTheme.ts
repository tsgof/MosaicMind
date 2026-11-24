import { useEffect, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import './styles.css';
import { imageThemeRuntime } from './theme/runtime';
import { markdownSettings } from './editor/markdownSettings';

type Theme = 'dark' | 'light';
export type ThemePreference = Theme | 'system';
let windowThemeUpdate = Promise.resolve();
const query = '(prefers-color-scheme: dark)';
export function useTheme(): [Theme, () => void, ThemePreference, (theme: ThemePreference) => void] {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    const stored = localStorage.getItem('mosaicmind-theme');
    return stored === 'dark' || stored === 'system' ? stored : 'light';
  });
  const [dark, setDark] = useState(() => window.matchMedia?.(query).matches ?? false);
  const theme = preference === 'system' ? dark ? 'dark' : 'light' : preference;
  useEffect(() => {
    const media = window.matchMedia?.(query);
    const update = () => setDark(media?.matches ?? false);
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  useEffect(() => { localStorage.setItem('mosaicmind-theme', preference); }, [preference]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (isTauri()) {
      windowThemeUpdate = windowThemeUpdate.catch(() => {}).then(() => getCurrentWindow().setTheme(theme));
      void windowThemeUpdate.catch((error: unknown) => console.error('无法同步窗口主题', error));
    }
  }, [theme]);
  useEffect(() => imageThemeRuntime(markdownSettings).mount(), []);
  return [theme, () => setPreference(theme === 'dark' ? 'light' : 'dark'), preference, setPreference];
}
