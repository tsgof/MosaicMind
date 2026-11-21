import { VectorBox } from './ui/VectorBox';
import { VectorDocument } from './ui/VectorDocument';
import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { HistoricalPreview } from './NoteHistoryPreview';
import { SourceDiff } from './NoteHistoryDiff';
import { useEffect, useMemo, useRef, useState, useImperativeHandle, type Ref } from 'react';
import { useStore } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { WorkspaceStore } from './state/workspace';
import type { HistoryBackend, HistoryDetail, HistoryMaintenance } from './domain/noteHistory';
import {
  createHistoryBrowser,
  sourceNotation,
  type ComparisonSnapshot,
  type MaintainHistory,
} from './services/noteHistory';

const nativeMaintain: MaintainHistory = (noteId) => invoke('maintain_note_history', { noteId });
const date = (value: string) =>
  Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN') : '时间未知';
export function NoteHistoryControl({
  store,
  backend,
  maintain = nativeMaintain,
  controlRef,
  hidden = false,
}: {
  store: WorkspaceStore;
  backend: HistoryBackend;
  maintain?: MaintainHistory;
  controlRef?: Ref<{ open(): void }>;
  hidden?: boolean;
}) {
  const active = useStore(store, (s) => s.active),
    closing = useStore(store, (s) => s.closing);
  const [open, setOpen] = useState(false),
    [maintenance, setMaintenance] = useState<HistoryMaintenance | null>(null);
  const [maintenanceError, setMaintenanceError] = useState<string | null>(null),
    [working, setWorking] = useState(false);
  const browser = useMemo(() => createHistoryBrowser(backend), [backend]);
  const inFlight = useRef(false),
    owner = useRef(active?.id);
  owner.current = active?.id;
  const runMaintenance = async (id: string) => {
    if (inFlight.current || store.getState().closing) return;
    inFlight.current = true;
    setWorking(true);
    setMaintenanceError(null);
    try {
      const result = await maintain(id);
      if (owner.current === id) {
        setMaintenance(result);
        if (browser.getState().noteId === id) await browser.getState().reset(id);
      }
    } catch {
      if (owner.current === id)
        setMaintenanceError('维护结果尚未确认或事务失败；请重试并核对实际保留量。草稿和资源文件未清理。');
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  };
  useEffect(() => {
    setMaintenance(null);
    setMaintenanceError(null);
    const id = active?.id;
    // Production trigger: one bounded batch after 60s on a document, then every 60s. No body save.
    const timer = id
      ? setInterval(() => {
          void runMaintenance(id);
        }, 60_000)
      : undefined;
    return () => clearInterval(timer);
    // Deliberately tied to identity, not every keystroke or saved revision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, maintain]);
  useEffect(() => {
    void browser.getState().reset(open ? (active?.id ?? null) : null);
  }, [open, active?.id, browser]);
  useImperativeHandle(controlRef, () => ({ open: () => setOpen(true) }));
  return (
    <VectorCopy as="div" className="note-history-control">
      <VectorButton hidden={hidden} type="button" disabled={!active || closing} onClick={() => setOpen(true)}>
        历史版本
      </VectorButton>
      {open && (
        <HistoryDialog
          store={store}
          browser={browser}
          close={() => setOpen(false)}
          maintenance={maintenance}
          maintenanceError={maintenanceError}
          maintaining={working}
          maintain={() => {
            if (active) void runMaintenance(active.id);
          }}
        />
      )}
    </VectorCopy>
  );
}
function HistoryDialog({
  store,
  browser,
  close,
  maintenance,
  maintenanceError,
  maintaining,
  maintain,
}: {
  store: WorkspaceStore;
  browser: ReturnType<typeof createHistoryBrowser>;
  close(): void;
  maintenance: HistoryMaintenance | null;
  maintenanceError: string | null;
  maintaining: boolean;
  maintain(): void;
}) {
  const history = useStore(browser),
    active = useStore(store, (s) => s.active),
    session = useStore(store, (s) => s.session);
  const status = useStore(store, (s) => s.saveStatus),
    hold = useStore(store, (s) => s.recoveryHold),
    busy = useStore(store, (s) => s.busy || s.closing || s.editorInvalid);
  const version = useStore(store, (s) => s.session?.localVersion),
    composing = useStore(store, (s) => s.session?.composing);
  const ref = useRef<HTMLDialogElement>(null),
    [tab, setTab] = useState('source'),
    [comparison, setComparison] = useState<ComparisonSnapshot | null>(null);
  const [confirmation, setConfirmation] = useState<{
    detail: HistoryDetail;
    expected: { sessionId: string; revision: number; version: number };
  } | null>(null);
  useEffect(() => {
    const previous = document.activeElement,
      node = ref.current;
    node?.showModal();
    node?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    setComparison(null);
    setConfirmation(null);
    setTab('source');
  }, [history.detail?.id, history.noteId]);
  const capture = (draft: boolean) => {
    const state = store.getState();
    if (!state.active || !state.session || !state.draft || state.session.composing) return;
    setComparison({
      draft: structuredClone(draft ? state.draft : state.active),
      label: draft ? `可见草稿 v${state.session.localVersion}` : `当前已保存 r${state.active.revision}`,
      sessionId: state.session.sessionId,
      version: state.session.localVersion,
      revision: state.active.revision,
    });
    setTab('diff');
  };
  const detail = history.detail,
    canRestore =
      !busy &&
      !composing &&
      !hold &&
      status === 'saved' &&
      session?.localVersion === session?.committedVersion &&
      !!store.getState().draftRecovery &&
      !active?.deletedAt &&
      active?.content.format === 'markdown' &&
      detail?.content?.format === 'markdown' &&
      !detail.issue;
  return (
    <VectorDialog
      ref={ref}
      className="dialog note-history-dialog"
      aria-label="文档历史版本"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return;
        const items = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled),select:not(:disabled),input:not(:disabled),details > summary:first-of-type,[tabindex="0"]',
          ),
        ).filter(item => item.getClientRects().length > 0);
        const first = items[0],
          last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className="history-heading">
        <VectorCopy as="h2">历史版本 · {active?.title || '未命名笔记'}</VectorCopy>
        <VectorButton type="button" onClick={close}>
          返回编辑
        </VectorButton>
      </div>
      <VectorCopy as="p">
        持久化修订与编辑器撤销独立。查看、比较和预览不保存正文；只有明确确认才恢复为新修订。
      </VectorCopy>
      <div className="history-actions">
        <VectorButton type="button" disabled={history.loading} onClick={() => void history.reset(active?.id ?? null)}>
          刷新历史
        </VectorButton>
        <VectorButton type="button" disabled={maintaining || busy} onClick={maintain}>
          {maintaining ? '维护中…' : '执行一批维护'}
        </VectorButton>
      </div>
      {history.range && (
        <VectorCopy as="p" role="status">
          实际保留 {history.range.count} 条 · {history.range.bytes.toLocaleString()} 字节 · r
          {history.range.oldest ?? '—'}—r{history.range.newest ?? '—'} · 累计清理 {history.range.removed}{' '}
          条（范围内可能有缺口）
        </VectorCopy>
      )}
      <details>
        <VectorCopy as="summary">分组、预算与收据规则</VectorCopy>
        <VectorCopy as="p">
          列表按小时分组，修订降序。新修订、外部写入或清理使分页失效，需刷新。默认每篇最多 200 条 / 32 MiB / 90
          天；至少保留最新 20 条及最近 24 小时，1—30 天每小时保留最新，30—90 天每天保留最新；当前、恢复前/目标/结果 30
          天及草稿依赖优先保护，可能超预算。每 60 秒或手动执行一批，最多回填、删除、压缩各 50 条。只压缩持久确认超过 30
          天的 save 收据，永久保留
          ID/请求哈希，过期重试明确拒绝；其他操作和无法核实的日志/收据保守保留。原生仅清理校验通过的 Markdown 历史，旧
          TipTap/未知内容保守保留。不删资源文件，不执行数据库物理压缩。
        </VectorCopy>
      </details>
      {maintenanceError && (
        <VectorCopy as="p" role="alert">
          {maintenanceError}
        </VectorCopy>
      )}
      {maintenance && (
        <VectorCopy as="p" role="status">
          本批删除历史 {maintenance.deleted} 条，压缩收据 {maintenance.compacted} 条；
          {maintenance.blocked
            ? `暂停：${maintenance.blocked}`
            : maintenance.overBudget
              ? '仍超预算，保护规则优先；可再次执行有界批次'
              : '当前条数和字节在预算内'}
          。规则保护 {maintenance.protected} 条，未验证历史 {maintenance.unverified}{' '}
          条，本批因草稿依赖、原生格式限制或校验异常跳过 {maintenance.dependentOrInvalidSkipped}{' '}
          项；这些数据保守保留，时间分组清理可能尚未完成。完整收据 {maintenance.receipts} 条 /{' '}
          {maintenance.receiptBytes} 字节（未确认 {maintenance.unacknowledged}，其他类型 {maintenance.otherReceipts}
          ），永久拒绝记录 {maintenance.tombstones} 条。数据库文件 {maintenance.databaseBytes ?? '不可读取'} 字节，WAL{' '}
          {maintenance.walBytes ?? '不可读取'} 字节；删除行不代表文件缩小。
        </VectorCopy>
      )}
      {history.error && (
        <VectorCopy as="p" role="alert">
          {history.error}
          <VectorButton type="button" onClick={() => void history.reset(active?.id ?? null)}>
            重试历史
          </VectorButton>
        </VectorCopy>
      )}
      <div className="history-columns">
        <section aria-label="历史修订列表" className="history-list" aria-busy={history.loading}>
          {!history.items.length && !history.loading && !history.error && (
            <VectorCopy as="p">没有可用历史记录。</VectorCopy>
          )}
          {history.items.map((item, i) => (
            <VectorCopy as="div" key={item.id}>
              {(i === 0 || history.items[i - 1]?.group !== item.group) && (
                <VectorCopy as="h3">{item.group.replace('T', ' ')} 时 UTC</VectorCopy>
              )}
              <VectorButton
                type="button"
                aria-pressed={detail?.id === item.id}
                data-history-revision={item.revision}
                onClick={() => {
                  setConfirmation(null);
                  void history.select(item.id);
                }}
              >
                <strong>
                  r{item.revision} · {item.title || '未命名'}
                </strong>
                <span>
                  {date(item.createdAt)} · {item.reason} · {item.format}
                </span>
                <small>
                  {item.bytes} 字节 · {item.hashState}
                  {item.protectedUntil ? ` · 保护至 ${date(item.protectedUntil)}` : ''}
                </small>
              </VectorButton>
            </VectorCopy>
          ))}
          {history.loading && (
            <VectorCopy as="p" role="status">
              正在加载历史…
            </VectorCopy>
          )}
          {history.next && (
            <VectorButton type="button" disabled={history.loading} onClick={() => void history.more()}>
              加载下一页历史
            </VectorButton>
          )}
          {!history.next && !!history.items.length && !history.loading && (
            <VectorCopy as="p">已到实际保留范围末尾。</VectorCopy>
          )}
        </section>
        <section aria-label="历史详情" className="history-detail" aria-busy={history.detailLoading}>
          {history.detailLoading && (
            <VectorCopy as="p" role="status">
              正在读取选定正文…
            </VectorCopy>
          )}
          {history.detailError && (
            <VectorCopy as="p" role="alert">
              {history.detailError}请重新选择版本重试。
            </VectorCopy>
          )}
          {detail && (
            <>
              <VectorCopy as="h3">
                选定 r{detail.revision} · {detail.format}
              </VectorCopy>
              <VectorCopy as="p">
                内容哈希 v1：<code>{detail.contentHash ?? '不可用'}</code>
                <br />
                含标题快照哈希 v1：<code>{detail.snapshotHash ?? '不可用'}</code>
              </VectorCopy>
              {detail.issue && (
                <VectorCopy as="p" role="alert">
                  {detail.issue}
                </VectorCopy>
              )}
              <div className="history-actions">
                <VectorButton type="button" onClick={() => setTab('source')}>
                  历史源码
                </VectorButton>
                <VectorButton
                  type="button"
                  disabled={!detail.content || detail.content.format !== 'markdown'}
                  onClick={() => setTab('preview')}
                >
                  安全预览
                </VectorButton>
                <VectorButton type="button" disabled={!!composing} onClick={() => capture(false)}>
                  与当前已保存比较
                </VectorButton>
                <VectorButton type="button" disabled={!!composing} onClick={() => capture(true)}>
                  与可见草稿比较
                </VectorButton>
              </div>
              {tab === 'source' && (
                <>
                  <VectorDocument tabIndex={0} aria-label="历史原始源码">
                    {detail.content?.format === 'markdown' ? detail.content.source : detail.raw}
                  </VectorDocument>
                  <details>
                    <VectorCopy as="summary">精确字符表示（JSON 转义）</VectorCopy>
                    <VectorDocument tabIndex={0}>
                      {sourceNotation(detail.content?.format === 'markdown' ? detail.content.source : detail.raw)}
                    </VectorDocument>
                  </details>
                  {detail.content?.format === 'markdown' && (
                    <VectorCopy as="p">
                      UTF-8 · BOM {String(detail.content.textFormat.bom)} · EOL {detail.content.textFormat.eol} · 正文首
                      FEFF {String(detail.content.source.startsWith('\ufeff'))}
                    </VectorCopy>
                  )}
                </>
              )}
              {tab === 'preview' && detail.content?.format === 'markdown' && <HistoricalPreview detail={detail} />}
              {tab === 'diff' && comparison && (
                <>
                  <VectorCopy as="p">
                    比较对象：{comparison.label}（点击时快照）
                    {comparison.sessionId !== session?.sessionId ||
                    comparison.version !== version ||
                    comparison.revision !== active?.revision
                      ? ' · 当前已变化，可重新捕获比较对象'
                      : ''}
                  </VectorCopy>
                  <SourceDiff detail={detail} comparison={comparison} />
                </>
              )}
              <VectorButton
                type="button"
                disabled={!canRestore || maintaining}
                onClick={() => {
                  if (session)
                    setConfirmation({
                      detail: structuredClone(detail),
                      expected: {
                        sessionId: session.sessionId,
                        revision: session.baseRevision,
                        version: session.localVersion,
                      },
                    });
                }}
              >
                恢复此版本为新修订…
              </VectorButton>
              {!canRestore && (
                <VectorCopy as="p">
                  当前为{' '}
                  {hold
                    ? '恢复草稿暂停'
                    : status === 'saved'
                      ? '只读、旧富文本或不支持的历史'
                      : status === 'saving'
                        ? '保存中'
                        : '未保存、失败或冲突状态'}
                  。历史仍可查看。返回编辑后可明确保存/重试、处理冲突或另存副本；旧 TipTap/跨格式历史仅查看原
                  JSON，不转换恢复。
                </VectorCopy>
              )}
            </>
          )}
          {confirmation && (
            <VectorBox as="section" className="history-confirm" aria-label="确认历史恢复">
              <VectorCopy as="h3">确认恢复 r{confirmation.detail.revision}</VectorCopy>
              <VectorCopy as="p">
                当前已保存 r{confirmation.expected.revision}，将恢复所选标题和精确正文为 r
                {confirmation.expected.revision + 1}；原修订不改写。当前、目标和恢复结果保护 30
                天。确认后开始提交，期间的新输入仍保留；失败按原操作重试。
              </VectorCopy>
              <VectorButton
                type="button"
                disabled={!canRestore || maintaining}
                onClick={() => {
                  const fixed = confirmation;
                  setConfirmation(null);
                  close();
                  void store.getState().restoreHistory(fixed.detail, fixed.expected);
                }}
              >
                确认恢复为新修订
              </VectorButton>
              <VectorButton type="button" onClick={() => setConfirmation(null)}>
                取消恢复
              </VectorButton>
            </VectorBox>
          )}
        </section>
      </div>
    </VectorDialog>
  );
}
