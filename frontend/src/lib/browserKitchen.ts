import type {Ingredient, Recipe, Status, Summary} from '../types';
import {analyze, type Draft} from './parseRecipe';

const status:Status={
  mode:'browser',accessRequired:false,storage:'IndexedDB',s3Enabled:false,
  transcribeAvailable:false,bedrockConfigured:false,pollyAvailable:false,region:'',strandsVersion:'',
};

let connection:Promise<IDBDatabase>|undefined;
function database(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    // Retain the original Pages database and its keys across upgrades.
    const open=indexedDB.open('andaaz-se.pages',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('recipes',{keyPath:'id'});
    open.onsuccess=()=>{
      open.result.onversionchange=()=>{open.result.close();connection=undefined;};
      resolve(open.result);
    };
    open.onerror=()=>reject(Error('Allow browser storage and reload to use your cookbook.'));
  });
}

function summary(r:Recipe):Summary {
  return {id:r.id,title:r.title,createdAt:r.createdAt,cookName:r.cookName,revision:r.revision,
    mediaType:r.mediaType,stepCount:r.stages.length,openCues:r.cues.filter(c=>c.status==='needs-check').length,
    thumbnail:r.cover || r.stages.find(s=>s.frameUrl)?.frameUrl || ''};
}

function applyEdit(r:Recipe, [op,id,action]:string[], data:unknown){
  switch(op){
    case 'ingredients':{
      const {ingredients}=data as {ingredients:Ingredient[]};
      if(ingredients.some(i=>!i.name.trim() || (i.baseGramsOrMl!==null && !i.unit.trim())))
        throw Error('Give each ingredient a name and every measurement a unit.');
      r.ingredients=ingredients;
      break;
    }
    case 'keepsake':
      Object.assign(r,data);
      break;
    case 'stages':{
      const stage=r.stages.find(s=>s.id===id);
      if(!stage)throw Error('Step no longer exists.');
      if(action==='toggle')stage.completed=!stage.completed;
      else if(action==='photo')Object.assign(stage,data,{pickedByCook:true});
      else throw Error('Unknown step action.');
      break;
    }
    case 'cues':{
      const cue=r.cues.find(c=>c.id===id);
      if(!cue||action!=='verify')throw Error('Check this recipe again.');
      const {estimatedMeasure,humanNote,ingredientIndex,amount,unit}=data as {
        estimatedMeasure:string;humanNote:string;ingredientIndex?:number;amount:number;unit:string
      };
      if(ingredientIndex!==undefined){
        const item=r.ingredients[ingredientIndex];
        if(!item||!(amount>0 && amount<=1e7)||!unit.trim())throw Error('Enter a valid amount and unit.');
        item.baseGramsOrMl=amount;
        item.unit=unit.trim();
      }
      Object.assign(cue,{estimatedMeasure,humanNote,status:'family-verified'});
      break;
    }
    default:throw Error('This operation needs the full kitchen.');
  }
  r.revision++;
}

export async function browserRequest(path:string,data:unknown,revision?:number,method?:string):Promise<unknown>{
  if(path==='aws/status')return status;
  const [,id,...parts]=path.split('/');
  const writing=method==='DELETE'||(data!==undefined && parts[0]!=='scale');
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('recipes',writing?'readwrite':'readonly');
    const store=tx.objectStore('recipes');
    let result:unknown;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(Error('Browser storage unavailable or full. Free some space and try again.'));
    if(path==='sessions/analyze'){
      result=analyze(data as Draft);
      store.add(result);
      return;
    }
    if(path==='sessions?summary=true'){
      // Read one recording at a time, never hold the entire collection in memory.
      const sessions:Summary[]=[];
      const scan=store.openCursor();
      scan.onsuccess=()=>{
        const cursor=scan.result;
        if(cursor){sessions.push(summary(cursor.value));cursor.continue();}
        else result={sessions:sessions.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))};
      };
      return;
    }
    const request=store.get(id);
    request.onsuccess=()=>{
      try{
        const r:Recipe|undefined=request.result;
        if(!r)throw Error('Recipe unavailable on this device. Open Recipes to choose another.');
        if(revision!==undefined && revision!==r.revision)throw Error('Changed in another tab. Reload before editing.');
        if(method==='DELETE'){store.delete(id);return;}
        if(!parts.length){result=r;return;}
        if(parts[0]==='scale'){
          const ratio=(data as {servings:number}).servings/r.baseServings;
          result={ingredients:r.ingredients.map(i=>({...i,scaledAmount:i.baseGramsOrMl==null?null:
            Number((i.baseGramsOrMl*ratio).toPrecision(6))}))};
          return;
        }
        applyEdit(r,parts,data);
        store.put(r);
        result=r;
      }catch(e){reject(e);tx.abort();}
    };
  });
}
