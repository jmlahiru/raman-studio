(() => {
  'use strict';

  const api = window.ramanReferences;
  const byId = id => document.getElementById(id);
  const colors = ['#a04e08', '#7547a0', '#2859ad', '#9c3867', '#526b19', '#007687'];
  const pct = value => Number.isFinite(value) ? (value * 100).toFixed(1) + '%' : 'Unavailable';
  const round = value => Number(value.toPrecision(5));
  const style = document.createElement('style');
  style.textContent = '.raman-dialog{width:min(960px,94vw);max-height:90vh;border:1px solid #aabfc3;border-radius:12px;padding:clamp(12px,3vw,24px);color:#17363d}.raman-dialog::backdrop{background:#102e3688}.raman-dialog h2{margin:0}.raman-dialog .plot-wrap{overflow:auto}.raman-dialog .plot-wrap canvas{height:auto;min-width:580px;cursor:default;touch-action:auto}.raman-candidates{max-height:15rem;overflow:auto}.raman-candidates label{padding:4px 0;margin:0}.raman-dialog header{display:flex;align-items:start;background:none;color:inherit;padding:0}.raman-options{border:1px solid #d5e1e4;border-radius:7px;margin:12px 0;padding:0 12px 6px}.raman-options legend{padding:0 4px;font-weight:600}';
  document.head.append(style);

  function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  const dialog = add(document.body, 'dialog', '', 'raman-dialog');
  dialog.setAttribute('aria-labelledby', 'referenceComparisonTitle');
  const header = add(dialog, 'header');
  const title = add(header, 'h2', 'Spectrum comparison');
  title.id = 'referenceComparisonTitle';
  const close = add(header, 'button', 'Close');
  close.onclick = () => dialog.close();
  const sampleText = add(dialog, 'p');
  const status = add(dialog, 'p');
  status.setAttribute('role', 'status');
  const legend = add(dialog, 'div', '', 'legend');
  const navigation = add(dialog, 'div', '', 'tools');
  navigation.setAttribute('aria-label','Comparison plot controls');
  const dragZoom = add(navigation,'button','Drag to zoom');
  const dragPan = add(navigation,'button','Drag to pan');
  const zoomIn = add(navigation,'button','Zoom in');
  const zoomOut = add(navigation,'button','Zoom out');
  const reset = add(navigation,'button','Reset view');
  const range = add(dialog,'form','','tools');
  const lower = add(add(range,'label','Start (cm⁻¹)'),'input');
  const upper = add(add(range,'label','End (cm⁻¹)'),'input');
  for (const input of [lower,upper]) {
    input.type='number';input.step='any';input.required=true;
  }
  add(range,'button','Set range').type='submit';
  const rangeMessage = add(range,'span');
  rangeMessage.setAttribute('role','status');
  const plot = add(dialog, 'div', '', 'plot-wrap');
  const canvas = add(plot, 'canvas');
  canvas.width = 1100;
  canvas.height = 465;
  canvas.setAttribute('role', 'img');
  canvas.tabIndex=0;
  canvas.style.touchAction='none';
  canvas.style.minWidth='0';
  const readout = add(dialog,'p','','muted');
  readout.id='comparisonReadout';
  canvas.setAttribute('aria-describedby',readout.id);
  const actions = add(dialog, 'div', '', 'tools');
  const png = add(actions, 'button', 'Save comparison PNG');
  png.onclick = () => canvas.toBlob(blob => {
    if(blob)download('raman-reference-comparison.png',blob,'image/png');
  });
  const pdf = add(actions, 'button', 'Export comparison PDF');
  const metrics = add(dialog, 'div');
  let session=null;
  let redrawPower=()=>{};
  let revision = 0;
  dialog.addEventListener('close', () => { if (!dialog.open) revision++; });

  function rawSegments(sample) {
    if (sample.result.segments.length === 1) return [{x:sample.x, signal:sample.y}];
    return sample.result.segments.map(segment => {
      const first = at(sample.x,segment.x[0]);
      const last = at(sample.x,segment.x.at(-1)) + 1;
      return {x:sample.x.slice(first,last),signal:sample.y.slice(first,last)};
    });
  }

  function curve(name,color,segments,dash=[]) {
    let max = 0, min = 0;
    for (const segment of segments) {
      for (const intensity of segment.signal){
        max = Math.max(max,Math.abs(intensity));
        min = Math.min(min,intensity);
      }
    }
    return {name,color,segments,scale:max||1,minimum:min/(max||1),dash};
  }

  function draw(curves,showPeaks,view,selection) {
    const ctx = canvas.getContext('2d');
    ctx.font = '16px system-ui';
    const items = [];
    let legendX=24, legendY=53;
    for(const trace of curves){
      const name=trace.name.length>100?trace.name.slice(0,99)+'…':trace.name;
      const width=42+Math.min(1020,ctx.measureText(name).width);
      if(legendX+width>canvas.width-12){
        legendX=24;
        legendY+=24;
      }
      items.push({trace,name,x:legendX,y:legendY});
      legendX+=width;
    }
    canvas.height = 465+legendY-30;
    const {width,height} = canvas;
    const left = 100, right = width-54, top = legendY+24, bottom = height-65;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,width,height);
    ctx.font = '18px system-ui';
    ctx.fillStyle = '#17363d';
    ctx.textAlign = 'center';
    ctx.fillText(sampleText.textContent,width/2,28,right-left);
    if (!curves.length) return;
    ctx.font = '16px system-ui';
    ctx.textAlign = 'left';
    for(const {trace,name,x,y} of items){
      ctx.strokeStyle=trace.color;
      ctx.lineWidth=3;
      ctx.setLineDash(trace.dash);
      ctx.beginPath();
      ctx.moveTo(x,y-4);
      ctx.lineTo(x+24,y-4);
      ctx.stroke();
      ctx.fillText(name,x+30,y,width-x-42);
    }
    ctx.setLineDash([]);
    const [lo,hi]=view;
    const low=Math.min(0,...curves.map(trace=>trace.minimum));
    const X = shift => left+(right-left)*(shift-lo)/(hi-lo||1);
    const Y = value => bottom-(bottom-top)*(value-low)/(1-low);
    for (let i=0;i<=5;i++) {
      const x = left+i*(right-left)/5, y = bottom-i*(bottom-top)/5;
      ctx.strokeStyle = '#d5e1e4';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x,top);
      ctx.lineTo(x,bottom);
      ctx.moveTo(left,y);
      ctx.lineTo(right,y);
      ctx.stroke();
      ctx.fillStyle = '#17363d';
      ctx.textAlign = 'center';
      ctx.fillText(Number((lo+i*(hi-lo)/5).toPrecision(8)),x,bottom+25);
      ctx.textAlign = 'right';
      ctx.fillText(Number((low+i*(1-low)/5).toFixed(3)),left-8,y+6);
    }
    ctx.textAlign = 'center';
    ctx.fillText('Raman shift (cm⁻¹)',(left+right)/2,height-12);
    ctx.save();
    ctx.translate(20,(top+bottom)/2);
    ctx.rotate(-Math.PI/2);
    ctx.fillText('Scaled intensity',0,0);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(left,top,right-left,bottom-top);
    ctx.clip();
    for (const trace of curves) {
      ctx.strokeStyle = trace.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(trace.dash);
      for (const {x,signal} of trace.segments) {
        if (x.at(-1)<lo||x[0]>hi)continue;
        const from=Math.max(0,at(x,lo)-1);
        const to=Math.min(x.length-1,at(x,hi));
        ctx.beginPath();
        ctx.moveTo(X(x[from]),Y(signal[from]/trace.scale));
        for(let i=from+1;i<=to;i++)ctx.lineTo(X(x[i]),Y(signal[i]/trace.scale));
        ctx.stroke();
      }
      if(showPeaks&&trace.reference&&api.usesPeaks(trace.reference)){
        ctx.setLineDash([]);
        ctx.fillStyle=trace.color;
        for(const {shift} of trace.reference.result.peaks){
          if(shift<lo||shift>hi)continue;
          const segment=trace.segments.find(({x})=>shift>=x[0]&&shift<=x.at(-1));
          if(!segment)continue;
          const i=nearest(segment.x,shift);
          ctx.beginPath();
          ctx.arc(X(shift),Y(segment.signal[i]/trace.scale),3,0,2*Math.PI);
          ctx.fill();
        }
      }
    }
    ctx.setLineDash([]);
    if(selection){
      ctx.fillStyle='#00796d30';
      ctx.fillRect(Math.min(...selection),top,Math.abs(selection[1]-selection[0]),bottom-top);
    }
    ctx.restore();
    return {left,right,top,bottom};
  }

  function description(reference) {
    return reference.name+' · '+reference.library+' · '+reference.id+(reference.laser?' · '+reference.laser+' nm':'')
      +(Number.isFinite(reference.powerMw)?' · '+reference.powerMw+' mW':'');
  }

  function renderPlot(sample,references,showProcessed,selection) {
    const curves = [
      ...(sample?[curve('Original sample','#53646c',rawSegments(sample),[7,4]),
        curve('Processed sample','#00796d',sample.result.segments)]:[]),
      ...references.map((reference,i)=>({...curve(description(reference),colors[i%colors.length],reference.result.segments,
        i<colors.length?[]:[3+3*Math.floor(i/colors.length),4]),reference}))
    ];
    legend.replaceChildren();
    const toggles = curves.map((trace,i)=>{
      const label = add(legend,'label');
      const toggle = add(label,'input');
      toggle.type = 'checkbox';
      toggle.checked = selection?.traces?.[i]??(!sample||i!==1||showProcessed);
      const swatch = add(label,'span','','swatch');
      swatch.style.background = trace.color;
      label.append(trace.name);
      toggle.onchange = changed;
      return toggle;
    });
    const peakToggle=add(add(legend,'label'),'input');
    peakToggle.type='checkbox';
    peakToggle.parentElement.append('Reference peak markers');
    peakToggle.checked=selection?.markers??true;
    peakToggle.onchange=changed;
    const full=[Infinity,-Infinity];
    for(const trace of curves)for(const {x} of trace.segments){
      full[0]=Math.min(full[0],x[0]);
      full[1]=Math.max(full[1],x.at(-1));
    }
    if(full[0]===full[1]){full[0]-=.5;full[1]+=.5;}
    const span=full[1]-full[0];
    const minimum=Math.min(span,Math.max(.01,span/100000));
    const clamp=(a,b)=>{
      const width=Math.max(minimum,Math.min(span,b-a));
      const start=Math.min(full[1]-width,Math.max(full[0],a));
      return [start,start+width];
    };
    let view=full.slice();
    if(Array.isArray(selection?.view)&&selection.view.length===2&&selection.view.every(Number.isFinite)
      &&selection.view[0]<selection.view[1])view=clamp(...selection.view);
    let mode='zoom', bounds, drag=null;
    const instructions='Scroll to zoom. Drag to zoom or pan. Use +, −, the arrow keys, or Home on the focused plot.';
    readout.textContent=instructions;
    function remember(label){
      session={...session,display:{markers:peakToggle.checked,traces:toggles.map(toggle=>toggle.checked),view:view.slice()}};
      window.ramanHistory?.record(label);
    }
    function changed(){
      redraw();
      remember('Changed comparison traces');
    }
    function redraw() {
      const visible = curves.filter((_,i)=>toggles[i].checked);
      canvas.setAttribute('aria-label','Raman shift overlay. Visible traces: '+visible.map(trace=>trace.name).join(', '));
      png.disabled = !visible.length;
      bounds=draw(visible,peakToggle.checked,view,drag?.selection);
      lower.value=String(Number(view[0].toPrecision(10)));
      upper.value=String(Number(view[1].toPrecision(10)));
      for(const button of [dragZoom,dragPan,zoomIn,zoomOut,reset])button.disabled=!bounds;
    }
    function setView(a,b,record=true){
      view=clamp(a,b);
      rangeMessage.textContent='';
      redraw();
      if(record)remember('Adjusted comparison view');
    }
    function zoom(factor,anchor=(view[0]+view[1])/2,record=true){
      setView(anchor+(view[0]-anchor)*factor,anchor+(view[1]-anchor)*factor,record);
    }
    function selectMode(next){
      mode=next;
      dragZoom.setAttribute('aria-pressed',String(mode==='zoom'));
      dragPan.setAttribute('aria-pressed',String(mode==='pan'));
      canvas.style.cursor=mode==='zoom'?'crosshair':'grab';
    }
    const point=event=>{
      const rect=canvas.getBoundingClientRect();
      return [(event.clientX-rect.left)*canvas.width/rect.width,(event.clientY-rect.top)*canvas.height/rect.height];
    };
    const inside=([x,y])=>bounds&&x>=bounds.left&&x<=bounds.right&&y>=bounds.top&&y<=bounds.bottom;
    const shiftAt=(x,extent=view)=>extent[0]+(x-bounds.left)/(bounds.right-bounds.left)*(extent[1]-extent[0]);
    dragZoom.onclick=()=>selectMode('zoom');
    dragPan.onclick=()=>selectMode('pan');
    zoomIn.onclick=()=>zoom(.8);
    zoomOut.onclick=()=>zoom(1.25);
    reset.onclick=()=>setView(...full);
    range.onsubmit=event=>{
      event.preventDefault();
      const a=lower.valueAsNumber,b=upper.valueAsNumber;
      if(!(a<b)||b<=full[0]||a>=full[1]){
        rangeMessage.textContent='Enter an increasing range that overlaps the spectra.';
        return;
      }
      setView(Math.max(a,full[0]),Math.min(b,full[1]));
    };
    canvas.onwheel=event=>{
      const p=point(event);
      if(!inside(p))return;
      event.preventDefault();
      zoom(event.deltaY<0?.8:1.25,shiftAt(p[0]),false);
      session.display={...session.display,view:view.slice()};
      window.ramanHistory?.record('Zoomed comparison plot',{delay:320});
    };
    canvas.onpointerdown=event=>{
      const p=point(event);
      if(event.button!==0||!inside(p)||drag)return;
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(event.pointerId);
      drag={id:event.pointerId,start:p[0],extent:view.slice()};
    };
    canvas.onpointermove=event=>{
      const p=point(event);
      if(drag?.id===event.pointerId){
        const x=Math.min(bounds.right,Math.max(bounds.left,p[0]));
        if(mode==='pan'){
          const delta=shiftAt(drag.start,drag.extent)-shiftAt(x,drag.extent);
          setView(drag.extent[0]+delta,drag.extent[1]+delta,false);
        }else{
          drag.selection=[drag.start,x];
          redraw();
        }
      }else if(inside(p)){
        const shift=shiftAt(p[0]), values=[];
        for(const [i,trace] of curves.entries()){
          if(!toggles[i].checked)continue;
          const segment=trace.segments.find(({x})=>shift>=x[0]&&shift<=x.at(-1));
          if(segment)values.push(trace.name+' '+round(segment.signal[nearest(segment.x,shift)]/trace.scale));
        }
        readout.textContent=round(shift)+' cm⁻¹'+(values.length?' · '+values.join(' · '):'');
      }
    };
    canvas.onpointerleave=()=>{readout.textContent=instructions;};
    canvas.onpointerup=event=>{
      if(drag?.id!==event.pointerId)return;
      const chosen=drag;drag=null;
      if(chosen.selection&&Math.abs(chosen.selection[1]-chosen.start)>5){
        setView(shiftAt(Math.min(...chosen.selection)),shiftAt(Math.max(...chosen.selection)));
      }else{
        redraw();
        if(mode==='pan')remember('Panned comparison plot');
      }
    };
    canvas.onpointercancel=canvas.onlostpointercapture=()=>{if(drag){drag=null;redraw();}};
    canvas.ondblclick=()=>setView(...full);
    canvas.onkeydown=event=>{
      if(!bounds)return;
      if(event.key==='+'||event.key==='=')zoom(.8);
      else if(event.key==='-')zoom(1.25);
      else if(event.key==='Home')setView(...full);
      else if(['ArrowLeft','ArrowRight'].includes(event.key)){
        const delta=(view[1]-view[0])*.1*(event.key==='ArrowLeft'?-1:1);
        setView(view[0]+delta,view[1]+delta);
      }else return;
      event.preventDefault();
    }
    selectMode('zoom');
    redraw();
    return {visible:()=>curves.filter((_,i)=>toggles[i].checked).map(trace=>trace.name),redraw};
  }

  function renderSimilarity(result,comparison) {
    add(metrics,'h3','Similarity to the processed sample');
    const summary = add(metrics,'p');
    summary.setAttribute('role','status');
    summary.textContent = 'Cosine similarity '+pct(result.cosine)+' · Pearson correlation '+pct(result.pearson)
      +(result.peaksFiltered?' · Reference peaks excluded by the power filter.':' · Peak F1 '+pct(result.peakF1)+' · '+result.matched.length+' matched peaks.');
    add(metrics,'p','Compared '+result.range.map(round).join('–')+' cm⁻¹ on a '+comparison.step+' cm⁻¹ grid'
      +' · Sample coverage '+pct(result.coverage)+' · Reference coverage '+pct(result.referenceCoverage)
      +(comparison.exact?' · Exact peak centers only.':' · Peak tolerance '+comparison.tolerance+' cm⁻¹.'),'muted');
    if(!api.meetsCoverage(result,comparison.step)) {
      add(metrics,'p','Limited overlap. The shared region is below the minimum coverage used in ranked searches.','warn');
    }
    add(metrics,'p','Scores describe spectral agreement across the shared region. Identification also depends on spectral coverage, preprocessing and measurement conditions.','muted');
  }

  async function open(sample,selected,comparison=null,{restore=false,display}={}) {
    const token = ++revision;
    sampleText.textContent = sample?.name||'Reference spectrum';
    status.textContent = 'Loading reference spectra…';
    metrics.replaceChildren();
    legend.replaceChildren();
    plot.hidden = actions.hidden = navigation.hidden = range.hidden = readout.hidden = true;
    rangeMessage.textContent='';
    pdf.hidden = !comparison;
    if(!dialog.open)dialog.showModal();
    const batches = new Map();
    // Group references by batch so each downloaded batch is released after it is used.
    const groups = new Map();
    for(const reference of selected){
      if(!groups.has(reference.batch))groups.set(reference.batch,[]);
      groups.get(reference.batch).push(reference);
    }
    const loaded = new Map(), errors = [];
    for (const [batch,group] of groups) {
      if(token!==revision)return;
      const outcomes = await Promise.allSettled(group.map(reference=>api.load(reference,batches)));
      batches.delete(batch);
      outcomes.forEach((outcome,i)=>{
        const source = group[i];
        if(outcome.status==='fulfilled')loaded.set(source,outcome.value);
        else errors.push(source.name+' ('+source.id+')');
      });
    }
    if(token!==revision)return;
    const references = selected.map(reference=>loaded.get(reference)).filter(Boolean);
    status.textContent = errors.length ? 'Could not load '+errors.join(', ')+'.' : '';
    if(!references.length)return;
    plot.hidden = actions.hidden = navigation.hidden = range.hidden = readout.hidden = false;
    session={sample,selected,comparison,display};
    const {visible,redraw}=renderPlot(sample,references,Boolean(comparison),display);
    const [reference] = references;
    let score, scoreError;
    if(comparison){
      try{
        score=api.score(sample.result,reference,comparison);
        if(!Number.isFinite(score.cosine))throw Error('The shared region has insufficient signal for a similarity score');
      }catch(error){scoreError='Similarity unavailable. '+error.message+'.';}
    }
    let result, warning, peakRows=()=>[];
    redrawPower=()=>{
      redraw();
      metrics.replaceChildren();
      add(metrics,'p','Each trace is scaled to its own maximum absolute intensity for visual comparison. Library traces use the processing stored with each reference.','muted');
      if(api.peakFilter().mode!=='all')add(metrics,'p',api.describeFilter()+'.','muted');
      if(scoreError)add(metrics,'p',scoreError,'warn');
      else if(score){
        result=api.filteredResult(score);
        renderSimilarity(result,comparison);
        if(!api.meetsCoverage(result,comparison.step))warning='Limited overlap. The shared region is below the minimum coverage used in ranked searches.';
      }
      if(comparison)peakRows=window.ramanPeakTools.inventory(metrics,sample,reference,comparison,api.usesPeaks(reference));
    };
    redrawPower();
    if(!restore)window.ramanHistory?.record(comparison?'Compared '+reference.name:sample?'Plotted ranked references':'Loaded reference '+reference.name,{repeat:true});
    if(!comparison)return;
    pdf.onclick = () => {
      window.ramanReport.open({
        reportSamples:[sample.name],settings:sample.settings,reportGrid:comparison.step,reportTolerance:comparison.exact?0:comparison.tolerance,
        peakMatchMode:comparison.exact?'Exact shift equality':'Within tolerance',peakAudit:peakRows(),
        results:result&&Number.isFinite(result.cosine)?[result]:[],referenceCount:1,referenceLabel:description(reference),
        comparison:true,warning:scoreError||warning,peakPower:api.describeFilter()
      },visible().length?{url:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height,caption:visible().join(' | ')}:null);
    };
  }

  function mountRanking(parent,candidates,ranking) {
    if(!candidates.length)return;
    const fields = add(parent,'fieldset','','raman-options');
    add(fields,'legend','Compare ranked references');
    const list = add(fields,'div','','raman-candidates');
    const checks = candidates.map(reference=>{
      const label = add(list,'label');
      const check = add(label,'input');
      check.type = 'checkbox';
      label.append(' '+description(reference)+' · cosine '+pct(reference.cosine)+' · peak F1 '+pct(reference.peakF1));
      return {check,reference};
    });
    const button = add(fields,'button','Plot selected references','primary');
    button.type = 'button';
    button.disabled = true;
    list.onchange = () => { button.disabled = !checks.some(({check})=>check.checked); };
    button.onclick = () => open(ranking.sample,checks.filter(({check})=>check.checked)
      .map(({reference})=>ranking.sources.get(api.key(reference))));
  }

  window.ramanComparison = {
    mountRanking,refreshPower:()=>{if(dialog.open)redrawPower();},
    captureSession:()=>dialog.open?session:null,
    captureWorkspace:()=>session&&{...session,visible:dialog.open},
    captureSearch:()=>searchState,
    restoreSearch:saved=>{
      searchRevision++;
      searchButton.disabled=false;
      searchState=saved||null;
      query.value=saved?.term||'';
      hits=saved?.hits||[];
      feedback.textContent=saved?.message||'';
      shown=0;
      choices.replaceChildren();
      resultLabel.hidden=controls.hidden=!hits.length;
      if(hits.length){
        while(shown<Math.min(hits.length,saved.shown||50))showMore(false);
        choices.value=saved.selected;
      }
    },
    restoreSession:(saved,reopen)=>{
      revision++;
      if(dialog.open)dialog.close();
      session=saved||null;
      if(saved&&reopen)void open(saved.sample,saved.selected,saved.comparison,{restore:true,display:saved.display});
    }
  };

  const search = document.createElement('section');
  search.id='referenceSearch';
  byId('quickResults').parentElement.after(search);
  add(search,'h3','Search all reference databases');
  add(search,'p','ROD records show the reported power at the sample. References with unknown power are omitted from peak matching in include-only mode.','muted');
  const form = add(search,'form');
  const label = add(form,'label','Compound name or accession');
  const query = add(label,'input');
  query.type = 'search';
  query.required = true;
  const searchButton = add(form,'button','Search all databases');
  searchButton.type = 'submit';
  const feedback = add(search,'p');
  feedback.setAttribute('role','status');
  const resultLabel = add(search,'label','Reference spectrum');
  const choices = add(resultLabel,'select');
  const controls = add(search,'div','','tools');
  const more = add(controls,'button','Show more results');
  const load = add(controls,'button','Load reference');
  const compare = add(controls,'button','Overlay and check similarity','primary');
  add(search,'p','Choose a reference and a processed sample to compare the original, processed and reference traces.','muted');
  resultLabel.hidden = controls.hidden = true;
  let catalog, hits = [], shown = 0, searchState=null, searchRevision=0;

  function showMore(record=true) {
    const end = Math.min(shown+50,hits.length);
    const options = hits.slice(shown,end).map((reference,i)=>new Option(description(reference),String(shown+i)));
    choices.append(...options);
    shown = end;
    more.hidden = shown===hits.length;
    if(record&&searchState){
      searchState={...searchState,shown,selected:choices.value};
      window.ramanHistory?.record('Showed more reference results');
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const term = query.value.trim().toLowerCase();
    if(!term)return;
    const request=++searchRevision;
    searchButton.disabled = true;
    controls.hidden = resultLabel.hidden = true;
    try {
      if(!catalog||catalog.unavailable.length||window.ramanDesktopLibraries)catalog = await api.catalog(message=>{if(request===searchRevision)feedback.textContent=message+'…';});
      if(request!==searchRevision)return;
      const score = record => {
        const name = record.name.toLowerCase(), id = String(record.id).toLowerCase();
        if(name===term||id===term)return 0;
        if(name.startsWith(term)||id.startsWith(term))return 1;
        if(name.includes(term)||id.includes(term)||record.category?.toLowerCase().includes(term))return 2;
        return Infinity;
      };
      hits = catalog.records.map(record=>({record,score:score(record)})).filter(hit=>Number.isFinite(hit.score))
        .sort((a,b)=>a.score-b.score||a.record.name.localeCompare(b.record.name)).map(hit=>hit.record);
      shown = 0;
      choices.replaceChildren();
      feedback.textContent = hits.length+' matching '+(hits.length===1?'reference':'references')+'.'
        +(catalog.unavailable.length?' Unavailable databases: '+catalog.unavailable.join(', ')+'.':'');
      if(hits.length){
        resultLabel.hidden = controls.hidden = false;
        showMore(false);
      }
      searchState={term:query.value.trim(),hits,shown,selected:choices.value,message:feedback.textContent};
      window.ramanHistory?.record('Searched references for '+query.value.trim(),{repeat:true});
    }catch(error){if(request===searchRevision)feedback.textContent=error.message;}
    finally{if(request===searchRevision)searchButton.disabled=false;}
  };
  more.onclick = () => showMore();
  choices.onchange = ()=>{
    if(!searchState)return;
    searchState={...searchState,selected:choices.value};
    window.ramanHistory?.record('Selected reference '+hits[Number(choices.value)].name);
  };
  load.onclick = () => void open(null,[hits[Number(choices.value)]]);
  compare.onclick = () => {
    const sample = item();
    if(sample?.state!=='done'){
      feedback.textContent='Upload or select a sample and finish processing it first.';
      return;
    }
    try{void open({...sample},[hits[Number(choices.value)]],api.comparisonSettings());}
    catch(error){feedback.textContent=error.message;}
  };
})();

