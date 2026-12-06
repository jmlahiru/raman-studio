'use strict';
function asls(y, lambda, p) {
  const n=y.length, diag=new Float64Array(n), sub=new Float64Array(n), w=new Float64Array(n).fill(1);
  for(let i=0;i<n-2;i++){
    diag[i]+=lambda; diag[i+1]+=4*lambda; diag[i+2]+=lambda;
    sub[i+1]-=2*lambda; sub[i+2]-=2*lambda;
  }
  const a=new Float64Array(n), b=new Float64Array(n), c=new Float64Array(n), rhs=new Float64Array(n), z=new Float64Array(n);
  for(let iter=1;iter<=50;iter++){
    for(let i=0;i<n;i++){
      c[i]=i>1?lambda/a[i-2]:0;
      b[i]=i?(sub[i]-c[i]*b[i-1])/a[i-1]:0;
      a[i]=Math.sqrt(diag[i]+w[i]-b[i]**2-c[i]**2);
      if(!(a[i]>0)) throw Error('Baseline solve is numerically unstable. Reduce λ or increase p.');
      rhs[i]=(w[i]*y[i]-(i?b[i]*rhs[i-1]:0)-(i>1?c[i]*rhs[i-2]:0))/a[i];
    }
    for(let i=n-1;i>=0;i--) z[i]=(rhs[i]-(i+1<n?b[i+1]*z[i+1]:0)-(i+2<n?c[i+2]*z[i+2]:0))/a[i];
    let changed=false;
    for(let i=0;i<n;i++){
      const weight=y[i]>z[i]?p:1-p;
      changed ||= w[i]!==weight;
      w[i]=weight;
    }
    if(!changed || iter===50) return {z:Array.from(z), iterations:iter, converged:!changed};
  }
}
function smooth(y, width) {
  const h=(width-1)/2, s2=width*h*(h+1)/3;
  let s4=0;
  for(let j=-h;j<=h;j++) s4+=j**4;
  const determinant=width*s4-s2*s2;
  return y.map((_,i)=>{
    const start=Math.min(Math.max(i-h,0),y.length-width), position=i-start-h;
    let t0=0,t1=0,t2=0;
    for(let j=-h;j<=h;j++){
      const v=y[start+h+j];
      t0+=v; t1+=j*v; t2+=j*j*v;
    }
    return (s4*t0-s2*t2)/determinant+position*t1/s2+position**2*(width*t2-s2*t0)/determinant;
  });
}
function locatePeaks(x,y,threshold){
  const output=[], n=y.length;
  const left=new Int32Array(n), right=new Int32Array(n), stack=[];
  for(let i=0;i<n;i++){
    while(stack.length && y[stack.at(-1)]<=y[i]) stack.pop();
    left[i]=stack.at(-1)??-1; stack.push(i);
  }
  stack.length=0;
  for(let i=n-1;i>=0;i--){
    while(stack.length && y[stack.at(-1)]<=y[i]) stack.pop();
    right[i]=stack.at(-1)??n; stack.push(i);
  }
  let size=1;
  while(size<n) size*=2;
  const tree=new Int32Array(size*2).fill(-1);
  const lower=(a,b)=>a<0?b:b<0?a:y[a]<=y[b]?a:b;
  for(let i=0;i<n;i++) tree[size+i]=i;
  for(let i=size-1;i>0;i--) tree[i]=lower(tree[2*i],tree[2*i+1]);
  function minimum(a,b){
    let index=-1;
    for(a+=size,b+=size;a<=b;a>>=1,b>>=1){
      if(a%2) index=lower(index,tree[a++]);
      if(!(b%2)) index=lower(index,tree[b--]);
    }
    return index;
  }
  for(let i=1;i<n-1;i++){
    if(y[i]<=y[i-1]) continue;
    let end=i;
    while(end+1<n && y[end+1]===y[i]) end++;
    const k=Math.floor((i+end)/2);
    i=end;
    if(end===n-1 || y[end]<=y[end+1]) continue;
    const l=minimum(left[k]+1,k),r=minimum(k,right[k]-1);
    const prominence=y[k]-Math.max(y[l],y[r]);
    if(prominence<threshold || prominence<=0) continue;
    const half=y[k]-prominence/2;
    let a=k,b=k;
    while(a>l && y[a]>half) a--;
    while(b<r && y[b]>half) b++;
    const interpolate=(u,v)=>x[u]+(x[v]-x[u])*(half-y[u])/(y[v]-y[u]);
    output.push({shift:x[k],intensity:y[k],prominence,width:interpolate(b,b-1)-interpolate(a,a+1)});
  }
  return output;
}
function integrate(x,y,lo,hi){
  if(!(lo<hi) || lo<x[0] || hi>x.at(-1)) return null;
  let sum=0;
  for(let i=1;i<x.length && x[i-1]<hi;i++){
    const a=Math.max(lo,x[i-1]), b=Math.min(hi,x[i]);
    if(b<=a) continue;
    const value=t=>y[i-1]+(y[i]-y[i-1])*(t-x[i-1])/(x[i]-x[i-1]);
    sum+=(b-a)*(value(a)+value(b))/2;
  }
  return sum;
}
const templateBands=[
  [[520,18,85],[812,32,42],[1102,46,64],[1458,38,54]],
  [[524,22,70],[816,39,50],[1106,51,49],[1464,36,67]]
];
function synthetic(variant){
  const x=Array.from({length:701},(_,i)=>300+2*i);
  let seed=8101+variant*19;
  const y=x.map(v=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const t=(v-300)/1400;
    return 32+23*t+28*t*t+(seed/4294967296-0.5)*2+
      templateBands[variant].reduce((sum,[center,width,height])=>sum+height*Math.exp(-4*Math.log(2)*((v-center)/width)**2),0);
  });
  return {x,y,name:'Synthetic '+(variant?'B':'A'),synthetic:true,truth:templateBands[variant].map(([center,fwhm,height])=>({center,fwhm,height}))};
}
const VERSION='2.0.0';
const NUMBER=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const shiftLabel=/raman|shift|wavenumber|cm\s*(?:\^?[-−]1|⁻¹)/i;
const intensityLabel=/intens|counts?|signal|amplitude/i;
function parseFile(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/).map(line=>line.trim()).filter(Boolean);
  if(lines.length>120000)throw Error('This file exceeds the 120,000-line limit.');
  const delimiters=['\t',';',',',' '];
  function fields(line,separator){
    if(separator===' ')return line.split(/\s+/);
    const out=[];
    let field='',quoted=false;
    for(let i=0;i<line.length;i++){
      const ch=line[i];
      if(ch==='"'){
        if(quoted && line[i+1]==='"'){field+='"';i++;}
        else quoted=!quoted;
      }else if(!quoted && ch===separator){out.push(field.trim());field='';}
      else field+=ch;
    }
    out.push(field.trim());
    return out;
  }
  let best=null;
  for(const delimiter of delimiters){
    let run=null, preceding=[];
    const numeric=value=>{
      const token=delimiter===','?value:value.replace(',','.');
      return NUMBER.test(token)&&Number.isFinite(Number(token))?Number(token):null;
    };
    const collect=()=>{
      if(run && run.rows.length>=5){
        const score=run.rows.length+(run.header.some(value=>shiftLabel.test(value))?2:0);
        if(!best || score>best.score)best={...run,score,delimiter};
      }
      run=null;
    };
    for(const original of lines){
      const line=original.replace(/^#+\s*/,'');
      const cells=fields(line,delimiter).map(value=>value.replace(/^"|"$/g,''));
      const row=cells.map(numeric);
      const enough=row.filter(value=>value!==null).length>=2;
      if(original.startsWith('#') || !enough){
        if(run && !original.startsWith('#') && row.some(value=>value!==null) && cells.length===run.width){
          run.rows.push(row);continue;
        }
        collect();preceding=cells;continue;
      }
      if(!run || run.width!==cells.length){
        collect();run={width:cells.length,header:preceding.length===cells.length?preceding:[],rows:[]};
      }
      run.rows.push(row);
      preceding=[];
    }
    collect();
  }
  if(!best)throw Error('No numeric table was found. Use CSV, TSV or TXT with at least five rows, a Raman-shift column and an intensity column.');
  if(best.width>80)throw Error('The detected table has more than 80 columns. Export a two-column spectrum.');
  const header=Array.from({length:best.width},(_,i)=>best.header[i]||'Column '+(i+1));
  const shift=header.findIndex(label=>shiftLabel.test(label));
  const intensity=header.findIndex((label,i)=>i!==shift&&intensityLabel.test(label));
  const suggestedX=shift>=0?shift:0;
  const suggestedY=intensity>=0?intensity:suggestedX===0?1:0;
  return {header,rows:best.rows,suggestedX,suggestedY,needsMapping:(best.width>2&&(shift<0||intensity<0))||(shift<0&&/wavelength|pixel|frequency|time/i.test(header[suggestedX]))};
}
function mappedSpectrum(table,xCol,yCol){
  if(xCol===yCol)throw Error('Select different columns for shift and intensity.');
  if(!shiftLabel.test(table.header[xCol])&&/wavelength|pixel|frequency|time/i.test(table.header[xCol]))throw Error('The X column must be Raman shift in cm⁻¹. Export a calibrated shift column from the instrument.');
  const rows=table.rows.filter(row=>row[xCol]!==null&&row[yCol]!==null)
    .map(row=>[row[xCol],row[yCol]]).sort((a,b)=>a[0]-b[0]);
  const x=[],y=[],counts=[];
  for(const [shift,intensity] of rows){
    if(shift===x.at(-1)){
      const index=x.length-1;
      y[index]+=(intensity-y[index])/++counts[index];
    }else{x.push(shift);y.push(intensity);counts.push(1);}
  }
  if(x.length<5)throw Error('The selected columns need at least five unique numeric shifts.');
  if(x.length>50000)throw Error('Maximum 50,000 unique shifts per spectrum.');
  if(!Number.isFinite(x.at(-1)-x[0])||y.some(value=>!Number.isFinite(value)))throw Error('Selected values exceed the numerical range.');
  return {x,y,duplicateCount:rows.length-x.length,skippedCount:table.rows.length-rows.length,columns:[table.header[xCol],table.header[yCol]]};
}
function median(values){
  const sorted=values.slice().sort((a,b)=>a-b),m=sorted.length>>1;
  return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2;
}
function indexAt(x,value){
  let lo=0,hi=x.length;
  while(lo<hi){const m=(lo+hi)>>1;if(x[m]<value)lo=m+1;else hi=m;}
  return lo;
}
function interpolate(x,y,value){
  const i=indexAt(x,value);
  if(i===0||x[i]===value)return y[i];
  if(i===x.length)return y.at(-1);
  const f=(value-x[i-1])/(x[i]-x[i-1]);
  return y[i-1]*(1-f)+y[i]*f;
}
function prepareSegments(s,settings){
  const differences=s.x.slice(1).map((v,i)=>v-s.x[i]),typical=median(differences);
  const starts=[0];
  differences.forEach((d,i)=>{if(d>5*typical)starts.push(i+1);});
  return starts.map((start,j)=>{
    const end=starts[j+1]??s.x.length, nativeX=s.x.slice(start,end),nativeY=s.y.slice(start,end);
    let x=nativeX, input=nativeY, resampled=false, baseline=null, appliedWindow=0;
    const warnings=[];
    if(x.length>=3&&(settings.baseline||settings.sg)){
      const intervals=x.slice(1).map((v,i)=>v-x[i]),step=(x.at(-1)-x[0])/(x.length-1);
      if(intervals.some(d=>Math.abs(d/step-1)>0.01)){
        const n=Math.max(3,Math.min(nativeX.length*2,Math.round((x.at(-1)-x[0])/median(intervals))+1));
        x=Array.from({length:n},(_,i)=>i===n-1?nativeX.at(-1):nativeX[0]+i*(nativeX.at(-1)-nativeX[0])/(n-1));
        input=x.map(value=>interpolate(nativeX,nativeY,value));resampled=true;
      }
    }
    let signal=input.slice();
    if(settings.baseline){
      if(x.length<3)warnings.push('Segment too short for baseline correction.');
      else {
        try{
          const fit=asls(input,settings.lambda,settings.p);
          if(fit.z.some(v=>!Number.isFinite(v)))throw Error('Non-finite baseline.');
          baseline=fit.z;
          signal=input.map((v,i)=>v-baseline[i]);
          if(!fit.converged)warnings.push('AsLS reached its iteration limit.');
        }catch{warnings.push('Baseline fit failed. Detection continued without baseline subtraction for that segment.');}
      }
    }
    if(settings.sg){
      const maxOdd=x.length%2?x.length:x.length-1;
      if(maxOdd<5)warnings.push('Segment too short for smoothing.');
      else{
        appliedWindow=Math.min(maxOdd,settings.sg);
        signal=smooth(signal,appliedWindow);
        if(appliedWindow!==settings.sg)warnings.push('Smoothing window reduced for a short segment.');
      }
    }
    const differences=nativeY.slice(1).map((v,i)=>v-nativeY[i]);
    const center=differences.length?median(differences):0;
    const noise=differences.length?median(differences.map(v=>Math.abs(v-center)))/(0.67448975*Math.SQRT2):null;
    return {x,input,signal,baseline,resampled,appliedWindow,warnings,noise};
  });
}
function detectSegment(segment,settings,noiseScale){
  const {x,signal:y}=segment;
  if(x.length<3)return {peaks:[],noise:null,cutoff:null};
  const noise=segment.noise/noiseScale;
  let min=Infinity,max=-Infinity;
  for(const v of y){min=Math.min(min,v);max=Math.max(max,v);}
  const automatic=settings.mode==='auto';
  const cutoff=Math.max(settings.prom/100*(max-min),automatic?noise*settings.noise:0);
  const width=settings.minWidth;
  const peaks=locatePeaks(x,y,cutoff).filter(peak=>peak.width>=width);
  return {peaks,noise,cutoff};
}
function processSpectrum(s,settings){
  if(s.x.length>1 && s.x[0]>s.x[s.x.length-1]){s={...s,x:Array.from(s.x).reverse(),y:Array.from(s.y).reverse()};}
  const segments=prepareSegments(s,settings);
  let scale=1;
  if(settings.norm!=='none'){
    let max=0;
    for(const seg of segments)for(const v of seg.signal)max=Math.max(max,Math.abs(v));
    if(max){
      scale=max;
      if(settings.norm==='vector'){
        let sum=0;
        for(const seg of segments)for(const v of seg.signal)sum+=(v/max)**2;
        scale*=Math.sqrt(sum);
      }
    }
  }
  if(!Number.isFinite(scale))throw Error('Intensity values exceed the normalization range.');
  let peaks=[];
  for(const seg of segments){
    if(scale!==1)seg.signal=seg.signal.map(v=>v/scale);
    if(seg.signal.some(v=>!Number.isFinite(v)))throw Error('Processed intensities exceed the numerical range.');
    const detected=detectSegment(seg,settings,scale);
    seg.noise=detected.noise;seg.cutoff=detected.cutoff;
    peaks.push(...detected.peaks);
  }
  if(settings.distance>0){
    const accepted=new Map();
    for(const peak of peaks.sort((a,b)=>b.prominence-a.prominence||a.shift-b.shift)){
      const bin=Math.floor((peak.shift-s.x[0])/settings.distance);
      if(![bin-1,bin,bin+1].some(key=>accepted.has(key)&&Math.abs(accepted.get(key).shift-peak.shift)<settings.distance))accepted.set(bin,peak);
    }
    peaks=[...accepted.values()];
  }
  peaks.sort((a,b)=>a.shift-b.shift);
  return {segments,peaks,warnings:[...new Set(segments.flatMap(seg=>seg.warnings))]};
}
const operations={
  parse:parseFile,
  map:mappedSpectrum,
  process:processSpectrum,
  demo:()=>[synthetic(0),synthetic(1)],
  area:(segments,lo,hi)=>{
    const s=segments.find(s=>lo>=s.x[0]&&hi<=s.x.at(-1));
    return s ? integrate(s.x,s.signal,lo,hi) : null;
  }
};
self.onmessage=({data})=>{
  try{self.postMessage({id:data.id,result:operations[data.op](...data.args)});}
  catch(error){self.postMessage({id:data.id,error:error.message});}
};
