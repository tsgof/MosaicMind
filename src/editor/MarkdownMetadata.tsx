import { frontMatterBody } from '../domain/markdownFrontMatter';

export function MarkdownMetadata({ source }: { source: string }) {
  return <aside className="markdown-metadata" aria-label="文档元数据">
    <div className="markdown-metadata-label">文档元数据 · {source.startsWith('---') ? 'YAML' : 'TOML'}</div>
    <div className="markdown-metadata-body">{frontMatterBody(source)}</div>
  </aside>;
}
