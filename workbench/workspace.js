(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const toolbar=el('workTools');
  const paths={
    spectra:'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z M13 2v7h7 M7 15h2l2-4 2 7 2-3h2',
    search:'M20 20l-4-4 M18 11a7 7 0 1 1-14 0a7 7 0 0 1 14 0',
    analysis:'M9 3h6 M10 3v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3 M8 15h8',
    peaks:'M3 20h18 M4 17l3-7 3 7 4-13 3 13 3-5',
    workspace:'M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v11H3z M3 9h18',
    view:'M3 8V4h4 M17 4h4v4 M21 16v4h-4 M7 20H3v-4 M3 12h18',
    area:'M3 19h18 M5 17l4-9 4 6 5-10 M8 19v-4 M12 19v-5 M16 19v-7',
    methods:'M4 19V5a2 2 0 0 1 2-2h5c2 0 3 1 3 3 0-2 1-3 3-3h1a2 2 0 0 1 2 2v14h-3c-2 0-3 1-3 2 0-1-1-2-3-2z M14 6v15',
    png:'M4 5h16v14H4z M6 16l4-5 3 4 2-2 3 3 M16 9h.1'
  };
  function button(key,label,action){
    const button=document.createElement('button');
    button.type='button';
    button.title=label;
    button.dataset.tool=key;
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.setAttribute('fill','none');
    icon.setAttribute('stroke','currentColor');
    icon.setAttribute('stroke-width','1.7');
    icon.setAttribute('stroke-linecap','round');
    icon.setAttribute('stroke-linejoin','round');
    const path=document.createElementNS(icon.namespaceURI,'path');
    path.setAttribute('d',paths[key]);
    icon.append(path);
    const caption=document.createElement('span');
    caption.textContent=label;
    button.append(icon,caption);
    button.onclick=action;
    toolbar.append(button);
    return button;
  }
  function popup(key,label,title,...content){
    const dialog=document.createElement('dialog');
    dialog.className='raman-dialog workspace-dialog';
    const header=document.createElement('header');
    const heading=document.createElement('h2');
    heading.id=key+'DialogTitle';
    heading.textContent=title;
    const close=document.createElement('button');
    close.type='button';
    close.textContent='Close';
    close.onclick=()=>dialog.close();
    header.append(heading,close);
    dialog.setAttribute('aria-labelledby',heading.id);
    dialog.append(header,...content);
    document.body.append(dialog);
    button(key,label,()=>dialog.showModal());
    return dialog;
  }

  const controls=el('sampleControls');
  controls.querySelector('h2').remove();
  const activeLabel=el('active').closest('label');
  activeLabel.className='active-sample';
  document.querySelector('.plot-heading').after(activeLabel);
  popup('spectra','Spectra','Import and process spectra',controls);

  const quick=el('quickResults').parentElement;
  const search=el('referenceSearch');
  const referenceDialog=popup('search','References','Search and load references',search,quick);
  window.ramanWorkspace={openReferences:()=>{if(!referenceDialog.open)referenceDialog.showModal();}};
  const launcher=el('openChemWizard');
  button('analysis','Analysis',()=>launcher.click());
  launcher.hidden=true;
  button('peaks','Peaks',()=>window.ramanPeakTools.open());

  const plotButtons=el('zoomMode').parentElement;
  const range=el('setRange').parentElement;
  const viewDialog=popup('view','View','Set spectrum view',range,plotButtons);
  const png=el('png');
  png.hidden=true;
  for(const id of ['zoomMode','panMode','reset']){
    el(id).addEventListener('click',()=>viewDialog.close());
  }
  for(const input of range.querySelectorAll('input')){
    input.addEventListener('keydown',event=>{if(event.key==='Enter')el('setRange').click();});
  }
  el('setRange').addEventListener('click',()=>{
    const message=el('viewMessage');
    if(!item()){message.textContent='Load a spectrum first.';return;}
    if(!(el('viewLo').valueAsNumber<el('viewHi').valueAsNumber)){
      message.textContent='Enter an increasing viewing interval.';
      return;
    }
    message.textContent='';
    viewDialog.close();
  });
  const viewMessage=document.createElement('p');
  viewMessage.id='viewMessage';
  viewMessage.setAttribute('role','status');
  viewDialog.append(viewMessage);

  const area=el('areaApply').parentElement;
  const areaDialog=popup('area','Measure','Measure band area',area,el('areaResult'));
  const dragArea=el('areaMode');
  area.append(dragArea);
  dragArea.addEventListener('click',()=>areaDialog.close());
  const methods=document.querySelector('footer');
  methods.querySelector('h2').remove();
  popup('methods','Methods','Methods and citations',methods);
  button('png','Save PNG',()=>png.click());
  const workspaceControls=document.createElement('div');
  workspaceControls.innerHTML='<p>Workspace files contain your spectra, settings, and current analysis. You can reopen them in the browser or Windows app.</p><div class="tools"><button id="saveWorkspace" class="primary" type="button">Save current workspace</button><button id="loadWorkspace" type="button">Open workspace file</button><button id="unloadWorkspace" type="button">Unload current work</button></div><input id="workspaceFile" type="file" accept=".raman-workspace.json,.json,application/json" hidden><p id="workspaceFeedback" role="status"></p>';
  const workspaceDialog=popup('workspace','Workspace','Workspace files',workspaceControls);
  window.ramanWorkspace.closeFiles=()=>workspaceDialog.close();
  el('peakMatchMode').addEventListener('change',()=>{
    window.ramanReferences.changeMatchMode();
    window.ramanHistory?.record('Changed peak matching mode');
  });

  const configFields=['reviewColumns','libraryChoice','chemStep','chemTol','chemY','chemK','chemGroups','chemBand'];
  for(const id of configFields){
    el(id).addEventListener('change',()=>window.ramanHistory?.record('Changed '+(el(id).closest('label')?.firstChild.textContent.trim()||'analysis inputs')));
  }
  el('referencePower').onchange=()=>{
    el('referencePeakMode').disabled=!el('referencePower').value;
    if(!el('referencePower').value)el('referencePeakMode').value='all';
    else if(el('referencePeakMode').value==='all')el('referencePeakMode').value='include';
    updatePower();
  };
  el('referencePeakMode').onchange=updatePower;
  function updatePower(){
    if(el('peakMatchMode').value==='exact')window.ramanReferences.changeMatchMode();
    else window.ramanReferences.refilter();
    window.ramanComparison.refreshPower();
    window.ramanHistory?.record('Changed reference laser power filter');
  }
})();

