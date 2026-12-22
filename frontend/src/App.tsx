import { prepareTurn } from './lib/book';
import { KitchenNote } from './components/KitchenNote';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, CircleHelp, House, Plus, X } from 'lucide-react';
import type { MediaType, Navigate, Recipe, Status, Summary, Update } from './types';
import { api, describe, RequestError, setKey } from './lib/api';
import { HomeView } from './components/HomeView';
import { CreateView, type RecipeDraft } from './components/CreateView';
import { WorkspaceView } from './components/WorkspaceView';
import { RecipeCardView } from './components/RecipeCardView';

const readRoute = () => location.hash.slice(1) || 'home';
const summaryOf = (s: Recipe): Summary => ({
  id: s.id, title: s.title, cookName: s.cookName, revision: s.revision, createdAt: s.createdAt,
  stepCount: s.stages.length, openCues: s.cues.filter(c => c.status === 'needs-check').length,
  mediaType: s.mediaType, thumbnail: s.cover || s.stages.find(st => st.frameUrl)?.frameUrl || '',
});

export default function App() {
  const [route, setRoute] = useState(() => readRoute()==='about'?'home':readRoute());
  const [help,setHelp] = useState(readRoute()==='about');
  const turn = useRef<ReturnType<typeof prepareTurn>>(undefined);
  const [page, id] = route.split('/');
  const [status, setStatus] = useState<Status>();
  const [library, setLibrary] = useState<Summary[]>([]);
  const [recipe, setRecipe] = useState<Recipe>();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [servings, setServings] = useState(4);
  const [busy, setBusy] = useState(false);
  const drafts=useRef(new Map<string,RecipeDraft>());
  const draftId=id==='sample'?'sample':'own';
  const [step, setStep] = useState(0);
  const isRecipe = page === 'cook' || page === 'card';

  const go: Navigate = (where, replace = false) => {
    if (where === 'about') {setHelp(true);return;}
    if (where === route) return;
    if (replace) {
      history.replaceState(null, '', '#' + where);
      setRoute(where);
    } else location.hash = where;
  };

  useEffect(() => {
    const change = () => {
      const next = readRoute();
      if (next==='about') {setHelp(true);return;}
      setHelp(false);
      turn.current = prepareTurn(route,next);
      setRoute(next);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [route]);
  useLayoutEffect(() => {
    window.scrollTo(0,0);
    turn.current?.();
    turn.current=undefined;
    setError('');
  }, [route]);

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
    if (!id) { go('recipes',true); return; }
    if (!status || recipe?.id === id) return;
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

  const badge = !status ? 'Connecting' : status.mode === 'browser' ? 'Browser edition' : status.mode === 'local-strands' ? 'Local kitchen'
    : status.mode === 'localstack' ? 'LocalStack' : 'AWS configured';

  if (locked) return <main className="narrow"><form className="panel stack" onSubmit={e => {
    e.preventDefault();
    setKey(String(new FormData(e.currentTarget).get('key') || '').trim());
    setError(''); setRefresh(n => n+1);
  }}><img className="logo" src={import.meta.env.BASE_URL+'pot.svg'} alt="" /><h1>Open your kitchen</h1>
    <label>Kitchen access key<input name="key" type="password" required autoComplete="current-password" /></label>
    <p>This shared kitchen needs the key set by its owner.</p>
    {error && <p role="alert">{error}</p>}<button className="primary">Unlock</button></form></main>;

  return <>
    <header className="top no-print"><div className="shell row">
      <button className="brand bare" onClick={() => go('home')}>✧ Andaaz Se</button>
      <nav className="nav" aria-label="Main navigation">
        <button aria-current={page==='home'?'page':undefined} onClick={() => go('home')}><House/>Home</button>
        <button aria-current={page==='recipes'||isRecipe?'page':undefined} onClick={() => go('recipes')}><BookOpen/>Recipes</button>
        <button className="add" aria-current={page==='new'?'page':undefined} onClick={() => go('new/video')}><Plus/>Upload</button>
      </nav>
      <button className="bare status" onClick={() => go('about')} aria-label="Kitchen settings and help"><CircleHelp/>{badge}</button>
    </div></header>
    <main className="shell">
      {error && <div role="alert" className="row wrap">{error} <button onClick={() => location.reload()}>Reload</button>
        <button className="bare" aria-label="Dismiss" onClick={() => setError('')}><X/></button></div>}
      {!status ? !error && <p role="status">Opening your kitchen…</p>
      : page === 'new' ? <CreateView key={id} sample={id==='sample'} draft={drafts.current.get(draftId)}
        onDraft={draft=>drafts.current.set(draftId,draft)}
        initialMode={(id==='sample'?'text':['audio','text'].includes(id) ? id : 'video') as MediaType}
        status={status} onCreated={s => { drafts.current.delete(draftId); remember(s); go('cook/'+s.id, true); open(s); }} go={go} />
      : isRecipe ? recipe && recipe.id === id ? page === 'card'
          ? <RecipeCardView key={id} review={n=>{setStep(n);go('cook/'+id);}} status={status} update={update} library={library} recipe={recipe} servings={servings} go={go} />
          : <WorkspaceView recipe={recipe} servings={servings} onServings={setServings} update={update}
              status={status} busy={busy} go={go} step={step} onStep={setStep} onDelete={() => remove(summaryOf(recipe))}/>
        : !error && <p role="status">Opening recipe…</p>
      : <HomeView showHero={page !== 'recipes'} library={library} go={go} remove={remove} busy={busy} />}
    </main>
    {help && status && <KitchenNote status={status} close={()=>{
      setHelp(false);
      if(readRoute()==='about') history.replaceState(null,'','#'+route);
    }}/>}
    <footer className="shell no-print row wrap"><span>Andaaz Se</span><button className="bare" onClick={() => go('about')}>How it works</button></footer>
  </>;
}
