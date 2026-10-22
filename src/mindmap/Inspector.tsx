import { useRef } from 'react';
import { children, type MindmapDocument, type Topic } from './domain';
import type { MindmapWorkspace } from './workspace';
const sideLabels = { auto: '自动', left: '左侧', right: '右侧' };
export function Inspector({ workspace, document: d }: { workspace: MindmapWorkspace; document: MindmapDocument }) {
  const s = workspace.get()!,
    selected = d.topics.filter((t) => s.view.selection.includes(t.id)),
    relation = d.relationships.find((r) => r.id === s.relationId),
    composing = useRef(false);
  const patch = (p: Parameters<MindmapWorkspace['command']>[0], key: string | null = null, input = false) =>
    workspace.command(p, key, undefined, input);
  const textProps = {
    onCompositionStart: () => {
      composing.current = true;
      workspace.composition(true);
    },
    onCompositionEnd: () => {
      setTimeout(() => {
        composing.current = false;
        if (workspace.get()?.document.id === d.id) workspace.composition(false);
      }, 0);
    },
  };
  const mixed = <K extends keyof Topic['style']>(key: K): Topic['style'][K] | undefined =>
    selected.every((t) => t.style[key] === selected[0]!.style[key]) ? selected[0]!.style[key] : undefined;
  if (relation)
    return (
      <>
        <h3>关系线</h3>
        <label>
          标签
          <input
            value={relation.label}
            maxLength={4096}
            {...textProps}
            onChange={(e) =>
              patch(
                { type: 'relationship', relationship: { ...relation, label: e.target.value } },
                'relation-label',
                true,
              )
            }
          />
        </label>
        <label>
          方向
          <select
            value={relation.direction}
            onChange={(e) =>
              patch({
                type: 'relationship',
                relationship: { ...relation, direction: e.target.value as typeof relation.direction },
              })
            }
          >
            <option value="none">无向</option>
            <option value="forward">起点 → 终点</option>
            <option value="both">双向</option>
          </select>
        </label>
        <label>
          线条
          <select
            value={relation.line}
            onChange={(e) =>
              patch({
                type: 'relationship',
                relationship: { ...relation, line: e.target.value as typeof relation.line },
              })
            }
          >
            <option value="solid">实线</option>
            <option value="dashed">虚线</option>
          </select>
        </label>
        <label>
          线条颜色
          <input
            type="color"
            value={relation.color}
            onChange={(e) =>
              patch({ type: 'relationship', relationship: { ...relation, color: e.target.value } }, 'relation-color')
            }
          />
        </label>
        <button
          type="button"
          onClick={() => {
            patch({ type: 'deleteRelationship', id: relation.id });
            workspace.select([]);
          }}
        >
          删除关系线
        </button>
      </>
    );
  if (!selected.length)
    return (
      <>
        <h3>整图属性</h3>
        <label>
          布局
          <select
            value={d.layout}
            onChange={(e) =>
              patch({ type: 'document', patch: { layout: e.target.value as MindmapDocument['layout'] } })
            }
          >
            <option value="bilateral">双向思维导图</option>
            <option value="right">右向逻辑树</option>
            <option value="free">自由布局</option>
          </select>
        </label>
        <label>
          分支间距 <span>{d.gap}px</span>
          <input
            type="range"
            min={16}
            max={160}
            value={d.gap}
            onChange={(e) => patch({ type: 'document', patch: { gap: +e.target.value } }, 'gap')}
          />
        </label>
        <label>
          基础主题
          <select
            value={d.palette}
            onChange={(e) =>
              patch({ type: 'document', patch: { palette: e.target.value as MindmapDocument['palette'] } })
            }
          >
            <option value="branches">分支配色</option>
            <option value="neutral">中性色</option>
          </select>
        </label>
        <label>
          背景
          <select
            value={d.background}
            onChange={(e) =>
              patch({ type: 'document', patch: { background: e.target.value as MindmapDocument['background'] } })
            }
          >
            <option value="dots">点阵</option>
            <option value="plain">纯色</option>
          </select>
        </label>
        <p className="muted-copy">名称与中心主题文字独立。视口变化单独保存，不产生内容修订。</p>
      </>
    );
  const t = selected[0]!,
    ids = selected.map((t) => t.id),
    one = ids.length === 1;
  const style = (p: Partial<Topic['style']>, key: string) => patch({ type: 'topics', ids, patch: {}, style: p }, key);
  return (
    <>
      <h3>{one ? '主题属性' : `批量修改 ${ids.length} 个主题`}</h3>
      {!one && <p className="muted-copy">样式作用于选中的 {ids.length} 个主题；空值表示混合值。</p>}
      {one && (
        <>
          <label>
            文字
            <textarea
              value={t.text}
              maxLength={4096}
              {...textProps}
              onChange={(e) => patch({ type: 'topics', ids, patch: { text: e.target.value } }, 'text:' + t.id, true)}
            />
          </label>
          <label>
            纯文本备注
            <textarea
              id="map-note"
              rows={5}
              value={t.note}
              maxLength={65536}
              {...textProps}
              onChange={(e) => patch({ type: 'topics', ids, patch: { note: e.target.value } }, 'note:' + t.id, true)}
            />
          </label>
        </>
      )}
      <div className="map-inspector-grid">
        <label>
          字号
          <input
            aria-label="主题字号"
            type="number"
            min={10}
            max={48}
            placeholder="混合"
            value={mixed('fontSize') ?? ''}
            onChange={(e) => {
              if (+e.target.value >= 10 && +e.target.value <= 48) style({ fontSize: +e.target.value }, 'font-size');
            }}
          />
        </label>
        <label>
          宽度
          <input
            aria-label="主题宽度"
            type="number"
            min={100}
            max={600}
            value={mixed('width') ?? ''}
            placeholder="混合"
            onChange={(e) => {
              if (+e.target.value >= 100 && +e.target.value <= 600) style({ width: +e.target.value }, 'width');
            }}
          />
        </label>
      </div>
      {(['color', 'fill', 'border'] as const).map((key, i) => (
        <label className="map-color-field" key={key}>
          <span>
            {['文字色', '填充色', '边框色'][i]}
            {mixed(key) === undefined ? ' · 混合' : mixed(key) === null ? ' · 自动' : ''}
          </span>
          <input type="color" value={mixed(key) ?? '#66899a'} onChange={(e) => style({ [key]: e.target.value }, key)} />
          <button type="button" onClick={() => style({ [key]: null }, key)}>
            自动
          </button>
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          checked={mixed('bold') ?? false}
          ref={(node) => {
            if (node) node.indeterminate = mixed('bold') === undefined;
          }}
          onChange={(e) => style({ bold: e.target.checked }, 'bold')}
        />
        粗体{mixed('bold') === undefined ? '（混合）' : ''}
      </label>
      <label>
        分支方向
        <select
          disabled={d.layout !== 'bilateral' || selected.some((x) => x.parentId !== d.rootId)}
          value={selected.every((x) => x.side === t.side) ? t.side : ''}
          onChange={(e) => patch({ type: 'topics', ids, patch: { side: e.target.value as Topic['side'] } })}
        >
          <option value="" disabled>
            混合
          </option>
          {Object.entries(sideLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {(d.layout !== 'bilateral' || selected.some((x) => x.parentId !== d.rootId)) && (
        <p className="muted-copy">分支方向用于双向导图的一级主题，后代跟随所属分支。</p>
      )}
      {one && t.role !== 'main' && (
        <>
          <label>
            父主题
            <select
              aria-label="主题父级"
              value={t.parentId ?? ''}
              onChange={(e) =>
                patch({
                  type: 'move',
                  ids,
                  parentId: e.target.value || null,
                  index: children(d, e.target.value || null).length,
                })
              }
            >
              <option value="">自由根</option>
              {d.topics
                .filter((p) => p.id !== t.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.text || '空主题'}
                  </option>
                ))}
            </select>
          </label>
          <div className="map-inspector-grid">
            <button
              type="button"
              onClick={() =>
                patch({
                  type: 'move',
                  ids,
                  parentId: t.parentId,
                  index: Math.max(0, children(d, t.parentId).findIndex((x) => x.id === t.id) - 1),
                })
              }
            >
              同级上移
            </button>
            <button
              type="button"
              onClick={() =>
                patch({
                  type: 'move',
                  ids,
                  parentId: t.parentId,
                  index: children(d, t.parentId).findIndex((x) => x.id === t.id) + 1,
                })
              }
            >
              同级下移
            </button>
          </div>
        </>
      )}
      <p className="muted-copy">
        结构拖动用于换父与排序；自由布局拖动仅改变位置。隐藏端点的关系线暂不绘制，展开后恢复。
      </p>
    </>
  );
}
