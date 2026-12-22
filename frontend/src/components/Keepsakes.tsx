import {useEffect,useRef,useState} from 'react';
import type {Recipe,Status,Update} from '../types';
import {upload,mediaSource,describe} from '../lib/api';
import {readPhoto} from '../lib/videoFrames';

function Player({src,video}:{src:string;video:boolean}){
 const [url,set]=useState('');
 useEffect(()=>{
   let blob='';
   const controller=new AbortController();
   mediaSource(src,controller.signal).then(s=>{
     if(s.startsWith('blob:'))blob=s;
     if(!controller.signal.aborted)set(s);
     else if(blob)URL.revokeObjectURL(blob);
   }).catch(()=>set('error'));
   return ()=>{controller.abort();if(blob)URL.revokeObjectURL(blob)};
 },[src]);
 if(url==='error')return <p>Recording unavailable.</p>;
 if(!url)return null;
 return video?<video controls playsInline src={url}/>:<audio controls src={url}/>;
}

export function Keepsakes({recipe:r,status,update}:{recipe:Recipe;status:Status;update:Update}){
 const dlg=useRef<HTMLDialogElement>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [recording,setRecording]=useState(false);
 const [clip,setClip]=useState<File>();
 const rec=useRef<MediaRecorder|null>(null);
 function stop(){
   const m=rec.current;
   if(m?.state==='recording')m.stop();
   m?.stream.getTracks().forEach(t=>t.stop());
 }
 useEffect(()=>()=>stop(),[]);
 async function record(){
   if(recording){stop();return}
   let stream:MediaStream|undefined;
   try{
     stream=await navigator.mediaDevices.getUserMedia({audio:true});
     if(!dlg.current?.open){stream.getTracks().forEach(t=>t.stop());return}
     const m=rec.current=new MediaRecorder(stream);
     m.ondataavailable=e=>{if(dlg.current?.open)setClip(new File([e.data],m.mimeType.includes('mp4')?'voice.m4a':'voice.webm',{type:e.data.type}))};
     m.onstop=()=>setRecording(false);
     m.start();setRecording(true);
   }catch{stream?.getTracks().forEach(t=>t.stop());setError('Microphone unavailable. Use localhost or upload audio.')}
 }
 async function save(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();setError('');setBusy(true);
   try{
     const data=new FormData(e.currentTarget);
     const link=String(data.get('link')).trim();
     if(link && (!link.startsWith('https://')||new URL(link).href.length>1200))throw Error('Enter a valid HTTPS link of up to 1200 characters.');
     const body:Record<string,unknown>={memory:data.get('memory'),link:link?new URL(link).href:''};
     for(const k of ['cover','voice','movie']){
       const f=k==='voice'&&clip?clip:data.get(k);
       if(f instanceof File&&f.size)body[k]=k==='cover'?await readPhoto(f):await upload(f,status);
       else if(data.has('remove'+k))body[k]=null;
     }
     await update('keepsake',body);dlg.current?.close();
   }catch(e){setError(describe(e))}finally{setBusy(false)}
 }
 return <div className="no-print stack compact">
 {(['videoUrl','audioUrl','voice','movie'] as const).map(k=>r[k]&&<Player key={k+r[k]} src={r[k]} video={k==='movie'||k==='videoUrl'}/>)}
 <button onClick={()=>{setClip(undefined);setError('');dlg.current?.querySelector('form')?.reset();dlg.current?.showModal()}}>＋ Photo · Audio · Video · QR</button>
 <dialog ref={dlg} onClose={stop} onCancel={e=>{if(busy)e.preventDefault()}}>
 <form onSubmit={save} className="stack compact">
 <div className="row"><h2>Family notes</h2><button disabled={busy} type="button" onClick={()=>dlg.current?.close()}>Close</button></div>
 <label>Memory<textarea name="memory" defaultValue={r.memory} maxLength={1500}/></label>
 {(['cover','voice','movie'] as const).map((k,i)=><div key={k}>
 <label>{['Photograph','Voice note','Video'][i]}<input name={k} type="file" accept={['image/*','audio/*','video/*'][i]} onChange={()=>{if(k==='voice')setClip(undefined)}}/></label>
 {r[k]&&<label className="row start"><input type="checkbox" name={'remove'+k}/>Remove saved {['photo','audio','video'][i]}</label>}
 </div>)}
 <button type="button" disabled={busy} onClick={record}>{recording?'Stop recording':clip?'Voice ready · Record again':'Record voice note'}</button>
 <label>QR destination<input name="link" type="url" defaultValue={r.link} placeholder="https://…"/></label>
 <small>Use a link your family can open. Audio and video up to {status.mode==='browser'?30:80} MB each. Save only with permission.</small>
 {error&&<p role="alert">{error}</p>}
 <button className="primary" disabled={busy||recording}>{busy?'Saving…':'Save attachments'}</button>
 </form></dialog></div>
}
