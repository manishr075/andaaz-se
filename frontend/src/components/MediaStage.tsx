import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import type { Recipe, Stage, Update } from '../types';
import { describe, formatTime, mediaSource } from '../lib/api';
import { readPhoto, snapshot } from '../lib/videoFrames';

interface Props {
  recipe: Recipe;
  current: Stage;
  select: (n:number) => void;
  update: Update;
  busy: boolean;
}

export function MediaStage({recipe, current, select, update, busy}: Props) {
  const media = useRef<HTMLMediaElement | null>(null);
  const [url, setUrl] = useState('');
  const [time, setTime] = useState(current.startSec);
  const [error, setError] = useState('');
  const video = recipe.mediaType === 'video';
  const withMedia = recipe.mediaType !== 'text';
  const raw = recipe.videoUrl || recipe.audioUrl;
  const source = useRef(raw);
  const fromClock = useRef('');
  const progress = 100*time/recipe.videoDurationSec;

  useEffect(() => {
    const controller = new AbortController();
    let blob = '';
    if (source.current) mediaSource(source.current, controller.signal).then(src => {
      if (src.startsWith('blob:')) blob=src;
      if (!controller.signal.aborted) setUrl(src);
      else if (blob) URL.revokeObjectURL(blob);
    }).catch(e => { if (!controller.signal.aborted) setError(describe(e)); });
    return () => { controller.abort(); if (blob) URL.revokeObjectURL(blob); };
  }, []);

  useEffect(() => {
    if (fromClock.current !== current.id && media.current) {
      media.current.pause();
      media.current.currentTime = current.startSec;
      setTime(current.startSec);
    }
    fromClock.current = '';
  }, [current.id, current.startSec]);

  function tick(t: number) {
    setTime(t);
    if (t >= current.startSec && t < current.endSec) return;
    const next = recipe.stages.find(s => t >= s.startSec && t < s.endSec) ??
      (t < recipe.stages[0].startSec ? recipe.stages[0] : recipe.stages.at(-1)!);
    if (next.id !== current.id) {
      fromClock.current = next.id;
      select(next.index-1);
    }
  }

  async function pin(file?: File) {
    const el = media.current;
    setError('');
    try {
      el?.pause();
      const frameTime = file ? null : el?.currentTime;
      const frameUrl = file ? await readPhoto(file) : snapshot(el as HTMLVideoElement);
      await update('stages/'+current.id+'/photo', { frameUrl, frameTime });
    } catch (e) { setError(describe(e)); }
  }

  const playerProps = {
    ref: (el: HTMLMediaElement | null) => { media.current=el; },
    src:url, controls:true, crossOrigin:'anonymous' as const,
    onTimeUpdate: (e:React.SyntheticEvent<HTMLMediaElement>) => tick(e.currentTarget.currentTime),
    onLoadedMetadata: (e:React.SyntheticEvent<HTMLMediaElement>) => { e.currentTarget.currentTime=current.startSec; },
    onError: () => setError('Recording unavailable or expired. Your written steps and photos are still here.'),
  };
  return <div className="stack compact media">
    {withMedia && <div className="mediaPlayer">
      {url && (video ? <video {...playerProps} playsInline/> : <audio {...playerProps}/>)}
      {recipe.waveformPeaks.length>0 && <div className="wave">
        {recipe.waveformPeaks.map((p,i) => <i key={i} style={{height:Math.max(p*100,5)+'%'}} className={i*100/recipe.waveformPeaks.length <= progress ? 'played' : ''}/>)}
        <input type="range" min={0} max={recipe.videoDurationSec} step={0.01} value={time} aria-label="Seek recording"
          onChange={e => { const t=Number(e.target.value); if (media.current) media.current.currentTime=t; tick(t); }}/>
      </div>}
      <div className="row wrap"><small>{formatTime(time)} / {formatTime(recipe.videoDurationSec)}</small>
        {video && <button className="bare accent" disabled={busy || !url} onClick={() => pin()}><Camera/>Use this frame</button>}</div>
    </div>}
    {current.frameUrl && <figure className="pinned">
      <img src={current.frameUrl} alt={'Reference for step '+current.index}/>
      <figcaption>{current.frameTime != null ?
        (current.pickedByCook ? 'Saved frame' : 'Nearby sample')+' · '+formatTime(current.frameTime) : 'Reference photo'}</figcaption>
    </figure>}
    <label className="file"><ImagePlus/>{current.frameUrl?'Replace with a photo':'Add a reference photo'}
      <input className="sr-only" type="file" disabled={busy} accept="image/*" onChange={e => {
        const file=e.target.files?.[0]; e.target.value=''; if (file) void pin(file);
      }}/></label>
    {error && <p role="alert">{error}</p>}
  </div>;
}
