import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, Clock3, FileText, Pencil, Plus, RotateCcw, Trash2, Volume2, X } from 'lucide-react';
import type { Cue, Ingredient, Navigate, Recipe, Stage, Status, Update } from '../types';
import { browserOnly, api, describe, formatTime, quantity, request } from '../lib/api';
import { MediaStage } from './MediaStage';
import { formats } from './HomeView';

interface Props {
  recipe: Recipe;
  servings: number;
  onServings: (n:number) => void;
  step: number;
  onStep: (n:number) => void;
  status: Status;
  update: Update;
  busy: boolean;
  go: Navigate;
  onDelete: () => void;
}
type Editor = Pick<Props, 'recipe'|'update'|'busy'>;

function Review({cue,recipe,update,busy}:Editor & {cue:Cue}) {
  const [editing,setEditing] = useState(false);
  const [linked,setLinked] = useState('');
  const [error,setError] = useState('');
  const verified = cue.status==='family-verified';
  async function save(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const data = new FormData(e.currentTarget);
    const measure = String(data.get('measure')).trim();
    if (!measure) return setError('Add the actual measure or the sign to look for.');
    try {
      await update('cues/'+cue.id+'/verify',{
        estimatedMeasure:measure, humanNote:data.get('note'),
        ...(linked !== '' ? { ingredientIndex:Number(linked), amount:Number(data.get('amount')), unit:data.get('unit') } : {}),
      });
      setEditing(false); setLinked('');
    } catch (e) { setError(describe(e)); }
  }
  return <div className={'review stack compact '+(verified?'verified':'')}>
    <div className="row wrap"><span className="meta">{verified?'Confirmed':'To check'} · “{cue.vaguePhrase}”</span>
      {!editing && <button className="bare" onClick={() => setEditing(true)}><Pencil/>{verified?'Edit':'Add answer'}</button>}
    </div>
    {editing ? <form className="stack compact" onSubmit={save}>
      <label>Measure or sign to look for<input name="measure" required autoFocus maxLength={120} defaultValue={cue.estimatedMeasure}/></label>
      <label>Cook’s note (optional)<input name="note" maxLength={400} defaultValue={cue.humanNote}/></label>
      {cue.issueType==='unmeasured-quantity' && recipe.ingredients.length>0 && <>
        <label>Update a base quantity for {recipe.baseServings} servings
          <select value={linked} onChange={e => setLinked(e.target.value)}>
            <option value="">Keep ingredients unchanged</option>
            {recipe.ingredients.map((i,n) => <option key={n} value={n}>{i.name}</option>)}
          </select>
        </label>
        {linked!=='' && <div className="fields" key={linked}>
          <label>Amount<input type="number" name="amount" max="10000000" step="any" min="0.000001" required defaultValue={recipe.ingredients[+linked].baseGramsOrMl ?? ''}/></label>
          <label>Unit<input name="unit" required maxLength={24} defaultValue={recipe.ingredients[+linked].unit}/></label>
        </div>}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="row start wrap">
        <button className="primary" disabled={busy}><Check/>Save & confirm</button>
        <button type="button" onClick={() => {setEditing(false);setLinked('');setError('');}}>Cancel</button>
      </div>
    </form> : <><p>{verified?cue.estimatedMeasure:cue.beginnerTranslation}</p>{cue.humanNote && <small>{cue.humanNote}</small>}</>}
  </div>;
}

function Ingredients({recipe,update,busy,servings,onServings}:Editor & Pick<Props,'servings'|'onServings'>) {
  const [draft,setDraft] = useState<Ingredient[]>();
  const [error,setError] = useState('');
  const base=recipe.baseServings;
  const [scaled, setScaled] = useState<Ingredient[]>();
  const [scaleError, setScaleError] = useState('');
  useEffect(() => {
    let active = true;
    setScaled(undefined);
    setScaleError('');
    if (servings !== base) {
      api<{ingredients:(Ingredient & {scaledAmount:number|null})[]}>('sessions/'+recipe.id+'/scale',{servings})
        .then(result => {
          if (active) setScaled(result.ingredients.map(item => ({...item,baseGramsOrMl:item.scaledAmount})));
        })
        .catch(() => { if (active) setScaleError('Showing a local estimate. Check the original quantities.'); });
    }
    return () => {active=false;};
  }, [recipe.id,recipe.revision,servings,base]);
  function edit(i:number, patch:Partial<Ingredient>) {
    setDraft(items => items?.map((item,n) => i===n ? {...item,...patch} : item));
  }
  async function save(e:React.FormEvent) {
    e.preventDefault(); setError('');
    try { await update('ingredients',{ingredients:draft}); setDraft(undefined); }
    catch(e) { setError(describe(e)); }
  }
  const add=() => setDraft(items => [...(items||[]),{name:'',baseGramsOrMl:null,unit:''}]);
  return <section className="narrow panel stack">
    <div className="row wrap"><h2>Ingredients</h2>
      {!draft && <button onClick={() => setDraft(recipe.ingredients.length?recipe.ingredients:[{name:'',baseGramsOrMl:null,unit:''}])}>
        <Pencil/>Edit ingredients</button>}</div>
    {draft ? <form onSubmit={save} className="stack">
      <p>Enter the original quantities for {base} servings. Leave uncertain amounts blank.</p>
      {draft.map((item,i) => <div className="ingredientEditor" key={i}>
        <label>Ingredient<input required maxLength={80} value={item.name} onChange={e => edit(i,{name:e.target.value})}/></label>
        <label>Amount<input type="number" min="0.000001" step="any" max={10000000} value={item.baseGramsOrMl??''}
          onChange={e => edit(i,{baseGramsOrMl:e.target.value?Number(e.target.value):null})}/></label>
        <label>Unit<input maxLength={24} value={item.unit} onChange={e => edit(i,{unit:e.target.value})}/></label>
        <button type="button" className="bare" aria-label={'Remove ingredient '+(i+1)} onClick={() => setDraft(draft.filter((_,n) => n!==i))}><X/></button>
      </div>)}
      <button type="button" onClick={add} disabled={draft.length>=100}><Plus/>Add ingredient</button>
      {error && <p role="alert">{error}</p>}
      <div className="row start wrap"><button className="primary" disabled={busy}>Save ingredients</button>
        <button type="button" onClick={() => {setDraft(undefined);setError('');}}>Cancel</button></div>
    </form> : <>
      <div className="row wrap"><label htmlFor="portion">Servings</label>
        <select value={servings} id="portion" onChange={e => onServings(Number(e.target.value))}>
          {Array.from({length:40},(_,i)=><option key={i} value={i+1}>{i+1}{i+1===base?' (original)':''}</option>)}</select></div>
      <p>Check the ingredient list against the original steps. Only measured amounts scale.</p>
      {!recipe.ingredients.length && <p>No recognised ingredients yet. Add your own using Edit ingredients.</p>}
      {servings!==base && <small aria-live="polite">{scaleError || (scaled ? (browserOnly?'Scaled on this device · ':'Scaled with AWS Strands · ')+base+' to '+servings+' servings' : 'Scaling…')}</small>}
      <ul>{(scaled ?? recipe.ingredients).map((i,n) => <li className="line row" key={n}>{i.name}<strong>{quantity(i,scaled ? 1 : servings/base)}</strong></li>)}</ul>
    </>}
  </section>;
}

function KitchenTimer() {
  const [seconds,setSeconds]=useState(0);
  const [running,setRunning]=useState(false);
  const [minutes,setMinutes]=useState('');
  useEffect(() => {
    if (!running) return;
    const deadline=Date.now()+seconds*1000;
    const interval=window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline-Date.now())/1000));
      setSeconds(left); if (!left) setRunning(false);
    },250);
    return () => clearInterval(interval);
  },[running]);
  return <div className="row start wrap timer">
    <Clock3/>
    {seconds>0 ? <strong>{formatTime(seconds)}</strong> :
      <label className="row start"><input type="number" aria-label="Timer minutes" min="0.1" step="0.1" max="600" placeholder="Min" value={minutes} onChange={e => setMinutes(e.target.value)}/>min</label>}
    <button disabled={!seconds && !(+minutes>=0.1 && +minutes<=600)} onClick={() => {
      if (!seconds) setSeconds(Math.round(+minutes*60));
      setRunning(!running);
    }}>{running?'Pause':seconds?'Resume':'Start timer'}</button>
    {!!seconds && <button className="bare" aria-label="Reset timer" onClick={() => {setRunning(false);setSeconds(0);}}><RotateCcw/></button>}
  </div>;
}

