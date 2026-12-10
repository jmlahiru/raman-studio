(()=>{'use strict';
const root=document.createElement('section');root.className='panel';root.style.gridColumn='1/-1';root.innerHTML=`<h2>Reference identification and chemometrics (experimental)</h2><p>ROD CC0 experimental reference records use fixed AsLS, SG7 and vector normalization; the query is processed with the identical recipe. <a href="https://solsa.crystallography.net/rod/">Browse ROD</a> · <a href="https://doi.org/10.1107/S1600576719004229">Database citation</a>. Bundled ROD snapshot (2026-10-20), CC0. <a href="./rod/provenance.json">Provenance and exclusions</a>.</p><label>Add ROD reference files<input id="chemRod" type="file" multiple accept=".rod,.cif"></label><label>Peak tolerance (cm⁻¹)<input id="chemTol" type="number" min="0.1" max="50" value="5"></label><label>Common grid interval (cm⁻¹)<input id="chemStep" type="number" min="0.1" max="50" value="2"></label><div class="tools"><button id="chemMatch">Match active spectrum</button><button id="chemPca">PCA</button><button id="chemHca">Ward clustering</button><button id="chemMix">NNLS mixture</button></div><label>PLS targets, one numeric value per processed spectrum in import order (comma separated)<input id="chemY" placeholder="0, 1, 2, 3"></label><label>PLS latent components<input id="chemK" type="number" min="1" value="1"></label><button id="chemPls">PLS1 leave-one-out validation</button><label>Independent replicate groups in import order (A or B, comma separated)<input id="chemGroups" placeholder="A,A,A,B,B,B"></label><label>Preselected Raman shift for comparison<input id="chemBand" type="number" value="1000"></label><button id="chemStats">Compare groups at shift</button><p id="chemStatus" role="status"></p><canvas id="chemPlot" style="height:320px" hidden></canvas><pre id="chemOutput" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><button id="chemExport">Export results JSON</button><details><summary>Methods and limitations</summary><p>PCA and Ward clustering: <a href="https://doi.org/10.1021/acs.analchem.5c07799">SpectraGuru</a>; <a href="https://doi.org/10.1021/acs.analchem.3c03368">systematic evaluation of Raman methods</a>. PCA uses eigendecomposition of the centered sample Gram matrix (equivalent to SVD); Ward uses Euclidean centroid merge cost. PLS1 uses sequential covariance components and leave-one-out refitting; <a href="https://doi.org/10.1021/acs.analchem.8b00298">Raman PLS application</a>. NNLS uses nonnegative coordinate descent, <a href="https://www.sciencedirect.com/science/article/abs/pii/S0169743914001233">Raman mixture method</a>. Coefficients are signal contributions, not concentrations. Statistical comparison uses exact label permutation of the mean difference, assuming exchangeable independent replicates. No multiple testing in this single-band mode. Library scores are not probabilities. No extrapolation or interpolation across gaps. Exploratory implementation, not independently validated.</p></details>`;
document.querySelector('footer').before(root);
const el=id=>document.getElementById(id), dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0), mean=a=>a.reduce((s,x)=>s+x,0)/a.length, norm=a=>Math.sqrt(dot(a,a)), sub=(a,b)=>a.map((x,i)=>x-b[i]), scale=(a,k)=>a.map(x=>x*k), center=a=>a.map(x=>x-mean(a)), cos=(a,b)=>{let d=norm(a)*norm(b);return d?dot(a,b)/d:null};
const quick=document.createElement('div');quick.className='info';quick.style.margin='12px 0';quick.innerHTML='<label>Reference library<select id="libraryChoice"><option value="bio">Biological — RamanBioLib</option><option value="rod">Minerals and inorganic — ROD</option><option value="both">Biological and mineral libraries</option><option value="micro">Microplastics — RaSPI (402)</option><option value="nano">Nanoplastics — Xie et al. (1000)</option><option value="plastics">Both plastics libraries (1402)</option><option value="all">All reference libraries (2719)</option></select></label><button class="primary" id="quickMatch" style="width:100%;font-weight:700;padding:12px">Find match — active spectrum</button><p id="quickStatus" role="status">Select a reference library and search the active spectrum.</p><small>Biological library: <a href="https://doi.org/10.1016/j.chemolab.2025.105476">Terán et al. (2025)</a> · <a href="./biolib/LICENSE-ODbL.txt">ODbL</a> · <a href="./biolib/provenance.json">Provenance</a>. ROD: <a href="./rod/provenance.json">CC0 provenance</a>. Plastics: <a href="./raspi/provenance.json">RaSPI — CC BY 4.0</a> · <a href="./nanoplastics/provenance.json">Xie et al. — CC BY 4.0</a>. Polymer match does not establish particle size.</small>';document.querySelector('.plot-wrap').after(quick);const qr=document.createElement('div');qr.id='quickResults';quick.append(qr);el('quickMatch').onclick=()=>{if(el('chemMatch').disabled)return;el('quickStatus').textContent='Searching selected library...';el('chemMatch').click();};new MutationObserver(()=>{el('quickStatus').textContent=el('chemStatus').textContent;el('quickMatch').disabled=el('chemMatch').disabled;}).observe(el('chemStatus'),{childList:true,subtree:true,characterData:true});let refs=[],last=null; const hoverMatches=new WeakMap(); window.ramanHoverMatches=hoverMatches;
function parseRod(t){let lines=t.split(/\r?\n/),i=lines.findIndex(l=>l.trim()==='_raman_spectrum.raman_shift');if(i<0||lines[i+1]?.trim()!=='_raman_spectrum.intensity')throw Error('Unsupported ROD loop format');let x=[],y=[];for(let l of lines.slice(i+2)){let p=l.trim().split(/\s+/).map(Number);if(p.length!==2||!p.every(Number.isFinite))break;x.push(p[0]);y.push(p[1]);}if(x.length<10)throw Error('No valid ROD spectrum');let tag=k=>lines.find(l=>l.startsWith(k+' ')||l.startsWith(k+'\t'))?.slice(k.length).trim().replace(/^['"]|['"]$/g,'');return {id:t.match(/^data_(\d+)/m)?.[1]||'unknown',name:tag('_chemical_name_mineral')||tag('_chemical_name_systematic')||tag('_chemical_formula_sum')||'Unnamed',doi:tag('_journal_paper_doi'),laser:tag('_raman_measurement_device.excitation_laser_wavelength'),powerMw:parsePower(tag('_raman_measurement_device.power_on_sample')),x,y};}
function addRef(t){const r=parseRod(t);if(!refs.some(v=>v.id===r.id))refs=[...refs,r];}
const libraries={rod:['rod','ROD'],bio:['biolib','RamanBioLib'],micro:['raspi','RaSPI'],nano:['nanoplastics','Xie nanoplastics']};
async function referenceJson(path,label){
  const response=await fetch(path);
  if(!response.ok)throw Error(label+' is unavailable');
  return response.json();
}
referenceJson('./rod/index.json','ROD index').then(index=>{
  if(!el('chemStatus').textContent)el('chemStatus').textContent=index.count+' experimental ROD references available';
}).catch(()=>{});
async function* libraryRecords(mode, status){
  const keys=mode==='both'?['rod','bio']:mode==='plastics'?['micro','nano']:mode==='all'?Object.keys(libraries):[mode];
  for(const key of keys){
    const [dir,library]=libraries[key];
    const index=await referenceJson('./'+dir+'/index.json',library+' index');
    for(const [i,file] of index.files.entries()){
      const batch='./'+dir+'/'+file;
      status('Searching '+library+' batch '+(i+1)+' of '+index.files.length);
      const records=await referenceJson(batch,library+' batch '+(i+1));
      for(const record of records)yield {...record,library,batch};
    }
  }
}
function parsePower(value){
  if(!value||!/^\d+(?:\.\d+)?(?:\(\d+\))?$/.test(value))return undefined;
  return Number(value.split('(')[0]);
}
const catalogPromise=referenceJson('./reference-catalog.json?v=20261206-1','Compound index').catch(()=>null);
const powerPromise=catalogPromise.then(data=>{
  const powers=new Map((data?.records||[]).filter(r=>Number.isFinite(r.powerMw)).map(r=>[referenceKey(r),r.powerMw]));
  updatePowerOptions(powers);
  return powers;
});
function updatePowerOptions(powers){
  const input=el('referencePower'), current=input.value;
  const values=[...new Set([...powers.values(),...refs.map(r=>r.powerMw)].filter(Number.isFinite))].sort((a,b)=>a-b);
  input.replaceChildren(new Option('All powers',''),...values.map(value=>new Option(value+' mW',String(value))));
  if(values.some(value=>String(value)===current))input.value=current;
  if(!input.value)el('referencePeakMode').value='all';
  el('referencePeakMode').disabled=!input.value;
}
function peakFilter(){
  const power=el('referencePower').value;
  return {power:power===''?null:Number(power),mode:power===''?'all':el('referencePeakMode').value};
}
function usesPeaks(reference,filter=peakFilter()){
  if(filter.mode==='include')return reference.powerMw===filter.power;
  if(filter.mode==='exclude')return reference.powerMw!==filter.power;
  return true;
}
function describeFilter(filter=peakFilter()){
  if(filter.mode==='include')return 'Only reference peaks from '+filter.power+' mW records';
  if(filter.mode==='exclude')return 'Reference peaks from '+filter.power+' mW records excluded';
  return 'All reference peaks';
}
function filteredResult(result,filter=peakFilter()){
  return usesPeaks(result,filter)?result:{...result,peakF1:null,matched:[],peaksFiltered:true};
}
async function referenceCatalog(status){
  const keys=Object.keys(libraries);
  try{
    status('Loading the compound index');
    const records=(await catalogPromise)?.records;
    if(Array.isArray(records)&&keys.every(key=>records.some(record=>record.library===libraries[key][1]))){
      return {records,unavailable:[]};
    }
  }catch{
    status('Reading the reference databases');
  }
  const catalogs=await Promise.allSettled(keys.map(async key=>{
    const group=[];
    for await(const {id,name,library,category,laser,batch} of libraryRecords(key,status)){
      group.push({id,name,library,category,laser,batch});
    }
    return group;
  }));
  return {
    records:catalogs.flatMap(catalog=>catalog.status==='fulfilled'?catalog.value:[]),
    unavailable:keys.filter((_,i)=>catalogs[i].status==='rejected').map(key=>libraries[key][1])
  };
}
async function loadReference(reference, batches){
  if(reference.result)return reference;
  if(reference.localLibrary){
    if(!window.ramanDesktopLibraries)throw Error('This reference belongs to a personal Windows library.');
    return window.ramanDesktopLibraries.load(reference);
  }
  if(!batches.has(reference.batch)){
    batches.set(reference.batch,referenceJson(reference.batch,reference.library+' reference data'));
  }
  const records=await batches.get(reference.batch);
  const record=records.find(r=>String(r.id)===String(reference.id));
  if(!record?.result)throw Error('Spectrum unavailable for '+reference.name+' ('+reference.id+')');
  return {...record,library:reference.library,powerMw:reference.powerMw};
}
const referenceKey=r=>JSON.stringify([r.library,r.id]);
let ranking=null, currentAnalysis=0, baseReport=null;
el('chemRod').onchange=async()=>{let errors=[];for(let f of el('chemRod').files)try{addRef(await f.text())}catch(e){errors.push(f.name+': '+e.message)}updatePowerOptions(await powerPromise);el('chemStatus').textContent=refs.length+' references loaded. '+errors.join('; ');window.ramanHistory?.record('Loaded custom ROD references');};
function ready(){let ss=spectra.filter(s=>s.result&&s.state==='done');if(ss.length!==spectra.length||!ss.length)throw Error('Process all spectra first');return ss;}
function val(s,x){for(let g of s.segments){let a=g.x,b=g.signal;if(x<a[0]||x>a.at(-1))continue;let l=0,r=a.length-1;while(r-l>1){let m=(l+r)>>1;if(a[m]<=x)l=m;else r=m;}return a[r]===a[l]?b[l]:b[l]+(b[r]-b[l])*(x-a[l])/(a[r]-a[l]);}return NaN;}
function matrix(rs,step=+el('chemStep').value){if(!(step>=0.1&&step<=50))throw Error('Invalid grid interval');let lo=Math.max(...rs.map(r=>r.segments[0].x[0])),hi=Math.min(...rs.map(r=>r.segments.at(-1).x.at(-1)));if((hi-lo)/step>20000)throw Error('Increase grid interval');let grid=[],X=rs.map(()=>[]);for(let x=lo;x<=hi;x+=step){let z=rs.map(r=>val(r,x));if(z.every(Number.isFinite)){grid.push(x);z.forEach((v,i)=>X[i].push(v));}}if(grid.length<20)throw Error('Insufficient common spectral coverage');return {grid,X};}
async function processedRefs(s){return Promise.all(refs.map(async r=>({...r,result:await request('process',{x:r.x,y:r.y},s.settings)})));}
function render(report){const filter=peakFilter();const o=Array.isArray(report.results)?{...report,peakPower:describeFilter(filter),results:report.results.map(r=>filteredResult(r,filter)),libraryBreakdown:report.libraryBreakdown.map(g=>({...g,candidates:g.candidates.map(r=>filteredResult(r,filter))}))}:{...report};o.reportSamples=Array.isArray(o.results)?[ranking.sample.name]:(o.names||spectra.map(s=>s.name));o.reportGrid??=+el('chemStep').value;o.reportTolerance??=+el('chemTol').value;if(Array.isArray(o.results)){const q=el('quickResults');q.replaceChildren();const h=document.createElement('strong');h.textContent=o.results.length?'Top reference candidates':'No eligible reference candidates';q.append(h);const p=document.createElement('p');p.textContent=o.referenceCount+' references searched. '+(o.results.length?'Comparison uses overlapping spectral regions; scores are not identification probabilities.':'Check the spectral overlap and reference library.');q.append(p);if(filter.mode!=='all'){const note=document.createElement('p');note.className='muted';note.textContent=describeFilter(filter)+'. Cosine ranking uses the full spectrum.';q.append(note);}window.ramanComparison?.mountRanking(q,o.results.slice(0,5),ranking);if(o.libraryBreakdown){const h=document.createElement('h3');h.textContent='Best candidate from each selected library';q.append(h);for(const g of o.libraryBreakdown){const d=document.createElement('p');const r=g.candidates[0];d.textContent=g.library+' — '+g.searched+' searched, '+g.eligible+' eligible, '+g.excluded+' excluded'+(r?' | '+r.name+': '+(r.cosine*100).toFixed(1)+'% cosine | '+r.range.map(v=>v.toFixed(0)).join('–')+' cm⁻¹':' | No eligible reference');q.append(d);}}const link=document.createElement('button');link.textContent='View detailed results';link.onclick=()=>window.openRamanResults?.();q.append(link);}last=o;el('chemOutput').textContent=JSON.stringify(o,null,2);el('chemStatus').textContent='Completed. Inspect limitations before interpretation.';}
function bind(id,f){
  el(id).onclick=async()=>{
    const run=++currentAnalysis, generation=importGeneration;
    el(id).disabled=true;
    if(id==='chemMatch'){el('quickMatch').disabled=true;el('libraryChoice').disabled=true;el('quickResults').replaceChildren();}
    el('chemStatus').textContent='Running…';el('chemPlot').hidden=true;last=null;baseReport=null;el('chemOutput').textContent='';
    try{
      const report=await f(()=>run===currentAnalysis&&generation===importGeneration);
      if(run!==currentAnalysis||generation!==importGeneration)return;
      baseReport=report;render(baseReport);
      window.ramanHistory?.record(id==='chemMatch'?'Matched reference spectra':el(id).textContent,{repeat:true});
    }catch(error){if(run===currentAnalysis&&generation===importGeneration)el('chemStatus').textContent=error.message;}
    finally{el(id).disabled=false;if(id==='chemMatch'){el('quickMatch').disabled=false;el('libraryChoice').disabled=false;}}
  };
}
function pca(X){let m=X.length,n=X[0].length,mu=X[0].map((_,j)=>mean(X.map(x=>x[j]))),A=X.map(x=>sub(x,mu)),G=A.map(a=>A.map(b=>dot(a,b))),V=G.map((_,i)=>G.map((_,j)=>+(i===j)));for(let t=0;t<100*m*m;t++){let p=0,q=1,max=0;for(let i=0;i<m;i++)for(let j=i+1;j<m;j++)if(Math.abs(G[i][j])>max){max=Math.abs(G[i][j]);p=i;q=j;}if(max<1e-10*Math.max(1,...G.map((g,i)=>Math.abs(g[i]))))break;let th=.5*Math.atan2(2*G[p][q],G[q][q]-G[p][p]),c=Math.cos(th),s=Math.sin(th);for(let i=0;i<m;i++){let a=G[i][p],b=G[i][q];G[i][p]=c*a-s*b;G[i][q]=s*a+c*b;}for(let i=0;i<m;i++){let a=G[p][i],b=G[q][i];G[p][i]=c*a-s*b;G[q][i]=s*a+c*b;let u=V[i][p],v=V[i][q];V[i][p]=c*u-s*v;V[i][q]=s*u+c*v;}}let order=G.map((g,i)=>({i,d:Math.max(0,g[i])})).sort((a,b)=>b.d-a.d),total=order.reduce((s,o)=>s+o.d,0);if(!total)throw Error('No spectral variance');return {explained:order.map(o=>o.d/total),scores:V.map(v=>order.map(o=>v[o.i]*Math.sqrt(o.d))),loadings:order.filter(o=>o.d>total*1e-12).map(o=>Array.from({length:n},(_,j)=>A.reduce((s,a,i)=>s+a[j]*V[i][o.i],0)/Math.sqrt(o.d)))};}
function scatter(scores,names){let c=el('chemPlot');c.hidden=false;c.width=900;c.height=320;let g=c.getContext('2d'),x=scores.map(v=>v[0]),y=scores.map(v=>v[1]||0),map=(v,a,l,h)=>l+(h-l)*(v-Math.min(...a))/(Math.max(...a)-Math.min(...a)||1);g.fillStyle='#fff';g.fillRect(0,0,900,320);g.fillStyle='#17363d';g.fillText('PC1 vs PC2',20,15);scores.forEach((v,i)=>{let a=map(x[i],x,45,760),b=map(y[i],y,280,35);g.beginPath();g.arc(a,b,4,0,7);g.fill();g.fillText(names[i].slice(0,20),a+7,b);});}
bind('chemPca',()=>{let ss=ready();if(ss.length>40)throw Error('PCA currently limited to 40 spectra');if(ss.length<3)throw Error('At least 3 spectra required');let {grid,X}=matrix(ss.map(s=>s.result)),p=pca(X);scatter(p.scores,ss.map(s=>s.name));return {names:ss.map(s=>s.name),grid,...p};});
bind('chemHca',()=>{let ss=ready();if(ss.length<2)throw Error('At least 2 spectra required');let {X}=matrix(ss.map(s=>s.result)),c=X.map((v,i)=>({id:i,n:1,v})),merges=[];while(c.length>1){let best=Infinity,a,b;for(let i=0;i<c.length;i++)for(let j=i+1;j<c.length;j++){let u=c[i],v=c[j],d=norm(sub(u.v,v.v))**2*u.n*v.n/(u.n+v.n);if(d<best){best=d;a=i;b=j}}let u=c[a],v=c[b],id=X.length+merges.length,n=u.n+v.n;merges.push({left:u.id,right:v.id,height:Math.sqrt(2*best),size:n});c.splice(b,1);c.splice(a,1);c.push({id,n,v:u.v.map((z,k)=>(z*u.n+v.v[k]*v.n)/n)});}return {names:ss.map(s=>s.name),method:'Ward Euclidean',merges};});
bind('chemMix',async()=>{let s=item();if(!s?.result||!refs.length)throw Error('Load sample and explicitly import pure-component ROD references for mixture analysis');let rr=await processedRefs(s),{grid,X}=matrix([s.result,...rr.map(r=>r.result)]),y=X.shift(),A=X.map(x=>{let n=norm(x);if(!n)throw Error('Zero reference');return scale(x,1/n)}),w=A.map(()=>0),res=y.slice(),converged=false;for(let t=0;t<5000;t++){let max=0;A.forEach((a,i)=>{let z=Math.max(0,w[i]+dot(a,res)),d=z-w[i];w[i]=z;max=Math.max(max,Math.abs(d));res=res.map((v,j)=>v-d*a[j]);});if(max<1e-8*Math.max(norm(y),1e-12)){converged=true;break;}}return {method:'NNLS unit-norm references',converged,relativeResidual:norm(res)/(norm(y)||1),components:rr.map((r,i)=>({id:r.id,name:r.name,coefficient:w[i]})),grid,residual:res,reconstructed:sub(y,res)};});
function pls(X,Y,k){let mx=X[0].map((_,j)=>mean(X.map(x=>x[j]))),my=mean(Y),E=X.map(x=>sub(x,mx)),f=Y.map(y=>y-my),parts=[];for(let i=0;i<k;i++){let w=mx.map((_,j)=>E.reduce((s,e,l)=>s+e[j]*f[l],0)),n=norm(w);if(n<1e-12)break;w=scale(w,1/n);let t=E.map(e=>dot(e,w)),d=dot(t,t);if(d<1e-12)break;let p=mx.map((_,j)=>E.reduce((s,e,l)=>s+e[j]*t[l],0)/d),q=dot(f,t)/d;parts.push({w,p,q});E=E.map((e,l)=>sub(e,scale(p,t[l])));f=f.map((v,l)=>v-q*t[l]);}return x=>{let e=sub(x,mx),y=my;for(let {w,p,q} of parts){let t=dot(e,w);y+=q*t;e=sub(e,scale(p,t));}return y;};}
bind('chemPls',()=>{let ss=ready(),Y=el('chemY').value.split(',').map(v=>v.trim()===''?NaN:Number(v)),k=+el('chemK').value;if(ss.length<4||Y.length!==ss.length||!Y.every(Number.isFinite)||!Number.isInteger(k)||k<1||k>ss.length-2)throw Error('Need >=4 spectra, one numeric target each, and valid component count');let {X}=matrix(ss.map(s=>s.result)),predict=pls(X,Y,k),fit=X.map(predict),cv=X.map((x,i)=>pls(X.filter((_,j)=>j!==i),Y.filter((_,j)=>j!==i),k)(x)),rmse=p=>Math.sqrt(mean(p.map((v,i)=>(v-Y[i])**2))),ssy=dot(center(Y),center(Y));return {names:ss.map(s=>s.name),targets:Y,fit,cv,RMSEC:rmse(fit),RMSECV:rmse(cv),R2cv:ssy?1-dot(sub(cv,Y),sub(cv,Y))/ssy:null,warning:'LOOCV assumes independent samples; not external validation; fix component count before validation'};});
bind('chemStats',()=>{let ss=ready();if(ss.length>20)throw Error('Exact permutation limited to 20 samples');let groups=el('chemGroups').value.toUpperCase().split(',').map(s=>s.trim()),shift=+el('chemBand').value;if(groups.length!==ss.length||groups.some(v=>!['A','B'].includes(v)))throw Error('Assign each independent sample A or B');let v=ss.map(s=>val(s.result,shift));if(!v.every(Number.isFinite))throw Error('Shift not covered by all spectra');let a=v.filter((_,i)=>groups[i]==='A'),b=v.filter((_,i)=>groups[i]==='B');if(Math.min(a.length,b.length)<3)throw Error('At least 3 independent samples per group');let diff=mean(a)-mean(b),total=0,extreme=0;function rec(i,chosen,sum){if(chosen===a.length){let d=sum/a.length-(v.reduce((s,x)=>s+x,0)-sum)/b.length;total++;if(Math.abs(d)>=Math.abs(diff)-1e-12)extreme++;return;}if(i===v.length||v.length-i<a.length-chosen)return;rec(i+1,chosen+1,sum+v[i]);rec(i+1,chosen,sum);}rec(0,0,0);return {shift,nA:a.length,nB:b.length,meanA:mean(a),meanB:mean(b),difference:diff,pExact:extreme/total,permutations:total,warning:'Single preselected band; exchangeability required; technical replicates are not independent'};});
function comparisonSettings(){
  const step=+el('chemStep').value, tolerance=+el('chemTol').value;
  if(!(step>=0.1&&step<=50))throw Error('Grid interval must be between 0.1 and 50 cm⁻¹');
  if(!(tolerance>0&&tolerance<=50))throw Error('Peak tolerance must be greater than 0 and at most 50 cm⁻¹');
  return {step,tolerance,exact:el('peakMatchMode').value==='exact'};
}
function scoreReference(sample,reference,{step,tolerance,exact}){
  const {grid,X:[a,b]}=matrix([sample,reference.result],step);
  const range=[grid[0],grid.at(-1)];
  const inOverlap=(peak,other)=>peak.shift>=range[0]&&peak.shift<=range[1]&&Number.isFinite(val(other,peak.shift));
  const p=sample.peaks.filter(peak=>inOverlap(peak,reference.result));
  const q=reference.result.peaks.filter(peak=>inOverlap(peak,sample));
  const matched=window.ramanPeaks.pairs(p,q,exact?0:tolerance);
  const sampledWidth=(grid.length-1)*step;
  const coverage=result=>Math.min(1,sampledWidth/(result.segments.reduce((sum,g)=>sum+g.x.at(-1)-g.x[0],0)||1));
  return {id:reference.id,name:reference.name,library:reference.library||'Custom ROD',
    category:reference.category,doi:reference.doi,laser:reference.laser,powerMw:reference.powerMw,cosine:cos(a,b),
    pearson:cos(center(a),center(b)),peakF1:p.length+q.length?2*matched.length/(p.length+q.length):null,
    matched,gridPoints:grid.length,range,coverage:coverage(sample),referenceCoverage:coverage(reference.result)};
}
const meetsCoverage=(result,step)=>Math.max(result.referenceCoverage,result.coverage)>=0.5&&result.gridPoints*step>=100;
function refilter(){
  if(!Array.isArray(baseReport?.results))return;
  render(baseReport);
  const original=item();
  if(original?.result===ranking.sample.result){
    const ranked=[...new Map([...baseReport.results,...baseReport.libraryBreakdown.flatMap(g=>g.candidates)].map(r=>[referenceKey(r),r])).values()];
    hoverMatches.set(original,{result:original.result,ranked,tol:baseReport.reportTolerance,mode:baseReport.library});
  }
  window.ramanPeakHover?.(null);
}
function restoreSession(state){
  currentAnalysis++;
  refs=state?.refs||[]; baseReport=state?.last||null;ranking=state?.ranking||null;last=null;
  el('chemPlot').hidden=true;el('chemOutput').textContent='';el('quickResults').replaceChildren();
  el('chemStatus').textContent='';
  if(baseReport){
    if(baseReport.explained)scatter(baseReport.scores,baseReport.names);
    if(ranking?.sample?.result===item()?.result)refilter();
    else render(baseReport);
  }
}
function changeMatchMode(){
  if(!ranking&&!el('chemMatch').disabled)return;
  if(baseReport&&!Array.isArray(baseReport.results))return;
  restoreSession({refs});
  el('chemStatus').textContent='Peak matching mode changed. Run a new reference match.';
  window.ramanPeakHover?.(null);
}
window.ramanReferences={catalog:async status=>{
  const catalog=await referenceCatalog(status);
  if(!window.ramanDesktopLibraries)return catalog;
  return {...catalog,records:[...catalog.records,...await window.ramanDesktopLibraries.catalog()]};
},load:loadReference,score:scoreReference,peakFilter,usesPeaks,describeFilter,filteredResult,parseRod,
  comparisonSettings,meetsCoverage,key:referenceKey,ranking:()=>ranking,refilter,restoreSession,changeMatchMode,powers:powerPromise,
  captureSession:()=>({last:baseReport,ranking,refs})};
bind('chemMatch',async(isCurrent)=>{
  const original=item();
  if(original?.state!=='done')throw Error('Process the active sample first');
  const sample={...original};
  const comparison=comparisonSettings(), mode=el('libraryChoice').value;
  const settings={baseline:true,lambda:100000,p:.01,sg:7,norm:'vector',mode:'manual',prom:1,noise:4,minWidth:0,distance:0};
  const local=mode.startsWith('local:')&&window.ramanDesktopLibraries;
  const [sampleResult,custom]=await Promise.all([
    request('process',{x:sample.x,y:sample.y},settings),
    local?[]:processedRefs({...sample,settings})
  ]);
  async function* all(){
    if(local){
      yield* local.scan(mode,settings,message=>{el('chemStatus').textContent=message;},isCurrent);
      return;
    }
    yield* libraryRecords(mode,message=>{el('chemStatus').textContent=message;});
    for(const reference of custom)yield {...reference,library:'Custom ROD'};
  }
  const results=[], sources=new Map();
  const powers=await powerPromise;
  for await(const reference of all()){
    if(!isCurrent())throw Error('Analysis superseded');
    reference.powerMw??=powers.get(referenceKey(reference));
    try{
      if(reference.error)throw Error(reference.error);
      const result=scoreReference(sampleResult,reference,comparison);
      results.push(result);
      if(reference.localLibrary){
        const {result:processed,...descriptor}=reference;
        sources.set(referenceKey(result),descriptor);
      }else{
        sources.set(referenceKey(result),reference.batch?{id:reference.id,name:reference.name,library:reference.library,batch:reference.batch,powerMw:reference.powerMw}:reference);
      }
    }catch(error){results.push({id:reference.id,library:reference.library,error:error.message});}
  }
  const eligible=results.filter(r=>Number.isFinite(r.cosine)&&meetsCoverage(r,comparison.step)
    &&(!comparison.exact||(usesPeaks(r)&&r.matched?.length))).sort((a,b)=>b.cosine-a.cosine);
  const ranked=eligible.slice(0,30);
  const libraryBreakdown=[...new Set(results.map(r=>r.library))].map(library=>{
    const all=results.filter(r=>r.library===library),valid=eligible.filter(r=>r.library===library),unique=new Set();
    const candidates=valid.filter(r=>{const name=r.name.trim().toLowerCase();if(unique.has(name))return false;unique.add(name);return true;}).slice(0,10);
    return {library,searched:all.length,eligible:valid.length,excluded:all.length-valid.length,errors:all.filter(r=>r.error).length,candidates};
  });
  const hoverRanked=[...new Map([...ranked,...libraryBreakdown.flatMap(g=>g.candidates)].map(r=>[referenceKey(r),r])).values()].sort((a,b)=>b.cosine-a.cosine);
  ranking={sample,sources:new Map(hoverRanked.map(r=>[referenceKey(r),sources.get(referenceKey(r))]))};
  hoverMatches.set(original,{result:sample.result,ranked:hoverRanked,tol:comparison.exact?0:comparison.tolerance,mode});
  return {method:'Reference candidates, not identifications',settings,referenceCount:results.length,eligibleCount:eligible.length,
    library:mode,results:ranked,libraryBreakdown,reportGrid:comparison.step,reportTolerance:comparison.exact?0:comparison.tolerance,peakMatchMode:comparison.exact?'Exact shift equality':'Within tolerance',
    warning:'Rankings use overlapping spectral regions, which may differ by reference. Eligibility requires at least 100 cm^-1 of shared sampled coverage and at least 50% of either spectrum. Partial overlap is not whole-spectrum identification. Library leaders are not proof of presence; no validated identification threshold is applied.'};
});
el('chemExport').onclick=()=>{if(!last)return;let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(last,null,2)],{type:'application/json'}));a.download='raman-chemometrics.json';a.click();window.ramanHistory?.record('Exported analysis JSON',{repeat:true});setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
})();
