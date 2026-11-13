import { VectorTextarea } from '../ui/VectorTextarea';
import { VectorField } from '../ui/VectorField';
import { VectorPaintInput } from '../ui/VectorPaintInput';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { RelationshipEditor } from './RelationshipEditor';
import { InspectorBackground } from './InspectorBackground';
import { RelationsPanel } from './RelationsPanel';
import { styleResolver, browserStyleEnvironment } from './styles';
import { useRef, useState } from 'react';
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
        <VectorCopy as="h3">关系线</VectorCopy>
        <RelationshipEditor workspace={workspace} relationship={relation} />
        <VectorCopy as="label">
          标签
          <VectorField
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
        </VectorCopy>
        <VectorCopy as="label">
          方向
          <VectorSelect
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
          </VectorSelect>
        </VectorCopy>
        <VectorCopy as="label">
          线条
          <VectorSelect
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
          </VectorSelect>
        </VectorCopy>
        <VectorCopy as="label">
          线条颜色
          <VectorPaintInput
            type="color"
            value={relation.color}
            onChange={(e) =>
              patch({ type: 'relationship', relationship: { ...relation, color: e.target.value } }, 'relation-color')
            }
          />
        </VectorCopy>
        <VectorButton
          type="button"
          onClick={() => {
            patch({ type: 'deleteRelationship', id: relation.id });
            workspace.select([]);
          }}
        >
          删除关系线
        </VectorButton>
      </>
    );
  if (!selected.length)
    return (
      <InspectorBackground
        workspace={workspace}
        d={d}
        sessionId={s.sessionId}
        patch={patch}
        clearOverrides={clearOverrides}
        setClearOverrides={setClearOverrides}
        imageBusy={imageBusy}
        setImageBusy={setImageBusy}
        imageError={imageError}
        setImageError={setImageError}
        imageRequest={imageRequest}
      />
    );
  const t = selected[0]!,
    ids = selected.map((t) => t.id),
    one = ids.length === 1;
  const style = (p: Partial<Topic['style']>, key: string) =>
    patch({ type: 'format', ids, style: p, scope }, `${scope}:${ids.join(',')}:${key}`);
  const inherit = (key: keyof Topic['style']) => patch({ type: 'format', ids, style: {}, scope, unset: [key] });
  return (
    <>
      <VectorButton className="map-inspector-back" type="button" onClick={() => workspace.select([])}>
        整图属性与主题
      </VectorButton>
      {!one && <VectorCopy as="h3">批量修改 {ids.length} 个主题</VectorCopy>}
      <RelationsPanel key={ids.join(',')} workspace={workspace} document={d} ids={ids} />
      <VectorCopy as="label">
        样式层级
        <VectorSelect
          aria-label="样式层级"
          value={scope}
          onChange={(e) => setScope(e.target.value as 'node' | 'branch')}
        >
          <option value="node">节点显式覆盖</option>
          <option value="branch" disabled={selected.some((t) => t.parentId !== d.rootId)}>
            一级分支 · 供本分支后代继承
          </option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="p" className="muted-copy">
        整图默认 → 一级分支 → 节点覆盖。旧节点原有样式保留；恢复继承后跟随分支。
      </VectorCopy>
      <VectorCopy as="div" className="map-inspector-grid">
        <VectorButton
          type="button"
          disabled={!one}
          onClick={() => setBrush({ mapId: d.id, style: styleResolver(d, browserStyleEnvironment()).resolve(t) })}
        >
          复制有效格式
        </VectorButton>
        <VectorButton
          type="button"
          disabled={!brush || brush.mapId !== d.id}
          onClick={() => {
            if (brush?.mapId === d.id) patch({ type: 'format', ids, style: brush.style, scope: 'node', replace: true });
          }}
        >
          应用格式刷
        </VectorButton>
        <VectorButton type="button" onClick={() => patch({ type: 'format', ids, style: {}, scope, replace: true })}>
          {scope === 'branch' ? '重置分支样式' : '重置所选节点样式'}
        </VectorButton>
        {brush?.mapId === d.id && (
          <VectorButton type="button" onClick={() => setBrush(null)}>
            清除格式刷
          </VectorButton>
        )}
      </VectorCopy>
      {brush?.mapId === d.id && (
        <VectorCopy as="p" role="status">
          已复制有效格式；选择一个或多个目标后应用，可重复使用。仅修改节点格式。
        </VectorCopy>
      )}
      <VectorCopy as="label">
        节点形状
        <VectorSelect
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
        </VectorSelect>
      </VectorCopy>
      <VectorButton type="button" onClick={() => inherit('shape')}>
        形状恢复自动/继承
      </VectorButton>
      {!one && (
        <VectorCopy as="p" className="muted-copy">
          样式作用于选中的 {ids.length} 个主题；各字段标明自动/继承、显式或混合值。
        </VectorCopy>
      )}
      {one && (
        <>
          <VectorCopy as="label">
            文字
            <VectorTextarea
              value={t.text}
              maxLength={4096}
              {...textProps}
              onChange={(e) => patch({ type: 'topics', ids, patch: { text: e.target.value } }, 'text:' + t.id, true)}
            />
          </VectorCopy>
          <VectorCopy as="label">
            纯文本备注
            <VectorTextarea
              id="map-note"
              rows={5}
              value={t.note}
              maxLength={65536}
              {...textProps}
              onChange={(e) => patch({ type: 'topics', ids, patch: { note: e.target.value } }, 'note:' + t.id, true)}
            />
          </VectorCopy>
        </>
      )}
      <div className="map-inspector-grid">
        <VectorCopy as="label">
          字号 · {styleState('fontSize')}
          <VectorField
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
        </VectorCopy>
        <VectorCopy as="label">
          宽度 · {styleState('width')}
          <VectorField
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
        </VectorCopy>
      </div>
      <VectorCopy as="div" className="map-inspector-grid">
        {(['fontSize', 'width', 'bold'] as const).map((key, i) => (
          <VectorButton key={key} type="button" onClick={() => inherit(key)}>
            {['字号', '宽度', '粗体'][i]}恢复继承
          </VectorButton>
        ))}
      </VectorCopy>
      {(['color', 'fill', 'border'] as const).map((key, i) => (
        <label className="map-color-field" key={key}>
          <VectorCopy as="span">
            {['文字色', '填充色', '边框色'][i]}
            {mixed(key) === undefined
              ? selected.every((t) => rawStyle(t)[key] === undefined)
                ? ' · 自动/继承'
                : ' · 混合'
              : mixed(key) === null
                ? ' · 自动'
                : ''}
          </VectorCopy>
          <VectorPaintInput type="color" value={mixed(key) ?? '#66899a'} onChange={(e) => style({ [key]: e.target.value }, key)} />
          <VectorButton type="button" onClick={() => inherit(key)}>
            自动/继承
          </VectorButton>
        </label>
      ))}
      <VectorCopy as="label">
        <VectorToggle
          type="checkbox"
          checked={mixed('bold') ?? styleResolver(d).resolve(t).bold}
          ref={(node) => {
            if (node) node.indeterminate = styleState('bold') === '混合';
          }}
          onChange={(e) => style({ bold: e.target.checked }, 'bold')}
        />
        粗体 · {styleState('bold')}
      </VectorCopy>
      <VectorCopy as="label">
        分支方向
        <VectorSelect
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
        </VectorSelect>
      </VectorCopy>
      {(d.layout !== 'bilateral' || selected.some((x) => x.parentId !== d.rootId)) && (
        <VectorCopy as="p" className="muted-copy">
          分支方向用于双向导图的一级主题，后代跟随所属分支。
        </VectorCopy>
      )}
      {one && t.role !== 'main' && (
        <>
          <VectorCopy as="label">
            父主题
            <VectorSelect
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
            </VectorSelect>
          </VectorCopy>
          <VectorCopy as="div" className="map-inspector-grid">
            {(
              [
                ['moveUp', '同级上移'],
                ['moveDown', '同级下移'],
                ['levelUp', '主题升级'],
                ['levelDown', '主题降级'],
              ] as [StructureAction, string][]
            ).map(([action, label]) => (
              <VectorButton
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
              </VectorButton>
            ))}
          </VectorCopy>
        </>
      )}
      <VectorCopy as="p" className="muted-copy">
        结构拖动用于换父与排序；自由布局拖动仅改变位置。隐藏端点的关系线暂不绘制，展开后恢复。
      </VectorCopy>
    </>
  );
}
