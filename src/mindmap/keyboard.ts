export function protectedKey(
  event: { defaultPrevented: boolean; repeat: boolean; isComposing?: boolean; keyCode: number },
  composing: boolean,
) {
  return event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || composing;
}
export function textTarget(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable="true"]');
}
