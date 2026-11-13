# Cherry editor source integration

Source: Tencent/cherry-markdown, Apache-2.0, editor 0.11.11, commit
`a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c`. Copyright headers and LICENSE are retained.

This is the standalone Cherry Editor/CM6Adapter source closure, not the Vue client
or an npm bundle containing another copy of CodeMirror. CodeMirror is provided by
the host through peer dependencies. No client icons, fonts or artwork are copied.

Local modifications: resolve source aliases to relative imports; add `initHost`
to install the complete host policy before creating the first editor transaction.
The normal Cherry constructor/adapter/disposer and fallback highlighter are used.
The host owns commands, source mapping, composition, preview, resources and storage.
The standalone entry does not install Cherry's preview, HTML paste conversion,
upload, AI, network rendering, source normalization or additional event callbacks.

The typed package entry exposes only constructor, initialization and disposal.
Application integrations never call upstream setValue, reset or separate history.
Vim is an upstream lazy dependency, not an enabled product setting.

Reproduce using `node scripts/vendor-cherry-editor.mjs <pinned-checkout>`.
`upstream.json` records original and modified hashes (LF-normalized); production builds verify the
modified hashes and shared CodeMirror/Lezer runtime, read the
checked-in files and require no checkout or network. Revisit this small patch and
the source/session/security tests before upgrading the upstream commit.
