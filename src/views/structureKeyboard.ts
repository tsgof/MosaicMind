export function shouldCreateStructureNodeOnTab(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'isComposing' | 'keyCode'>,
  structureMode: boolean,
  tabMovesFocus: boolean,
): boolean {
  return event.key === 'Tab' && !event.shiftKey && structureMode && !tabMovesFocus && !event.isComposing && event.keyCode !== 229;
}
