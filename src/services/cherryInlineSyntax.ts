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

const shade = '(#[\\da-f]{6}|#[\\da-f]{3}|[a-z]+)';
const colorPrefix = new RegExp(`^(!{2,3})${shade} `, 'i');
export function parseCherryInlineColor(value: string) {
  const first = colorPrefix.exec(value);
  if (!first || !validCherryColor(first[2]!)) return null;
  const next = colorPrefix.exec(value.slice(first[0].length));
  const second = next && first[1]!.length !== next[1]!.length && validCherryColor(next[2]!) ? next : null;
  const prefix = first[0].length + (second?.[0].length ?? 0), suffix = second ? 5 : first[1]!.length;
  for (let i = prefix, escaped = false; i < Math.min(value.length, prefix + 8192); i++) {
    const char = value[i];
    if (char === '\r' || char === '\n') return null;
    if (i > prefix && char === '!' && !escaped) {
      if (value.slice(i, i + suffix) !== '!'.repeat(suffix)) return null;
      return { length: i + suffix, prefix, suffix, body: value.slice(prefix, i),
        text: first[1] === '!!' ? first[2]! : second?.[2] ?? null,
        background: first[1] === '!!!' ? first[2]! : second?.[2] ?? null };
    }
    escaped = char === '\\' && !escaped;
  }
  return null;
}

/** Cherry color and text spellings; micromark owns escaping, code boundaries and nesting.
 * No HTML or CSS from the source is executed. The host emits bounded properties. */
const tokenize: Tokenizer = function(effects, ok, nok) {
  let marker = '', header = '', body = '', closing = 0;
  let suffix = 0, second = '', secondHeader = '';
  const beginBody: State = code => { effects.exit('cherryMarker'); effects.enter('chunkText', { contentType: 'text' }); return content(code); };
  const extraColor: Construct = { tokenize(extra, yes, no) {
    const expected = marker === '!!' ? 3 : 2;
    second = ''; secondHeader = ''; extra.enter('cherryMarker');
    const bangs: State = code => {
      if (second.length === expected) return read(code);
      if (code !== 33) return no(code);
      second += '!'; extra.consume(code); return bangs;
    };
    const read: State = code => {
      if (code === 32 && validCherryColor(secondHeader)) { extra.consume(code); extra.exit('cherryMarker'); return yes; }
      if (code === null || code < 0 || secondHeader.length >= 20 || !/[\da-z#]/i.test(String.fromCharCode(code))) return no(code);
      secondHeader += String.fromCharCode(code); extra.consume(code); return read;
    };
    return bangs;
  } };
  const start: State = code => {
    if (code === null) return nok(code);
    if (code === 47 && this.previous !== null && this.previous !== 32) return nok(code);
    marker = String.fromCharCode(code);
    effects.enter('cherryInline'); effects.enter('cherryMarker'); effects.consume(code);
    return opening;
  };
  const opening: State = code => {
    if (code !== null && String.fromCharCode(code) === marker[0] && (marker.length === 1 || marker === '!!') && marker !== '/') {
      marker += marker[0]; effects.consume(code); return opening;
    }
    return headerOrBody(code);
  };
  const headerOrBody: State = code => {
    if (marker === '=') return nok(code);
    if (marker[0] === '!') {
      if (code === 32 && header.length) {
        if (marker.length >= 2 ? !validCherryColor(header) : !/^(?:[1-9]|[1-6]\d|7[0-2])$/.test(header)) return nok(code);
        effects.consume(code); suffix = marker.length;
        return marker.length >= 2 ? effects.attempt(extraColor, code => { suffix = 5; return beginBody(code); }, beginBody) : beginBody;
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
    if (code !== null && String.fromCharCode(code) === marker[0] && closing < (suffix || marker.length)) {
      closing++; effects.consume(code); return close;
    }
    if (closing !== (suffix || marker.length)) return nok(code);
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
      const color = parseCherryInlineColor(value);
      const size = /^!(\d+) /.exec(value)?.[1];
      const properties = color ? { ...(color.text ? { dataCherryColor: color.text } : {}),
        ...(color.background ? { dataCherryBackground: color.background } : {}) } : size ? { dataCherrySize: size } : undefined;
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
