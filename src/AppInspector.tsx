import { VectorText } from './ui/VectorText';
import { VectorSurface } from './ui/VectorSurface';
import { VectorButton } from './ui/VectorButton';
import { formatDate } from './formatDate';
import { NoteInspector } from './editor/NoteInspector';
import { CalendarClock,CircleHelp,FilePlus2,GitBranch,Network,PanelRightClose,Paperclip,Plus } from 'lucide-react';
import './styles.css';
import type { AppShellModel } from './AppShell';

export function AppInspector(model:AppShellModel) {
const { setInspectorOpen, selectedEvent, explorer, projectId, selectEntity, openNoteFromView, selectAsset, openEvidenceSource, store, selectedAsset, inspectorData, selectRelation, selectedRelation, setSelectedEntity, assets, selectedEntity, focusEntityInGraph, noteVisible, active, busy, setConfirmDelete, filesRef }=model;
return <aside id="object-inspector" className="inspector vector-panel" aria-label="当前内容检视器"><VectorSurface edge="left" />
            <div className="inspector-title">
              <span><VectorText>检视器</VectorText></span>
              <VectorButton
                className="icon-button"
                title="隐藏检视器"
                aria-label="隐藏检视器"
                onClick={() => setInspectorOpen(false)}
              >
                <PanelRightClose size={16} />
              </VectorButton>
            </div>
            {selectedEvent ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><CalendarClock size={16}/></div><div><strong>{selectedEvent.title}</strong><span>时间线事件 · {selectedEvent.eventType}</span></div></div>
                <section className="inspector-section"><h3>事件信息</h3><dl className="metadata"><div><dt>日期</dt><dd>{formatDate(selectedEvent.occurredAt)}</dd></div><div><dt>说明</dt><dd>{selectedEvent.description || '无说明'}</dd></div><div><dt>来源数</dt><dd>{selectedEvent.sourceLinks.length}</dd></div></dl></section>
                <section className="inspector-section"><h3>关联来源</h3>{selectedEvent.sourceLinks.map(link => <VectorButton key={`${link.sourceType}:${link.sourceId}`} type="button" className="inspector-link" onClick={() => { if (link.sourceType === 'entity') void explorer?.getEntity(projectId ?? null, link.sourceId).then(selectEntity); else if (link.sourceType === 'note') openNoteFromView(link.sourceId); else if (link.sourceType === 'asset') selectAsset(link.sourceId); else void openEvidenceSource(link.sourceId).catch(cause => store.setState({ error: cause instanceof Error ? cause.message : '无法读取事件证据。' })); }}>{link.sourceType} · {link.sourceId.slice(0, 12)}</VectorButton>)}</section>
              </>
            ) : selectedAsset ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><Paperclip size={16}/></div><div><strong>{selectedAsset.originalFileName}</strong><span>素材 · {selectedAsset.kind}</span></div></div>
                <section className="inspector-section"><h3>来源</h3><dl className="metadata"><div><dt>处理状态</dt><dd>{selectedAsset.processingStatus}</dd></div><div><dt>AI 状态</dt><dd>{selectedAsset.aiAnalysisStatus}</dd></div><div><dt>大小</dt><dd>{selectedAsset.sizeBytes.toLocaleString('zh-CN')} 字节</dd></div></dl></section>
                <section className="inspector-section"><h3>关联知识</h3>{inspectorData.entities.map(entity => <VectorButton key={entity.id} type="button" className="inspector-link" onClick={() => selectEntity(entity)}>{entity.kind} · {entity.name}</VectorButton>)}{inspectorData.relations.map(relation => <VectorButton key={relation.id} type="button" className="inspector-link" onClick={() => selectRelation(relation)}>{relation.kind} · {relation.confirmation}</VectorButton>)}{inspectorData.evidence.map(item => <div className="evidence" key={item.id}>{item.quote}<span>素材证据{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</span></div>)}</section>
                {selectedAsset.noteId && <div className="inspector-actions"><VectorButton type="button" onClick={() => openNoteFromView(selectedAsset.noteId!)}><FilePlus2 size={15}/>打开关联笔记</VectorButton></div>}
              </>
            ) : selectedRelation ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><Network size={16}/></div><div><strong>{selectedRelation.kind}</strong><span>有向关系 · {selectedRelation.confirmation}</span></div></div>
                <section className="inspector-section"><h3>关系详情</h3><dl className="metadata"><div><dt>置信度</dt><dd>{selectedRelation.confidence === null ? '未知' : `${Math.round(selectedRelation.confidence * 100)}%`}</dd></div><div><dt>AI 推断</dt><dd>{selectedRelation.aiInferred ? '是' : '否'}</dd></div><div><dt>确认状态</dt><dd>{selectedRelation.confirmation}</dd></div><div><dt>树状关系</dt><dd>{selectedRelation.hierarchy ? '是' : '否'}</dd></div></dl></section>
                <section className="inspector-section"><h3>证据引用</h3>{inspectorData.evidence.map(item => <VectorButton key={item.id} className="inspector-evidence" type="button" onClick={() => { setSelectedEntity(null); void openEvidenceSource(item.id).catch(cause => store.setState({ error: cause instanceof Error ? cause.message : '无法打开证据来源。' })); }}>{item.quote}<small>{item.sourceType === 'asset' ? (assets.find(asset => asset.id === item.sourceAssetId)?.originalFileName ?? '素材') : '笔记'} · {item.locator?.page ? `第 ${item.locator.page} 页` : item.locator?.timestampMs !== undefined ? `${Math.floor(item.locator.timestampMs / 1000)} 秒` : item.locator ? `位置 ${item.locator.start}-${item.locator.end}` : '无定位'}</small></VectorButton>)}{!inspectorData.evidence.length && <p className="muted-copy">暂无可定位证据。</p>}</section>
              </>
            ) : selectedEntity ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><GitBranch size={16}/></div><div><strong>{selectedEntity.name}</strong><span>{selectedEntity.kind} · 项目知识</span></div></div>
                <section className="inspector-section"><h3>属性</h3><p className="muted-copy">{selectedEntity.description || '暂无描述。'}</p><dl className="metadata"><div><dt>别名</dt><dd>{selectedEntity.aliases.join('、') || '无'}</dd></div><div><dt>修订</dt><dd>{selectedEntity.revision}</dd></div></dl></section>
                <section className="inspector-section"><h3>关系 <small>{inspectorData.relations.length}</small></h3>{inspectorData.relations.map(relation => <VectorButton key={relation.id} type="button" className="inspector-link" onClick={() => selectRelation(relation)}>{relation.kind} · {Math.round((relation.confidence ?? 0) * 100)}%</VectorButton>)}</section>
                <section className="inspector-section"><h3>来源证据</h3>{inspectorData.evidence.map(item => <div className="evidence" key={item.id}>{item.quote}<span>{item.sourceType === 'asset' ? '素材来源' : '笔记来源'}{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</span></div>)}{!inspectorData.evidence.length && <p className="muted-copy">暂无来源证据。</p>}</section>
                <div className="inspector-actions"><VectorButton type="button" onClick={() => focusEntityInGraph(selectedEntity.id)}><Network size={15}/>在知识图谱中聚焦</VectorButton></div>
              </>
            ) : noteVisible && active ? (
              <NoteInspector store={store} busy={busy} inspectorData={inspectorData} selectEntity={selectEntity} selectRelation={selectRelation} onDelete={setConfirmDelete} onCopy={() => filesRef.current?.copy()} />
            ) : (
              <div className="inspector-empty">
                <CircleHelp size={17} />
                <p>选择内容后查看属性、关系、来源证据和 AI 线索。</p>
                <VectorButton type="button" onClick={() => void filesRef.current?.create()}>
                  <Plus size={15} />
                  创建第一则笔记
                </VectorButton>
              </div>
            )}
          </aside>;
}
