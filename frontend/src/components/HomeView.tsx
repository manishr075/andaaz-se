import { useState } from 'react';
import { ArrowRight, AudioLines, BookOpen, FilePenLine, Search, Trash2, Video } from 'lucide-react';
import type { Navigate, Summary } from '../types';

export const formats = {
  video: {icon: Video, label: 'Video'},
  audio: {icon: AudioLines, label: 'Voice note'},
  text: {icon: FilePenLine, label: 'Written steps'},
};

interface Props {
  showHero: boolean;
  library: Summary[];
  go: Navigate;
  remove: (s: Summary) => void;
  busy: boolean;
}

export function HomeView({showHero, library, go, remove, busy}: Props) {
  const [search, setSearch] = useState('');
  const [pending,setPending] = useState(false);
  const pendingCount = library.filter(s=>s.openCues>0).length;
  const query = search.trim().toLowerCase();
  const filtered = library.filter(s => (!pending || s.openCues>0)
    && (s.title+' '+s.cookName).toLowerCase().includes(query));
  const [offset,setOffset] = useState(0);
  const last = Math.max(0,Math.ceil(filtered.length/4)-1);
  const page = Math.min(offset,last);
  const visible = filtered.slice(page*4,page*4+4);
  if (!showHero) return <section className="folio contents">
    <div className="leftpage">
      <div className="rune">✧　 Family cookbook　 ✧</div>
      <h1>Recipes</h1>
      <div className="halwa" aria-hidden="true"/>
      <button onClick={()=>go('new/video')}>Add a recipe <ArrowRight/></button>
    </div>
    <div className="rightpage">
      <h2>Contents</h2>
      {!!library.length && <label className="search"><Search/><input type="search" value={search}
        onChange={e=>{setSearch(e.target.value);setOffset(0);}} placeholder="Search by dish or cook" aria-label="Search by dish or cook"/></label>}
      {!!library.length && (pendingCount>0 || pending) &&
        <label className="pending-filter">
          <input type="checkbox" checked={pending} onChange={e=>{setPending(e.target.checked);setOffset(0);}}/>
          Still to ask the cook ({pendingCount})
        </label>}
      {!library.length ? <><div className="hand">A little of this, a pinch of that…</div>
        <p>Keep your first family recipe here. Start with a recording or write down the steps.</p>
        <button onClick={()=>go('new/text')}><FilePenLine/>Write a recipe</button>
        <button onClick={()=>go('new/sample')}>Try Dadi’s halwa <ArrowRight/></button></>
        : !filtered.length ? <p>No matches. Try another name or clear the filter.</p>
        : visible.map((s,i)=><div className="index-line" key={s.id}>
          <button className="index-name" onClick={()=>go('card/'+s.id)}>
            {s.thumbnail ? <img src={s.thumbnail} alt=""/> : <span>{String(page*4+i+1).padStart(2,'0')}</span>}
            <span>{s.title}<small>{s.cookName && s.cookName+' · '}{s.stepCount} {s.stepCount===1?'step':'steps'}{s.openCues?' · '+s.openCues+' to check':''}</small></span>
          </button>
          <button className="bare" disabled={busy} aria-label={'Delete '+s.title} onClick={()=>remove(s)}><Trash2/></button>
        </div>)}
      {last>0 && <div className="row"><button disabled={!page} onClick={()=>setOffset(page-1)}>Previous</button>
        <small>{page+1} / {last+1}</small><button disabled={page===last} onClick={()=>setOffset(page+1)}>Next</button></div>}
    </div>
  </section>;
  const sample = !library.length && <aside className="sampler">
    <div className="hand">How much is “thoda sa”?</div>
    <button onClick={()=>go('new/sample')}>Try Dadi’s halwa <ArrowRight/></button>
  </aside>;
  return <>
    <section className="folio opening">
      <div className="leftpage">
        <div className="rune">✧　 Family cookbook　 ✧</div>
        <h1>Andaaz Se</h1>
        <div className="halwa" role="img" aria-label="Gajar ka halwa"/>
        {sample}
        <button onClick={()=>go('recipes')}><BookOpen/>Contents · {library.length}</button>
      </div>
      <div className="rightpage">
        {sample}
        <h2>Add a recipe</h2>
        <button onClick={()=>go('new/video')}><Video/>Upload video</button>
        <button onClick={()=>go('new/audio')}><AudioLines/>Upload audio</button>
        <button onClick={()=>go('new/text')}><FilePenLine/>Start with written steps</button>
        {library.length>0 && <><h2>Recent recipes</h2>{library.slice(0,3).map(s=><button key={s.id} onClick={()=>go('card/'+s.id)}>{s.title} <ArrowRight/></button>)}</>}
      </div>
    </section>
  </>;
}
