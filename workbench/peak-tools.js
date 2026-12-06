(() => {
  'use strict';
  const api=window.ramanPeaks;
  const make=(parent,tag,text,classes)=>{
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(classes)node.className=classes;
    parent.append(node);
    return node;
  };
  const labels=['Missing','Found','Outside sample coverage','Excluded by power filter'];
  const format=n=>Number.isFinite(n)?String(Number(n.toPrecision(8))):'—';
  const roles=new Map();
  const palette=['#006d65','#ae4f0b','#4a59bb','#9c3575','#49651b','#087485','#963f36','#744a9c'];
  const roleKey=(ref,shift)=>JSON.stringify([ref.library,ref.id,shift]);
  function setRole(ref,row){
    const saved=roles.get(roleKey(ref,row.shift));
    return saved?{...row,role:saved+' (analyst)'}:row;
  }

  function inventory(container,sample,reference,settings,included) {
    const rows=api.audit(sample.result,reference,settings,included);
    const details=make(container,'details','','peak-inventory');
    details.open=true;
    make(details,'summary','Reference peak inventory');
    const counts=Object.fromEntries(labels.map(label=>[label,rows.filter(r=>r.status===label).length]));
    make(details,'p',counts.Found+' found · '+counts.Missing+' missing · '+counts['Outside sample coverage']
      +' outside sample coverage · '+counts['Excluded by power filter']+' excluded.', 'inventory-counts');
    const note=make(details,'p','Characteristic bands are marked where published assignments are available. Optional roles can be assigned for your method. Unclassified bands have no verified role here. ', 'muted');
    const citation=make(note,'a','Calibration and measurement conditions');
    citation.href='https://doi.org/10.1021/acs.analchem.0c02696';
    make(details,'p',settings.exact?'Exact mode compares the stored peak centers directly.':'Matching pairs detected peaks one-to-one within ±'+settings.tolerance+' cm⁻¹.','muted');
    if(!rows.length){
      make(details,'p','This record contains no detected reference peaks.');
      return ()=>[];
    }
    const scroll=make(details,'div','','scroll');
    const table=make(scroll,'table');
    const headings=['Plot','Reference (cm⁻¹)','Sample (cm⁻¹)','Difference (cm⁻¹)','Status','Band role'];
    const header=make(make(table,'thead'),'tr');
    headings.forEach(h=>{make(header,'th',h).scope='col';});
    const body=make(table,'tbody');
    const selected=[];
    for(const row of rows){
      const tr=make(body,'tr');
      const checkbox=make(make(tr,'td'),'input');
      checkbox.type='checkbox';
      checkbox.setAttribute('aria-label','Compare reference peak '+format(row.shift));
      checkbox.disabled=row.status==='Excluded by power filter';
      selected.push({row,checkbox});
      [row.shift,row.sample,row.delta].forEach(n=>make(tr,'td',format(n)));
      make(tr,'td',row.status);
      const role=make(tr,'td');
      if(row.source){
        const link=make(role,'a',row.role);
        link.href=row.source;
      }else{
        const input=make(role,'select');
        input.setAttribute('aria-label','Band role at '+format(row.shift));
        input.append(new Option('Unclassified',''),new Option('Characteristic (analyst)','Characteristic'),new Option('Optional (analyst)','Optional'));
        input.value=roles.get(roleKey(reference,row.shift))||'';
        input.onchange=()=>{
          const key=roleKey(reference,row.shift);
          if(input.value)roles.set(key,input.value);
          else roles.delete(key);
          window.ramanHistory?.record('Annotated reference peak '+format(row.shift),{repeat:true});
        };
      }
    }
    const getRows=()=>rows.map(row=>setRole(reference,row));
    const controls=make(details,'div','','tools');
    const graph=make(controls,'button','Compare checked peaks','primary');
    graph.type='button';
    graph.disabled=true;
    table.onchange=()=>{graph.disabled=!selected.some(({checkbox})=>checkbox.checked);};
    graph.onclick=()=>{
      const rowSelections=selected.filter(entry=>entry.checkbox.checked);
      if(rowSelections.length>8){
        notice.textContent='Select up to eight reference rows at a time.';
        return;
      }
      notice.textContent='';
      const traces=rowSelections.flatMap(({row})=>[
        {name:reference.name+' reference',segments:reference.result.segments,shift:row.shift},
        ...(row.sample===null?[]:[{name:sample.name,segments:sample.result.segments,shift:row.sample}])
      ]);
      plot(traces,true,false,14);
    };
    const csvButton=make(controls,'button','Download peak table CSV');
    csvButton.type='button';
    csvButton.onclick=()=>{
      const lines=[['Reference (cm^-1)','Sample (cm^-1)','Difference (cm^-1)','Status','Band role','Evidence'],
        ...getRows().map(r=>[r.shift,r.sample,r.delta,r.status,r.role,r.source])];
      download('raman-reference-peaks.csv',csv(lines[0],lines.slice(1)),'text/csv');
    };
    const notice=make(details,'p');
    notice.setAttribute('role','status');
    return getRows;
  }

  const dialog=make(document.body,'dialog','','raman-dialog workspace-dialog peak-compare');
  dialog.setAttribute('aria-labelledby','peakCompareTitle');
  const header=make(dialog,'header');
  make(header,'h2','Compare peaks').id='peakCompareTitle';
  const close=make(header,'button','Close');
  close.onclick=()=>dialog.close();
  const picker=make(dialog,'section');
  make(picker,'p','Select detected peaks, enter shifts, or load a list of shifts from a text file.','muted');
  const list=make(picker,'div','','peak-picker raman-candidates');
  const label=make(picker,'label','Peak shifts (cm⁻¹)');
  const input=make(label,'textarea');
  input.placeholder='464, 520.7, 1085';
  input.rows=2;
  const load=make(make(picker,'label','Load peak list'),'input');
  load.type='file';
  load.accept='.txt,.csv,.tsv';
  const actions=make(dialog,'div','','tools');
  const radius=make(make(actions,'label','Window on either side (cm⁻¹)'),'input');
  radius.type='number';
  radius.min='0.1';
  radius.max='1000';
  radius.step='any';
  radius.value='14';
  const alignment=make(make(actions,'label','Horizontal axis'),'select');
  alignment.append(new Option('Align at peak centers','center'),new Option('Original Raman shift','absolute'));
  const normalization=make(make(actions,'label','Intensity scale'),'select');
  normalization.append(new Option('As processed','native'),new Option('Normalize each window','normalize'));
  const build=make(actions,'button','Plot peaks','primary');
  const exportPng=make(actions,'button','Save peak plot');
  const feedback=make(dialog,'p');
  feedback.setAttribute('role','status');
  const frame=make(dialog,'div','','plot-wrap');
  const canvas=make(frame,'canvas');
  canvas.width=1100;
  canvas.height=550;
  canvas.setAttribute('role','img');
  const legend=make(dialog,'div','','legend');
  let sample=null, current=null, sources=null;
  const picked=()=>[...list.querySelectorAll('input:checked')].map(el=>Number(el.value));

  function parseShifts(value){
    const numbers=value.trim().split(/[\s,;]+/).filter(Boolean);
    if(numbers.some(n=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(n)||!Number.isFinite(Number(n)))){
      throw Error('Use one column of numeric Raman shifts, separated by commas, spaces, or new lines.');
    }
    return [...new Set(numbers.map(Number))];
  }

  load.onchange=async()=>{
    const file=load.files[0];
    if(!file)return;
    try{
      if(file.size>65536)throw Error('Use a peak list smaller than 64 KB.');
      const text=(await file.text()).replace(/^\uFEFF/,'').replace(/^\s*(?:raman[ _-]*shift|shift)(?:[\s_(]*cm(?:\^-?1|[-⁻]1|⁻¹)\)?)?\s*\r?\n/i,'');
      input.value=parseShifts(text).join(', ');
      feedback.textContent='Loaded '+file.name+'.';
      window.ramanHistory?.record('Loaded peak list '+file.name,{repeat:true});
    }catch(error){feedback.textContent=error.message;}
    finally{load.value='';}
  };

  function draw(traces,aligned,normalized,span){
    const ctx=canvas.getContext('2d');
    const {width,height}=canvas;
    const left=96,right=width-48,top=37,bottom=height-76;
    let low=Infinity,high=-Infinity,start=Infinity,end=-Infinity;
    const data=traces.map(trace=>{
      const segment=trace.segments.find(({x})=>trace.shift>=x[0]&&trace.shift<=x.at(-1));
      if(!segment)return null;
      const first=at(segment.x,trace.shift-span);
      const last=at(segment.x,trace.shift+span);
      const x=segment.x.slice(first,last+(segment.x[last]===trace.shift+span?1:0));
      const y=segment.signal.slice(first,first+x.length);
      if(x.length<2)return null;
      let max=0;
      for(const value of y)max=Math.max(max,Math.abs(value));
      const divisor=normalized?(max||1):1;
      for(const value of y){
        low=Math.min(low,value/divisor);
        high=Math.max(high,value/divisor);
      }
      const shift=aligned?trace.shift:0;
      start=Math.min(start,x[0]-shift);
      end=Math.max(end,x.at(-1)-shift);
      return {x,y,trace,divisor,shift};
    });
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,width,height);
    if(!data.some(Boolean))return {plotted:0,skipped:traces.length};
    if(aligned){start=-span;end=span;}
    const easing=(high-low||Math.abs(high)||1)*0.05;
    high+=easing;
    low-=easing;
    const X=x=>left+(x-start)/(end-start||1)*(right-left);
    const Y=y=>bottom-(y-low)/(high-low)*(bottom-top);
    ctx.font='16px system-ui';
    for(let i=0;i<=5;i++){
      const x=start+(end-start)*i/5,y=low+(high-low)*i/5;
      ctx.strokeStyle='#d7e5e7';
      ctx.beginPath();
      ctx.moveTo(X(x),top);ctx.lineTo(X(x),bottom);
      ctx.moveTo(left,Y(y));ctx.lineTo(right,Y(y));
      ctx.stroke();
      ctx.fillStyle='#193b43';
      ctx.textAlign='center';
      ctx.fillText(format(x),X(x),bottom+24,88);
      ctx.textAlign='right';
      ctx.fillText(format(y),left-9,Y(y)+5,70);
    }
    if(aligned){
      ctx.strokeStyle='#58757a';ctx.setLineDash([4,4]);ctx.beginPath();
      ctx.moveTo(X(0),top);ctx.lineTo(X(0),bottom);ctx.stroke();ctx.setLineDash([]);
    }
    ctx.textAlign='center';
    ctx.fillText(aligned?'Shift from peak center (cm⁻¹)':'Raman shift (cm⁻¹)',(left+right)/2,height-22);
    ctx.save();
    ctx.translate(18,(top+bottom)/2);ctx.rotate(-Math.PI/2);
    ctx.fillText(normalized?'Normalized window intensity':'Intensity',(0),0);ctx.restore();
    legend.replaceChildren();
    data.forEach((item,i)=>{
      if(!item)return;
      const {x,y,divisor,shift,trace}=item;
      const color=palette[i%palette.length];
      const dash=i<palette.length?[]:[8,4];
      ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash(dash);ctx.beginPath();
      x.forEach((value,j)=>{
        const point=[X(value-shift),Y(y[j]/divisor)];
        if(j)ctx.lineTo(...point);else ctx.moveTo(...point);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      const entry=make(legend,'span',trace.name+' · '+format(trace.shift)+' cm⁻¹','peak-trace');
      entry.style.borderColor=color;
      if(dash.length)entry.style.borderStyle='dashed';
    });
    return {plotted:data.filter(Boolean).length,skipped:data.filter(item=>!item).length};
  }

  function render(){
    if(!sources?.length){frame.hidden=exportPng.hidden=true;legend.replaceChildren();return;}
    const span=radius.valueAsNumber;
    if(!(span>=0.1&&span<=1000)){feedback.textContent='Enter a window from 0.1 to 1,000 cm⁻¹.';return;}
    const aligned=alignment.value==='center',normalized=normalization.value==='normalize';
    legend.replaceChildren();
    const {plotted,skipped}=draw(sources,aligned,normalized,span);
    canvas.setAttribute('aria-label','Peak comparison with '+plotted+' traces. '+(aligned?'Aligned to peak centers.':'Original Raman shift.'));
    frame.hidden=exportPng.hidden=!plotted;
    feedback.textContent=plotted+' peak windows plotted.'+(skipped?' '+skipped+' outside the measured range or too short.':'');
    current={sources,aligned,normalized,span,input:input.value,picked:picked()};
  }
  function plot(traces,aligned,normalized,span){
    picker.hidden=build.hidden=true;
    sources=traces;
    radius.value=String(span);
    alignment.value=aligned?'center':'absolute';
    normalization.value=normalized?'normalize':'native';
    if(!dialog.open)dialog.showModal();
    render();
    window.ramanHistory?.record('Compared reference peak windows',{repeat:true});
  }
  build.onclick=()=>{
    if(!sample?.result){feedback.textContent='Import and process a spectrum first.';return;}
    try{
      const shifts=[...new Set([...picked(),...parseShifts(input.value)])];
      if(shifts.length<2||shifts.length>12)throw Error('Select or enter two to twelve peak shifts.');
      sources=shifts.map(shift=>({shift,name:sample.name,segments:sample.result.segments}));
      render();
      window.ramanHistory?.record('Compared sample peak windows',{repeat:true});
    }catch(error){feedback.textContent=error.message;}
  };
  for(const field of [radius,alignment,normalization]){
    field.onchange=()=>{render();if(sources)window.ramanHistory?.record('Changed peak comparison plot',{repeat:true});};
  }
  exportPng.onclick=()=>canvas.toBlob(blob=>{if(blob)download('raman-peak-comparison.png',blob,'image/png');});
  function openPicker(){
    picker.hidden=build.hidden=false;
    sample=item();
    list.replaceChildren();
    (sample?.result?.peaks||[]).forEach((peak,i)=>{
      const label=make(list,'label');
      const check=make(label,'input');
      check.type='checkbox';
      check.value=String(peak.shift);
      label.append(' P'+(i+1)+' · '+format(peak.shift)+' cm⁻¹');
      if(current?.picked?.includes(peak.shift))check.checked=true;
    });
    feedback.textContent=sample?.result?'':'Import and process a spectrum first.';
    if(!dialog.open)dialog.showModal();
    if(current&&!current.sources?.every(trace=>trace.segments===sample?.result?.segments)){
      sources=null;
    }
    render();
  }
  window.ramanPeakTools={
    inventory,open:openPicker,
    capture:()=>({roles:[...roles],input:input.value,plot:current&&{...current,open:dialog.open},picker:!picker.hidden}),
    restore:(state,reopen=false)=>{
      if(dialog.open)dialog.close();
      roles.clear();
      for(const [key,value] of state?.roles||[])roles.set(key,value);
      input.value=state?.input||'';
      current=state?.plot||null;
      sources=current?.sources||null;
      if(!current?.open||!reopen)return;
      picker.hidden=build.hidden=!state.picker;
      radius.value=String(current.span);
      alignment.value=current.aligned?'center':'absolute';
      normalization.value=current.normalized?'normalize':'native';
      if(state.picker)openPicker();
      else{dialog.showModal();render();}
    }
  };
})();