function Voice({stage,enabled}:{stage:Stage;enabled:boolean}) {
  const [message,setMessage]=useState('');
  const player = useRef<HTMLAudioElement|null>(null);
  const pending = useRef<AbortController|null>(null);
  useEffect(() => {
    pending.current = new AbortController();
    return () => {
      pending.current?.abort();
      window.speechSynthesis?.cancel();
      if (player.current) { player.current.pause(); URL.revokeObjectURL(player.current.src); }
    };
  },[]);
  async function read() {
    const text=stage.transcriptExcerpt;
    setMessage('Reading…');
    if (enabled && text.length<=900) {
      try {
        const audio = await (await request('/api/polly/speak',{method:'POST',signal:pending.current?.signal, headers:{'Content-Type':'application/json'},body:JSON.stringify({text})})).blob();
        const p = new Audio(URL.createObjectURL(audio));
        player.current=p;
        p.onended=()=>{URL.revokeObjectURL(p.src); setMessage('');};
        await p.play();
        return;
      } catch { /* Use the browser voice if the cloud voice is unavailable. */ }
    }
    if (pending.current?.signal.aborted) return;
    if (!window.speechSynthesis) return setMessage('Voice unavailable');
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang=/[\u0900-\u097f]/.test(text)?'hi-IN':'en-IN';
    utterance.onend=()=>setMessage('');
    utterance.onerror=()=>setMessage('Voice unavailable');
    window.speechSynthesis.speak(utterance);
  }
  return <button disabled={!!message} onClick={read}><Volume2/>{message||'Read aloud'}</button>;
}

