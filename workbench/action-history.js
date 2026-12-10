(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const actions=el('actionEntries');
  const status=el('historyStatus');
  const limit=30;
  const fieldIds=['baseline','lambda','p','sg','norm','mode','prom','noise','minWidth','distance',
    'processed','raw','showBase','overlay','peakLabels','reviewColumns','libraryChoice','chemStep','chemTol',
    'chemY','chemK','chemGroups','chemBand','referencePower','referencePeakMode','peakMatchMode'];
  let entries=[], current=null, restoring=false, debounce, pendingWrite=Promise.resolve(), ready=false, changedWhileLoading=false;
  const database=new Promise((resolve,reject)=>{
    const open=indexedDB.open('raman-workbench-history',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('workspaces');
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
  function transaction(mode,operation){
    return database.then(db=>new Promise((resolve,reject)=>{
      const tx=db.transaction('workspaces',mode);
      const request=operation(tx.objectStore('workspaces'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
      tx.onerror=()=>reject(tx.error);
    }));
  }
  function fields(){
    return Object.fromEntries(fieldIds.map(id=>{
      const input=el(id);
      return [id,input.type==='checkbox'?input.checked:input.value];
    }));
  }
  const defaults=fields();
  function snapshot(portable=false){
    return {
      fields:fields(), active, view:view?.slice()??null, mode,cursor,selectedPeak,
      spectra:spectra.map(s=>({...s,state:s.state==='running'?(s.result?'done':'waiting'):s.state})),
      chem:window.ramanReferences?.captureSession(),
      reference:portable?window.ramanComparison?.captureWorkspace():window.ramanComparison?.captureSession(),
      search:window.ramanComparison?.captureSearch(),
      peaks:window.ramanPeakTools?.capture()
    };
  }
  function same(a,b){
    if(!b||a.active!==b.active||a.mode!==b.mode||a.cursor!==b.cursor||a.selectedPeak!==b.selectedPeak||String(a.view)!==String(b.view)
      ||a.chem?.last!==b.chem?.last||a.chem?.refs!==b.chem?.refs||a.reference!==b.reference||a.search!==b.search
      ||a.spectra.length!==b.spectra.length||fieldIds.some(id=>a.fields[id]!==b.fields[id]))return false;
    return a.spectra.every((s,i)=>{
      const old=b.spectra[i];
      return s.x===old.x&&s.result===old.result&&s.state===old.state&&String(s.area)===String(old.area);
    });
  }
  function paint(){
    actions.replaceChildren();
    for(const entry of entries){
      const li=document.createElement('li');
      const button=document.createElement('button');
      button.type='button';
      if(entry.id===current)button.setAttribute('aria-current','step');
      const time=document.createElement('time');
      const date=new Date(entry.time);
      time.dateTime=date.toISOString();
      time.textContent=new Intl.DateTimeFormat(undefined,{dateStyle:'short',timeStyle:'short'}).format(date);
      button.append(entry.label,time);
      button.onclick=()=>restore(entry);
      li.append(button);
      actions.append(li);
    }
  }
  function persist(){
    const data={entries:entries.slice(),current};
    pendingWrite=pendingWrite.catch(()=>{}).then(()=>transaction('readwrite',store=>store.put(data,'history')))
      .catch(()=>{status.textContent='Browser storage is unavailable or full. This tab can still restore recent actions.';});
  }
  function flush(){
    if(!debounce)return;
    clearTimeout(debounce.timer);
    const {label}=debounce;
    debounce=null;
    record(label);
  }
  function record(label,{repeat=false,delay=0}={}){
    if(restoring)return;
    if(!ready){changedWhileLoading=true;return;}
    if(delay){
      if(debounce)clearTimeout(debounce.timer);
      debounce={label,timer:setTimeout(flush,delay)};
      return;
    }
    if(debounce){clearTimeout(debounce.timer);debounce=null;}
    const state=snapshot();
    if(!repeat&&same(state,entries.find(entry=>entry.id===current)?.state))return;
    const entry={id:crypto.randomUUID(),label,time:Date.now(),state};
    current=entry.id;
    entries=[entry,...entries].slice(0,limit);
    paint();
    persist();
  }
  function restore(entry,{reopen=true,updateHistory=true}={}){
    restoring=true;
    if(debounce){clearTimeout(debounce.timer);debounce=null;}
    try{
      const state=entry.state;
      clearTimeout(settingsTimer);
      importGeneration++;
      queue=[];
      mapping=null;
      showMapping();
      message('imports','');
      for(const id of fieldIds){
        if(id==='referencePower'||id==='referencePeakMode')continue;
        const value=state.fields[id]??defaults[id];
        const input=el(id);
        if(input.type==='checkbox')input.checked=value;
        else input.value=value;
      }
      spectra=state.spectra.map(s=>({...s,area:s.area?.slice()??null}));
      active=state.active;
      view=state.view?.slice()??null;
      cursor=state.cursor??null;
      selectedPeak=state.selectedPeak??-1;
      drag=null;
      pinch=null;
      pointers.clear();
      el(state.mode+'Mode').click();
      window.ramanPeakHover?.(null);
      refreshList();
      updateRange();
      updateCursor();
      window.ramanReferences?.restoreSession(state.chem);
      const power=el('referencePower'), modeField=el('referencePeakMode');
      const previousPower=state.fields.referencePower;
      if(previousPower&&!Array.from(power.options).some(option=>option.value===previousPower)){
        power.append(new Option(previousPower+' mW',previousPower));
      }
      power.value=previousPower||'';
      modeField.value=state.fields.referencePeakMode||'all';
      modeField.disabled=!power.value;
      window.ramanReferences?.refilter();
      window.ramanComparison?.restoreSearch(state.search);
      window.ramanComparison?.restoreSession(state.reference,reopen&&state.reference?.visible!==false);
      window.ramanPeakTools?.restore(state.peaks,reopen);
      if(!updateHistory)return;
      current=entry.id;
      paint();
      status.textContent='Restored '+entry.label.toLowerCase()+'.';
      if(reopen){
        actions.querySelector('[aria-current=step]')?.focus({preventScroll:true});
        if(!state.reference&&(/^(Searched references|Showed more reference|Selected reference|Matched reference spectra)/.test(entry.label))){
          window.ramanWorkspace.openReferences();
        }
        persist();
      }
    }finally{restoring=false;}
  }

  window.ramanHistory={record};
  const transfer=window.ramanWorkspaceFile;
  const file=el('workspaceFile');
  const feedback=el('workspaceFeedback');
  const save=el('saveWorkspace');
  const load=el('loadWorkspace');
  const unload=el('unloadWorkspace');
  save.onclick=()=>{
    if(spectra.some(s=>s.state==='running')||mapping||loading){
      feedback.textContent='Wait for active processing or finish mapping the imported columns.';
      return;
    }
    try{
      download('raman-studio.raman-workspace.json',transfer.serialize(snapshot(true)),'application/json');
      feedback.textContent='Workspace downloaded.';
    }catch(error){feedback.textContent='Could not save workspace: '+error.message;}
  };
  load.onclick=()=>file.click();
  file.onchange=async()=>{
    const selected=file.files[0];
    if(!selected)return;
    load.disabled=save.disabled=unload.disabled=true;
    try{
      const state=await transfer.parse(selected);
      window.ramanWorkspace.closeFiles();
      restore({state},{updateHistory:false});
      record('Opened workspace '+selected.name,{repeat:true});
      status.textContent='Opened workspace '+selected.name+'.';
    }catch(error){feedback.textContent=error.message;}
    finally{file.value='';load.disabled=save.disabled=unload.disabled=false;}
  };
  unload.onclick=()=>{
    restore({state:{fields:defaults,spectra:[],active:0,view:null,mode:'zoom'}},{reopen:false,updateHistory:false});
    record('Unloaded current workspace',{repeat:true});
    window.ramanWorkspace.closeFiles();
    status.textContent='Current workspace unloaded.';
  };
  window.addEventListener('pagehide',flush);
  Promise.all([transaction('readonly',store=>store.get('history')),window.ramanReferences.powers,window.ramanDesktopLibraries?.ready]).then(([data])=>{
    entries=data?.entries||[];
    current=data?.current??null;
    ready=true;
    const entry=entries.find(entry=>entry.id===current);
    if(entry&&!changedWhileLoading)restore(entry,{reopen:false});
    else if(changedWhileLoading)record('Updated workspace');
    else {paint();el('demo').click();}
  }).catch(()=>{
    ready=true;
    status.textContent='Browser storage is unavailable. This tab can still restore recent actions.';
    if(!changedWhileLoading)el('demo').click();
  });
})();

