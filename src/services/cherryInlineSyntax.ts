import type { Construct, State, Tokenizer } from 'micromark-util-types';
import type { Extension as FromMarkdownExtension } from 'mdast-util-from-markdown';
import type { Plugin } from 'unified';

declare module 'micromark-util-types' {
  interface TokenTypeMap { cherryInline: 'cherryInline'; cherryMarker: 'cherryMarker' }
}
declare module 'mdast' {
  interface CherryInline extends Parent { type: 'cherryInline'; children: PhrasingContent[]; data: { hName: string; hProperties?: Record<string, string> } }
  interface PhrasingContentMap {
    cherryInline: CherryInline;
  }
  interface RootContentMap { cherryInline: CherryInline }
}

export const cherryColors = ['red', 'orange', 'green', 'blue', 'purple', 'gray'] as const;
export function validCherryColor(value: string) {
  return /^(?:#[\da-f]{3}|#[\da-f]{6}|red|orange|green|blue|purple|gray|black|white|yellow|pink|cyan|teal|navy|maroon|lime|olive|silver)$/i.test(value);
}

/** Cherry 0.11.11 spellings; micromark owns escaping, code boundaries and nesting.
 * No HTML or CSS from the source is executed. The host emits bounded properties. */
const tokenize: Tokenizer = function(effects, ok, nok) {
  let marker = '', header = '', body = '', closing = 0;
  const start: State = code => {
    if (code === null) return nok(code);
    if (code === 47 && this.previous !== null && this.previous !== 32) return nok(code);
    marker = String.fromCharCode(code);
    effects.enter('cherryInline'); effects.enter('cherryMarker'); effects.consume(code);
    return opening;
  };
  const opening: State = code => {
    if (code !== null && String.fromCharCode(code) === marker[0] && marker.length === 1 && marker !== '/') {
      marker += marker; effects.consume(code); return headerOrBody;
    }
    return headerOrBody(code);
  };
  const headerOrBody: State = code => {
    if (marker === '=') return nok(code);
    if (marker[0] === '!') {
      if (code === 32 && header.length) {
        if (marker === '!!' ? !validCherryColor(header) : !/^(?:[1-9]|[1-6]\d|7[0-2])$/.test(header)) return nok(code);
        effects.consume(code); effects.exit('cherryMarker'); effects.enter('chunkText', { contentType: 'text' }); return content;
      }
      if (code === null || code < 0 || header.length >= 20 || !/[\da-z#]/i.test(String.fromCharCode(code))) return nok(code);
      header += String.fromCharCode(code); effects.consume(code); return headerOrBody;
    }
    effects.exit('cherryMarker'); effects.enter('chunkText', { contentType: 'text' }); return content(code);
  };
  const content: State = code => {
    if (code === null || code < 0 || body.length >= 8192) return nok(code);
    let escapes = 0;
    if (String.fromCharCode(code) === marker[0]) for (let n = body.length - 1; n >= 0 && body[n] === '\\'; n--) escapes++;
    if (String.fromCharCode(code) === marker[0] && body && escapes % 2 === 0) {
      effects.exit('chunkText'); effects.enter('cherryMarker'); return close(code);
    }
    body += String.fromCharCode(code); effects.consume(code); return content;
  };
  const close: State = code => {
    if (code !== null && String.fromCharCode(code) === marker[0] && closing < marker.length) {
      closing++; effects.consume(code); return close;
    }
    if (closing !== marker.length) return nok(code);
    if (marker === '/' && code !== null && code !== 32 && code >= 0) return nok(code);
    effects.exit('cherryMarker'); effects.exit('cherryInline'); return ok(code);
  };
  return start;
};
const construct: Construct = { name: 'cherryInline', tokenize };
const fromMarkdown: FromMarkdownExtension = {
  enter: {
    cherryInline(token) {
      const value = this.sliceSerialize(token);
      const header = /^(!!([^ ]+) |!(\d+) )/.exec(value);
      const properties = header?.[2] ? { dataCherryColor: header[2] } : header?.[3] ? { dataCherrySize: header[3] } : undefined;
      this.enter({ type: 'cherryInline', children: [], data: {
        hName: value.startsWith('^^') || value.startsWith('~') ? 'sub' : value.startsWith('^') ? 'sup' : value.startsWith('==') ? 'mark' : value.startsWith('/') ? 'u' : 'span',
        ...(properties ? { hProperties: properties } : {}),
      } }, token);
    },
  },
  exit: { cherryInline(token) { this.exit(token); } },
};
export const remarkCherryInline: Plugin = function() {
  const data = this.data();
  (data.micromarkExtensions ??= []).push({ text: { 33: construct, 47: construct, 61: construct, 94: construct } });
  (data.fromMarkdownExtensions ??= []).push(fromMarkdown);
};
