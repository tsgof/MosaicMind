import fs from 'node:fs';
import path from 'node:path';
import {formFixtureSource} from './vector-form-browser.mjs';
import {dateFixtureSource} from './vector-date-browser.mjs';
import {documentFixtureSource} from './vector-document-browser.mjs';
import {persistentEditorFixtureSource} from './vector-editor-fixture.mjs';
import {graphFixtureSource} from './vector-graph-fixture.mjs';

export function writeVectorUIFixture(out) {
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="./entry.tsx"></script></body></html>');
fs.writeFileSync(path.join(out, 'entry.tsx'), `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '/src/App';
import { createWorkspaceStore } from '/src/state/workspace';
import { MemoryOrganization } from '/src/test/memoryOrganization';
import { markdownSettings } from '/src/editor/markdownSettings';
import { MindmapWorkspace } from '/src/mindmap/workspace';
import { MemoryMindmaps } from '/src/test/memoryMindmaps';
${formFixtureSource}
${dateFixtureSource}
${documentFixtureSource}
${persistentEditorFixtureSource}
${graphFixtureSource}
class Repository extends MemoryOrganization {
 records = new Map();
 async list() { return [...this.records.values()]; }
 async get(id) { return structuredClone(this.records.get(id)); }
 async create(draft, id = crypto.randomUUID()) { const now = new Date().toISOString(); const note = {...draft, id, plainText: draft.content.source ?? '', excerpt: draft.content.source ?? '', createdAt: now, updatedAt: now, revision: 1, deletedAt: null}; this.records.set(id,note); return this.get(id); }
 async save(id,draft,revision) { const note=await this.get(id); if(note.revision!==revision) throw Error('conflict'); this.records.set(id,{...note,...draft,revision:revision+1}); return this.get(id); }
 async setDeleted(id,deleted,revision) { const note=await this.get(id); if(note.revision!==revision)throw Error('conflict');this.records.set(id,{...note,deletedAt:deleted?new Date().toISOString():null,revision:revision+1});return this.get(id); }
}
const store = createWorkspaceStore(new Repository());
localStorage.setItem('mosaicmind-theme','dark');
markdownSettings.setState({status:'saved',load:async()=>{},change:async patch=>{markdownSettings.setState(s=>({value:{...s.value,...patch}}));return {saved:true,error:null};}});
await store.getState().setProjectId(null);
const mindmaps = new MindmapWorkspace(new MemoryMindmaps());
window.vectorAcceptance = {store, mindmaps};
const shell=createRoot(document.getElementById('root'));shell.render(<App store={store} mindmaps={mindmaps}/>);
let shellUnmounted=false;
window.unmountVectorShell=()=>{if(shellUnmounted)return;shellUnmounted=true;store.getState().dispose();shell.unmount();};
window.remountVectorShell=async()=>{
  const nextStore=createWorkspaceStore(new Repository());await nextStore.getState().setProjectId(null);
  const nextMaps=new MindmapWorkspace(new MemoryMindmaps());window.vectorAcceptance={store:nextStore,mindmaps:nextMaps};
  createRoot(document.getElementById('root')).render(<App store={nextStore} mindmaps={nextMaps}/>);
};
`);
}
