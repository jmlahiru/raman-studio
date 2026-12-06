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
  const plot = add(dialog, 'div', '', 'plot-wrap');
  const canvas = add(plot, 'canvas');
  canvas.width = 1100;
  canvas.height = 465;
  canvas.setAttribute('role', 'img');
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
    let max = 0;
    for (const segment of segments) {
      for (const intensity of segment.signal) max = Math.max(max,Math.abs(intensity));
    }
    return {name,color,segments,scale:max||1,dash};
  }

  function draw(curves,showPeaks) {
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
    let lo = Infinity, hi = -Infinity, low = 0;
    for (const trace of curves) {
      for (const {x,signal} of trace.segments) {
        lo = Math.min(lo,x[0]);
        hi = Math.max(hi,x.at(-1));
        for (const value of signal) low = Math.min(low,value/trace.scale);
      }
    }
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
      ctx.fillText(round(lo+i*(hi-lo)/5),x,bottom+25);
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
    for (const trace of curves) {
      ctx.strokeStyle = trace.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(trace.dash);
      for (const {x,signal} of trace.segments) {
        ctx.beginPath();
        ctx.moveTo(X(x[0]),Y(signal[0]/trace.scale));
        for(let i=1;i<x.length;i++)ctx.lineTo(X(x[i]),Y(signal[i]/trace.scale));
        ctx.stroke();
      }
      if(showPeaks&&trace.reference&&api.usesPeaks(trace.reference)){
        ctx.setLineDash([]);
        ctx.fillStyle=trace.color;
        for(const {shift} of trace.reference.result.peaks){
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
    function changed(){
      redraw();
      session={...session,display:{markers:peakToggle.checked,traces:toggles.map(toggle=>toggle.checked)}};
      window.ramanHistory?.record('Changed comparison traces');
    }
    function redraw() {
      const visible = curves.filter((_,i)=>toggles[i].checked);
      canvas.setAttribute('aria-label','Raman shift overlay. Visible traces: '+visible.map(trace=>trace.name).join(', '));
      png.disabled = !visible.length;
      draw(visible,peakToggle.checked);
    }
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
    plot.hidden = actions.hidden = true;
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
    plot.hidden = actions.hidden = false;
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
      if(!catalog||catalog.unavailable.length)catalog = await api.catalog(message=>{if(request===searchRevision)feedback.textContent=message+'…';});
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

