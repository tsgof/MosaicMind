import { useState, type SVGProps } from 'react';
import { codeThemes, changeCodeAppearance } from '../markdownCodeAppearance';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { WritingMenu } from './WritingMenu';
import './cherryCodeThemeMenu.css';

const labels = ['跟随工作台', 'light', 'dark', 'one light', 'one dark', 'vs light', 'vs dark', 'solarized light', 'tomorrow dark', 'okaidia', 'twilight', 'coy'];
// Original Cherry 0.11.13 ch-icon glyphs EA95 and EA47, without the font.
const glyphs = {
  theme: 'M360 1081Q318 1082 277 1055Q235 1028 232 952V720Q224 662 167 627Q111 593 103 592Q111 591 167.5 556.5Q224 522 232 463V180Q235 105 277 77Q318 50 360 51ZM772 1081Q814 1082 856 1055Q897 1028 901 952V720Q909 662 965 627Q1021 593 1029 592Q1021 591 965 556Q909 522 901 463V180Q897 105 856 77Q814 50 772 51Z',
  wrap: 'M1023 981Q998 981 982 964Q965 948 965 923V427H249L315 493Q332 511 332 534Q332 557 315 575Q297 592 274 592Q251 592 233 575L66 408L65 407Q63 404 60 400Q58 397 56 393Q55 389 53 385Q52 381 52 376V372Q51 371 51 369Q51 368 52 368V359L54 351L58 343L59 341Q59 340 60 340L62 336L63 335L65 333Q65 332 67 331Q67 330 68 329L229 168Q238 160 248 155Q259 151 270 151Q281 151 292 155Q302 160 311 168Q328 186 328 209Q328 232 311 250L249 312H1023Q1047 312 1063.5 328.5Q1080 345 1081 370V923Q1080 948 1064 964Q1047 981 1023 981Z',
};
function ThemeIcon({ size = 15, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 1132 1132" fill="currentColor" {...props}><path transform="translate(0 1132) scale(1 -1)" d={glyphs.theme} /></svg>;
}

export function CherryCodeThemeMenu({ model }: { model: CherryEditorPanelModel }) {
  const [open, setOpen] = useState(false);
  const { settings, settingsStatus, settingsError, appearance, composing, view, store } = model;
  const value = appearance.codeAppearance;
  const blocked = () => composing.current || view.current?.compositionStarted || store.getState().session?.composing;
  const change = (patch: Parameters<typeof changeCodeAppearance>[1], button: HTMLButtonElement) => {
    if (blocked() || settings.getState().status === 'loading') return;
    button.closest('.markdown-writing-menu')?.querySelector<HTMLButtonElement>('[data-writing-trigger]')?.focus({ preventScroll: true });
    setOpen(false);
    void changeCodeAppearance(settings, patch);
  };
  return <WritingMenu label="代码主题" icon={ThemeIcon} iconOnly open={open} close={() => setOpen(false)}
    maxHeight={590} toggle={() => { if (blocked()) return false; setOpen(!open); return true; }}>
    <div className="cherry-code-theme-options">
      <button type="button" aria-pressed={value.wrap} disabled={settingsStatus === 'loading'}
        onClick={event => change({ wrap: !settings.getState().value.codeAppearance.wrap }, event.currentTarget)}>
        <svg width="15" height="15" viewBox="0 0 1132 1132" fill="currentColor" aria-hidden="true"><path transform="translate(0 1132) scale(1 -1)" d={glyphs.wrap} /></svg>自动换行</button>
      <hr />
      {codeThemes.map((theme, index) => <button key={theme} type="button" aria-pressed={value.theme === theme} disabled={settingsStatus === 'loading'}
        onClick={event => change({ theme }, event.currentTarget)}>{labels[index]}</button>)}
      {settingsError && <><p role="alert">{settingsError}</p><button type="button" onClick={() => { void settings.getState().retry(); }}>重试</button></>}
    </div>
  </WritingMenu>;
}
