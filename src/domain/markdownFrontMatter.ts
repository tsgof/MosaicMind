/** Delimiters are presentation syntax, never parsed as YAML values or Markdown. */
export function frontMatterOpening(line: string): string | undefined {
  return /^(---|\+\+\+)[ \t]*$/.exec(line)?.[1];
}

export function frontMatterClosing(line: string, opening: string): boolean {
  return (opening === '---' ? /^(---|\.\.\.)[ \t]*$/ : /^\+\+\+[ \t]*$/).test(line);
}

export function frontMatterBody(source: string): string {
  const lines = source.split(/\r\n|\r|\n/);
  const opening = frontMatterOpening(lines[0] ?? '');
  return opening && frontMatterClosing(lines.at(-1) ?? '', opening) ? lines.slice(1, -1).join('\n') : source;
}

/** Locate delimiters without changing any UTF-16 offset, including mixed LF/CRLF. */
export function findMarkdownFrontMatter(source: string) {
  const prefix = /^(\ufeff?)(---|\+\+\+)[ \t]*(?:\r\n|\r|\n)/u.exec(source);
  if (!prefix) return null;
  const from = prefix[1]!.length, opening = prefix[2]!, bodyFrom = prefix[0].length;
  const lines = /[^\r\n]*(?:\r\n|\r|\n|$)/gu;
  lines.lastIndex = bodyFrom;
  let line = 1;
  for (const match of source.matchAll(lines)) {
    line++;
    const token = match[0].replace(/(?:\r\n|\r|\n)$/u, '');
    if (frontMatterClosing(token, opening)) return { from, to: match.index + token.length,
      bodyFrom, bodyTo: match.index, format: opening === '---' ? 'yaml' : 'toml', line, closingColumn: token.length + 1 } as const;
  }
  return null;
}
