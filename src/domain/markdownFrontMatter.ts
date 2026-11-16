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
