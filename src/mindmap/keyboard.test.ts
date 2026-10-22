// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { protectedKey, textTarget } from './keyboard';
describe('mindmap input priority guards',()=>{
  it.each([{defaultPrevented:true},{repeat:true},{isComposing:true},{keyCode:229}])('does not dispatch protected event %j',overrides=>{expect(protectedKey({defaultPrevented:false,repeat:false,keyCode:13,...overrides},false)).toBe(true);});
  it('protects native composition independently of key payload',()=>{expect(protectedKey({defaultPrevented:false,repeat:false,keyCode:13},true)).toBe(true);expect(protectedKey({defaultPrevented:false,repeat:false,keyCode:13},false)).toBe(false);});
  it('reserves text, select and editable controls for local text history',()=>{for(const tag of['input','textarea','select'])expect(textTarget(document.createElement(tag))).toBe(true);const div=document.createElement('div');div.contentEditable='true';div.setAttribute('contenteditable','true');expect(textTarget(div)).toBe(true);expect(textTarget(document.createElement('button'))).toBe(false);});
});
