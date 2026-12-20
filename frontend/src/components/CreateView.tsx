import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Cloud, FileText, ImagePlus, UploadCloud, X } from 'lucide-react';
import type { MediaType, Navigate, Recipe, Status } from '../types';
import { api, describe, formatTime, request, upload } from '../lib/api';
import { inspectMedia, parseCaptions, readPhoto, type ClipInfo } from '../lib/videoFrames';
import { formats } from './HomeView';

interface Props {
  initialMode: MediaType;
  status: Status;
  onCreated: (s: Recipe) => void;
  go: Navigate;
}

export function CreateView({initialMode, status, onCreated, go}: Props) {
  const [mode, setMode] = useState(initialMode);
  const [language, setLanguage] = useState('auto');
  const [transcript, setTranscript] = useState('');
  const [clip, setClip] = useState<(ClipInfo & {file: File; url: string})>();
  const [photo, setPhoto] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [job, setJob] = useState('');
  type Speech = {timestampedText:string; marks:{line:number;offset:number;time:number}[]};
  const speech = useRef<Speech | null>(null);
  const uploadUrl = useRef('');
  const alive = useRef(true);
  const writing = mode === 'text';
  const video = mode === 'video';
  const lines = transcript.split('\n').filter(s => s.trim()).length;

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  function reset() {
    speech.current = null; setClip(undefined); setPhoto(''); setError(''); setJob(''); uploadUrl.current = '';
  }
  async function run(label: string, action: () => Promise<void>) {
    setProgress(label); setError('');
    try { await action(); } catch (e) { setError(describe(e)); }
    finally { setProgress(''); }
  }
  function pickFile(file?: File) {
    if (!file || progress) return;
    reset();
    void run('Reading your recording…', async () => {
      const data = await inspectMedia(file, video);
      if (alive.current) setClip({file, url: URL.createObjectURL(file), ...data});
    });
  }
  async function persist() {
    if (!clip) return '';
    if (!uploadUrl.current) uploadUrl.current = await upload(clip.file, status);
    return uploadUrl.current;
  }
  function transcribe() {
    if (transcript && !confirm('Replace the written steps with a new transcript?')) return;
    if (status.localSpeech && clip) {
      const body = new FormData();
      body.append('file', clip.file);
      void run('Listening on this computer… The first run downloads Whisper.', async () => {
        const response = await request('/api/transcribe/local?language='+language, {method:'POST', body});
        speech.current = await response.json() as Speech;
        setTranscript(speech.current.timestampedText);
      });
      return;
    }
    if (!clip || !/\.(mp4|webm|m4a|wav|mp3|ogg)$/i.test(clip.file.name)) {
      setError('Choose MP4, WebM, M4A, WAV, MP3 or Ogg for Amazon Transcribe, or import captions.');
      return;
    }
    void run('Uploading privately to Amazon S3…', async () => {
      let name = job;
      if (!name) {
        const s3Uri = await persist();
        if (!alive.current) return;
        setProgress('Recording uploaded to S3. Starting Amazon Transcribe…');
        const started = await api<{jobName:string}>('transcribe/start', {s3Uri, languageCode:language});
        name = started.jobName;
        setJob(name);
      }
      setProgress('Amazon Transcribe is listening… Keep this page open.');
      for (let i=0; i<30; i++) {
        await new Promise(r => setTimeout(r, 4000));
        if (!alive.current) return;
        const res = await api<{status:string; timestampedText?:string; marks?:Speech['marks']; failureReason?:string}>('transcribe/'+name);
        if (res.status === 'FAILED') {
          setJob(''); throw new Error(res.failureReason || 'Transcription failed. Enter the steps manually.');
        }
        if (res.status === 'COMPLETED') {
          setJob('');
          if (!res.timestampedText) throw new Error('No speech detected. Enter the steps manually.');
          speech.current = {timestampedText:res.timestampedText,marks:res.marks || []};
          setTranscript(res.timestampedText);
          return;
        }
      }
      throw new Error('Still transcribing. Check the same job again in a moment.');
    });
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (progress) return;
    void run('Saving your recipe…', async () => {
      const title = String(data.get('title') ?? '').trim();
      if (!title) throw new Error('Enter the name of the dish.');
      if (!writing && !clip) throw new Error('Add a recording first, or choose Written steps.');
      if (!transcript.trim() || transcript.length > 12000) throw new Error('Enter between 1 and 12,000 characters of instructions.');
      const uri = await persist();
      setProgress('Strands Agents SDK is matching steps and frames…');
      const saved = await api<Recipe>('sessions/analyze', {
        marks: speech.current?.timestampedText === transcript ? speech.current.marks : [],
        title, cookName:data.get('cook'), servings:Number(data.get('servings')),
        mediaType:mode, language, transcriptText:transcript.trim(), durationSec:clip?.duration || Math.max(1,lines),
        videoUrl:video ? uri : '', audioUrl:mode==='audio' ? uri : '',
        waveformPeaks:clip?.peaks ?? [], frameUrls:photo ? [photo] : clip?.frames ?? [],
      });
      if (alive.current) onCreated(saved);
    });
  }
  return <form onSubmit={submit}>
    <fieldset className="folio entry" disabled={!!progress}>
      <div className="leftpage">
        <button className="back" type="button" onClick={() => go('home')}><ArrowLeft/> Cookbook</button>
        <h1>New recipe</h1>
        <div className="tabs">
          {(Object.keys(formats) as MediaType[]).map(k => {
            const {label,icon:Icon} = formats[k];
            return <button key={k} type="button" aria-pressed={k===mode} onClick={() => {
              if (mode===k || (clip && !confirm('Remove this recording? Your written steps will stay.'))) return;
              reset(); setMode(k);
            }}><Icon/>{label}</button>;
          })}
        </div>
        {writing && <div className="halwa" aria-hidden="true"/>}
        {!writing && <div className="stack compact">
          {!clip ? <label className="drop" onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); pickFile(e.dataTransfer.files[0]); }}>
            <UploadCloud/><strong>Choose {video?'a cooking video':'a voice note'}</strong>
            <span>{video?'MP4, MOV, M4V or WebM':'MP3, WAV, M4A, OGG, OPUS, AAC or WebM'} · Up to 80 MB / 1 hour</span>
            <input type="file" className="sr-only" accept={video?'video/*':'audio/*,.opus,.ogg,.m4a'} onChange={e => {
              pickFile(e.target.files?.[0]); e.target.value='';
            }}/>
          </label> : <div className="stack compact">
            <div className="row"><strong>{clip.file.name} · {formatTime(clip.duration)}</strong>
              <button className="bare" type="button" aria-label="Remove recording" onClick={reset}><X/></button></div>
            {video ? <video controls playsInline src={clip.url}/> : <audio controls src={clip.url}/>}
            {video && <div className="filmstrip">{clip.frames.map((url,i) => <img key={i} alt={'Sample '+(i+1)} src={url}/>)}</div>}
            {!video && <label className="file"><ImagePlus/>{photo?'Replace first step photo':'Add a photo to step 1'}
              <input className="sr-only" type="file" accept="image/*" onChange={e => {
                const file = e.target.files?.[0]; if (file) void run('Reading photo…', async () => setPhoto(await readPhoto(file)));
              }}/>{photo && <img width="60" alt="First step" src={photo}/>}</label>}
          </div>}
          {status.s3Enabled && <small>Saving or transcribing sends this recording to your configured S3 bucket.</small>}
        </div>}
        <div className="hand">From our kitchen, with love</div>
      </div>
      <div className="rightpage">
          <h2>{writing?'In your words':'In their words'}</h2>
          <div className="fields">
            <label>Dish name<input name="title" placeholder="Gajar ka halwa" required maxLength={120}/></label>
            <label>Servings<input name="servings" defaultValue="4" type="number" required min="1" max="30"/></label>
          </div>
          <label>Who shared it? (optional)<input name="cook" placeholder="Name or nickname" maxLength={80}/></label>
          <div className="stack compact">
            <div className="row wrap">
              <label htmlFor="lines">{writing?'Instructions':'Spoken steps'}</label>
              <label className="file"><FileText/>Import .txt, .srt or .vtt
                <input type="file" className="sr-only" accept=".txt,.srt,.vtt" onChange={e => {
                  const file = e.target.files?.[0]; e.target.value='';
                  if (file) void run('Reading captions…', async () => {
                    if (file.size > 1000000) throw new Error('Choose a captions file under 1 MB.');
                    const text = parseCaptions(await file.text());
                    if (!transcript || confirm('Replace the current steps with the imported text?')) setTranscript(text);
                  });
                }}/>
              </label>
            </div>
            {!writing && (status.localSpeech || status.transcribeAvailable) && <div className="row wrap">
              <select aria-label="Speech language" value={language} disabled={!!job} onChange={e => setLanguage(e.target.value)}>
                <option value="auto">Auto-detect</option><option value="hi-IN">Hindi</option><option value="en-IN">English</option>
              </select><button type="button" onClick={transcribe} disabled={!clip}>{status.localSpeech ? 'Transcribe locally' : <><Cloud/>{job?'Check job':'Amazon Transcribe'}</>}</button>
              <small>{status.localSpeech ? 'Up to 10 minutes. Check the words and times before saving.' : 'AWS usage may incur charges. Review before saving.'}</small>
            </div>}
            <small>{writing?'Write one instruction per line.':'Enter one step per line. Add [mm:ss] to sync with the recording. Untimed lines are spaced automatically.'}
              {!writing && !status.transcribeAvailable && !status.localSpeech && ' For local transcription, restart with python3 start.py --speech.'}</small>
            <textarea id="lines" rows={4} placeholder={writing?'One step per line':'[00:00] First instruction\n[00:08] Next instruction'}
              required maxLength={12000} value={transcript} onChange={e => setTranscript(e.target.value)}/>
            {speech.current && status.transcribeAvailable && <small>✓ Amazon S3 upload · Amazon Transcribe completed</small>}
            {speech.current && transcript!==speech.current.timestampedText && <small>After edits, frame suggestions use the line timestamps. Keep them beside the spoken steps.</small>}
            <small>{lines} {lines===1?'line':'lines'} · {transcript.length.toLocaleString()} / 12,000 characters</small>
          </div>
      {progress && <p role="status">{progress}</p>}
      {error && <p role="alert">{error}</p>}
      <button disabled={!!progress} className="primary wide">Save recipe <ArrowRight/></button>
      </div>
    </fieldset>
  </form>;
}
