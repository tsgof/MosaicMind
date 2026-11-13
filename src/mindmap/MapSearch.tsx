import { VectorField } from '../ui/VectorField';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { protectedKey } from './keyboard';
import type { MindmapWorkspace } from './workspace';
export function MapSearch({ workspace }: { workspace: MindmapWorkspace }) {
  const search = workspace.search,
    s = useStore(search.store),
    session = useStore(workspace.store, (state) => (state.activeId ? state.sessions[state.activeId] : undefined));
  const [text, setText] = useState(s.query),
    [top, setTop] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null),
    composing = useRef(false),
    epoch = useRef(0);
  useEffect(() => {
    if (!composing.current) setText(s.query);
  }, [s.query]);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (s.active < 0 || !list.current) return;
    const el = list.current;
    if (s.active * 40 < el.scrollTop) el.scrollTop = s.active * 40;
    else if ((s.active + 1) * 40 > el.scrollTop + el.clientHeight) el.scrollTop = (s.active + 1) * 40 - el.clientHeight;
    setTop(el.scrollTop);
  }, [s.active]);
  const start = Math.max(0, Math.floor(top / 40) - 3),
    indices = Array.from({ length: Math.min(14, Math.max(0, s.ids.length - start)) }, (_, i) => start + i);
  if (s.active >= 0 && !indices.includes(s.active)) indices.push(s.active);
  const byId = useMemo(
    () =>
      new Map(
        session?.document.topics.map((t) => [
          t.id,
          session.edit?.topicId === t.id ? { ...t, text: session.edit.text } : t,
        ]),
      ),
    [session?.document, session?.edit],
  );
  const total = s.phase === 'ready' ? s.ids.length : 0;
  const blocked = !!session?.edit || !!session?.composing;
  return (
    <section
      className="map-search"
      aria-label="图内搜索"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, composing.current || !!session?.composing))
          return;
        if (e.key === 'Escape') {
          e.preventDefault();
          search.close();
        }
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (
            (e.target as HTMLElement).tagName === 'BUTTON' ||
            ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'checkbox')
          )
            return;
          e.preventDefault();
          search.next(e.key === 'ArrowUp' || e.shiftKey ? -1 : 1);
        }
      }}
    >
      <div className="map-search-controls">
        <VectorField
          ref={input}
          aria-label="图内搜索主题文字"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={`map-search-results-${s.sessionId}`}
          aria-activedescendant={s.active >= 0 ? `map-search-result-${s.requestId}-${s.active}` : undefined}
          aria-describedby="map-search-rules"
          value={text}
          maxLength={4096}
          onChange={(e) => {
            setText(e.target.value);
            if (!composing.current) search.query(e.target.value);
          }}
          onCompositionStart={() => {
            epoch.current++;
            composing.current = true;
            search.cancel();
          }}
          onCompositionEnd={(e) => {
            const value = e.currentTarget.value,
              token = ++epoch.current;
            setTimeout(() => {
              if (epoch.current === token && input.current?.isConnected) {
                composing.current = false;
                search.query(value);
              }
            }, 0);
          }}
        />
        <VectorButton
          type="button"
          disabled={!total || blocked}
          onClick={() => search.next(-1)}
          aria-label="上一个搜索结果"
        >
          ↑
        </VectorButton>
        <VectorButton
          type="button"
          disabled={!total || blocked}
          onClick={() => search.next(1)}
          aria-label="下一个搜索结果"
        >
          ↓
        </VectorButton>
        <VectorButton
          type="button"
          onClick={() => search.cancel()}
          disabled={s.phase !== 'searching' || composing.current}
        >
          取消查询
        </VectorButton>
        <VectorButton
          type="button"
          onClick={() => search.query(text)}
          disabled={s.phase !== 'cancelled' && s.phase !== 'error'}
        >
          重试查询
        </VectorButton>
        <VectorButton
          type="button"
          aria-label="关闭图内搜索"
          onClick={() => {
            if (!composing.current) search.close();
          }}
        >
          ×
        </VectorButton>
      </div>
      <div className="map-search-options">
        <VectorCopy as="label">
          <VectorToggle
            type="checkbox"
            checked={s.notes}
            disabled={composing.current}
            onChange={(e) => search.query(text, { notes: e.target.checked })}
          />
          包含备注
        </VectorCopy>
        <VectorCopy as="label">
          <VectorToggle
            type="checkbox"
            checked={s.caseSensitive}
            disabled={composing.current}
            onChange={(e) => search.query(text, { caseSensitive: e.target.checked })}
          />
          区分大小写
        </VectorCopy>
      </div>
      <VectorCopy as="p" id="map-search-rules">
        主题文字字面子串匹配，默认忽略大小写；不分词、不用正则、不归一化。每主题计一项，包含折叠后代和自由主题；不搜索关系标签、导图名称。Enter
        / ↑↓ 切换，Esc 退出。
      </VectorCopy>
      <VectorCopy as="p" role="status" aria-live="polite" aria-atomic="true">
        {s.phase === 'searching'
          ? `搜索中 ${s.processed}/${s.total}`
          : s.phase === 'cancelled'
            ? '查询已取消，可重试'
            : (s.error ??
              `${total} 个主题结果${s.active >= 0 ? `，当前第 ${s.active + 1} 项：${byId.get(s.ids[s.active]!)?.text || '空主题'}` : ''}`)}
        {blocked ? '；请先完成主题编辑，再定位结果（草稿已保留）' : ''}
      </VectorCopy>
      <div
        ref={list}
        id={`map-search-results-${s.sessionId}`}
        className="map-search-results"
        role="listbox"
        aria-label={`图内搜索结果，共 ${total} 项`}
        tabIndex={0}
        aria-activedescendant={s.active >= 0 ? `map-search-result-${s.requestId}-${s.active}` : undefined}
        onScroll={(e) => setTop(e.currentTarget.scrollTop)}
      >
        <VectorCopy as="div" role="presentation" style={{ height: total * 40, position: 'relative' }}>
          {indices.map((index) => {
            const t = byId.get(s.ids[index]!);
            if (!t) return null;
            return (
              <VectorCopy
                as="div"
                key={t.id}
                id={`map-search-result-${s.requestId}-${index}`}
                role="option"
                aria-selected={s.active === index}
                aria-posinset={index + 1}
                aria-setsize={total}
                aria-label={`${t.text || '空主题'}${s.notes ? `；备注：${t.note || '无'}` : ''}`}
                title={t.text || '空主题'}
                className={`map-search-result ${s.active === index ? 'active' : ''}`}
                style={{ top: index * 40 }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => search.activate(index, s.requestId)}
              >
                {index + 1}. {t.text || '空主题'}
                {s.notes && t.note && <VectorCopy as="span"> · 备注：{t.note}</VectorCopy>}
              </VectorCopy>
            );
          })}
        </VectorCopy>
      </div>
    </section>
  );
}
