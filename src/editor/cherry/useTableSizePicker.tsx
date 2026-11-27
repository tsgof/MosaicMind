import { useLayoutEffect, useState } from 'react';
import { CherryTableSizePicker } from './CherryTableSizePicker';
import { prepareTableSize } from './writingTableSize';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

export function useTableSizePicker(model: CherryEditorPanelModel) {
  const [active, setActive] = useState<{ anchor: HTMLElement; intent: ReturnType<typeof prepareTableSize> }>();
  const { mode, disabled, store, setNotice, tableOpen, imageOpen, compatibleInput, toolbar } = model;
  useLayoutEffect(() => {
    setActive(undefined);
  }, [mode, disabled, tableOpen, imageOpen, compatibleInput, toolbar.visible]);
  useLayoutEffect(() => {
    if (!active) return;
    return store.subscribe(() => {
      if (store.getState().session?.composing || !active.intent.current()) {
        setActive((current) => (current === active ? undefined : current));
      }
    });
  }, [active, store]);
  function open(anchor: HTMLElement) {
    try {
      setActive({ anchor, intent: prepareTableSize(model) });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }
  const picker = active && (
    <CherryTableSizePicker
      anchor={active.anchor}
      dismiss={(restore) => {
        setActive(undefined);
        if (restore)
          requestAnimationFrame(() => {
            const trigger = active.anchor.isConnected
              ? active.anchor
              : model.panel.current?.querySelector<HTMLElement>(
                  '[data-writing-trigger="表格"],button[aria-label="插入"]',
                );
            if (trigger?.isConnected) trigger.focus({ preventScroll: true });
            else active.intent.focus();
          });
      }}
      select={(row, col) => {
        setActive(undefined);
        try {
          active.intent.apply(row, col);
          setNotice('');
        } catch (error) {
          setNotice(error instanceof Error ? error.message : String(error));
        }
        requestAnimationFrame(() => active.intent.focus());
      }}
    />
  );
  return { open, picker };
}
