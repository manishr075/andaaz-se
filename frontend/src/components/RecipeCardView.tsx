import QR from 'qrcode-generator';
import { Keepsakes } from './Keepsakes';
import { useState } from 'react';
import { ArrowLeft, Copy, Download, Printer } from 'lucide-react';
import type { Navigate, Recipe, Status, Update, Summary } from '../types';
import { download, formatTime, quantity, scale } from '../lib/api';

export function RecipeCardView({recipe:r, servings, go, status, update, library, review}:{review:(step:number)=>void;recipe:Recipe;status:Status;update:Update;library:Summary[]; servings:number; go:Navigate}) {
  const [notice,setNotice] = useState('');
  const pos=library.findIndex(item=>item.id===r.id);
  function turn(n:number){go('card/'+library[(pos+n+library.length)%library.length].id)}
  let qr='';
  if(r.link){const q=QR(0,'M');q.addData(r.link);q.make();qr=q.createDataURL(5,20)}
  const ratio=servings/r.baseServings;
  const original=ratio===1?'':'Steps and notes are for the original '+r.baseServings+' servings. Only the ingredients below have been scaled.';
  const ingredients=r.ingredients.map(i=>({...i, amount:scale(i,ratio),display:quantity(i,ratio)}));
  const steps=r.stages.map(s=>({
    ...s,
    at:r.mediaType==='text'?'':(s.estimatedTime?'~':'')+formatTime(s.startSec),
    notes:r.cues.filter(c=>c.stageId===s.id).map(c=>({
      confirmed:c.status==='family-verified',
      text:'“'+c.vaguePhrase+'” — '+(c.status==='family-verified' ? [c.estimatedMeasure,c.humanNote].filter(Boolean).join(' · ') : 'To check. '+c.beginnerTranslation),
    })),
  }));
  const missing='No ingredients listed. Check the original steps.';
  const byline=(r.cookName?'From '+r.cookName+' · ':'')+servings+' servings';
  const markdown=[
    '# '+r.title, byline, r.memory, r.link, original, '## Ingredients',
    ingredients.map(i=>'- '+i.name+' — '+i.display).join('\n')||missing,
    '## Method', ...steps.map(s=>[s.index+'. '+s.transcriptExcerpt+(s.at?' ('+s.at+')':''),
      ...s.notes.map(n=>'   - '+n.text)].join('\n')),
  ].filter(Boolean).join('\n\n');
  async function copy() {
    try { await navigator.clipboard.writeText(markdown); setNotice('Markdown copied.'); }
    catch {
      download(r.id+'.md',markdown,'text/markdown');
      setNotice('Clipboard unavailable. Saved a Markdown file instead.');
    }
  }
  function json() {
    // Keep original steps, notes and photos without distributing private playback URLs.
    const data={title:r.title, cookName:r.cookName, servings, baseServings:r.baseServings,
      ingredients:ingredients.map(i=>({name:i.name,amount:i.amount,unit:i.unit,baseAmount:i.baseGramsOrMl})),
      memory:r.memory,link:r.link,cover:r.cover,steps,cues:r.cues};
    download(r.id+'.json',JSON.stringify(data,null,2),'application/json');
  }
  return <section className="stack">
    <div className="row wrap no-print">
      <button className="bare" onClick={()=>go('cook/'+r.id)}><ArrowLeft/>Cook guide</button>
      <div className="row start wrap"><button onClick={copy}><Copy/>Copy Markdown</button>
        <button onClick={json}><Download/>JSON</button>
        <button onClick={()=>window.print()} className="primary"><Printer/>Print / PDF</button></div>
    </div>
    {notice && <p className="no-print" role="status">{notice}</p>}
    <article className="folio">
      <section className="leftpage">
        <div className="rune">✧　 Recipe {pos+1}　 ✧</div>
        <h1>{r.title}</h1><p className="hand">{byline}</p>
        {r.cover && <img className="portrait" src={r.cover} alt={r.title}/>}
        {r.memory && <p className="hand">{r.memory}</p>}
        {qr && <a href={r.link} target="_blank" rel="noreferrer"><img width="116" alt="Open shared link" src={qr}/></a>}
        <h2>Ingredients</h2>
        {original && <p>{original}</p>}
        {!ingredients.length && <p>{missing}</p>}
        <ul>{ingredients.map((i,n)=><li key={n} className="line row">{i.name}<strong>{i.display}</strong></li>)}</ul>
        <Keepsakes recipe={r} update={update} status={status}/>
      </section>
      <section className="rightpage"><h2>Method</h2>
          {steps.map(s=><div key={s.id} className="paperStep">
            <span className="meta">Step {s.index} {s.at && ' · '+s.at}</span>
            {s.frameUrl && <img src={s.frameUrl} alt={'Reference for step '+s.index}/>}
            <p>{s.transcriptExcerpt}</p>
            {s.notes.map((n,i)=><p key={i} className={n.confirmed?'checked':'check'}>{n.text}</p>)}
            {s.notes.some(n=>!n.confirmed) && <button className="no-print review-step" onClick={()=>review(s.index-1)}>
              Review step {s.index}
            </button>}
          </div>)}
        </section>
    </article>
    {library.length>1 && <div className="row no-print"><button onClick={()=>turn(-1)}>← Previous</button>{pos+1} / {library.length}<button onClick={()=>turn(1)}>Next →</button></div>}
  </section>;
}
