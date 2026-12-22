// Exercise the exact TS files bundled by Vite without another test framework.
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

const server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'});
after(()=>server.close());
const {ingredientsFor,analyze,stagesFor}=await server.ssrLoadModule('/src/lib/parseRecipe.ts');

test('quantity stays with the prepared ingredient',()=>{
  const items=ingredientsFor(['Add ghee 500 g grated carrots and 2 tbsp of chopped almonds.']);
  assert.deepEqual(items.map(i=>[i.name,i.baseGramsOrMl]),[['Ghee',null],['Carrots',500],['Almonds',2]]);
});

test('fractions and Hindi units',()=>{
  const items=ingredientsFor(['1½ cups milk, 1/2 tsp salt, २ चम्मच चीनी']);
  assert.deepEqual(items.map(i=>[i.baseGramsOrMl,i.unit]),[[1.5,'cup'],[0.5,'tsp'],[2,'spoon']]);
});

test('a range, conflicting amounts and zero denominators stay unresolved',()=>{
  for(const line of ['1 or 2 cups milk','1–2 cups milk','1 cup milk then 2 cups milk','2/0 cups milk']){
    assert.equal(ingredientsFor([line])[0].baseGramsOrMl,null);
  }
});

test('Hindi and English cues retain their own questions',()=>{
  const r=analyze({transcriptText:'थोड़ा सा घी डालो।\nCook until thick.',durationSec:2,mediaType:'text',frameUrls:[]});
  assert.deepEqual(r.cues.map(c=>c.issueType),['unmeasured-quantity','heat-control']);
  assert.ok(r.cues.every(c=>c.estimatedMeasure===''&&c.status==='needs-check'));
});

test('interpolated captions and clip bounds',()=>{
  const d={transcriptText:'[00:00:00.000] Heat\nStir\n[00:03.250] Serve',durationSec:4,mediaType:'video',frameUrls:['a','b']};
  const steps=stagesFor(d);
  assert.deepEqual(steps.map(s=>s.startSec),[0,1.625,3.25]);
  assert.equal(steps[2].frameUrl,'b');
  assert.throws(()=>stagesFor({...d,durationSec:2}),/timestamp/);
  assert.throws(()=>stagesFor({...d,transcriptText:'[00:02] A\n[00:01] B'}),/increasing/);
});
