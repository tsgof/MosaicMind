import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CherryEditorPanelModel as Model } from '/src/editor/cherry/CherryEditorPanel';
import type { DisplayMode } from '/src/editor/cherry/markdownDisplayModeOptions';
import { proseSelection, selectionChangedEvent } from '/src/editor/cherry/markdownSelectionTarget';
import { busy, focus, snap, valid, target, applyLink, offerSample, type Snap } from './actions';
import './chrome.css';
const q =
  location.pathname === '/docs/audit/markdown-workspace-lab/fixture/index.html'
    ? new URLSearchParams(location.search).get('v') || ''
    : '';
export const variant = ['A', 'B', 'C', 'D'].includes(q) ? q : '';
const names = {
  h2: '二级标题 H2',
  task: '任务列表',
  bold: '加粗',
  link: '添加链接',
  table: '新建表格',
  image: '插入图片',
  editLink: '修改此链接',
  editTable: '编辑此表格',
  editImage: '调整此图片',
};
type Act = keyof typeof names;
const groups: [string, Act[]][] = [
  ['段落', ['h2', 'task']],
  ['文字', ['bold', 'link']],
  ['插入', ['table', 'image']],
  ['当前对象', ['editLink', 'editTable', 'editImage']],
];
const title = { A: '写作动作', B: '正文动作', C: '段落与文字', D: '选择动作' }[variant] || '';
export function LabChrome({ model: m }: { model: Model }) {
  const [menu, setMenu] = useState(''),
    [scope, setScope] = useState('段落'),
    [query, search] = useState('');
  const [field, setField] = useState<Act | null>(null),
    [url, setUrl] = useState(''),
    [err, error] = useState('');
  const [pin, setPin] = useState<Act | null>(null),
    [point, anchor] = useState<{ left: number; top: number } | null>(null);
  const root = useRef<HTMLDivElement>(null),
    saved = useRef<Snap>(null),
    origin = useRef<Snap>(null),
    prevMode = useRef<DisplayMode>('source');
  const fieldComposing = useRef(false);
  const readingStart = useRef<Snap>(null);
  const current = useRef(m);
  current.current = m;
  const writable = !m.disabled && m.mode !== 'preview',
    panelBusy = m.tableOpen !== null || m.imageOpen !== null;
  const leave = (restore = true) => {
    setMenu('');
    setField(null);
    error('');
    if (restore) focus(m);
  };
  const enter = (where: string) => {
    if (!writable || busy(m) || panelBusy || document.querySelector('dialog[open]')) return;
    saved.current = snap(m);
    setScope(target(m).kind);
    setField(null);
    error('');
    search('');
    setMenu(where);
  };
  const mode = (next: DisplayMode) => {
    if (busy(m) || panelBusy) return;
    if (m.mode !== 'preview' && next === 'preview') {
      prevMode.current = m.mode;
      readingStart.current = snap(m);
    }
    leave(false);
    setPin(null);
    m.changeMode(next);
  };
  const can = (a: Act, kind = scope) =>
    !(
      !writable ||
      panelBusy ||
      kind === '不支持' ||
      (a === 'editTable' && kind !== '表格') ||
      (a === 'editImage' && kind !== '图片') ||
      (a === 'editLink' && kind !== '链接') ||
      (a === 'link' && (kind !== '选中文字' || !m.view.current || !proseSelection(m.view.current.state))) ||
      (['h2', 'task', 'table', 'image', 'bold'].includes(a) && ['表格', '图片', '链接'].includes(kind))
    );
  const run = (a: Act, repeat = false) => {
    if (!valid(m, repeat ? snap(m) : saved.current) || !can(a, target(m).kind)) {
      leave();
      m.setNotice('目标已变或不可修改；请重新选择。');
      return;
    }
    if (a === 'link' || a === 'editLink') {
      setField(a);
      setUrl(a === 'editLink' ? target(m).link?.url || '' : '');
      error('');
      return;
    }
    leave(false);
    if (a === 'editTable' || a === 'editImage') {
      m.openObjectAtCaret();
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('.markdown-table-editor button,.markdown-image-editor button')
          ?.focus(),
      );
    } else if (a === 'image') offerSample(m);
    else if (a === 'h2') m.run({ kind: 'heading', level: 2 });
    else m.run({ kind: 'basic', command: a });
  };
  const confirm = () => {
    if (fieldComposing.current) return;
    if (!valid(m, saved.current)) {
      leave();
      m.setNotice('目标已变，未提交链接。');
      return;
    }
    try {
      applyLink(m, url);
      leave();
    } catch (e) {
      error(String((e as Error).message));
    }
  };
  useLayoutEffect(() => {
    if (menu)
      root.current
        ?.querySelector<HTMLInputElement>(field ? '[aria-label="链接地址"]' : '[aria-label="筛选正文动作"]')
        ?.focus();
  }, [menu, field]);
  useEffect(() => {
    setMenu('');
    setField(null);
    setPin(null);
  }, [m.mode, m.disabled]);
  useEffect(() => {
    const old = readingStart.current;
    if (m.mode === 'preview' || !old) return;
    readingStart.current = null;
    if (m.mode !== old.mode || !valid(m, old)) return;
    // Wait for Cherry's display reconfiguration and CM's subsequent geometry pass.
    // New user input cancels restoration; never undo an intervening navigation.
    let frame = 0;
    const ac = new AbortController(),
      stop = () => {
        cancelAnimationFrame(frame);
        ac.abort();
      };
    for (const name of ['pointerdown', 'wheel', 'keydown'])
      window.addEventListener(name, stop, { capture: true, signal: ac.signal });
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (valid(current.current, old)) {
          focus(current.current);
          old.v.scrollDOM.scrollTop = old.top;
        }
        stop();
      });
    });
    return stop;
  }, [m.mode]);
  useEffect(() => {
    const p = m.panel.current;
    if (!p) return;
    const sync = () => {
      if (variant !== 'A') return;
      if (busy(m) || !m.canEdit.current || panelBusy) {
        anchor(null);
        return;
      }
      const v = m.view.current;
      if (!v) return;
      let pos = v.coordsAtPos(v.state.selection.main.head),
        box = v.dom.getBoundingClientRect();
      if (!pos || pos.top < box.top || pos.bottom > box.bottom) {
        anchor(null);
        return;
      }
      // Dedicated gutter; never paint over text. Collapse to fixed entry when too narrow.
      anchor(box.width >= 290 ? { left: box.left + 3, top: pos.top } : null);
      setScope(target(m).kind);
    };
    let frame = requestAnimationFrame(sync);
    const queue = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    const dismiss = (e: Event) => {
      if ((e.target as HTMLElement).closest('.markdown-source')) {
        anchor(null);
        setMenu('');
        setField(null);
      }
    };
    p.addEventListener(selectionChangedEvent, queue);
    p.addEventListener('scroll', queue, true);
    p.addEventListener('compositionstart', dismiss, true);
    window.addEventListener('resize', queue);
    const ro = new ResizeObserver(queue);
    ro.observe(p);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      p.removeEventListener(selectionChangedEvent, queue);
      p.removeEventListener('scroll', queue, true);
      p.removeEventListener('compositionstart', dismiss, true);
      window.removeEventListener('resize', queue);
    };
  }, [m.mode, m.disabled, panelBusy]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        fieldComposing.current ||
        e.isComposing ||
        e.keyCode === 229 ||
        busy(m) ||
        document.querySelector('dialog[open]') ||
        !m.panel.current?.contains(el)
      )
        return;
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'f' &&
        !el.closest('.markdown-find') &&
        m.mode !== 'preview'
      )
        origin.current = snap(m);
      if (e.key === 'Escape' && el.closest('.markdown-find') && origin.current) {
        const old = origin.current;
        origin.current = null;
        queueMicrotask(() => {
          if (valid(current.current, old, false)) {
            old.v.dispatch({ selection: old.sel });
            old.v.scrollDOM.scrollTop = old.top;
            focus(current.current);
          }
        });
        return;
      }
      if (e.key === 'Escape' && (menu || pin)) {
        e.preventDefault();
        e.stopPropagation();
        if (!menu) setPin(null);
        leave();
        return;
      }
      if (el.closest('.markdown-source') && e.altKey && e.key === 'F10') {
        e.preventDefault();
        e.stopPropagation();
        enter('全部');
        return;
      }
      if (el.closest('.markdown-source') && variant === 'D' && pin && e.altKey && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        run(pin, true);
      }
    };
    const outside = (e: PointerEvent) => {
      if (menu && !root.current?.contains(e.target as Node)) leave(false);
    };
    const guard = (e: Event) => {
      if (busy(m) && root.current?.contains(e.target as Node)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    for (const n of ['pointerdown', 'mousedown', 'click']) window.addEventListener(n, guard, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', outside, true);
      for (const n of ['pointerdown', 'mousedown', 'click']) window.removeEventListener(n, guard, true);
    };
  });
  const open = (where: string) => (menu === where ? leave() : enter(where));
  const groupsShown = groups.filter(
    ([g]) =>
      variant !== 'C' ||
      menu === '全部' ||
      (menu === '插入' ? g === '插入' : menu === '对象' ? g === '当前对象' : ['段落', '文字'].includes(g)),
  );
  const locator = () => {
    origin.current = snap(m);
    leave(false);
    m.find();
  };
  return (
    <div
      ref={root}
      onCompositionStart={() => {
        fieldComposing.current = true;
      }}
      onCompositionEnd={() => {
        fieldComposing.current = false;
      }}
      className={'lab-chrome lab-' + variant}
      data-lab={variant}
    >
      <div className="lab-line">
        <div className="lab-doc">{m.context}</div>
        {m.compatibleInput && <small>兼容输入</small>}
        {variant === 'C' ? (
          <div className="lab-tasks" aria-label="当前任务">
            {(
              [
                ['写作', prevMode.current === 'live' ? 'live' : 'source'],
                ['校对', 'split'],
                ['阅读', 'preview'],
              ] as const
            ).map(([l, id]) => (
              <button key={l} aria-pressed={m.mode === id} onClick={() => mode(id)}>
                {l}
              </button>
            ))}
          </div>
        ) : (
          <label className="lab-mode">
            <span>显示</span>
            <select aria-label="正文显示" value={m.mode} onChange={(e) => mode(e.target.value as DisplayMode)}>
              {[
                ['source', '编辑源码'],
                ['split', '编辑并对照'],
                ['live', '就地排版'],
                ['preview', '阅读（只读）'],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        )}
        <button onClick={locator}>查找正文</button>
        {writable && variant !== 'C' && (
          <button
            className="lab-primary"
            aria-label={title}
            aria-expanded={!!menu}
            disabled={panelBusy}
            onClick={() => open('全部')}
          >
            {title}
            {variant === 'B' && <small>标题 / 插入</small>}
          </button>
        )}
        {!writable && (
          <>
            <strong className="lab-state">只读</strong>
            {m.mode === 'preview' && !m.disabled && variant !== 'C' && (
              <button onClick={() => mode(prevMode.current)}>继续写作</button>
            )}
          </>
        )}
      </div>
      {variant === 'C' && writable && (
        <div className="lab-sub">
          <button disabled={panelBusy} onClick={() => open('段落')}>
            {title}
          </button>
          <button disabled={panelBusy} onClick={() => open('插入')}>
            插入对象
          </button>
          <button disabled={panelBusy} onClick={() => open('对象')}>
            当前对象
          </button>
          {m.mode !== 'split' && (
            <label>
              写作显示{' '}
              <select
                aria-label="写作显示"
                value={m.mode}
                onChange={(e) => {
                  prevMode.current = e.target.value as DisplayMode;
                  mode(prevMode.current);
                }}
              >
                <option value="source">源码</option>
                <option value="live">即时排版</option>
              </select>
            </label>
          )}
        </div>
      )}
      {variant === 'D' && writable && (
        <div className="lab-sub">
          <span>复用席</span>
          {pin ? (
            <>
              <button onClick={() => run(pin, true)}>应用：{names[pin]}</button>
              <kbd>Alt ↵</kbd>
              <button
                onClick={() => {
                  setPin(null);
                  focus(m);
                }}
              >
                结束复用
              </button>
            </>
          ) : (
            <small>未固定动作。选择动作后，可在不同段落逐次应用。</small>
          )}
        </div>
      )}
      {variant === 'A' && writable && point && !panelBusy && !menu && (
        <button
          className="lab-gutter"
          style={point}
          aria-label={'操作：' + scope}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => enter('行旁')}
        >
          {scope === '段落' || scope === '空段落' ? '＋' : scope === '选中文字' ? '字' : '⋯'}
        </button>
      )}
      {menu && writable && (
        <section
          className={'lab-sheet' + (menu === '行旁' && point ? ' local' : '')}
          style={
            menu === '行旁' && point
              ? { top: Math.min(point.top + 28, innerHeight - 300), left: Math.min(point.left, innerWidth - 290) }
              : undefined
          }
          aria-label="正文动作册"
        >
          <header>
            <strong>{field ? names[field] : menu === '行旁' ? '此处可做' : title}</strong>
            <span>目标 · {scope}</span>
            <button onClick={() => leave()} aria-label="关闭动作">
              关闭 <kbd>Esc</kbd>
            </button>
          </header>
          {field ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                confirm();
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) {
                  if (e.key === 'Enter') e.preventDefault();
                  e.stopPropagation();
                }
              }}
            >
              <label>
                链接地址
                <input
                  aria-label="链接地址"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://"
                />
              </label>
              <button type="submit">应用链接</button>
              <button type="button" onClick={() => leave()}>
                取消
              </button>
              {err && <span role="alert">{err}</span>}
            </form>
          ) : (
            <>
              <input
                aria-label="筛选正文动作"
                placeholder="查找动作，如：标题、图片"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (!e.nativeEvent.isComposing && e.keyCode !== 229 && e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    const matches = root.current?.querySelectorAll<HTMLButtonElement>(
                      '.lab-row button:enabled:not([aria-label^=固定])',
                    );
                    if (query.trim() && matches?.length === 1) matches[0]?.click();
                  }
                }}
              />
              {groupsShown.map(([g, acts]) => {
                const rows = acts.filter(
                  (a) =>
                    (!query || names[a].toLowerCase().includes(query.toLowerCase())) &&
                    (variant === 'B' || !a.startsWith('edit') || can(a)),
                );
                return rows.length ? (
                  <div key={g} className="lab-row">
                    <small>{g}</small>
                    <div>
                      {rows.map((a) => (
                        <React.Fragment key={a}>
                          <button disabled={!can(a)} onClick={() => run(a)}>
                            {names[a]}
                          </button>
                          {variant === 'D' && ['h2', 'task', 'bold'].includes(a) && (
                            <button
                              aria-label={'固定' + names[a]}
                              onClick={() => {
                                setPin(a);
                                leave();
                              }}
                            >
                              固定
                            </button>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ) : null;
              })}
            </>
          )}
        </section>
      )}
    </div>
  );
}
