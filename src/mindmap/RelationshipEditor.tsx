import type { Relationship } from './domain';
import type { MindmapWorkspace } from './workspace';
export function RelationshipEditor({
  workspace,
  relationship: r,
}: {
  workspace: MindmapWorkspace;
  relationship: Relationship;
}) {
  const s = workspace.get()!,
    draft = workspace.endpointDraft(),
    preview = workspace.endpointPreview();
  const routing = r.routing ?? { kind: 'straight' as const, bend: 0 };
  const update = (patch: Partial<typeof routing>, key: string | null = null) =>
    workspace.command({ type: 'relationship', relationship: { ...r, routing: { ...routing, ...patch } } }, key);
  return (
    <section
      className="map-relationship-editor"
      aria-label="关系端点与走线"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && e.keyCode !== 229 && !e.nativeEvent.isComposing && !s.composing && draft) {
          e.preventDefault();
          e.stopPropagation();
          workspace.cancelEndpoint();
        }
      }}
    >
      <div className="map-inspector-grid">
        <button type="button" onClick={() => workspace.startEndpoint(r.id, 'sourceId')}>
          调整起点
        </button>
        <button type="button" onClick={() => workspace.startEndpoint(r.id, 'targetId')}>
          调整终点
        </button>
        <button type="button" onClick={() => workspace.revealRelationship(r.id)}>
          定位两个端点
        </button>
      </div>
      {draft && (
        <fieldset>
          <legend>{draft.end === 'sourceId' ? '起点' : '终点'}调整预览</legend>
          <label>
            候选端点
            <select
              aria-label="候选端点"
              value={draft.candidateId}
              onChange={(e) => workspace.previewEndpoint(e.target.value, draft)}
            >
              {s.document.topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.text || '空主题'}
                </option>
              ))}
            </select>
          </label>
          <p role={preview?.error ? 'alert' : 'status'}>
            {preview?.error ?? '预览尚未提交。可点击画布节点选择目标；确认后生效。'}
          </p>
          <button
            type="button"
            disabled={!preview || !!preview.error || s.composing}
            onClick={() => workspace.commitEndpoint(draft)}
          >
            确认端点调整
          </button>
          <button type="button" onClick={() => workspace.cancelEndpoint()}>
            取消端点调整
          </button>
        </fieldset>
      )}
      <label>
        走线
        <select
          aria-label="关系走线"
          value={routing.kind}
          onChange={(e) =>
            update({
              kind: e.target.value as typeof routing.kind,
              bend: e.target.value === 'curve' && !r.routing ? 80 : routing.bend,
            })
          }
        >
          <option value="straight">直线</option>
          <option value="curve">曲线</option>
          <option value="elbow">折线</option>
        </select>
      </label>
      {routing.kind !== 'straight' && (
        <label>
          {routing.kind === 'curve' ? '曲率偏移' : '中间走线偏移'} {routing.bend}px
          <input
            aria-label="关系走线偏移"
            type="range"
            min={-400}
            max={400}
            step={10}
            value={routing.bend}
            onChange={(e) => update({ bend: +e.target.value }, `relation-bend:${r.id}`)}
          />
        </label>
      )}
      <p className="muted-copy">
        曲线偏移沿起点→终点的法线方向；折线偏移相对两端中点的横坐标。单位为画布像素，随布局重算，缩放不改变值。
      </p>
    </section>
  );
}
