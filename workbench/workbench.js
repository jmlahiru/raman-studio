'use strict';
const $=id=>document.getElementById(id);
const canvas=$('plot'),ctx=canvas.getContext('2d');
const palette=['#7d40a0','#a54c11','#254eb7','#aa3057','#557024'];
const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(6)).toString():'—';
const buttonModes=['zoom','pan','area'];
let spectra=[],active=0,queue=[],mapping=null,loading=false,job=0,importGeneration=0;
let view=null,scale=null,selectedPeak=-1,cursor=null,drag=null,pinch=null,mode='zoom';
const pointers=new Map(), pending=new Map();
const worker=new Worker('./analysis-worker.js?v=20261204-8');
let requestID=0, workerFailure='';
worker.onmessage=({data:{id,result,error}})=>{
  const req=pending.get(id);
  if(!req)return;
  pending.delete(id);
  if(error)req.reject(Error(error));else req.resolve(result);
};
worker.onerror=()=>{
  workerFailure='The analysis engine could not run. Reload the page to restart it.';
  for(const req of pending.values())req.reject(Error(workerFailure));
  pending.clear();
};
function request(op,...args){
  if(workerFailure)return Promise.reject(Error(workerFailure));
  return new Promise((resolve,reject)=>{
    const id=++requestID;
    pending.set(id,{resolve,reject});
    worker.postMessage({id,op,args});
  });
}
const item=()=>spectra[active];
const amount=id=>$(id).valueAsNumber;
function message(target,text,kind=''){
  $(target).textContent=text;
  $(target).className=target==='status'?'info '+kind:kind;
}
function readSettings(){
  return {baseline:$('baseline').checked,lambda:amount('lambda'),p:amount('p'),sg:Number($('sg').value),
    norm:$('norm').value,mode:$('mode').value,prom:amount('prom'),noise:amount('noise'),
    minWidth:amount('minWidth'),distance:amount('distance')};
}
function refreshList(reset=false){
  $('active').replaceChildren(...spectra.map((s,i)=>new Option(s.name,String(i))));
  $('active').value=spectra.length?String(active):'';
  if(reset){view=null;cursor=null;selectedPeak=-1;updateRange();updateCursor();}
  render();
}
async function analyze(targets=spectra,action="Ran analysis"){
  if(!$('settings').reportValidity())return;
  const generation=importGeneration;
  const settings=readSettings();
  for(const s of targets){s.state='running';s.job=++job;s.error='';}
  render();
  await Promise.all(targets.map(async s=>{
    const token=s.job;
    try{
      const result=await request('process',{x:s.x,y:s.y},settings);
      if(s.job!==token||generation!==importGeneration)return;
      s.result=result;s.settings=settings;s.state='done';
    }catch(error){
      if(s.job!==token||generation!==importGeneration)return;
      s.result=null;s.state='error';s.error=error.message;
    }
    if(spectra.includes(s))render();
  }));
  if(generation===importGeneration&&(!targets.length||targets.some(s=>spectra.includes(s))))window.ramanHistory?.record(action);
}
function add(s){
  if(spectra.length>=40)throw Error('Maximum 40 spectra. Remove a spectrum before adding another.');
  const firstImport=!s.synthetic&&spectra.every(s=>s.synthetic);
  spectra.push({...s,state:'waiting',area:null});
  if(firstImport)$('overlay').checked=false;
  $('processed').checked=true;
  active=spectra.length-1;refreshList(true);
  void analyze([item()],"Imported "+s.name);
}
function showMapping(){
  $('mapping').hidden=!mapping;
  if(!mapping)return;
  $('mappingName').textContent=mapping.name;
  for(const [id,index] of [['xCol',mapping.table.suggestedX],['yCol',mapping.table.suggestedY]]){
    $(id).replaceChildren(...mapping.table.header.map((label,i)=>new Option((i+1)+' · '+label,String(i))));
    $(id).value=String(index);
  }
}
async function drainQueue(){
  if(loading||mapping)return;
  loading=true;
  const generation=importGeneration;
  try{
    while(queue.length && !mapping){
      const f=queue.shift();
      message('imports','Reading '+f.name+'…');
      try{
        if(f.size>8*1024*1024)throw Error('File exceeds 8 MB.');
        const bytes=await f.arrayBuffer(),head=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
        const encoding=head[0]===255&&head[1]===254?'utf-16le':head[0]===254&&head[1]===255?'utf-16be':'utf-8';
        const table=await request('parse',new TextDecoder(encoding).decode(bytes));
        if(generation!==importGeneration)return;
        if(table.needsMapping||$('reviewColumns').checked){
          mapping={table,name:f.name};showMapping();
          message('imports','Confirm the shift and intensity columns before analysis.');
          continue;
        }
        try{
          const s=await request('map',table,table.suggestedX,table.suggestedY);
          if(generation!==importGeneration)return;
          add({...s,name:f.name});message('imports','Imported '+f.name+'.');
        }catch(error){
          mapping={table,name:f.name};showMapping();message('imports',error.message,'error');
        }
      }catch(error){if(generation===importGeneration)message('imports',f.name+' · '+error.message,'error');}
    }
  }finally{loading=false;if(queue.length&&!mapping)void drainQueue();}
}
$('files').onchange=e=>{queue.push(...e.target.files);e.target.value='';void drainQueue();};
$('useColumns').onclick=async()=>{
  if(!mapping)return;
  const selected=mapping;
  $('useColumns').disabled=true;
  try{
    const s=await request('map',selected.table,Number($('xCol').value),Number($('yCol').value));
    if(mapping!==selected)return;
    add({...s,name:selected.name});mapping=null;showMapping();
    message('imports','Imported '+selected.name+'.');
    void drainQueue();
  }catch(error){message('imports',error.message,'error');}
  finally{$('useColumns').disabled=false;}
};
$('skipFile').onclick=()=>{mapping=null;showMapping();message('imports','File skipped.');void drainQueue();};
$('active').onchange=()=>{active=Number($('active').value);refreshList(true);window.ramanHistory?.record('Selected '+item().name);};
$('remove').onclick=()=>{if(!item())return;const name=item().name;spectra.splice(active,1);active=Math.max(0,Math.min(active,spectra.length-1));refreshList(true);window.ramanHistory?.record('Removed '+name);};
$('clear').onclick=()=>{importGeneration++;spectra=[];queue=[];mapping=null;active=0;showMapping();refreshList(true);message('imports','');window.ramanHistory?.record('Cleared spectra');};
$('settings').onsubmit=e=>{e.preventDefault();selectedPeak=-1;void analyze();};
let settingsTimer;
$('settings').addEventListener('change',()=>{
  clearTimeout(settingsTimer);
  settingsTimer=setTimeout(()=>{if($('settings').checkValidity()){selectedPeak=-1;void analyze(spectra,'Changed analysis settings');}},180);
});
$('demo').onclick=async()=>{
  try{
    const generation=importGeneration;
    const demos=await request('demo');
    if(generation!==importGeneration)return;
    const retained=spectra.filter(s=>!s.synthetic);
    if(retained.length>38)throw Error('Remove spectra to make room for two examples.');
    spectra=[...retained,...demos.map(s=>({...s,state:'waiting',area:null}))];
    active=retained.length;refreshList(true);
    void analyze(spectra.slice(-2),'Loaded synthetic examples');
  }catch(error){message('imports',error.message,'error');}
};
const csv=(headers,rows)=>[headers,...rows].map(row=>row.join(',')).join('\n')+'\n';
function download(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();window.ramanHistory?.record('Exported '+name,{repeat:true});setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const nameOf=s=>s.name.replace(/[^a-z0-9._-]+/gi,'-');
function exportRaw(s,name){download(name,csv(['raman_shift_cm-1','intensity'],s.x.map((x,i)=>[x,s.y[i]])),'text/csv');}
$('template').onclick=async()=>{
  try{exportRaw((await request('demo'))[0],'synthetic-raman-template.csv');}
  catch(error){message('imports',error.message,'error');}
};
$('rawCsv').onclick=()=>{const s=item();if(s)exportRaw(s,nameOf(s)+'-raw.csv');};
$('traceCsv').onclick=()=>{
  const s=item();
  download(nameOf(s)+'-processed.csv',csv(['segment','raman_shift_cm-1','input_at_grid','estimated_baseline','processed_intensity'],
    s.result.segments.flatMap((seg,j)=>seg.x.map((x,i)=>[j+1,x,seg.input[i],seg.baseline?.[i]??'',seg.signal[i]]))),'text/csv');
};
$('peakCsv').onclick=()=>{
  const s=item();
  download(nameOf(s)+'-peaks.csv',csv(['peak_id','raman_shift_cm-1','intensity','prominence','half_prominence_width_cm-1'],
    s.result.peaks.map((p,i)=>[i+1,p.shift,p.intensity,p.prominence,p.width])),'text/csv');
};
$('json').onclick=async()=>{
  const s=item(),result=s.result,settings=s.settings,interval=s.area;
  const area=interval?.every(Number.isFinite)?await bandArea(s).catch(()=>null):null;
  download(nameOf(s)+'-analysis.json',JSON.stringify({version:'2.0.0',source:s.name,synthetic:!!s.synthetic,groundTruth:s.truth,
    columns:s.columns,rawPoints:s.x.length,duplicateCount:s.duplicateCount,skippedCount:s.skippedCount,settings,
    warnings:result.warnings,area:interval&&{interval,value:area},peaks:result.peaks,
    segments:result.segments.map(g=>({domain:[g.x[0],g.x.at(-1)],points:g.x.length,resampled:g.resampled,
      appliedWindow:g.appliedWindow,noise:g.noise,prominenceCutoff:g.cutoff,baselineApplied:!!g.baseline}))},null,2),'application/json');
};
$('png').onclick=()=>{
  const s=item();
  canvas.toBlob(blob=>{if(blob&&s)download(nameOf(s)+'-plot.png',blob,'image/png');});
};
async function bandArea(s){
  return request('area',s.result.segments.map(({x,signal})=>({x,signal})),...s.area);
}
async function updateArea(){
  const s=item();
  const area=s?.area;
  $('areaLo').value=area?.[0]??'';
  $('areaHi').value=area?.[1]??'';
  if(!area||!s.result){message('areaResult','Drag to measure or enter an interval.','muted');return;}
  if(!area.every(Number.isFinite)||area[0]>=area[1]){message('areaResult','Enter an increasing interval.','warn');return;}
  const result=s.result;
  try{
    const value=await bandArea(s);
    if(item()!==s||area!==s.area||s.result!==result)return;
    message('areaResult',value===null?'Choose an interval inside one measured segment.':
      'Signed area '+fmt(value)+' '+(s.settings.norm==='none'?'intensity units':'normalized units')+' × cm⁻¹',value===null?'warn':'muted');
  }catch(error){if(item()===s)message('areaResult',error.message,'error');}
}
$('areaApply').onclick=()=>{
  const s=item();
  if(!s?.result)return;
  const start=amount('areaLo'),end=amount('areaHi');
  if(!(start<end)){message('areaResult','Enter an increasing interval.','warn');return;}
  s.area=[start,end];void updateArea();draw();window.ramanHistory?.record('Measured band area');
};
for(const id of ['areaLo','areaHi'])$(id).onkeydown=e=>{if(e.key==='Enter')$('areaApply').click();};
$('areaClear').onclick=()=>{if(item())item().area=null;void updateArea();draw();window.ramanHistory?.record('Cleared band area');};
function render(){
  const s=item(),r=s?.result;
  const badges=s?[s.name,s.x.length+' acquired points',s.columns?.join(' → '),s.duplicateCount&&s.duplicateCount+' duplicate rows averaged',
    s.skippedCount&&s.skippedCount+' incomplete rows skipped'].filter(Boolean):[];
  let summary='Import a spectrum to run preprocessing and peak detection automatically.',kind='';
  if(s){
    if(s.state==='running')summary='Analyzing on the background worker…';
    else if(s.state==='error'){summary='Analysis failed · '+s.error;kind='error';}
    else if(s.state==='waiting'){summary='Waiting for valid settings. Select Run analysis to retry.';kind='warn';}
    else if(r){
      const resampled=r.segments.filter(g=>g.resampled).length;
      const steps=[r.segments.some(g=>g.baseline)?'AsLS applied':'Baseline off or unavailable',
        r.segments.some(g=>g.appliedWindow)?'Savitzky–Golay applied':'Smoothing off or unavailable',
        s.settings.norm!=='none'?'Normalized':''];
      summary=[...steps.filter(Boolean),resampled?resampled+' segment(s) resampled':'Native grid used',
        r.segments.length>1?r.segments.length+' separate segments':null,...r.warnings].filter(Boolean).join(' · ');
      if(r.warnings.length)kind='warn';
    }
  }
  message('status',[...badges,summary].join(' · '),kind);
  const body=$('peaks'), count=r?.peaks.length??0;
  body.replaceChildren();
  if(r){
    const cuts=r.segments.map(g=>g.cutoff).filter(Number.isFinite);
    const cutoff=cuts.length?(cuts.length===1?fmt(cuts[0]):fmt(Math.min(...cuts))+'–'+fmt(Math.max(...cuts))):'—';
    message('peakSummary',count?'Detected '+count+' peak candidates · prominence cutoff '+cutoff+
      (count>300?' · first 300 in table, all in CSV':''):
      'No peaks passed the current filters · prominence cutoff '+cutoff+
      '. Try a lower prominence or noise multiplier, or check baseline and smoothing.');
    for(const [i,p] of r.peaks.slice(0,300).entries()){
      const tr=body.insertRow(),cell=tr.insertCell(),btn=document.createElement('button');
      btn.textContent='P'+(i+1);btn.setAttribute('aria-label','Inspect peak '+(i+1)+' at '+fmt(p.shift)+' cm⁻¹');
      btn.onclick=()=>focusPeak(i,true);
      cell.append(btn);
      for(const v of [p.shift,p.intensity,p.prominence,p.width])tr.insertCell().textContent=fmt(v);
    }
  }else message('peakSummary',s?.state==='running'?'Detecting peaks…':'Peak results appear after processing.');
  $('rawCsv').disabled=!s;$('remove').disabled=!s;$('clear').disabled=!s&&!mapping;
  for(const id of ['traceCsv','peakCsv','json','spectrumPdf'])$(id).disabled=!r||s.state==='running';
  $('png').disabled=!s;
  $('areaApply').disabled=!r||s.state==='running';
  updateOverlayLegend();void updateArea();draw();
}
function updateOverlayLegend(){
  const labels=[];
  if($('overlay').checked)spectra.forEach((s,i)=>{
    if(s===item()||!s.result)return;
    const label=document.createElement('span');
    label.style.color=palette[i%palette.length];label.textContent='● '+s.name;labels.push(label);
  });
  $('overlayLegend').replaceChildren(...labels);
}
function at(x,v){
  let l=0,r=x.length;
  while(l<r){const m=(l+r)>>1;if(x[m]<v)l=m+1;else r=m;}
  return l;
}
function nearest(x,v){
  const i=at(x,v);
  if(i===x.length)return i-1;
  return i&&v-x[i-1]<x[i]-v?i-1:i;
}
function domain(){
  const s=item();
  if(!s)return null;
  const shown=$('overlay').checked?spectra:[s];
  return [Math.min(...shown.map(t=>t.x[0])),Math.max(...shown.map(t=>t.x.at(-1)))];
}
function updateRange(){
  const extent=view??domain();
  $('viewLo').value=extent?fmt(extent[0]):'';
  $('viewHi').value=extent?fmt(extent[1]):'';
}
function setView(a,b){
  const limits=domain();
  if(!limits||!Number.isFinite(a)||!Number.isFinite(b)||b<=a)return;
  const [l,r]=limits,total=r-l, width=Math.min(total,Math.max(total*1e-6,b-a));
  const start=Math.max(l,Math.min(r-width,(a+b-width)/2));
  view=[start,start+width];updateRange();draw();window.ramanHistory?.record('Changed spectrum view',{delay:320});
}
function zoom(factor,anchor){
  if(!domain())return;
  const [a,b]=view??domain(),point=anchor??(a+b)/2;
  setView(point+(a-point)*factor,point+(b-point)*factor);
}
$('setRange').onclick=()=>{
  const l=amount('viewLo'),r=amount('viewHi');
  if(!(l<r)){message('readout','Enter an increasing viewing interval.','warn');return;}
  setView(l,r);
};
function resetView(){view=null;cursor=null;selectedPeak=-1;updateRange();updateCursor();draw();window.ramanHistory?.record('Reset spectrum view');}
$('reset').onclick=resetView;
for(const instrument of buttonModes)$(instrument+'Mode').onclick=()=>{
  mode=instrument;
  for(const id of buttonModes)$(id+'Mode').setAttribute('aria-pressed',String(id===mode));
  canvas.style.cursor=mode==='pan'?'grab':'crosshair';
  window.ramanHistory?.record({zoom:'Selected zoom tool',pan:'Selected pan tool',area:'Selected area tool'}[mode]);
};
for(const id of ['processed','raw','showBase','overlay','peakLabels'])$(id).onchange=()=>{
  if(id==='overlay'){view=null;updateRange();updateOverlayLegend();}
  draw();
  window.ramanHistory?.record('Changed visible traces');
};
function traces(){
  const s=item(),lines=[];
  function add(g,y,color){
    if(y)lines.push({x:g.x,y,color});
  }
  if($('overlay').checked)spectra.forEach((t,i)=>{
    if(t===s)return;
    for(const g of t.result?.segments??[])add(g,g.signal,palette[i%palette.length]);
  });
  if($('raw').checked||!s.result){
    const segments=s.result?.segments;
    if(segments?.length>1){
      for(const g of segments){
        const i=at(s.x,g.x[0]),j=at(s.x,g.x.at(-1))+1;
        add({x:s.x.slice(i,j)},s.y.slice(i,j),'#667880');
      }
    }else add(s,s.y,'#667880');
  }
  for(const g of s.result?.segments??[]){
    if($('showBase').checked)add(g,g.baseline,'#ac671e');
    if($('processed').checked)add(g,g.signal,'#00796d');
  }
  return lines;
}
function plotValues(){
  const s=item();
  if(!s||!Number.isFinite(cursor))return null;
  const segments=s.result?.segments??[];
  const g=segments.find(seg=>cursor>=seg.x[0]&&cursor<=seg.x.at(-1));
  const i=nearest(s.x,cursor);
  return {raw:s.y[i],rawShift:s.x[i],processed:g?.signal[nearest(g.x,cursor)]};
}
function updateCursor(){
  const value=plotValues(),p=item()?.result?.peaks[selectedPeak];
  const shift=p?.shift??cursor;
  const details=p?'P'+(selectedPeak+1)+' · '+fmt(shift)+' cm⁻¹ · intensity '+fmt(p.intensity)+
    ' · prominence '+fmt(p.prominence)+' · width '+fmt(p.width)+' cm⁻¹':
    value?fmt(shift)+' cm⁻¹ · nearest raw '+fmt(value.raw)+' at '+fmt(value.rawShift)+' cm⁻¹'+
      (Number.isFinite(value.processed)?' · processed '+fmt(value.processed):''):
      'Hover or tap to inspect a point. Scroll or pinch to zoom.';
  message('readout',details,'muted');
  const previous=$('peaks').querySelector('tr.selected');
  const next=p?$('peaks').rows[selectedPeak]:null;
  if(previous!==next){previous?.classList.remove('selected');next?.classList.add('selected');}
}
function focusPeak(i,recenter){
  const s=item(),peak=s?.result?.peaks[i];
  if(!peak)return;
  $('processed').checked=true;
  selectedPeak=i;cursor=peak.shift;
  if(recenter){
    const [a,b]=domain(),span=Math.max(peak.width*8,(b-a)*0.04);
    setView(peak.shift-span/2,peak.shift+span/2);
  }
  updateCursor();draw();
  window.ramanHistory?.record('Inspected peak '+fmt(peak.shift)+' cm⁻¹');
}
function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
  if(!w||!h)return;
  const pw=Math.round(w*dpr),ph=Math.round(h*dpr);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);scale=null;
  const extent=view??domain();
  if(!extent){ctx.fillStyle='#48646a';ctx.font='15px system-ui';ctx.textAlign='center';ctx.fillText('Import a spectrum or load synthetic examples.',w/2,h/2);return;}
  const [a,b]=extent,lines=traces();
  let min=Infinity,max=-Infinity;
  for(const line of lines){
    if(line.x.at(-1)<a||line.x[0]>b)continue;
    const start=Math.max(0,at(line.x,a)-1),end=Math.min(line.x.length,at(line.x,b)+1);
    for(let i=start;i<end;i++){min=Math.min(min,line.y[i]);max=Math.max(max,line.y[i]);}
  }
  if(!Number.isFinite(min)){min=0;max=1;}
  const pad=(max-min)*0.10||Math.abs(max)*0.1||1;min-=pad;max+=pad;
  const l=w<500?57:73,r=w-16,t=17,d=h-48;
  const X=v=>l+(v-a)/(b-a)*(r-l),Y=v=>d-(v-min)/(max-min)*(d-t);
  const fromX=(px)=>a+(px-l)/(r-l)*(b-a);
  scale={l,r,t,d,X,Y,fromX};
  ctx.font='11px system-ui';
  for(let i=0;i<=5;i++){
    const ratio=i/5,x=l+(r-l)*ratio,y=d-(d-t)*ratio;
    ctx.strokeStyle='#e4ecee';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(l,y);ctx.lineTo(r,y);ctx.moveTo(x,t);ctx.lineTo(x,d);ctx.stroke();
    ctx.fillStyle='#38535a';ctx.textAlign='right';ctx.fillText(Number((min+(max-min)*ratio).toPrecision(3)),l-5,y+4);
    ctx.textAlign='center';ctx.fillText(fmt(a+(b-a)*ratio),x,d+15);
  }
  ctx.fillText('Raman shift (cm⁻¹)',(l+r)/2,h-9);
  ctx.save();ctx.translate(11,(t+d)/2);ctx.rotate(-Math.PI/2);
  ctx.fillText(item().settings?.norm&&item().settings.norm!=='none'?'Intensity (see trace scale)':'Intensity',0,0);ctx.restore();
  ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,d-t);ctx.clip();
  const area=item().area;
  if(area?.every(Number.isFinite)&&area[0]<area[1]){
    ctx.fillStyle='#0d856722';ctx.fillRect(X(area[0]),t,X(area[1])-X(area[0]),d-t);
  }
  for(const line of lines){
    if(line.x.at(-1)<a||line.x[0]>b)continue;
    const start=Math.max(0,at(line.x,a)-1),end=Math.min(line.x.length,at(line.x,b)+1);
    ctx.strokeStyle=line.color;ctx.lineWidth=line.color==='#00796d'?1.7:1.2;
    ctx.beginPath();
    for(let i=start;i<end;i++)i===start?ctx.moveTo(X(line.x[i]),Y(line.y[i])):ctx.lineTo(X(line.x[i]),Y(line.y[i]));
    if(end-start===1){ctx.lineTo(X(line.x[start])+1,Y(line.y[start]));}
    ctx.stroke();
  }
  const peaks=item().result?.peaks;
  if(peaks&&$('processed').checked){
    const occupied=[];
    ctx.textAlign='center';
    for(const [i,p] of peaks.entries()){
      if(p.shift<a||p.shift>b)continue;
      const x=X(p.shift),y=Y(p.intensity);
      ctx.fillStyle=i===selectedPeak?'#98294a':'#00796d';
      ctx.beginPath();ctx.arc(x,y,i===selectedPeak?5:3,0,Math.PI*2);ctx.fill();
      if(!$('peakLabels').checked)continue;
      const label='P'+(i+1)+' · '+fmt(p.shift),width=ctx.measureText(label).width+8;
      const center=Math.max(l+width/2,Math.min(r-width/2,x));
      const row=[y-9,y+17,y-23].find(v=>v>t+12&&v<d-2&&
        !occupied.some(box=>Math.abs(v-box.y)<14&&Math.abs(center-box.x)<(width+box.width)/2));
      if(row===undefined)continue;
      occupied.push({x:center,y:row,width});
      ctx.save();ctx.fillStyle='#fffffff0';ctx.fillRect(center-width/2,row-11,width,14);ctx.restore();
      ctx.fillText(label,center,row);
    }
  }
  if(Number.isFinite(cursor)&&cursor>=a&&cursor<=b){
    const x=X(cursor);
    ctx.setLineDash([4,4]);ctx.strokeStyle='#5b7580';ctx.beginPath();ctx.moveTo(x,t);ctx.lineTo(x,d);ctx.stroke();ctx.setLineDash([]);
  }
  if(drag&&mode!=='pan'&&!pinch){
    const left=Math.min(drag.start,drag.now);
    ctx.fillStyle=mode==='area'?'#00796d30':'#284d9f30';ctx.fillRect(left,t,Math.abs(drag.now-drag.start),d-t);
  }
  ctx.restore();
}
const px=e=>e.clientX-canvas.getBoundingClientRect().left;
const py=e=>e.clientY-canvas.getBoundingClientRect().top;
const inPlot=(x,y)=>scale&&x>=scale.l&&x<=scale.r&&y>=scale.t&&y<=scale.d;
function hitPeak(x,y){
  if(!$('processed').checked)return -1;
  let hit=-1,best=13;
  for(const [i,p] of (item()?.result?.peaks??[]).entries()){
    const distance=Math.hypot(scale.X(p.shift)-x,scale.Y(p.intensity)-y);
    if(distance<best){best=distance;hit=i;}
  }
  return hit;
}
canvas.onpointerdown=e=>{
  if(!inPlot(px(e),py(e))||!item())return;
  canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,px(e));
  if(pointers.size===2){
    const [left,right]=pointers.values(),extent=view??domain();
    pinch={span:Math.max(5,Math.abs(right-left)),center:(left+right)/2,extent,fromX:scale.fromX};
    drag=null;return;
  }
  if(pointers.size===1)drag={id:e.pointerId,start:px(e),now:px(e),extent:view??domain(),fromX:scale.fromX};
};
function hoverPeak(x){if(!scale||!$('processed').checked)return -1;let best=15,hit=-1;for(const [i,p] of (item()?.result?.peaks??[]).entries()){const px=scale.X(p.shift);if(px<scale.l||px>scale.r)continue;const d=Math.abs(px-x);if(d<best){best=d;hit=i;}}return hit;}
canvas.onpointermove=e=>{
  if(!scale||!item())return;
  const x=px(e);
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,x);
  if(pinch&&pointers.size===2){
    const [u,v]=pointers.values(),f=pinch.span/Math.max(5,Math.abs(u-v)),[a,b]=pinch.extent;
    const anchor=pinch.fromX(pinch.center),delta=(pinch.fromX((u+v)/2)-anchor)*f;
    setView(anchor+(a-anchor)*f-delta,anchor+(b-anchor)*f-delta);return;
  }
  if(drag?.id===e.pointerId){
    drag.now=Math.max(scale.l,Math.min(scale.r,x));
    if(mode==='pan'){
      const delta=drag.fromX(drag.start)-drag.fromX(drag.now);
      setView(drag.extent[0]+delta,drag.extent[1]+delta);
    }else draw();
    return;
  }
  if(inPlot(x,py(e))){
    const hit=hoverPeak(x);
    selectedPeak=hit;cursor=hit>=0?item().result.peaks[hit].shift:scale.fromX(x);updateCursor();draw();
    window.ramanPeakHover?.(hit>=0?item().result.peaks[hit]:null,e);
  }
};
function stopPointer(e,commit){
  pointers.delete(e.pointerId);
  if(pinch){if(pointers.size===0)pinch=null;draw();return;}
  if(drag?.id!==e.pointerId)return;
  const s=drag;drag=null;
  if(commit&&item()&&scale){
    if(Math.abs(s.now-s.start)>5){
      const l=s.fromX(Math.min(s.start,s.now)),r=s.fromX(Math.max(s.start,s.now));
      if(mode==='zoom')setView(l,r);
      if(mode==='area'){item().area=[l,r];void updateArea();window.ramanHistory?.record('Measured band area');}
    }else{
      const hit=hoverPeak(px(e));
      if(hit>=0){focusPeak(hit,false);window.ramanPeakHover?.(item().result.peaks[hit],e);return;}
      cursor=scale.fromX(px(e));selectedPeak=-1;updateCursor();
    }
  }
  draw();
}
canvas.onpointerup=e=>stopPointer(e,true);
canvas.onpointercancel=e=>stopPointer(e,false);
canvas.addEventListener('wheel',e=>{
  if(!inPlot(px(e),py(e)))return;
  e.preventDefault();zoom(e.deltaY<0?0.8:1.25,scale.fromX(px(e)));
},{passive:false});
canvas.ondblclick=resetView;
canvas.onkeydown=e=>{
  const s=item();
  if(!s)return;
  if(e.key==='Home')resetView();
  else if(e.key==='+'||e.key==='=')zoom(0.8);
  else if(e.key==='-')zoom(1.25);
  else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    const i=nearest(s.x,cursor??s.x[0]),next=s.x[Math.max(0,Math.min(s.x.length-1,i+(e.key==='ArrowLeft'?-1:1)))];
    cursor=next;selectedPeak=-1;
    if(view&&(next<view[0]||next>view[1])){const half=(view[1]-view[0])/2;setView(next-half,next+half);}
    updateCursor();draw();
  }else return;
  e.preventDefault();
};
new ResizeObserver(draw).observe(canvas);
refreshList(true);

