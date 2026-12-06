(() => {
  'use strict';

  function covered(segments, shift) {
    return segments.some(({x})=>shift>=x[0]&&shift<=x.at(-1));
  }

  function pairs(sample,reference,tolerance) {
    // For ordered centers and a common tolerance, this gives a maximum-size one-to-one matching.
    const observations=[...sample].sort((a,b)=>a.shift-b.shift);
    const expected=[...reference].sort((a,b)=>a.shift-b.shift);
    const matches=[];
    let i=0,j=0;
    while(i<observations.length&&j<expected.length){
      const delta=observations[i].shift-expected[j].shift;
      if(delta < -tolerance){i++;continue;}
      if(delta > tolerance){j++;continue;}
      matches.push({sample:observations[i].shift,reference:expected[j].shift,delta});
      i++;
      j++;
    }
    return matches;
  }

  const calciteSource='https://pmc.ncbi.nlm.nih.gov/articles/PMC8216293/';
  const curated=new Map([
    ['calcite',[[154,4],[281,4],[711,4],[1085,4],[1436,6]].map(([shift,width])=>({shift,width,url:calciteSource}))],
    ['quartz',[{shift:464,width:3,url:'https://doi.org/10.1016/S1631-0713(02)01700-5'}]]
  ]);

  function assignments(reference){
    const published=reference.library==='ROD'?curated.get(reference.name.trim().toLowerCase()):null;
    const byCenter=new Map();
    for(const band of published||[]){
      const closest=reference.result.peaks.reduce((best,peak)=>{
        const d=Math.abs(peak.shift-band.shift);
        return d<=band.width&&(!best||d<best.d)?{peak,d}:best;
      },null);
      if(closest)byCenter.set(closest.peak.shift,band);
    }
    return byCenter;
  }

  function audit(sample,reference,{tolerance,exact},included=true) {
    const available=reference.result.peaks.filter(p=>covered(sample.segments,p.shift));
    const samplePeaks=sample.peaks.filter(p=>covered(reference.result.segments,p.shift));
    const matches=included?pairs(samplePeaks,available,exact?0:tolerance):[];
    const byRef=new Map(matches.map(pair=>[pair.reference,pair]));
    const assignmentsByCenter=assignments(reference);
    return [...reference.result.peaks].sort((a,b)=>a.shift-b.shift).map(({shift})=>{
      const match=byRef.get(shift);
      const evidence=assignmentsByCenter.get(shift);
      return {
        shift,sample:match?.sample??null,delta:match?.delta??null,
        status:!included?'Excluded by power filter':!covered(sample.segments,shift)?'Outside sample coverage':match?'Found':'Missing',
        role:evidence?'Characteristic (published)':'Unclassified',
        source:evidence?.url??null
      };
    });
  }

  window.ramanPeaks={covered,pairs,audit};
})();