export function WorkspaceView({recipe,step,onStep,servings,onServings,go,update,busy,status,onDelete}:Props) {
  const [tab,setTab]=useState('Cook');
  const [error,setError]=useState('');
  const current=recipe.stages[step];
  const strip=useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outer=strip.current;
    const active=outer?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!outer || !active) return;
    const delta=active.getBoundingClientRect().left-outer.getBoundingClientRect().left;
    if (delta<0 || delta+active.offsetWidth>outer.clientWidth) outer.scrollLeft+=delta-6;
  },[step,tab]);
  const cues=recipe.cues.filter(c=>c.stageId===current.id);
  const nextOpen=recipe.cues.find(c=>c.status==='needs-check');
  const done=recipe.stages.filter(s=>s.completed).length;
  function select(n:number) {onStep(n); setTab('Cook');setError('');}
  function jump(n:number) {select(n);window.scrollTo(0,0);}
  const card=()=>go('card/'+recipe.id);
  return <section className="workspace stack">
    <div className="row wrap">
      <button className="bare" onClick={() => go('recipes')}><ChevronLeft/>Recipes</button>
      <div className="row start"><button className="bare" disabled={busy} onClick={onDelete} aria-label={'Delete '+recipe.title}><Trash2/></button>
        <button onClick={card}><FileText/>Recipe card</button></div>
    </div>
    <div className="row wrap"><div><h1>{recipe.title}</h1>
      <p>{recipe.cookName && 'From '+recipe.cookName+' · '}{formats[recipe.mediaType].label} · {recipe.baseServings} servings</p></div>
      <div className="tabs">{['Cook','Ingredients','Transcript'].map(v => <button key={v} aria-pressed={tab===v} onClick={() => setTab(v)}>{v}</button>)}</div>
    </div>
    <details className="ledger">
      <summary>{browserOnly?'Recipe notes':'AWS Strands'} · {recipe.stages.length} {recipe.stages.length===1?"step":"steps"} · {recipe.cues.length} {recipe.cues.length===1?"cue":"cues"} · {recipe.cues.filter(c=>c.status==='family-verified').length} confirmed</summary>
      {browserOnly?<p>Phrase matching and serving calculations run in your browser.</p>:<p>Strands SDK {status.strandsVersion} · {status.storage} · Analysis at save time</p>}
      {recipe.trace.map(t=><p key={t.step}>{t.step} · {t.detail} · {t.latencyMs} ms</p>)}
      <p>Frames follow timestamps. Only the cook can confirm a quantity.</p>
    </details>
    {tab==='Cook' && <>
      <div className="row wrap progress"><small>{done} of {recipe.stages.length} steps done</small>
        {nextOpen && <button className="bare accent" onClick={() => {
          const n=recipe.stages.findIndex(s=>s.id===nextOpen.stageId);
          select(n); requestAnimationFrame(()=>document.querySelector('.review:not(.verified)')?.scrollIntoView({block:'center'}));
        }}>{recipe.cues.filter(c=>c.status==='needs-check').length} to check <ArrowRight/></button>}
      </div>
      <div ref={strip} className="steps">{recipe.stages.map((s,i) => <button key={s.id} onClick={()=>select(i)} aria-current={step===i?'step':undefined} className={s.completed?'complete':''}>
        {s.completed && <Check/>}Step {s.index}</button>)}</div>
      <div className="folio guide"><div className="leftpage">
        {recipe.mediaType==='text' && !current.frameUrl && <><h2>Kitchen notes</h2><div className="halwa" aria-hidden="true"/></>}
        <MediaStage key={recipe.id} recipe={recipe} current={current} select={select} update={update} busy={busy}/>
        </div><div className="rightpage step" onClickCapture={() => {
          document.querySelector<HTMLMediaElement>('.mediaPlayer video,.mediaPlayer audio')?.pause();
        }}>
          <div className="row wrap"><span className="eyebrow">Step {current.index} of {recipe.stages.length}</span>
          {recipe.mediaType!=='text' && <small>{current.estimatedTime?'Approx. ':''}{formatTime(current.startSec)}</small>}</div>
          <h2>{current.transcriptExcerpt}</h2>
          {cues.map(c => <Review key={c.id} cue={c} recipe={recipe} update={update} busy={busy}/>)}
          <div className="row wrap"><Voice key={current.id} stage={current} enabled={status.pollyAvailable}/>
            <button className={current.completed?'complete':''} disabled={busy} onClick={async () => {
              try {setError('');await update('stages/'+current.id+'/toggle');} catch(e) {setError(describe(e));}
            }}><Check/>{current.completed?'Done':'Mark done'}</button></div>
          {error && <p role="alert">{error}</p>}
          <KitchenTimer/>
          <div className="row"><button disabled={!step} onClick={()=>jump(step-1)}><ArrowLeft/>Previous</button>
            {step<recipe.stages.length-1 ? <button className="primary" onClick={()=>jump(step+1)}>Next step <ArrowRight/></button>
              : <button className="primary" onClick={card}>View card <ArrowRight/></button>}</div>
        </div>
      </div>
    </>}
    {tab==='Ingredients' && <Ingredients recipe={recipe} update={update} busy={busy} servings={servings} onServings={onServings}/>}
    {tab==='Transcript' && <div className="narrow stack">
      <div className="panel stack"><h2>Original steps</h2>
        {recipe.reviewQuestion && <p>Bedrock suggestion · {recipe.reviewQuestion}</p>}
        {recipe.stages.map((s,i)=><button className="bare transcriptLine" key={s.id} onClick={()=>jump(i)}>
          <span>{recipe.mediaType==='text'?s.index:(s.estimatedTime?'~':'')+formatTime(s.startSec)}</span>{s.transcriptExcerpt}</button>)}</div>

    </div>}
  </section>;
}
