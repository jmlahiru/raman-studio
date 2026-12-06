(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const output = el('chemOutput');
  const format = value => Number.isFinite(value) ? Number(value.toPrecision(6)).toString() : value == null ? '--' : String(value);
  const pct = value => Number.isFinite(value) ? (value*100).toFixed(2)+'%' : '--';
  const safe = value => format(value).replace(/⁻¹/g,'^-1').replace(/Δ/g,'Delta').replace(/²/g,'^2')
    .replace(/[–—]/g,'-').replace(/’/g,"'");
  const interval = range => range?.map(format).join(' - ');
  const settingsLabels = {
    baseline:'AsLS baseline correction',lambda:'Smoothness (lambda)',p:'Asymmetry (p)',sg:'Savitzky-Golay window',
    norm:'Normalization',mode:'Peak detection mode',prom:'Prominence (% of range)',noise:'Noise multiplier',
    minWidth:'Minimum peak width (cm^-1)',distance:'Minimum peak spacing (cm^-1)'
  };
  const methods = 'PCA and Ward: doi:10.1021/acs.analchem.5c07799; doi:10.1021/acs.analchem.3c03368. PLS: doi:10.1021/acs.analchem.8b00298. NNLS: S0169743914001233. Independent validation required.';
  const libraries = 'ROD (CC0), doi:10.1107/S1600576719004229; RamanBioLib (ODbL), doi:10.1016/j.chemolab.2025.105476; RaSPI (CC BY 4.0), doi:10.5683/SP3/8UQQQN; Xie nanoplastics (CC BY 4.0), doi:10.6084/m9.figshare.22682512. Polymer chemistry does not determine particle dimensions.';

  const section = (title,blocks) => ({title,blocks:blocks.filter(Boolean)});
  const paragraph = (label,value) => value==null||value===''?null:{label,type:'paragraph',value};
  const table = (heading,columns,rows) => ({heading,type:'table',fields:columns,rows});
  const figure = image => image&&{label:'Plot image',type:'figure',image};
  const entries = (object,labels={}) => Object.entries(object||{}).map(([key,value])=>paragraph(labels[key]||key,value));
  const matchColumns = ['Material','Library','Accession','Cosine similarity','Pearson correlation','Peak F1','Sample coverage','Reference coverage','Interval (cm^-1)'];
  const matchRow = r => [r.name,r.library,r.id,pct(r.cosine),pct(r.pearson),pct(r.peakF1),pct(r.coverage),pct(r.referenceCoverage),interval(r.range)];

  function reportSections(o,image) {
    const sections = [
      section('Report details',[
        paragraph('Generated (UTC)',new Date().toISOString()),
        paragraph('Sample(s)',(o.reportSamples||o.names||[]).join(', ')),
        paragraph('Reference library mode',o.library),
        paragraph('Selected reference',o.referenceLabel),
        paragraph('Reference peak power filter',o.peakPower),
        paragraph('Comparison grid interval (cm^-1)',o.reportGrid),
        paragraph('Peak tolerance (cm^-1)',o.reportTolerance),
        paragraph('Peak matching',o.peakMatchMode)
      ]),
      section('Preprocessing and peak detection settings',entries(o.settings,settingsLabels))
    ];

    if(Array.isArray(o.results)){
      if(!o.comparison){
        sections.push(section('Reference identification',[
          paragraph('References searched',o.referenceCount),
          paragraph('Eligible references',o.eligibleCount??o.results.length),
          paragraph('Score interpretation','Scores describe spectral similarity over the shared region. Identification also depends on coverage and measurement conditions.')
        ]));
      }
      if(o.libraryBreakdown?.length){
        sections.push(section('Search coverage by library',[
          table(null,['Library','Searched','Eligible','Excluded','Processing errors'],
            o.libraryBreakdown.map(g=>[g.library,g.searched,g.eligible,g.excluded,g.errors]))
        ]));
        sections.push(section('Distinct candidates by library',o.libraryBreakdown.filter(g=>g.candidates.length)
          .map(g=>table(g.library,matchColumns,g.candidates.map(matchRow)))));
      }
      if(o.comparison&&o.results.length)sections.push(section('Similarity to processed sample',[
        table(null,matchColumns,o.results.map(matchRow))
      ]));
      if(!o.comparison&&o.results.length)sections.push(section('Overall reference ranking',[
        table(null,['Rank',...matchColumns],o.results.map((r,i)=>[i+1,...matchRow(r)]))
      ]));
      const unique=new Map([...o.results,...(o.libraryBreakdown||[]).flatMap(g=>g.candidates)]
        .map(r=>[JSON.stringify([r.library,r.id]),r]));
      if(unique.size){
        sections.push(section('Reference record details',[
          table(null,['Material','Library','Accession','Source','Laser (nm)','Power on sample (mW)'],
            Array.from(unique.values(),r=>[r.name,r.library,r.id,r.doi,r.laser,r.powerMw]))
        ]));
        sections.push(section('Matched peaks',Array.from(unique.values(),r=>
          table(r.name+' | '+r.library+' | '+r.id,['Sample shift (cm^-1)','Reference shift (cm^-1)','Deviation (cm^-1)'],
            (r.matched||[]).map(m=>[m.sample,m.reference,m.delta])))));
      }
      if(o.peakAudit?.length){
        const count=status=>o.peakAudit.filter(row=>row.status===status).length;
        sections.push(section('Reference peak counts',entries({
          'Found':count('Found'),'Missing':count('Missing'),'Outside sample coverage':count('Outside sample coverage'),
          'Excluded by power filter':count('Excluded by power filter')
        })));
        sections.push(section('Reference peak inventory',[table(null,['Reference (cm^-1)','Sample (cm^-1)','Difference (cm^-1)','Status','Band role','Source'],
          o.peakAudit.map(r=>[r.shift,r.sample,r.delta,r.status,r.role,r.source]))]));
      }
      sections.push(section('Reference provenance',[paragraph('Database citations',libraries)]));
    }else if(o.explained){
      const pcs=o.explained.map((_,i)=>'PC'+(i+1));
      sections.push(
        section('Principal component analysis',[table(null,['Component','Explained variance'],o.explained.map((v,i)=>[pcs[i],pct(v)]))]),
        section('Sample scores',[table(null,['Sample',...pcs],o.scores.map((v,i)=>[o.names[i],...v]))]),
        section('Loadings',[o.loadings&&paragraph('Numerical loadings','Detailed numerical loadings and the Raman grid are available in the JSON export.')])
      );
    }else if(o.merges){
      const name=i=>i<o.names.length?o.names[i]:'Cluster '+i;
      sections.push(section('Hierarchical clustering',[
        table(null,['Cluster','Left','Right','Height','Samples'],o.merges.map((m,i)=>[o.names.length+i,name(m.left),name(m.right),m.height,m.size]))
      ]));
    }else if(o.targets){
      sections.push(
        section('PLS regression metrics',entries({RMSEC:o.RMSEC,RMSECV:o.RMSECV,'Cross-validation R^2':o.R2cv})),
        section('PLS predictions',[table(null,['Sample','Measured','Fitted','Cross-validated'],o.targets.map((v,i)=>[o.names[i],v,o.fit[i],o.cv[i]]))])
      );
    }else if(o.components){
      sections.push(
        section('Mixture fit',entries({'Converged':o.converged?'Yes':'No','Relative residual':pct(o.relativeResidual),
          'Coefficient interpretation':'Coefficients represent signal contributions.'})),
        section('Mixture components',[table(null,['Component','Accession','Signal coefficient'],o.components.map(r=>[r.name,r.id,r.coefficient]))])
      );
    }else if('pExact' in o){
      sections.push(section('Statistical comparison',entries({
        'Raman shift (cm^-1)':o.shift,'Group A samples':o.nA,'Group B samples':o.nB,'Group A mean':o.meanA,
        'Group B mean':o.meanB,'Mean difference':o.difference,'Exact permutation p-value':o.pExact,'Permutations':o.permutations
      })));
    }else if(o.spectrum){
      sections.push(
        section('Source data',entries({
          'Source columns':o.columns?.join(' / '),'Raw points':o.rawPoints,'Duplicate shifts averaged':o.duplicateCount,
          'Rows skipped':o.skippedCount,'Sample type':o.synthetic?'Synthetic example':'Imported spectrum'
        })),
        section('Processed segments',[table(null,['Segment','Domain (cm^-1)','Points','Resampled','Smoothing window','Noise','Prominence cutoff','Baseline applied'],
          o.segments.map((g,i)=>[i+1,interval([g.x[0],g.x.at(-1)]),g.x.length,g.resampled?'Yes':'No',g.appliedWindow,g.noise,g.cutoff,g.baseline?'Yes':'No']))]),
        section('Detected peaks',[table(null,['Peak','Shift (cm^-1)','Intensity','Prominence','Half-prominence width (cm^-1)'],
          o.peaks.map((p,i)=>[i+1,p.shift,p.intensity,p.prominence,p.width]))]),
        section('Band area',o.area?entries({
          'Start (cm^-1)':o.area.interval[0],'End (cm^-1)':o.area.interval[1],
          'Signed area':o.area.value??'Unavailable','Area units':o.settings.norm==='none'?'Intensity units x cm^-1':'Normalized intensity units x cm^-1'
        }):[])
      );
    }
    sections.push(section(o.spectrum?'Spectrum viewer':o.comparison?'Spectrum comparison':'Analysis plot',[
      figure(image),image&&paragraph('Plot description',image.caption)
    ]));
    sections.push(section('Methods and limitations',[
      paragraph('Analysis notes',o.warning),
      !o.spectrum&&!o.comparison&&paragraph('Methods and citations',methods),
      o.comparison&&paragraph('Comparison method','Scores use the current processed sample and the stored processed reference on the shared grid. Plot traces are independently scaled to their maximum absolute intensities.')
    ]));
    return sections.filter(s=>s.blocks.length);
  }

  function writeReport(sections) {
    const doc = new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    const margin = 14, bottom = height-18;
    let y=19;
    function reserve(size){
      if(y+size<=bottom)return;
      doc.addPage();
      y=18;
    }
    function text(value,{size=9,bold=false,color=[35,48,52],after=2}={}){
      const lineHeight=size*0.48;
      doc.setFont('helvetica',bold?'bold':'normal');
      doc.setFontSize(size);
      doc.setTextColor(...color);
      for(const line of doc.splitTextToSize(safe(value),width-2*margin)){
        reserve(lineHeight);
        doc.text(line,margin,y);
        y+=lineHeight;
      }
      y+=after;
    }
    const figureWidth = image => Math.min(230,100*image.width/image.height);
    text('Lahiru Raman Workbench | Scientific analysis report',{size:17,bold:true,color:[14,63,66],after:5});
    for(const {title,blocks} of sections){
      const first=blocks[0];
      reserve(first.type==='figure'?figureWidth(first.image)*first.image.height/first.image.width+12:26);
      text(title,{size:13,bold:true,color:[14,63,66]});
      for(const block of blocks){
        if(block.type==='paragraph')text(block.label+': '+block.value);
        if(block.type==='table'){
          reserve(block.heading?24:15);
          if(block.heading)text(block.heading,{bold:true});
          if(!block.rows.length){
            text('No entries.');
            continue;
          }
          doc.autoTable({
            startY:y,head:[block.fields.map(safe)],body:block.rows.map(row=>row.map(safe)),
            theme:'striped',styles:{fontSize:8,cellPadding:2,overflow:'linebreak'},
            headStyles:{fillColor:[0,100,94]},margin:{left:margin,right:margin,top:17,bottom:18}
          });
          y=doc.lastAutoTable.finalY+7;
        }
        if(block.type==='figure'){
          const {url,width:sourceWidth,height:sourceHeight}=block.image;
          const imageWidth=figureWidth(block.image);
          const imageHeight=imageWidth*sourceHeight/sourceWidth;
          reserve(imageHeight);
          doc.addImage(url,'PNG',margin,y,imageWidth,imageHeight);
          y+=imageHeight+7;
        }
      }
      y+=3;
    }
    const pages=doc.getNumberOfPages();
    for(let i=1;i<=pages;i++){
      doc.setPage(i);
      doc.setFont('helvetica','normal');
      doc.setFontSize(8);
      doc.setTextColor(80);
      doc.text('lahirukavinda.com/raman/ | Page '+i+' / '+pages,margin,height-9);
    }
    doc.save('raman-analysis-'+new Date().toISOString().slice(0,10)+'.pdf');
  }

  function element(parent,tag,text){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    parent.append(node);
    return node;
  }
  function checkbox(parent,label){
    const wrapper=element(parent,'label');
    const input=element(wrapper,'input');
    input.type='checkbox';
    input.checked=true;
    wrapper.append(' '+label);
    return input;
  }
  function sync(input,fields){
    const count=fields.filter(field=>field.checked).length;
    input.checked=count===fields.length;
    input.indeterminate=count>0&&count<fields.length;
  }

  const dialog=element(document.body,'dialog');
  dialog.className='raman-dialog';
  dialog.setAttribute('aria-labelledby','ramanReportTitle');
  const header=element(dialog,'header');
  element(header,'h2','Customize PDF report').id='ramanReportTitle';
  const cancel=element(header,'button','Cancel');
  cancel.onclick=()=>dialog.close();
  const form=element(dialog,'form');
  const summary=element(form,'p');
  const advanced=element(form,'details');
  advanced.id='reportAdvanced';
  element(advanced,'summary','Advanced export');
  const all=checkbox(advanced,'Select all sections and fields');
  const selections=element(advanced,'div');
  const feedback=element(form,'p');
  feedback.setAttribute('role','status');
  const submit=element(form,'button','Download PDF');
  submit.className='primary';
  submit.type='submit';

  const basicFields={
    'Report details':['Sample(s)','Selected reference','Reference peak power filter'],
    'Detected peaks':['Shift (cm^-1)','Intensity','Prominence'],
    'Overall reference ranking':['Rank','Material','Library','Accession','Cosine similarity','Peak F1','Sample coverage','Reference coverage'],
    'Similarity to processed sample':matchColumns,'Reference peak counts':true,
    'Band area':true,'Spectrum viewer':true,'Spectrum comparison':true,'Analysis plot':true,
    'Principal component analysis':true,'Sample scores':true,'Hierarchical clustering':true,
    'PLS regression metrics':true,'PLS predictions':true,'Mixture fit':true,'Mixture components':true,
    'Statistical comparison':true,'Reference identification':true,'Methods and limitations':['Analysis notes']
  };
  function basicIncludes(title,field){
    const fields=basicFields[title];
    return fields===true||Boolean(fields?.includes(field));
  }

  function open(report,image=null){
    const sections=reportSections(report,image);
    feedback.textContent='';
    advanced.open=false;
    selections.replaceChildren();
    const groups=sections.map(section=>{
      const group=element(selections,'fieldset');
      group.className='raman-options';
      const heading=checkbox(element(group,'legend'),section.title);
      const byLabel=new Map();
      const blocks=section.blocks.map(block=>{
        const inputs=(block.type==='table'?block.fields:[block.label]).map(label=>{
          if(!byLabel.has(label)){
            const input=checkbox(group,label);
            input.checked=basicIncludes(section.title,label);
            byLabel.set(label,input);
          }
          return byLabel.get(label);
        });
        return {block,inputs};
      });
      const inputs=[...byLabel.values()];
      heading.onchange=()=>{inputs.forEach(input=>{input.checked=heading.checked;});update();};
      inputs.forEach(input=>{input.onchange=update;});
      return {section,heading,blocks,inputs};
    });
    const inputs=groups.flatMap(group=>group.inputs);
    function update(){
      groups.forEach(group=>sync(group.heading,group.inputs));
      sync(all,inputs);
      submit.disabled=advanced.open&&!inputs.some(input=>input.checked);
      submit.textContent=advanced.open?'Download custom PDF':'Download basic PDF';
    }
    all.onchange=()=>{inputs.forEach(input=>{input.checked=all.checked;});update();};
    advanced.ontoggle=update;
    summary.textContent='Basic report includes '+groups.filter(group=>group.blocks.some(({block})=>
      (block.fields||[block.label]).some(field=>basicIncludes(group.section.title,field))))
      .map(group=>group.section.title.toLowerCase()).join(', ')+'.';
    form.onsubmit=event=>{
      event.preventDefault();
      const chosen=groups.map(({section,blocks})=>({
        title:section.title,
        blocks:blocks.flatMap(({block,inputs})=>{
          const keep=(field,i)=>advanced.open?inputs[i].checked:basicIncludes(section.title,field);
          if(!(block.fields||[block.label]).some(keep))return [];
          if(block.type!=='table')return [block];
          return [{...block,fields:block.fields.filter(keep),rows:block.rows.map(row=>row.filter((_,i)=>keep(block.fields[i],i)))}];
        })
      })).filter(group=>group.blocks.length);
      if(!chosen.length)return;
      try{
        writeReport(chosen);
        dialog.close();
        window.ramanHistory?.record('Exported '+(advanced.open?'custom':'basic')+' PDF',{repeat:true});
      }catch(error){feedback.textContent='PDF export failed: '+error.message;}
    };
    update();
    if(!dialog.open)dialog.showModal();
  }
  window.ramanReport={open};

  function capture(canvas,caption){
    return canvas&&!canvas.hidden?{url:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height,caption}:null;
  }
  function reportButton(parent){
    const button=element(parent,'button','Export PDF report');
    button.type='button';
    button.className='primary';
    return button;
  }
  const quick=el('quickResults');
  const wizardButton=reportButton(el('wizardResults'));
  wizardButton.hidden=true;
  const observer=new MutationObserver(()=>{
    let report;
    try{report=JSON.parse(output.textContent);}
    catch{wizardButton.hidden=true;return;}
    wizardButton.hidden=false;
    const image=report.explained?capture(el('chemPlot'),'Principal component scores, PC1 versus PC2.'):null;
    wizardButton.onclick=()=>open(report,image);
    if(Array.isArray(report.results))reportButton(quick).onclick=()=>open(report);
  });
  observer.observe(output,{childList:true,subtree:true,characterData:true});

  el('spectrumPdf').onclick=async()=>{
    const spectrum=item();
    if(spectrum?.state!=='done')return;
    const {result,settings,area:range}=spectrum;
    const image=capture(el('plot'),'Spectrum viewer at export. The plot reflects the visible traces and current zoom.');
    let area;
    if(range?.every(Number.isFinite)){
      const value=await request('area',result.segments.map(({x,signal})=>({x,signal})),...range).catch(()=>null);
      area={interval:range,value};
    }
    open({
      spectrum:true,reportSamples:[spectrum.name],columns:spectrum.columns,synthetic:spectrum.synthetic,
      rawPoints:spectrum.x.length,duplicateCount:spectrum.duplicateCount,skippedCount:spectrum.skippedCount,
      settings,segments:result.segments,peaks:result.peaks,area,warning:result.warnings.join(' ')
    },image);
  };
})();

