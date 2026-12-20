export interface ClipInfo { duration: number; frames: string[]; peaks: number[] }

function waitFor(element: HTMLMediaElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(failed, 12000);
    function clear() {
      clearTimeout(timer);
      element.removeEventListener(event, loaded);
      element.removeEventListener('error', failed);
    }
    function loaded() { clear(); resolve(); }
    function failed() {
      clear();
      reject(new Error('This browser could not read the clip. Try an MP4 video or an MP3 voice note.'));
    }
    element.addEventListener(event, loaded);
    element.addEventListener('error', failed);
  });
}

export function snapshot(el: HTMLVideoElement | HTMLImageElement, size = 480) {
  const [w,h] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : [el.naturalWidth, el.naturalHeight];
  if (!w || !h) throw new Error('Wait for the frame to load and try again.');
  const scale = Math.min(1, size / Math.max(w,h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w*scale));
  canvas.height = Math.max(1, Math.round(h*scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image capture is unavailable in this browser.');
  ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.65);
}

export async function readPhoto(file: File) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); return snapshot(img); }
  finally { URL.revokeObjectURL(img.src); }
}

async function waveform(file: File, duration: number) {
  // Avoid allocating hundreds of megabytes of decoded audio on a phone.
  if (duration > 300 || file.size > 32*1024*1024 || !window.AudioContext) return [];
  const ctx = new AudioContext();
  try {
    const sound = await ctx.decodeAudioData(await file.arrayBuffer());
    const data = sound.getChannelData(0);
    const bins = 72;
    const values = Array.from({length: bins}, (_, i) => {
      let peak = 0;
      for (let j = Math.floor(data.length*i/bins); j < data.length*(i+1)/bins; j += 8) {
        peak = Math.max(peak, Math.abs(data[j]));
      }
      return peak;
    });
    const max = Math.max(...values, 0.001);
    return values.map(p => Number((p/max).toFixed(3)));
  } finally { await ctx.close(); }
}

export async function inspectMedia(file: File, video: boolean): Promise<ClipInfo> {
  if (!file.size || file.size > 80*1024*1024) throw new Error('Choose a non-empty file up to 80 MB.');
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!(video ? ['mp4','m4v','mov','webm'] : ['mp3','wav','ogg','opus','aac','webm','m4a']).includes(ext))
    throw new Error(video ? 'Choose an MP4, M4V, MOV or WebM video.' : 'Choose an MP3, WAV, M4A, OGG, OPUS, AAC or WebM file.');
  const el = document.createElement(video ? 'video' : 'audio');
  const url = URL.createObjectURL(file);
  try {
    el.muted = true;
    if (el instanceof HTMLVideoElement) el.playsInline = true;
    el.preload = 'auto';
    const loaded = waitFor(el, 'loadedmetadata');
    el.src = url;
    await loaded;
    const duration = el.duration;
    if (!Number.isFinite(duration) || duration <= 0 || duration > 3600) throw new Error('Choose a clip with a known length of up to one hour.');
    const frames: string[] = [];
    if (el instanceof HTMLVideoElement) {
      if (!el.videoWidth) throw new Error('This file has no playable video. Try Voice note.');
      for (let i = 0; i < 6; i++) {
        const sought = waitFor(el, 'seeked');
        el.currentTime = (i+0.5)*duration/6;
        await sought;
        frames.push(snapshot(el, 360));
      }
    }
    return { duration, frames, peaks: await waveform(file, duration).catch(() => []) };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}

export function parseCaptions(raw: string) {
  const text = raw.replace(/\r/g, '').trim();
  if (!text.includes('-->')) return text;
  const lines: string[] = [];
  for (const block of text.split(/\n[ \t]*\n+/)) {
    const rows = block.split('\n');
    const i = rows.findIndex(r => r.includes('-->'));
    if (i < 0) continue;
    const at = rows[i].split('-->')[0].trim().replace(',', '.');
    const content = rows.slice(i+1).join(' ').replace(/<[^>]*>/g, '').trim();
    if (content) lines.push('[' + at + '] ' + content);
  }
  if (!lines.length) throw new Error('No captions found. Check the file or paste the steps.');
  return lines.join('\n');
}

// Seek a separate decoder so exploring a gesture never moves the main player.
export async function nearbyFrames(url:string, centre:number, signal:AbortSignal) {
  const el = document.createElement('video');
  el.crossOrigin='anonymous';
  el.muted=true;
  el.playsInline=true;
  const release = () => { el.removeAttribute('src'); el.load(); };
  signal.addEventListener('abort', release, {once:true});
  try {
    const loaded = waitFor(el, 'loadedmetadata');
    el.src = url;
    await loaded;
    const times = new Set([-1.5,-.75,0,.75,1.5].map(delta =>
      Math.max(0,Math.min(centre+delta,el.duration-.04))));
    const frames = [];
    for (const time of times) {
      signal.throwIfAborted();
      const ready = waitFor(el,'seeked');
      el.currentTime = time;
      await ready;
      frames.push({time, image:snapshot(el)});
    }
    return frames;
  } finally {
    signal.removeEventListener('abort',release);
    release();
  }
}
