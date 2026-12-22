// A portable build with no external runtime, network URL, or copied user data.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const folder = 'dist-pages/';
const text = file => readFileSync(folder+file, 'utf8');
const uri = (name,mime) => 'data:'+mime+';base64,'+readFileSync(folder+name).toString('base64');
let html = text('index.html');
const script = html.match(/<script [^>]*src="\.\/(assets\/[^"]+\.js)"><\/script>/);
const style = html.match(/<link rel="stylesheet" [^>]*href="\.\/(assets\/[^"]+\.css)">/);
if(!script || !style) throw Error('Unexpected Pages entry point.');
const css = text(style[1]).replace(/url\(\.\.\/([^)]+)\)/g, (_,file)=>{
  const name = basename(file);
  return 'url('+uri(name,name.endsWith('.woff2')?'font/woff2':'image/webp')+')';
});
const js = text(script[1]).replace(/<\/script/gi,'<\\/script');
const licenses = ['Garamond','Quill','Ink'].map(f=>text(f+'-LICENSE.txt')).join('\n').replaceAll('<','&lt;');
html = html.replace(/<link rel="manifest".*?>/,'')
  .replace('./pot.svg',uri('pot.svg','image/svg+xml'))
  .replace(script[0],()=>'<script type="module">'+js+'</script>')
  .replace(style[0],()=>'<style>'+css+'</style>')
  .replace('</body>',()=>'<pre hidden>'+licenses+'</pre></body>');
writeFileSync(folder+'Andaaz-Se.html',html);
