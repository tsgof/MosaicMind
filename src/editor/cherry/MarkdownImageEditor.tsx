import { VectorField } from '../../ui/VectorField';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../../state/workspace';
import type { SourcePatch } from '../../application/markdownPatch';
import {
  defaultImagePresentation,
  imagePresentationSchema,
  type ImagePresentation,
} from '../../domain/markdownImagePresentation';
import { planMarkdownImage, queryMarkdownImages, type MarkdownImage } from '../markdownImages';
import { MarkdownImageCrop } from './MarkdownImageCrop';
import { ManagedImage } from '../ManagedResource';
import { holdDocumentEdit } from '../pendingDocumentEdits';
import './markdownImages.css';

function fields(image: MarkdownImage | undefined) {
  const width = image?.presentation.width;
  return {
    width: width ? String(parseInt(width)) : '',
    unit: width?.endsWith('%') ? '%' : 'px',
    align: image?.presentation.align ?? 'inline',
  };
}
export function MarkdownImageEditor({
  store,
  disabled,
  preferred,
  close,
  applyPatches,
}: {
  store: WorkspaceStore;
  disabled: boolean;
  preferred: number;
  close(): void;
  applyPatches(patches: readonly SourcePatch[]): boolean;
}) {
  const capture = () => {
    const session = store.getState().session;
    if (!session || session.draft.content.format !== 'markdown') throw new Error('当前不是 Markdown 文档。');
    const source = session.draft.content.source;
    return {
      source,
      noteId: session.noteId,
      sessionId: session.sessionId,
      version: session.localVersion,
      images: queryMarkdownImages(source),
    };
  };
  const [snapshot, setSnapshot] = useState(capture);
  const first = snapshot.images.find((item) => preferred >= item.from && preferred <= item.to) ?? snapshot.images[0];
  const [selected, setSelected] = useState(first?.from ?? -1);
  const image = snapshot.images.find((item) => item.from === selected);
  const [value, setValue] = useState(() => fields(first));
  const [deleting, setDeleting] = useState(false),
    [confirmClose, setConfirmClose] = useState(false),
    [message, setMessage] = useState('');
  const tasks = store.getState().resourceTasks;
  const resourcePhase = useStore(tasks, (state) => state.phase);
  const replacement = useRef<object | null>(null);
  const [crop, setCrop] = useState<ReturnType<typeof fixReplacement> | null>(null);
  const initial = fields(image);
  const dirty =
    deleting ||
    value.width !== initial.width ||
    value.align !== initial.align ||
    (!!value.width && value.unit !== initial.unit);
  const composing = useRef(false),
    root = useRef<HTMLElement>(null);
  const version = useStore(store, (state) => state.session?.localVersion);
  const sessionId = useStore(store, (state) => state.session?.sessionId);
  const stale = version !== snapshot.version || sessionId !== snapshot.sessionId;
  const blocked = disabled || stale;
  const parsed = imagePresentationSchema.safeParse({
    ...(image?.presentation.decoration ? { decoration: image.presentation.decoration } : {}),
    width: value.width ? value.width + value.unit : null,
    align: value.align,
  });
  const presentation = parsed.success ? parsed.data : defaultImagePresentation;
  const isComposing = () => composing.current || !!store.getState().session?.composing;
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLSelectElement>('select')?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    const session = store.getState().session;
    if (dirty && session?.sessionId === snapshot.sessionId)
      return holdDocumentEdit(session, '图片有待应用修改，请先在图片调整面板应用或放弃，再保存、切换文档或关闭窗口。');
  }, [dirty, snapshot.sessionId, store]);
  useLayoutEffect(() => () => { replacement.current = null; }, [snapshot, selected, dirty, blocked]);
  function fixReplacement(image: MarkdownImage) {
    const token = {};
    replacement.current = token;
    return {
      snapshot: Object.freeze({ source: snapshot.source, noteId: snapshot.noteId, sessionId: snapshot.sessionId,
        localVersion: snapshot.version, imageFrom: image.from }),
      isActive: () => {
        const session = store.getState().session;
        return replacement.current === token && !!root.current && !root.current.closest('[hidden]') && !isComposing() &&
          session?.sessionId === snapshot.sessionId && session.localVersion === snapshot.version &&
          session.draft.content.format === 'markdown' && session.draft.content.source === snapshot.source;
      },
      onApplied: close,
    };
  }
  const startImageAction = (kind: 'crop' | 'replace') => {
    if (blocked || dirty || !image || isComposing() || tasks.getState().phase !== 'idle') return;
    const fixed = fixReplacement(image);
    if (kind === 'crop') setCrop(fixed);
    else void tasks.getState().choose(fixed);
  };
  const cancelCrop = () => {
    replacement.current = null;
    setCrop(null);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[data-open-image-crop]')?.focus());
  };
  const refresh = () => {
    if (isComposing()) return;
    const next = capture(),
      target = next.images.find((item) => item.from === selected) ?? next.images[0];
    setSnapshot(next);
    setSelected(target?.from ?? -1);
    setValue(fields(target));
    setDeleting(false);
    setConfirmClose(false);
    setMessage('');
  };
  const requestClose = () => {
    if (isComposing()) return;
    if (dirty) setConfirmClose(true);
    else close();
  };
  const apply = () => {
    const session = store.getState().session;
    if (blocked || isComposing() || !dirty || !image) return;
    if (
      session?.sessionId !== snapshot.sessionId ||
      session.localVersion !== snapshot.version ||
      session.draft.content.format !== 'markdown' ||
      session.draft.content.source !== snapshot.source
    ) {
      setMessage('正文已改变，面板修改已保留。请核对后重新载入。');
      return;
    }
    if (!deleting && !parsed.success) {
      setMessage('请输入1–4096像素或1–100%的整数宽度，留空使用原尺寸。');
      return;
    }
    try {
      const patches = planMarkdownImage({
        source: snapshot.source,
        imageFrom: selected,
        action: deleting ? { kind: 'delete' } : { kind: 'set', presentation },
      });
      if (!applyPatches(patches)) {
        setMessage('当前不能应用，请结束候选输入、关闭弹窗并核对编辑权限。修改已保留。');
        return;
      }
      refresh();
      setMessage('已应用到正文，可用编辑器撤销一次还原。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <section
      className="markdown-image-editor"
      aria-label="图片调整"
      ref={root}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
      }}
      onMouseDownCapture={(event) => {
        if (isComposing() && (event.target as HTMLElement).closest('button,select')) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (isComposing() && (event.target as HTMLElement).closest('button,select')) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229 || isComposing()) return;
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          apply();
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (crop) cancelCrop();
          else requestClose();
        }
      }}
    >
      {crop && image ? (
        <MarkdownImageCrop noteId={crop.snapshot.noteId} id={image.resourceId}
          disabled={blocked || resourcePhase !== 'idle'} cancel={cancelCrop}
          prepare={(encode) => { void tasks.getState().prepareCrop(crop, encode); }} />
      ) : <>
      <div className="image-editor-heading">
        <VectorCopy as="strong">图片调整</VectorCopy>
        <VectorSelect
          aria-label="选择图片"
          disabled={dirty || stale}
          value={selected}
          onChange={(event) => {
            const from = Number(event.target.value);
            setSelected(from);
            setValue(fields(snapshot.images.find((item) => item.from === from)));
            setMessage('');
          }}
        >
          {snapshot.images.length ? (
            snapshot.images.map((item) => (
              <option key={item.from} value={item.from}>
                第{item.line}行 · {item.label || '未命名图片'}
              </option>
            ))
          ) : (
            <option value={-1}>没有受管图片</option>
          )}
        </VectorSelect>
        <VectorCopy as="span">{dirty ? '待应用修改' : '已与正文同步'}</VectorCopy>
        <VectorButton type="button" aria-label="关闭图片调整" onClick={requestClose}>
          关闭
        </VectorButton>
      </div>
      <VectorCopy as="p" className="image-editor-hint">
        高度自动等比缩放，宽度受正文列限制。Ctrl+Enter 应用；一次撤销。删除仅移除此处引用，保留原图资源。
      </VectorCopy>
      {stale && (
        <VectorCopy as="p" role="alert">
          正文已改变，面板修改已保留。请核对后放弃修改并重新载入。
        </VectorCopy>
      )}
      {disabled && (
        <VectorCopy as="p" role="status">
          当前只读或处于阅读预览，返回编辑模式后可继续。
        </VectorCopy>
      )}
      {!image ? (
        <VectorCopy as="p">
          请先通过“插入当前文档资源”选择并确认图片，再打开此面板。远程地址和相邻文件不自动加载。
        </VectorCopy>
      ) : (
        <>
          <div className="image-editor-controls">
            <VectorCopy as="label">
              显示宽度
              <VectorField
                type="number"
                aria-label="图片宽度"
                min={1}
                max={value.unit === '%' ? 100 : 4096}
                step={1}
                placeholder="原尺寸"
                value={value.width}
                disabled={blocked || deleting}
                onChange={(event) => setValue((current) => ({ ...current, width: event.target.value }))}
              />
            </VectorCopy>
            <VectorSelect
              aria-label="图片宽度单位"
              value={value.unit}
              disabled={blocked || deleting}
              onChange={(event) => setValue((current) => ({ ...current, unit: event.target.value, width: '' }))}
            >
              <option value="px">像素</option>
              <option value="%">正文宽度 %</option>
            </VectorSelect>
            <VectorCopy as="label">
              对齐
              <VectorSelect
                aria-label="图片对齐"
                value={value.align}
                disabled={blocked || deleting}
                onChange={(event) =>
                  setValue((current) => ({ ...current, align: event.target.value as ImagePresentation['align'] }))
                }
              >
                <option value="inline">行内</option>
                <option value="left">左对齐</option>
                <option value="center">居中</option>
                <option value="right">右对齐</option>
                <option value="float-left">左浮动</option>
                <option value="float-right">右浮动</option>
              </VectorSelect>
            </VectorCopy>
            <VectorButton
              type="button"
              disabled={blocked}
              onClick={() => {
                setValue(fields(undefined));
                setDeleting(false);
              }}
            >
              恢复原尺寸与行内
            </VectorButton>
            <VectorButton type="button" disabled={blocked} onClick={() => setDeleting((current) => !current)}>
              {deleting ? '保留此处图片' : '删除此处引用'}
            </VectorButton>
          </div>
          {!deleting && !parsed.success && (
            <VectorCopy as="p" role="alert">
              宽度须为1–4096像素或1–100%的整数；留空使用原尺寸。
            </VectorCopy>
          )}
          {deleting ? (
            <VectorCopy as="p" role="status">
              应用后将删除此处图片引用；原资源和其他引用保留，可撤销。
            </VectorCopy>
          ) : (
            <div className="image-editor-preview" aria-label="调整效果预览">
              <ManagedImage
                noteId={snapshot.noteId}
                id={image.resourceId}
                label={image.label}
                presentation={presentation}
              />
            </div>
          )}
        </>
      )}
      <VectorCopy as="div" className="image-editor-footer">
        <VectorButton type="button" disabled={blocked || !dirty || (!deleting && !parsed.success)} onClick={apply}>
          应用图片调整
        </VectorButton>
        <VectorButton type="button" disabled={blocked || dirty || !image || resourcePhase !== 'idle'} onClick={() => startImageAction('replace')}
          title={resourcePhase !== 'idle' ? '请先处理或关闭现有资源任务' : dirty ? '请先应用或放弃面板修改' : '保留此处的替代文本、标题、宽度和对齐'}>
          替换图片
        </VectorButton>
        <VectorButton type="button" data-open-image-crop disabled={blocked || dirty || !image || resourcePhase !== 'idle'} onClick={() => startImageAction('crop')}>
          裁剪图片
        </VectorButton>
        <VectorButton type="button" onClick={refresh}>
          放弃图片修改并重新载入
        </VectorButton>
        {message && (
          <VectorCopy as="span" role="status">
            {message}
          </VectorCopy>
        )}
      </VectorCopy>
      {confirmClose && (
        <div className="image-editor-footer" role="alert">
          <VectorCopy as="span">关闭将放弃未应用的图片修改。</VectorCopy>
          <VectorButton
            type="button"
            onClick={() => {
              if (!isComposing()) close();
            }}
          >
            放弃图片修改并关闭
          </VectorButton>
          <VectorButton type="button" onClick={() => setConfirmClose(false)}>
            继续调整
          </VectorButton>
        </div>
      )}
      </>}
    </section>
  );
}
