import { useEffect, useRef, useState } from 'react';
import { LockKeyhole, X } from 'lucide-react';
import { setKey } from '../lib/api';
import type { Status } from '../types';

export function KitchenNote({status, close}:{status:Status;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [closing, setClosing]=useState(false);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    if (!closing) return;
    const timer=window.setTimeout(close,710);
    return ()=>clearTimeout(timer);
  },[closing,close]);
  function fold(){
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) close();
    else setClosing(true);
  }
  return <dialog ref={dialog} aria-labelledby="note-title" className={'note'+(closing?' folding':'')}
    onCancel={event=>{event.preventDefault();fold();}}
    onClick={event=>{if(event.target===dialog.current)fold();}}>
    <article>
      <button aria-label="Close note" className="bare" onClick={fold}><X/></button>
      <div className="rune">✧　Andaaz Se　✧</div>
      <h2 id="note-title">How it works</h2>
      <h3>1　Keep their words</h3>
      <p>{status.mode==='browser' ? 'Type one step per line, or add a clip and import captions. Automatic transcription needs the full app.'
        : status.transcribeAvailable
        ? 'Choose a clip and select Amazon Transcribe. The recording and transcript go to private S3 storage. AWS charges may apply.'
        : status.localSpeech ? 'Use Whisper on the kitchen computer or import captions. The first use downloads the model.'
        : 'Type one step per line or import captions. For local transcription, start with python3 start.py --speech.'}</p>
      <h3>2　Find the gesture</h3>
      <p>{status.mode==='browser'?'The browser':'Strands Agents SDK '+status.strandsVersion} flags phrases like “thoda sa” and matches timestamps to nearby frames. Pick the still that shows the gesture.</p>
      <h3>3　Ask the cook</h3>
      <p>Confirm an amount and link it to an ingredient. Change servings to scale the measurements. The original words stay on the page.</p>
      <hr/>
      {status.mode==='browser' ? <p>Recipes and recordings stay in this browser. Clearing site data removes them. Save a PDF to keep a copy of the written recipe.</p> : <p>Recipes stay {status.storage==='local-json'?'on the kitchen computer':'in DynamoDB'}. Anyone with kitchen access can edit them. A QR code opens the link you supply.</p>}
      {status.bedrockConfigured && <p>Bedrock can suggest a question using the first 2,000 transcript characters.</p>}
      {status.accessRequired && <button onClick={()=>{setKey(''); location.reload();}}><LockKeyhole/> Lock kitchen</button>}
      <button className="return-book" onClick={fold}>Back to the book</button>
    </article>
  </dialog>;
}
