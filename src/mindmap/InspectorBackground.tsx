import { VectorFileInput } from '../ui/VectorFileInput';
import { VectorPaintInput } from '../ui/VectorPaintInput';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { RelationsPanel } from './RelationsPanel';
import { mapThemes } from './styles';
import { readBackground } from './background';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { MindmapDocument } from './domain';
import type { MindmapWorkspace } from './workspace';

type SetValue<T> = Dispatch<SetStateAction<T>>;
type Props = {
  workspace: MindmapWorkspace;
  d: MindmapDocument;
  sessionId: NonNullable<ReturnType<MindmapWorkspace['get']>>['sessionId'];
  patch(command: Parameters<MindmapWorkspace['command']>[0], key?: string | null, input?: boolean): unknown;
  clearOverrides: boolean;
  setClearOverrides: SetValue<boolean>;
  imageBusy: boolean;
  setImageBusy: SetValue<boolean>;
  imageError: string;
  setImageError: SetValue<string>;
  imageRequest: RefObject<number>;
};
export function InspectorBackground({
  workspace,
  d,
  sessionId: currentSessionId,
  patch,
  clearOverrides,
  setClearOverrides,
  imageBusy,
  setImageBusy,
  imageError,
  setImageError,
  imageRequest,
}: Props) {
  return (
    <>
      <VectorCopy as="h3">整图属性</VectorCopy>
      <RelationsPanel workspace={workspace} document={d} />
      <VectorCopy as="label">
        整图主题
        <VectorSelect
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
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        <VectorToggle type="checkbox" checked={clearOverrides} onChange={(e) => setClearOverrides(e.target.checked)} />
        切换时清除全部节点覆盖和分支样式
      </VectorCopy>
      <VectorCopy as="p" className="muted-copy">
        默认保留用户定制（包括旧节点样式）；勾选清除后随主题重新配色，可撤销。
      </VectorCopy>
      <VectorCopy as="label">
        布局
        <VectorSelect
          value={d.layout}
          onChange={(e) => patch({ type: 'document', patch: { layout: e.target.value as MindmapDocument['layout'] } })}
        >
          <option value="bilateral">双向思维导图</option>
          <option value="right">右向逻辑树</option>
          <option value="free">自由布局</option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        分支间距 <VectorCopy as="span">{d.gap}px</VectorCopy>
        <VectorPaintInput
          type="range"
          min={16}
          max={160}
          value={d.gap}
          onChange={(e) => patch({ type: 'document', patch: { gap: +e.target.value } }, 'gap')}
        />
      </VectorCopy>
      <VectorCopy as="label">
        基础主题
        <VectorSelect
          value={d.palette}
          onChange={(e) =>
            patch({ type: 'document', patch: { palette: e.target.value as MindmapDocument['palette'] } })
          }
        >
          <option value="branches">分支配色</option>
          <option value="neutral">中性色</option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        背景
        <VectorSelect
          value={d.background}
          onChange={(e) =>
            patch({ type: 'document', patch: { background: e.target.value as MindmapDocument['background'] } })
          }
        >
          <option value="dots">点阵</option>
          <option value="plain">纯色</option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        自定义背景图片
        <VectorFileInput
          aria-label="自定义背景图片"
          accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
          disabled={imageBusy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const request = ++imageRequest.current;
            const sessionId = currentSessionId;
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
      </VectorCopy>
      {imageBusy && (
        <VectorCopy as="p" role="status">
          正在解码背景图片…
        </VectorCopy>
      )}
      {imageError && (
        <VectorCopy as="p" role="alert">
          {imageError}
        </VectorCopy>
      )}
      {d.backgroundImage && (
        <>
          <VectorCopy as="label">
            图片适应方式
            <VectorSelect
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
            </VectorSelect>
          </VectorCopy>
          <VectorCopy as="label">
            背景不透明度 {d.backgroundImage.opacity}%
            <VectorPaintInput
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
          </VectorCopy>
          <VectorButton
            type="button"
            onClick={() => {
              imageRequest.current++;
              patch({ type: 'document', patch: { backgroundImage: null } });
            }}
          >
            移除背景图片
          </VectorButton>
        </>
      )}
      <VectorCopy as="p" className="muted-copy">
        名称与中心主题文字独立。视口变化单独保存，不产生内容修订。
      </VectorCopy>
    </>
  );
}
