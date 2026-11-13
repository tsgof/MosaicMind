# Pinned Drawnix component adapter

Source: official `plait-board/drawnix`, npm `@drawnix/drawnix@0.4.0-0`, gitHead `63584f894de296929280df70405a6d14ba066795`. MIT license is preserved in LICENSE; all runtime dependency notices ship in `public/EDITOR-THIRD-PARTY-NOTICES.txt`.

This directory contains the component artifact, never the upstream web app. The published API lacks host plugin/options and managed image selection hooks. `scripts/adapt-drawnix.mjs` verifies the exact npm tarball SHA512 and applies anchored patches: host plugin/options injection; hide application file/conversion/duplicate history UI; managed image picker; explicit rejection of unavailable converters; CSS variable fix. Host storage, permissions, resources, undo and file publishing live in `src/whiteboard/`.

Regenerate with `node scripts/adapt-drawnix.mjs`; verify committed hashes with `node scripts/check-drawnix.mjs`. `provenance.json` records the expected component/adapter/declaration/license hashes. The host declaration is maintained locally. During a deliberate upgrade inspect the official artifact and license closure, update exact versions/patches/hashes, then run browser/isolated desktop, save/recovery, resources/backup and frozen v1 contract checks. The develop branch is not an API guarantee for this npm release.
