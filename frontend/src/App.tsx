import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, CircleHelp, House, LockKeyhole, Plus, X } from 'lucide-react';
import type { MediaType, Navigate, Recipe, Status, Summary, Update } from './types';
import { api, describe, RequestError, setKey } from './lib/api';
import { HomeView } from './components/HomeView';
import { CreateView } from './components/CreateView';
import { WorkspaceView } from './components/WorkspaceView';
import { RecipeCardView } from './components/RecipeCardView';

const readRoute = () => location.hash.slice(1) || 'home';
const summaryOf = (s: Recipe): Summary => ({
  id: s.id, title: s.title, cookName: s.cookName, revision: s.revision, createdAt: s.createdAt,
  stepCount: s.stages.length, openCues: s.cues.filter(c => c.status === 'needs-check').length,
  mediaType: s.mediaType, thumbnail: s.cover || s.stages.find(st => st.frameUrl)?.frameUrl || '',
});

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const [page, id] = route.split('/');
  const [status, setStatus] = useState<Status>();
  const [library, setLibrary] = useState<Summary[]>([]);
  const [recipe, setRecipe] = useState<Recipe>();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [servings, setServings] = useState(4);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const isRecipe = page === 'cook' || page === 'card';

  const go: Navigate = (where, replace = false) => {
    if (where === route) return;
    if (replace) {
      history.replaceState(null, '', '#' + where);
      setRoute(where);
    } else location.hash = where;
  };

  useEffect(() => {
    const change = () => setRoute(readRoute());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); setError(''); }, [route]);

  function fail(e: unknown) {
    if (e instanceof RequestError && e.status === 401) {
      if (sessionStorage.getItem('andaaz.access')) setError('Incorrect kitchen key. Try again.');
      setLocked(true); setKey(''); }
    else setError(describe(e));
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<Status>('aws/status'), api<{sessions: Summary[]}>('sessions?summary=true')])
      .then(([s, data]) => {
        if (cancelled) return;
        setStatus(s);
        setLibrary(data.sessions);
        setLocked(false);
      }).catch(e => { if (!cancelled) fail(e); });
    return () => { cancelled = true; };
  }, [refresh]);

  function open(s: Recipe) {
    setRecipe(s);
    setServings(s.baseServings);
    setStep(0);
  }

  useEffect(() => {
    if (!isRecipe) { setRecipe(undefined); return; }
    if (!status || recipe?.id === id || !id) return;
    let cancelled = false;
    api<Recipe>('sessions/' + encodeURIComponent(id)).then(s => {
      if (!cancelled) open(s);
    }).catch(e => { if (!cancelled) fail(e); });
    return () => { cancelled = true; };
  }, [id, isRecipe, status, recipe?.id]);

  function remember(s: Recipe) {
    setLibrary(prev => [summaryOf(s), ...prev.filter(r => r.id !== s.id)]
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt)));
  }

  const update: Update = async (path, body = {}) => {
    if (!recipe || busy) throw new Error('Wait for the previous edit to finish.');
    setBusy(true);
    try {
      const saved = await api<Recipe>('sessions/' + recipe.id + '/' + path, body, recipe.revision);
      setRecipe(current => current?.id === saved.id ? saved : current);
      remember(saved);
    } finally { setBusy(false); }
  };

  async function remove(item: Summary) {
    if (!confirm('Delete “' + item.title + '” and its recording from this kitchen? This cannot be undone.')) return;
    setBusy(true);
    try {
      await api('sessions/' + item.id, undefined, item.revision, 'DELETE');
      setLibrary(list => list.filter(r => r.id !== item.id));
      if (recipe?.id === item.id) setRecipe(undefined);
      if (isRecipe) go('recipes', true);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  const badge = !status ? 'Connecting' : status.mode === 'local-strands' ? 'Local kitchen'
    : status.mode === 'localstack' ? 'LocalStack' : 'AWS configured';

  if (locked) return <main className="narrow"><form className="panel stack" onSubmit={e => {
    e.preventDefault();
    setKey(String(new FormData(e.currentTarget).get('key') || '').trim());
    setError(''); setRefresh(n => n+1);
  }}><img className="logo" src="/pot.svg" alt="" /><h1>Open your kitchen</h1>
    <label>Kitchen access key<input name="key" type="password" required autoComplete="current-password" /></label>
    <p>This shared kitchen needs the key set by its owner.</p>
    {error && <p role="alert">{error}</p>}<button className="primary">Unlock</button></form></main>;

  return <>
    <header className="top no-print"><div className="shell row">
      <button className="brand bare" onClick={() => go('home')}>✧ Andaaz Se</button>
      <nav className="nav" aria-label="Main navigation">
        <button aria-current={page==='home'?'page':undefined} onClick={() => go('home')}><House/>Home</button>
        <button aria-current={page==='recipes'||isRecipe?'page':undefined} onClick={() => go('recipes')}><BookOpen/>Recipes</button>
        <button className="add" aria-current={page==='new'?'page':undefined} onClick={() => go('new/video')}><Plus/>New recipe</button>
      </nav>
      <button className="bare status" onClick={() => go('about')} aria-label="Kitchen settings and help"><CircleHelp/>{badge}</button>
    </div></header>
    <main className="shell">
      {error && <div role="alert" className="row wrap">{error} <button onClick={() => location.reload()}>Reload</button>
        <button className="bare" aria-label="Dismiss" onClick={() => setError('')}><X/></button></div>}
      {!status ? !error && <p role="status">Opening your kitchen…</p>
      : page === 'new' ? <CreateView key={id} initialMode={(['audio','text'].includes(id) ? id : 'video') as MediaType}
        status={status} onCreated={s => { remember(s); go('cook/'+s.id, true); open(s); }} go={go} />
      : isRecipe ? recipe && recipe.id === id ? page === 'card'
          ? <RecipeCardView key={id} status={status} update={update} library={library} recipe={recipe} servings={servings} go={go} />
          : <WorkspaceView recipe={recipe} servings={servings} onServings={setServings} update={update}
              status={status} busy={busy} go={go} step={step} onStep={setStep} onDelete={() => remove(summaryOf(recipe))}/>
        : !error && <p role="status">Opening recipe…</p>
      : page === 'about' ? <section className="narrow stack">
        <button className="bare" onClick={() => go('home')}><ArrowLeft/>Home</button>
        <h1>Your kitchen</h1>
        <div className="panel stack"><h2>{badge}</h2>
          <p>Recipes are stored in {status.storage === 'local-json' ? 'a file on the computer running Andaaz Se' : 'DynamoDB'}.
            Everyone with access to this kitchen can see, change and delete them.</p>
          {status.s3Enabled && <p>Recordings go to S3. With the supplied deployment template, clips expire after seven days. Steps and saved pictures remain in the cookbook.</p>}
          <p>Strands SDK {status.strandsVersion} runs phrase matching and frame alignment. Each step follows a line of your transcript. A sampled photo is a reference. Only you can confirm a measure.</p>
          <p>{status.transcribeAvailable ? 'Amazon Transcribe is configured. Check service access and costs before starting a job.' : status.localSpeech ? 'Whisper transcribes on this computer. The first use downloads the model.' : 'Import captions, type steps, or restart with python3 start.py --speech for local transcription.'}</p>
          {status.bedrockConfigured && <p>Bedrock is enabled for a review question using the first 2,000 transcript characters.</p>}
          {status.accessRequired && <button onClick={() => { setKey(''); location.reload(); }}><LockKeyhole/>Lock this kitchen</button>}
        </div></section>
      : <HomeView showHero={page !== 'recipes'} library={library} go={go} remove={remove} busy={busy} />}
    </main>
    <footer className="shell no-print row wrap"><span>Andaaz Se</span><button className="bare" onClick={() => go('about')}>How it works</button></footer>
  </>;
}
