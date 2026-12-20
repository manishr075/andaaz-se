import { useState } from 'react';
import { ArrowLeft, Copy, Download, Printer } from 'lucide-react';
import type { Navigate, Recipe } from '../types';
import { download, formatTime, quantity, scale } from '../lib/api';

export function RecipeCardView({recipe:r, servings, go}:{recipe:Recipe; servings:number; go:Navigate}) {
  const [notice,setNotice] = useState('');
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
    '# '+r.title, byline, original, '## Ingredients',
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
      steps,cues:r.cues};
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
    <article className="paper stack">
      <div className="eyebrow ornament">Andaaz Se · Family cookbook</div>
      <h1>{r.title}</h1><p>{byline}</p>
      {original && <p>{original}</p>}
      <div className="cardGrid">
        <section><h2>Ingredients</h2>
          {!ingredients.length && <p>{missing}</p>}
          <ul>{ingredients.map((i,n)=><li key={n} className="line row">{i.name}<strong>{i.display}</strong></li>)}</ul>
        </section>
        <section><h2>Method</h2>
          {steps.map(s=><div key={s.id} className="paperStep">
            <span className="meta">Step {s.index} {s.at && ' · '+s.at}</span>
            {s.frameUrl && <img src={s.frameUrl} alt={'Reference for step '+s.index}/>}
            <p>{s.transcriptExcerpt}</p>
            {s.notes.map((n,i)=><p key={i} className={n.confirmed?'checked':'check'}>{n.text}</p>)}
          </div>)}
        </section>
      </div>
    </article>
  </section>;
}
