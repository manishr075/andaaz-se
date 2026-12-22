// Snapshot the two spreads only during a turn. The live form stays in React.
const chapters = ['home', 'recipes', 'new'];
let overlay: HTMLElement | undefined;

export function prepareTurn(from: string, to: string) {
  overlay?.remove();
  const a = chapters.indexOf(from.split('/')[0]);
  const b = chapters.indexOf(to.split('/')[0]);
  const old = document.querySelector<HTMLElement>('main .folio');
  if (a < 0 || b < 0 || a === b || !old || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const mobile = matchMedia('(max-width:850px)').matches;
  const back = b < a;
  const original = old.cloneNode(true) as HTMLElement;
  const oldHeight = old.offsetHeight;
  const oldWidth = old.offsetWidth;
  return () => {
    const next = document.querySelector<HTMLElement>('main .folio');
    if (!next) return;
    const {top,left,width,height} = next.getBoundingClientRect();
    const frame = document.createElement('div');
    frame.className = 'turn-frame' + (back?' reverse':'') + (mobile?' single':'');
    frame.inert = true;
    frame.setAttribute('aria-hidden','true');
    Object.assign(frame.style,{top:top+scrollY+'px',left:left+scrollX+'px',width:width+'px',height:height+'px'});
    const leaf = document.createElement('div');
    leaf.className = 'turn-leaf';
    function face(parent:HTMLElement, name:string, copy:HTMLElement, right:boolean, prior:boolean) {
      const side = document.createElement('div');
      side.className = name + (right?' east':' west');
      const w = prior ? oldWidth : width, h = prior ? oldHeight : height;
      Object.assign(copy.style,{width:w+'px',height:h+'px',transform:'scale('+width/w+','+(mobile?1:height/h)+')'});
      copy.querySelectorAll('[name]').forEach(el=>el.removeAttribute('name'));
      copy.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
      copy.querySelectorAll('video,audio').forEach(el=>el.removeAttribute('src'));
      side.append(copy);
      parent.append(side);
    }
    if (!mobile) {
      face(frame,'resting',original.cloneNode(true) as HTMLElement,back,true);
      face(leaf,'turn-back',next.cloneNode(true) as HTMLElement,back,false);
    }
    face(leaf,'turn-front',original,!back,true);
    frame.append(leaf);
    document.body.append(frame);
    overlay = frame;
    const clear = () => { frame.remove(); if (overlay===frame) overlay=undefined; };
    leaf.addEventListener('animationend',e=>{if(e.target===leaf && !e.pseudoElement)clear();});
    window.setTimeout(clear,950);
  };
}
