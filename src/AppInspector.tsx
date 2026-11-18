import { VectorBox } from './ui/VectorBox';
import { VectorCopy } from './ui/VectorCopy';
import { VectorText } from './ui/VectorText';
import { VectorSurface } from './ui/VectorSurface';
import { VectorButton } from './ui/VectorButton';
import { formatDate } from './formatDate';
import { NoteInspector } from './editor/NoteInspector';
import {
  CalendarClock,
  CircleHelp,
  FilePlus2,
  GitBranch,
  Network,
  PanelRightClose,
  Paperclip,
  Plus,
} from 'lucide-react';
import './styles.css';
import type { AppShellModel } from './AppShell';

export function AppInspector(model: AppShellModel & { hidden?: boolean }) {
  const {
    setInspectorOpen,
    selectedEvent,
    explorer,
    projectId,
    selectEntity,
    openNoteFromView,
    selectAsset,
    openEvidenceSource,
    store,
    selectedAsset,
    inspectorData,
    selectRelation,
    selectedRelation,
    setSelectedEntity,
    assets,
    selectedEntity,
    focusEntityInGraph,
    noteVisible,
    active,
    busy,
    setConfirmDelete,
    filesRef,
  } = model;
  return (
    <aside id="object-inspector" hidden={model.hidden} className="inspector vector-panel" aria-label="当前内容检视器">
      <VectorSurface edge="left" />
      <VectorBox className="inspector-title">
        <span>
          <VectorText>检视器</VectorText>
        </span>
        <VectorButton
          className="icon-button"
          title="隐藏检视器"
          aria-label="隐藏检视器"
          onClick={() => setInspectorOpen(false)}
        >
          <PanelRightClose size={16} />
        </VectorButton>
      </VectorBox>
      {selectedEvent ? (
        <>
          <VectorBox className="inspector-entity">
            <VectorBox className="entity-icon">
              <CalendarClock size={16} />
            </VectorBox>
            <div>
              <VectorCopy as="strong">{selectedEvent.title}</VectorCopy>
              <VectorCopy as="span">时间线事件 · {selectedEvent.eventType}</VectorCopy>
            </div>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">事件信息</VectorCopy>
            <dl className="metadata">
              <div>
                <VectorCopy as="dt">日期</VectorCopy>
                <VectorCopy as="dd">{formatDate(selectedEvent.occurredAt)}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">说明</VectorCopy>
                <VectorCopy as="dd">{selectedEvent.description || '无说明'}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">来源数</VectorCopy>
                <VectorCopy as="dd">{selectedEvent.sourceLinks.length}</VectorCopy>
              </div>
            </dl>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">关联来源</VectorCopy>
            {selectedEvent.sourceLinks.map((link) => (
              <VectorButton
                key={`${link.sourceType}:${link.sourceId}`}
                type="button"
                className="inspector-link"
                onClick={() => {
                  if (link.sourceType === 'entity')
                    void explorer?.getEntity(projectId ?? null, link.sourceId).then(selectEntity);
                  else if (link.sourceType === 'note') openNoteFromView(link.sourceId);
                  else if (link.sourceType === 'asset') selectAsset(link.sourceId);
                  else
                    void openEvidenceSource(link.sourceId).catch((cause) =>
                      store.setState({ error: cause instanceof Error ? cause.message : '无法读取事件证据。' }),
                    );
                }}
              >
                {link.sourceType} · {link.sourceId.slice(0, 12)}
              </VectorButton>
            ))}
          </VectorBox>
        </>
      ) : selectedAsset ? (
        <>
          <VectorBox className="inspector-entity">
            <VectorBox className="entity-icon">
              <Paperclip size={16} />
            </VectorBox>
            <div>
              <VectorCopy as="strong">{selectedAsset.originalFileName}</VectorCopy>
              <VectorCopy as="span">素材 · {selectedAsset.kind}</VectorCopy>
            </div>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">来源</VectorCopy>
            <dl className="metadata">
              <div>
                <VectorCopy as="dt">处理状态</VectorCopy>
                <VectorCopy as="dd">{selectedAsset.processingStatus}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">AI 状态</VectorCopy>
                <VectorCopy as="dd">{selectedAsset.aiAnalysisStatus}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">大小</VectorCopy>
                <VectorCopy as="dd">{selectedAsset.sizeBytes.toLocaleString('zh-CN')} 字节</VectorCopy>
              </div>
            </dl>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">关联知识</VectorCopy>
            {inspectorData.entities.map((entity) => (
              <VectorButton
                key={entity.id}
                type="button"
                className="inspector-link"
                onClick={() => selectEntity(entity)}
              >
                {entity.kind} · {entity.name}
              </VectorButton>
            ))}
            {inspectorData.relations.map((relation) => (
              <VectorButton
                key={relation.id}
                type="button"
                className="inspector-link"
                onClick={() => selectRelation(relation)}
              >
                {relation.kind} · {relation.confirmation}
              </VectorButton>
            ))}
            {inspectorData.evidence.map((item) => (
              <VectorBox copy as="div" className="evidence" key={item.id}>
                {item.quote}
                <VectorCopy as="span">素材证据{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</VectorCopy>
              </VectorBox>
            ))}
          </VectorBox>
          {selectedAsset.noteId && (
            <div className="inspector-actions">
              <VectorButton type="button" onClick={() => openNoteFromView(selectedAsset.noteId!)}>
                <FilePlus2 size={15} />
                打开关联笔记
              </VectorButton>
            </div>
          )}
        </>
      ) : selectedRelation ? (
        <>
          <VectorBox className="inspector-entity">
            <VectorBox className="entity-icon">
              <Network size={16} />
            </VectorBox>
            <div>
              <VectorCopy as="strong">{selectedRelation.kind}</VectorCopy>
              <VectorCopy as="span">有向关系 · {selectedRelation.confirmation}</VectorCopy>
            </div>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">关系详情</VectorCopy>
            <dl className="metadata">
              <div>
                <VectorCopy as="dt">置信度</VectorCopy>
                <VectorCopy as="dd">
                  {selectedRelation.confidence === null ? '未知' : `${Math.round(selectedRelation.confidence * 100)}%`}
                </VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">AI 推断</VectorCopy>
                <VectorCopy as="dd">{selectedRelation.aiInferred ? '是' : '否'}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">确认状态</VectorCopy>
                <VectorCopy as="dd">{selectedRelation.confirmation}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">树状关系</VectorCopy>
                <VectorCopy as="dd">{selectedRelation.hierarchy ? '是' : '否'}</VectorCopy>
              </div>
            </dl>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">证据引用</VectorCopy>
            {inspectorData.evidence.map((item) => (
              <VectorButton
                key={item.id}
                className="inspector-evidence"
                type="button"
                onClick={() => {
                  setSelectedEntity(null);
                  void openEvidenceSource(item.id).catch((cause) =>
                    store.setState({ error: cause instanceof Error ? cause.message : '无法打开证据来源。' }),
                  );
                }}
              >
                {item.quote}
                <small>
                  {item.sourceType === 'asset'
                    ? (assets.find((asset) => asset.id === item.sourceAssetId)?.originalFileName ?? '素材')
                    : '笔记'}{' '}
                  ·{' '}
                  {item.locator?.page
                    ? `第 ${item.locator.page} 页`
                    : item.locator?.timestampMs !== undefined
                      ? `${Math.floor(item.locator.timestampMs / 1000)} 秒`
                      : item.locator
                        ? `位置 ${item.locator.start}-${item.locator.end}`
                        : '无定位'}
                </small>
              </VectorButton>
            ))}
            {!inspectorData.evidence.length && (
              <VectorCopy as="p" className="muted-copy">
                暂无可定位证据。
              </VectorCopy>
            )}
          </VectorBox>
        </>
      ) : selectedEntity ? (
        <>
          <VectorBox className="inspector-entity">
            <VectorBox className="entity-icon">
              <GitBranch size={16} />
            </VectorBox>
            <div>
              <VectorCopy as="strong">{selectedEntity.name}</VectorCopy>
              <VectorCopy as="span">{selectedEntity.kind} · 项目知识</VectorCopy>
            </div>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">属性</VectorCopy>
            <VectorCopy as="p" className="muted-copy">
              {selectedEntity.description || '暂无描述。'}
            </VectorCopy>
            <dl className="metadata">
              <div>
                <VectorCopy as="dt">别名</VectorCopy>
                <VectorCopy as="dd">{selectedEntity.aliases.join('、') || '无'}</VectorCopy>
              </div>
              <div>
                <VectorCopy as="dt">修订</VectorCopy>
                <VectorCopy as="dd">{selectedEntity.revision}</VectorCopy>
              </div>
            </dl>
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">
              关系 <small>{inspectorData.relations.length}</small>
            </VectorCopy>
            {inspectorData.relations.map((relation) => (
              <VectorButton
                key={relation.id}
                type="button"
                className="inspector-link"
                onClick={() => selectRelation(relation)}
              >
                {relation.kind} · {Math.round((relation.confidence ?? 0) * 100)}%
              </VectorButton>
            ))}
          </VectorBox>
          <VectorBox as="section" className="inspector-section">
            <VectorCopy as="h3">来源证据</VectorCopy>
            {inspectorData.evidence.map((item) => (
              <VectorBox copy as="div" className="evidence" key={item.id}>
                {item.quote}
                <VectorCopy as="span">
                  {item.sourceType === 'asset' ? '素材来源' : '笔记来源'}
                  {item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}
                </VectorCopy>
              </VectorBox>
            ))}
            {!inspectorData.evidence.length && (
              <VectorCopy as="p" className="muted-copy">
                暂无来源证据。
              </VectorCopy>
            )}
          </VectorBox>
          <div className="inspector-actions">
            <VectorButton type="button" onClick={() => focusEntityInGraph(selectedEntity.id)}>
              <Network size={15} />
              在知识图谱中聚焦
            </VectorButton>
          </div>
        </>
      ) : noteVisible && active ? (
        <NoteInspector
          store={store}
          busy={busy}
          inspectorData={inspectorData}
          selectEntity={selectEntity}
          selectRelation={selectRelation}
          onDelete={setConfirmDelete}
          onCopy={() => filesRef.current?.copy()}
        />
      ) : (
        <div className="inspector-empty">
          <CircleHelp size={17} />
          <VectorCopy as="p">选择内容后查看属性、关系、来源证据和 AI 线索。</VectorCopy>
          <VectorButton type="button" onClick={() => void filesRef.current?.create()}>
            <Plus size={15} />
            创建第一则笔记
          </VectorButton>
        </div>
      )}
    </aside>
  );
}
