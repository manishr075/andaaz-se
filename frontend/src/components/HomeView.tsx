import { useState } from 'react';
import { ArrowRight, AudioLines, BookOpen, FilePenLine, Plus, Search, Trash2, Video } from 'lucide-react';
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
  const filtered = library.filter(s => (s.title + ' ' + s.cookName).toLowerCase().includes(search.toLowerCase().trim()));
  return <>
    {showHero && <section className="hero">
      <div className="intro">
        <p className="eyebrow ornament">The family cookbook</p>
        <h1>How much is<br/><em>“thoda sa”?</em></h1>
        <p className="lede">Turn a cooking video or voice note from home into a recipe. Keep the original words, save the right frame and fill in the missing measures.</p>
        <div className="actions">
          <button className="primary" onClick={() => go('new/video')}><Video/>Upload video</button>
          <button onClick={() => go('new/audio')}><AudioLines/>Upload audio</button>
        </div>
        <button className="bare accent" onClick={() => go('new/text')}>Start with written steps <ArrowRight/></button>
      </div>
      <figure className="cover"><img src="/img/hero-cooking.jpg" alt="Gajar ka halwa and a glass of chai on a kitchen counter" />
        <figcaption><span>Gajar ka halwa</span><span className="hairline" />Winter in a bowl</figcaption>
      </figure>
    </section>}
    <section className="library">
      <div className="row wrap"><h2>{showHero ? 'Your recipes' : 'Recipe box'}{library.length > 0 && <sup>{library.length}</sup>}</h2>
        {(!showHero || !!library.length) && <button onClick={() => go('new/video')}><Plus/>Add recipe</button>}
      </div>
      {library.length > 3 && <label className="search"><Search/><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by dish or cook" aria-label="Search by dish or cook"/></label>}
      {!library.length ? <div className="empty row">
        <BookOpen/><div><h3>Your first recipe will appear here</h3><p>Start with a recording or write down a dish you know by heart.</p></div>
        <button className="bare" aria-label="Add your first recipe" onClick={() => go('new/video')}><ArrowRight/></button>
      </div> : !filtered.length ? <p>No matching recipes.</p> : <div className="tiles">{filtered.map(s => {
        const Icon = formats[s.mediaType].icon;
        return <article className="tile" key={s.id}><button className="bare tileLink" onClick={() => go('cook/'+s.id)}>
          {s.thumbnail ? <img alt="" src={s.thumbnail}/> : <span className="tileIcon"><Icon/></span>}
          <span className="tileText"><span className="meta">{formats[s.mediaType].label} · {s.stepCount} {s.stepCount===1?'step':'steps'}</span>
            <strong>{s.title}</strong>{s.cookName && <span>From {s.cookName}</span>}
          </span></button>
          <div className="row"><span className={s.openCues ? 'accent' : 'green'}>{s.openCues ? s.openCues+' to check' : 'No open questions'}</span>
            <button className="bare" disabled={busy} aria-label={'Delete '+s.title} onClick={() => remove(s)}><Trash2/></button></div></article>;
      })}</div>}
    </section>
  </>;
}
