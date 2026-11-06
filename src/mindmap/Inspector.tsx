import { RelationshipEditor } from './RelationshipEditor';
import { RelationsPanel } from './RelationsPanel';
import { mapThemes, styleResolver, browserStyleEnvironment } from './styles';
import { useRef, useState } from 'react';
import { readBackground } from './background';
import { structureMove, shortcuts, type StructureAction } from './keyboard';
import { children, type MindmapDocument, type Topic } from './domain';
import type { MindmapWorkspace } from './workspace';
const sideLabels = { auto: '自动', left: '左侧', right: '右侧' };
export function Inspector({ workspace, document: d }: { workspace: MindmapWorkspace; document: MindmapDocument }) {
  const s = workspace.get()!,
    selectedIds = new Set(s.view.selection),
    selected = d.topics.filter((t) => selectedIds.has(t.id)),
    relation = d.relationships.find((r) => r.id === s.relationId),
    composing = useRef(false),
    compositionEpoch = useRef(0);
  const [scopeChoice, setScope] = useState<'node' | 'branch'>('node');
  const scope =
    scopeChoice === 'branch' && selected.length > 0 && selected.every((t) => t.parentId === d.rootId)
      ? 'branch'
      : 'node';
  const [brush, setBrush] = useState<{ mapId: string; style: Topic['style'] } | null>(null);
  const [clearOverrides, setClearOverrides] = useState(false);
  const rawStyle = (t: Topic) => (scope === 'branch' ? (t.branchStyle ?? {}) : (t.styleOverrides ?? t.style));
  const [imageError, setImageError] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const imageRequest = useRef(0);
  const patch = (p: Parameters<MindmapWorkspace['command']>[0], key: string | null = null, input = false) =>
    workspace.command(p, key, undefined, input);
  const textProps = {
    onCompositionStart: () => {
      compositionEpoch.current++;
      composing.current = true;
      workspace.composition(true);
    },
    onCompositionEnd: () => {
      const epoch = compositionEpoch.current;
      setTimeout(() => {
        if (compositionEpoch.current !== epoch) return;
        composing.current = false;
        if (workspace.get()?.document.id === d.id) workspace.composition(false);
      }, 0);
    },
  };
  const mixed = <K extends keyof Topic['style']>(key: K): NonNullable<Topic['styleOverrides']>[K] =>
    selected.every((t) => rawStyle(t)[key] === rawStyle(selected[0]!)[key]) ? rawStyle(selected[0]!)[key] : undefined;
  const styleState = (key: keyof Topic['style']) => {
    const values = selected.map((t) => rawStyle(t)[key]);
    if (values.every((v) => v === undefined || v === null)) return '自动/继承';
    return values.every((v) => v === values[0]) ? '显式' : '混合';
  };
  if (relation)
    return (
      <>
        <h3>关系线</h3>
        <RelationshipEditor workspace={workspace} relationship={relation} />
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
        <RelationsPanel workspace={workspace} document={d} />
        <label>
          整图主题
          <select
            aria-label="整图主题"
            value={d.theme ?? 'adaptive'}
            onChange={(e) =>
              patch({ type: 'theme', theme: e.target.value as NonNullable<MindmapDocument['theme']>, clearOverrides })
            }
          >
            {Object.entries(mapThemes).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={clearOverrides} onChange={(e) => setClearOverrides(e.target.checked)} />
          切换时清除全部节点覆盖和分支样式
        </label>
        <p className="muted-copy">默认保留用户定制（包括旧节点样式）；勾选清除后随主题重新配色，可撤销。</p>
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
        <label>
          自定义背景图片
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
            disabled={imageBusy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const request = ++imageRequest.current;
              const sessionId = s.sessionId;
              setImageBusy(true);
              setImageError('');
              void readBackground(file)
                .then((backgroundImage) => {
                  if (request === imageRequest.current && workspace.get()?.sessionId === sessionId)
                    patch({ type: 'document', patch: { backgroundImage } });
                })
                .catch((error: unknown) => setImageError(error instanceof Error ? error.message : String(error)))
                .finally(() => setImageBusy(false));
            }}
          />
        </label>
        {imageBusy && <p role="status">正在解码背景图片…</p>}
        {imageError && <p role="alert">{imageError}</p>}
        {d.backgroundImage && (
          <>
            <label>
              图片适应方式
              <select
                aria-label="背景图片适应方式"
                value={d.backgroundImage.fit}
                onChange={(e) =>
                  patch({
                    type: 'document',
                    patch: {
                      backgroundImage: {
                        ...d.backgroundImage!,
                        fit: e.target.value as NonNullable<MindmapDocument['backgroundImage']>['fit'],
                      },
                    },
                  })
                }
              >
                <option value="cover">铺满</option>
                <option value="contain">完整显示</option>
                <option value="tile">平铺</option>
              </select>
            </label>
            <label>
              背景不透明度 {d.backgroundImage.opacity}%
              <input
                type="range"
                min={0}
                max={100}
                value={d.backgroundImage.opacity}
                onChange={(e) =>
                  patch(
                    {
                      type: 'document',
                      patch: { backgroundImage: { ...d.backgroundImage!, opacity: +e.target.value } },
                    },
                    'background-opacity',
                  )
                }
              />
            </label>
            <button
              type="button"
              onClick={() => {
                imageRequest.current++;
                patch({ type: 'document', patch: { backgroundImage: null } });
              }}
            >
              移除背景图片
            </button>
          </>
        )}
        <p className="muted-copy">名称与中心主题文字独立。视口变化单独保存，不产生内容修订。</p>
      </>
    );
  const t = selected[0]!,
    ids = selected.map((t) => t.id),
    one = ids.length === 1;
  const style = (p: Partial<Topic['style']>, key: string) =>
    patch({ type: 'format', ids, style: p, scope }, `${scope}:${ids.join(',')}:${key}`);
  const inherit = (key: keyof Topic['style']) => patch({ type: 'format', ids, style: {}, scope, unset: [key] });
  return (
    <>
      <button className="map-inspector-back" type="button" onClick={() => workspace.select([])}>
        整图属性与主题
      </button>
      {!one && <h3>批量修改 {ids.length} 个主题</h3>}
      <RelationsPanel key={ids.join(',')} workspace={workspace} document={d} ids={ids} />
      <label>
        样式层级
        <select aria-label="样式层级" value={scope} onChange={(e) => setScope(e.target.value as 'node' | 'branch')}>
          <option value="node">节点显式覆盖</option>
          <option value="branch" disabled={selected.some((t) => t.parentId !== d.rootId)}>
            一级分支 · 供本分支后代继承
          </option>
        </select>
      </label>
      <p className="muted-copy">整图默认 → 一级分支 → 节点覆盖。旧节点原有样式保留；恢复继承后跟随分支。</p>
      <div className="map-inspector-grid">
        <button
          type="button"
          disabled={!one}
          onClick={() => setBrush({ mapId: d.id, style: styleResolver(d, browserStyleEnvironment()).resolve(t) })}
        >
          复制有效格式
        </button>
        <button
          type="button"
          disabled={!brush || brush.mapId !== d.id}
          onClick={() => {
            if (brush?.mapId === d.id) patch({ type: 'format', ids, style: brush.style, scope: 'node', replace: true });
          }}
        >
          应用格式刷
        </button>
        <button type="button" onClick={() => patch({ type: 'format', ids, style: {}, scope, replace: true })}>
          {scope === 'branch' ? '重置分支样式' : '重置所选节点样式'}
        </button>
        {brush?.mapId === d.id && (
          <button type="button" onClick={() => setBrush(null)}>
            清除格式刷
          </button>
        )}
      </div>
      {brush?.mapId === d.id && (
        <p role="status">已复制有效格式；选择一个或多个目标后应用，可重复使用。仅修改节点格式。</p>
      )}
      <label>
        节点形状
        <select
          aria-label="节点形状"
          value={mixed('shape') ?? ''}
          onChange={(e) => style({ shape: e.target.value as Topic['style']['shape'] }, 'shape')}
        >
          <option value="" disabled>
            {styleState('shape')}
          </option>
          <option value="rectangle">矩形</option>
          <option value="rounded">圆角矩形</option>
          <option value="ellipse">椭圆</option>
          <option value="pill">胶囊</option>
          <option value="diamond">菱形</option>
        </select>
      </label>
      <button type="button" onClick={() => inherit('shape')}>
        形状恢复自动/继承
      </button>
      {!one && <p className="muted-copy">样式作用于选中的 {ids.length} 个主题；各字段标明自动/继承、显式或混合值。</p>}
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
          字号 · {styleState('fontSize')}
          <input
            aria-label="主题字号"
            type="number"
            min={10}
            max={48}
            placeholder={styleState('fontSize')}
            value={mixed('fontSize') ?? ''}
            onChange={(e) => {
              if (+e.target.value >= 10 && +e.target.value <= 48) style({ fontSize: +e.target.value }, 'font-size');
            }}
          />
        </label>
        <label>
          宽度 · {styleState('width')}
          <input
            aria-label="主题宽度"
            type="number"
            min={100}
            max={600}
            value={mixed('width') ?? ''}
            placeholder={styleState('width')}
            onChange={(e) => {
              if (+e.target.value >= 100 && +e.target.value <= 600) style({ width: +e.target.value }, 'width');
            }}
          />
        </label>
      </div>
      <div className="map-inspector-grid">
        {(['fontSize', 'width', 'bold'] as const).map((key, i) => (
          <button key={key} type="button" onClick={() => inherit(key)}>
            {['字号', '宽度', '粗体'][i]}恢复继承
          </button>
        ))}
      </div>
      {(['color', 'fill', 'border'] as const).map((key, i) => (
        <label className="map-color-field" key={key}>
          <span>
            {['文字色', '填充色', '边框色'][i]}
            {mixed(key) === undefined
              ? selected.every((t) => rawStyle(t)[key] === undefined)
                ? ' · 自动/继承'
                : ' · 混合'
              : mixed(key) === null
                ? ' · 自动'
                : ''}
          </span>
          <input type="color" value={mixed(key) ?? '#66899a'} onChange={(e) => style({ [key]: e.target.value }, key)} />
          <button type="button" onClick={() => inherit(key)}>
            自动/继承
          </button>
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          checked={mixed('bold') ?? styleResolver(d).resolve(t).bold}
          ref={(node) => {
            if (node) node.indeterminate = styleState('bold') === '混合';
          }}
          onChange={(e) => style({ bold: e.target.checked }, 'bold')}
        />
        粗体 · {styleState('bold')}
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
            {(
              [
                ['moveUp', '同级上移'],
                ['moveDown', '同级下移'],
                ['levelUp', '主题升级'],
                ['levelDown', '主题降级'],
              ] as [StructureAction, string][]
            ).map(([action, label]) => (
              <button
                key={action}
                type="button"
                title={`${label} · ${shortcuts[action]}`}
                disabled={!structureMove(d, ids, action)}
                onClick={() => {
                  const command = structureMove(d, ids, action);
                  if (command) patch(command);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="muted-copy">
        结构拖动用于换父与排序；自由布局拖动仅改变位置。隐藏端点的关系线暂不绘制，展开后恢复。
      </p>
    </>
  );
}
