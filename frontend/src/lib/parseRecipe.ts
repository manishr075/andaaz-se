import type { Cue, Ingredient, MediaType, Recipe, Stage } from '../types';
import vocabulary from './vocabulary.json';

export interface Draft {
  title:string;
  cookName:string;
  language:string;
  mediaType:MediaType;
  servings:number;
  durationSec:number;
  videoUrl:string;
  audioUrl:string;
  transcriptText:string;
  frameUrls:string[];
  waveformPeaks:number[];
}

const letter = String.raw`[\p{L}\p{M}\p{N}_]`;
const boundaries = (source:string) => new RegExp(`(?<!${letter})(?:${source})(?!${letter})`, 'giu');
const foods = Object.entries(vocabulary.ingredients);
const mentions = boundaries(foods.map(([,pattern])=>'('+pattern+')').join('|'));
const units = Object.entries(vocabulary.units);
const amount = new RegExp(
  String.raw`(?<![\d.,/–-])(\d+\s*[½¼¾]|(?:\d+\s+)?\d+\/\d+|\d+(?:\.\d+)?|[½¼¾])\s*(${units.map(([,pattern])=>pattern).join('|')})(?!${letter})`, 'giu'
);
function prep(gap:string) {
  const parts=gap.trim().toLowerCase().split(/\s+/);
  if(parts[0]==='of')parts.shift();
  return /^(?:(?:finely )?(?:grated|chopped|diced|sliced|crushed))?$/.test(parts.join(' '));
}
const digits = (s:string) => s.replace(/[०-९]/g, d=>String(d.charCodeAt(0)-0x966));

function numberOf(s:string) {
  const glyph=s.slice(-1);
  if ('½¼¾'.includes(glyph)) {
    const fraction=glyph==='½' ? 0.5 : glyph==='¼' ? 0.25 : 0.75;
    return Number(s.slice(0,-1))+fraction;
  }
  return s.split(/\s+/).reduce((sum,part)=>{
    const [a,b=1]=part.split('/').map(Number);
    return sum+a/b;
  },0);
}

export function ingredientsFor(lines:string[]):Ingredient[] {
  const values=new Map<string,Map<string,number>>();
  for(const line of lines.map(digits)){
    const nouns=Array.from(line.matchAll(mentions));
    const measures=Array.from(line.matchAll(amount));
    nouns.forEach((noun,i)=>{
      const name=foods[noun.slice(1).findIndex(Boolean)][0];
      const matches=values.get(name) ?? new Map<string,number>();
      values.set(name,matches);
      const start=noun.index!,end=start+noun[0].length;
      for(const m of measures){
        const left=m.index!,right=left+m[0].length;
        const next=nouns[i+1]?.index;
        const before=right<=start && prep(line.slice(right,start));
        const after=end<=left && /^[\s:=-]*$/.test(line.slice(end,left))
          && !(next!==undefined && right<=next && prep(line.slice(right,next)));
        if(!(before||after) || /\d\s*(?:-|–|—|to|or|\/|\.)\s*$/i.test(line.slice(0,left)))continue;
        const n=numberOf(m[1]);
        const unit=units.find(([,pattern])=>new RegExp('^(?:'+pattern+')$','iu').test(m[2]))?.[0];
        if(unit && n>0 && n<=1e7 && m[1].length<=25)matches.set(unit+' '+n,n);
      }
    });
  }
  return Array.from(values,([name,measures])=>{
    if(measures.size!==1)return {name,baseGramsOrMl:null,unit:''};
    const [[key,value]]=measures;
    return {name,baseGramsOrMl:value,unit:key.split(' ')[0]};
  });
}

// Fill missing times only between neighbouring anchors. Preserve explicit subtitle times.
export function stagesFor(d:Draft):Stage[] {
  const steps:Stage[]=[];
  for(const line of d.transcriptText.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
    const stamp=line.match(/^[\[(]?(\d{1,2}):(\d\d)(?::(\d\d))?([.,]\d{1,3})?[\])]?\s*[-–:]?\s*/);
    const text=line.slice(stamp?.[0].length??0);
    let start=0;
    if(stamp){
      const [,a,b,c,f]=stamp;
      start=(+a*60 + +b)*(c?60:1) + Number(c||0) + Number(f?.replace(',','.')||0);
      if(!text || +b>=60 || Number(c)>=60 || (d.mediaType!=='text' && start>=d.durationSec))
        throw Error('Check each timestamp against the recording and include its words.');
      const last=steps.at(-1);
      if(last && !last.estimatedTime && last.startSec===start){
        last.transcriptExcerpt+=' '+text;
        continue;
      }
    }
    steps.push({id:'step-'+steps.length,index:steps.length+1,startSec:start,endSec:0,
      estimatedTime:!stamp,transcriptExcerpt:text,completed:false,frameUrl:'',frameTime:null});
  }
  if(!steps.length||steps.length>300)throw Error('Use between 1 and 300 steps.');
  let i=0;
  while(i<steps.length){
    let j=i+1;
    while(j<steps.length && steps[j].estimatedTime)j++;
    const start=steps[i].startSec;
    const end=steps[j]?.startSec ?? (d.mediaType==='text'?Math.max(d.durationSec,start+j-i):d.durationSec);
    if(end<=start)throw Error('Put your timestamps in increasing order.');
    for(let k=i;k<j;k++){
      const step=steps[k];
      step.startSec=start+(end-start)*(k-i)/(j-i);
      step.endSec=start+(end-start)*(k-i+1)/(j-i);
      const count=d.frameUrls.length;
      if(count && d.mediaType==='video'){
        const n=Math.min(count-1,Math.floor(step.startSec*count/d.durationSec));
        step.frameTime=(n+.5)*d.durationSec/count;
        step.frameUrl=d.frameUrls[n];
      }else if(k===0)step.frameUrl=d.frameUrls[0]||'';
    }
    i=j;
  }
  return steps;
}

const rules=Object.entries(vocabulary.cues);
const phrases=boundaries(rules.map(([,pair])=>'('+pair[0]+')').join('|'));

export function analyze(d:Draft):Recipe {
  const stages=stagesFor(d);
  const cues:Cue[]=[];
  for(const step of stages){
    for(const m of step.transcriptExcerpt.matchAll(phrases)){
      const [issueType,[,beginnerTranslation]]=rules[m.slice(1).findIndex(Boolean)];
      if(cues.length>=400)throw Error('Too many cues. Split the recipe into smaller parts.');
      cues.push({id:'cue-'+cues.length,stageId:step.id,timestampSec:step.startSec,
        vaguePhrase:m[0],issueType,beginnerTranslation,status:'needs-check',estimatedMeasure:'',humanNote:''});
    }
  }
  return {id:crypto.randomUUID(),revision:1,createdAt:new Date().toISOString(),
    title:d.title,cookName:d.cookName,language:d.language,mediaType:d.mediaType,
    videoUrl:d.videoUrl,audioUrl:d.audioUrl,waveformPeaks:d.waveformPeaks,videoDurationSec:d.durationSec,
    baseServings:d.servings,stages,cues,ingredients:ingredientsFor(stages.map(s=>s.transcriptExcerpt)),
    trace:[],reviewQuestion:''};
}
