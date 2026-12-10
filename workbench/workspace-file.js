(() => {
  'use strict';
  
  const kinds=['ROD','RamanBioLib','RaSPI','Xie nanoplastics','Custom ROD'];
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const text=x=>typeof x==='string';
  const number=Number.isFinite;
  const vector=x=>Array.isArray(x)&&x.every(number);
  const interval=x=>x===null||x===undefined||(vector(x)&&x.length===2);
  const axis=x=>vector(x)&&x.length>0&&x.every((value,i)=>!i||value>x[i-1]);
  const list=(items,test)=>Array.isArray(items)&&items.every(test);
  const optional=(x,test)=>x==null||test(x);
  const hasXY=(x,y)=>axis(x)&&vector(y)&&x.length===y.length;
  const segment=s=>object(s)&&hasXY(s.x,s.signal)
    &&optional(s.input,y=>vector(y)&&y.length===s.x.length)&&optional(s.baseline,y=>vector(y)&&y.length===s.x.length);
  const result=r=>object(r)&&list(r.segments,segment)&&r.segments.length>0&&list(r.peaks,p=>object(p)&&number(p.shift))
    &&optional(r.warnings,w=>list(w,text));
  const settings=x=>object(x)&&typeof x.baseline==='boolean'&&['none','max','vector'].includes(x.norm)
    &&['auto','manual'].includes(x.mode)&&['lambda','p','sg','prom','noise','minWidth','distance'].every(k=>number(x[k]));
  const raw=s=>object(s)&&text(s.name)&&hasXY(s.x,s.y);
  const sample=s=>raw(s)&&optional(s.result,result)&&optional(s.settings,settings)&&interval(s.area)
    &&['done','waiting','error'].includes(s.state)&&(s.state!=='done'||Boolean(s.result&&s.settings));
  const reference=r=>object(r)&&text(r.name)&&text(r.id)
    &&optional(r.library,k=>kinds.includes(k)||(window.ramanDesktopLibraries&&text(k)&&k.startsWith('Local: ')))
    &&optional(r.powerMw,number)
    &&(r.localLibrary!==undefined?
      Boolean(window.ramanDesktopLibraries&&text(r.localLibrary)):
      r.batch===undefined?(result(r.result)||raw(r)):/^\.\/(?:rod|biolib|raspi|nanoplastics)\/library-\d{1,3}\.json$/.test(r.batch));
  const score=r=>object(r)&&text(r.name)&&text(r.id)&&vector(r.range)&&r.range.length===2
    &&list(r.matched,m=>object(m)&&number(m.sample)&&number(m.reference)&&number(m.delta));
  const names=x=>list(x,text);

  function report(o){
    if(!object(o))return false;
    if(Array.isArray(o.results))return list(o.results,score)&&list(o.libraryBreakdown,g=>object(g)&&text(g.library)&&list(g.candidates,score));
    if(!names(o.names)&&!('pExact'in o))return false;
    if(o.explained)return vector(o.explained)&&list(o.scores,s=>vector(s)&&s.length>0)&&o.scores.length===o.names.length;
    if(o.merges)return list(o.merges,m=>object(m)&&number(m.left)&&number(m.right));
    if(o.targets)return vector(o.targets)&&vector(o.fit)&&vector(o.cv);
    if(o.components)return list(o.components,c=>object(c)&&text(c.name));
    return 'pExact'in o&&optional(o.pExact,number);
  }

  function restoreChem(chem){
    if(chem==null)return null;
    if(!object(chem)||!list(chem.refs??[],raw)||!optional(chem.last,report))throw Error('The saved analysis is invalid.');
    const ranked=chem.ranking;
    if(ranked){
      if(!object(ranked)||!sample(ranked.sample)||!list(ranked.sources,r=>Array.isArray(r)&&r.length===2&&text(r[0])&&reference(r[1]))){
        throw Error('The saved reference ranking is invalid.');
      }
      if(chem.last?.results?.some(r=>!ranked.sources.some(([key])=>key===window.ramanReferences.key(r)))){
        throw Error('A reference in the saved ranking is missing.');
      }
      ranked.sources=new Map(ranked.sources);
    }else if(chem.last?.results)throw Error('The saved reference ranking is missing.');
    return chem;
  }

  function validate(state){
    if(!object(state)||!object(state.fields)||!list(state.spectra,sample)||state.spectra.length>40
      ||!Number.isInteger(state.active)||state.active<0||state.active>=Math.max(1,state.spectra.length)
      ||!['zoom','pan','area'].includes(state.mode)||!interval(state.view)||!optional(state.cursor,number)
      ||!optional(state.selectedPeak,Number.isInteger)){
      throw Error('The saved workspace has invalid spectrum or view data.');
    }
    for(const [id,value] of Object.entries(state.fields)){
      const field=document.getElementById(id);
      if(!field||typeof value!==(field.type==='checkbox'?'boolean':'string'))throw Error('A saved setting is invalid.');
    }
    const referenceState=state.reference;
    if(referenceState&&(!object(referenceState)||!optional(referenceState.sample,sample)||!list(referenceState.selected,reference)
      ||!optional(referenceState.comparison,c=>object(c)&&number(c.step)&&c.step>=0.1&&c.step<=50&&number(c.tolerance)&&c.tolerance>0&&c.tolerance<=50)
      ||Boolean(referenceState.comparison&&!referenceState.sample))){
      throw Error('The saved comparison is invalid.');
    }
    if(state.search&&(!object(state.search)||!list(state.search.hits,reference)||!text(state.search.term))){
      throw Error('The saved reference search is invalid.');
    }
    const peaks=state.peaks;
    if(peaks&&(!object(peaks)||!list(peaks.roles,r=>Array.isArray(r)&&text(r[0])&&['Characteristic','Optional'].includes(r[1]))
      ||!optional(peaks.plot,p=>object(p)&&number(p.span)&&p.span>=0.1&&p.span<=1000&&list(p.picked??[],number)
        &&list(p.sources,s=>object(s)&&number(s.shift)&&text(s.name)&&list(s.segments,segment))))){
      throw Error('The saved peak comparison is invalid.');
    }
    state.chem=restoreChem(state.chem);
    return state;
  }

  function serialize(state){
    return JSON.stringify({format:'raman-studio-workspace',version:1,workspace:state},
      (_key,value)=>value instanceof Map?[...value]:value);
  }

  async function parse(file){
    
    let data;
    try{data=JSON.parse(await file.text());}
    catch{throw Error('Choose a valid Raman Studio workspace JSON file.');}
    if(data?.format!=='raman-studio-workspace'||data.version!==1)throw Error('This file is not a supported Raman Studio workspace.');
    return validate(data.workspace);
  }

  window.ramanWorkspaceFile={serialize,parse};
})();

