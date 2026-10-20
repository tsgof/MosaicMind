// CDP fault experiment against a verified synthetic app. No production debug API.
export async function closeFaultProbe(c) {
  const { evaluate, invoke, until, save, wait } = c;
  const result = { faultInjection: true, originalTimeoutUnresolved: true, cases: [] };
  await evaluate(`(()=>{let f=document.querySelector('.app-shell');f=f[Object.keys(f).find(k=>k.startsWith('__reactFiber'))];while(f&&!f.memoizedProps?.store?.getState)f=f.return;if(!f)throw Error('workspace unavailable');window.__faultStore=f.memoizedProps.store;window.__faultStages=[];window.__faultListener=e=>{if(__faultStages.length<128)__faultStages.push(e.detail)};addEventListener('mosaicmind:close-stage',__faultListener)})()`);
  const request = () => invoke('plugin:window|close', { label: 'main' });
  const collect = name => evaluate(`({name:${JSON.stringify(name)},stages:[...__faultStages],closing:__faultStore.getState().closing,error:__faultStore.getState().error,checkpoint:document.querySelector('[data-checkpoint-status]')?.dataset.checkpointStatus})`);
  try {
    await evaluate(`(()=>{const s=__faultStore.getState();window.__originalFaultSave=s.save;__faultStore.setState({save:async()=>{await __originalFaultSave();throw Error('isolated async body failure')}})})()`);
    await request(); await until(`__faultStages.some(e=>e.stage==='request'&&e.state==='blocked')`);
    result.cases.push(await collect('async-body-failure'));
    await evaluate(`__faultStore.setState({save:__originalFaultSave});__faultStages.length=0`);
    await evaluate(`(()=>{const s=__faultStore.getState();window.__originalCheckpoint=s.checkpointDraft;__faultStore.setState({checkpointDraft:()=>new Promise(r=>window.__releaseCheckpoint=()=>r(false))})})()`);
    await request(); await until(`typeof window.__releaseCheckpoint==='function'`);
    await request(); await wait(100);
    result.cases.push(await collect('pending-checkpoint-and-duplicate-request'));
    await evaluate('__releaseCheckpoint()'); await until(`__faultStages.some(e=>e.stage==='request'&&e.state==='blocked')`);
    result.cases.push(await collect('explicit-checkpoint-protection'));
    await evaluate(`__faultStore.setState({checkpointDraft:__originalCheckpoint});__faultStages.length=0;window.__originalExportFlush=__faultStore.getState().documentExport.getState().flush;__faultStore.getState().documentExport.setState({flush:async()=>{throw Error('isolated export failure')}})`);
    await request(); await until(`__faultStages.some(e=>e.stage==='request'&&e.state==='blocked')`);
    result.cases.push(await collect('async-export-failure-independent-body-and-checkpoint'));
    if (result.cases.some(r => r.stages.some(e => e.stage === 'destroy'))) throw Error('Fault protection unexpectedly destroyed window');
    if (!result.cases[1].stages.some(e => e.state === 'duplicate') || !result.cases[3].stages.some(e => e.stage === 'checkpoint' && e.state === 'complete')) throw Error('Missing fault stage evidence');
    result.passed = true; save('close-fault-results', result);
  } finally {
    await evaluate(`(()=>{const s=__faultStore.getState();if(window.__originalFaultSave)__faultStore.setState({save:__originalFaultSave});if(window.__originalCheckpoint)__faultStore.setState({checkpointDraft:__originalCheckpoint});if(window.__originalExportFlush)s.documentExport.setState({flush:__originalExportFlush});window.__releaseMaintenance?.();window.__restoreMaintenance?.();removeEventListener('mosaicmind:close-stage',__faultListener);for(const k of ['__faultStore','__faultStages','__faultListener','__originalFaultSave','__originalCheckpoint','__originalExportFlush','__releaseCheckpoint','__releaseMaintenance','__restoreMaintenance','__maintenanceNativeCompleted'])delete window[k]})()`);
  }
}
