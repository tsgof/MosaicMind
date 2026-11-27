# Noto Sans SC regular shards for formula SVG

Source: `@fontsource/noto-sans-sc@5.2.8`, regular/normal WOFF entries from its `400.css`. The npm archive is locked by SHA-512 in `scripts/pack-formula-noto-font.py`. The individual font binaries are unchanged and concatenated into `regular.woffpack`; `index.json` maps Unicode ranges to byte offsets via a shard table. No files are installed as system or web fonts. The existing MathJax font supplies math symbols; the bundled regular face only supplies supported Han and CJK punctuation fallback outlines.

The preserved `LICENSE` is SIL Open Font License 1.1. The product notice builder verifies both data hashes and distributes this license with the application. Exported SVGs contain drawn glyph geometry, not the font or its tables.

Reproduce with `npm pack @fontsource/noto-sans-sc@5.2.8 --pack-destination docs/audit` and `python scripts/pack-formula-noto-font.py docs/audit/fontsource-noto-sans-sc-5.2.8.tgz` from the repository root. Do not generate the pack at application startup or download font data at runtime from a CDN.
