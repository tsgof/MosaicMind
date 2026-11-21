import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import type { CodeLanguageTarget } from '../application/markdownCodeLanguage';
import { cherryCodeLanguageOptions } from './cherryCodeLanguageOptions';
import './previewCodeLanguage.css';

type Apply = (language: string) => void;
export type ResolveCodeLanguage = (target: CodeLanguageTarget, sessionId: string, version: number) => Apply;
export interface CodeLanguageScopeValue {
  targets: ReadonlyMap<number, CodeLanguageTarget>;
  begin: (target: CodeLanguageTarget) => Apply;
}
const CodeLanguageContext = createContext<CodeLanguageScopeValue | null>(null);
export function CodeLanguageScope({ value, children }: { value: CodeLanguageScopeValue | null; children: ReactNode }) {
  return <CodeLanguageContext.Provider value={value}>{children}</CodeLanguageContext.Provider>;
}
const known = new Set(cherryCodeLanguageOptions);

export function PreviewCodeLanguage({ blockFrom, language }: { blockFrom: number | undefined; language: unknown }) {
  const scope = useContext(CodeLanguageContext);
  const target = blockFrom === undefined ? undefined : scope?.targets.get(blockFrom);
  const [error, setError] = useState('');
  const [optionsReady, setOptionsReady] = useState(false);
  const intent = useRef<Apply | null>(null);
  const label = (typeof language === 'string' && language) || '代码';
  if (!scope || !target) return <span className="preview-language">{label}</span>;
  const begin = () => {
    if (intent.current) return;
    try {
      intent.current = scope.begin(target);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <span className="preview-code-language-field">
      <span aria-hidden="true" className="preview-language">
        {label}
      </span>
      <select
        className="cherry-code-preview-lang-select"
        aria-label="切换代码块语言"
        value={known.has(target.expected) ? target.expected : ''}
        onFocus={() => {
          setOptionsReady(true);
          begin();
        }}
        onPointerDown={() => {
          setOptionsReady(true);
          begin();
        }}
        onPointerEnter={() => setOptionsReady(true)}
        onPointerLeave={(event) => {
          if (event.currentTarget !== document.activeElement) setOptionsReady(false);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') {
            intent.current = null;
            setError('');
            return;
          }
          if (event.key !== 'Tab') begin();
        }}
        onBlur={() => {
          intent.current = null;
          setOptionsReady(false);
        }}
        onChange={(event) => {
          const apply = intent.current,
            next = event.currentTarget.value;
          intent.current = null;
          if (!known.has(next)) return;
          try {
            if (!apply) throw new Error('语言选择器未绑定当前代码块，请重新选择。');
            apply(next);
            setError('');
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : String(reason));
          }
        }}
      >
        <option value="" disabled hidden>
          Choose here
        </option>
        {(optionsReady ? cherryCodeLanguageOptions : known.has(target.expected) ? [target.expected] : []).map(
          (option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ),
        )}
      </select>
      {error && (
        <span role="alert" className="preview-code-language-error">
          {error}
        </span>
      )}
    </span>
  );
}
