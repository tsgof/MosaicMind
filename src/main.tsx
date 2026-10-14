import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listenForWorkspaceClose } from './lifecycle/closeWorkspace';
import { App } from './App';
import { openRepository, openBackupService, openLibraryRepository } from './repositories/openRepository';
import type { BackupService } from './BackupPanel';
import type { LibraryRepository } from './repositories/libraryRepository';
import { createWorkspaceStore, type WorkspaceStore } from './state/workspace';
import './styles.css';

export function Bootstrap() {
  const [store, setStore] = useState<WorkspaceStore | null>(null);
  const [backups, setBackups] = useState<BackupService | undefined>();
  const [library, setLibrary] = useState<LibraryRepository | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let current: WorkspaceStore | null = null;
    let unlisten: (() => void) | undefined;
    if (!isTauri()) {
      setError('请通过 MosaicMind 桌面应用启动。本地 SQLite 数据库仅在桌面环境中可用。');
      return;
    }
    void (async () => {
      try {
        const repository = await openRepository();
        const library = await openLibraryRepository();
        const backupService = await openBackupService();
        current = createWorkspaceStore(repository);
        try {
          unlisten = await listenForWorkspaceClose(current, getCurrentWindow());
        } catch {
          if (!cancelled) setError('无法注册关闭保护，工作区尚未开放编辑。请重试或检查桌面窗口权限。');
          return;
        }
        if (cancelled) { unlisten(); current.getState().dispose(); return; }
        await current.getState().initialize();
        if (!cancelled) { setBackups(backupService); setLibrary(library); setStore(current); setError(null); }
        else current.getState().dispose();
      } catch {
        if (!cancelled) setError('无法打开本地数据库。请检查磁盘空间与文件权限，然后重试。');
      }
    })();
    return () => { cancelled = true; unlisten?.(); current?.getState().dispose(); };
  }, [attempt]);

  if (store) return <App store={store} backups={backups} library={library} />;
  return <div className="boot-screen" role="status"><h1>MosaicMind</h1><p>{error ?? '正在打开本地工作区…'}</p>{error && isTauri() && <button type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>重试</button>}</div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Bootstrap /></StrictMode>);
