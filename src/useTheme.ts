import { useEffect,useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import './styles.css';

import { imageThemeRuntime } from './theme/runtime';
import { markdownSettings } from './editor/markdownSettings';

type Theme = 'dark' | 'light';

let windowThemeUpdate = Promise.resolve();

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem('mosaicmind-theme') === 'dark' ? 'dark' : 'light',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mosaicmind-theme', theme);
    if (isTauri()) {
      windowThemeUpdate = windowThemeUpdate.catch(() => {}).then(() => getCurrentWindow().setTheme(theme));
      void windowThemeUpdate.catch((error: unknown) => console.error('无法同步窗口主题', error));
    }
  }, [theme]);
  useEffect(() => imageThemeRuntime(markdownSettings).mount(), []);
  return [theme, () => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))];
}
