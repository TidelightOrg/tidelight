const PATH="/api/developers/packages";
const TTL=300_000;
const RETRY=15_000;
const MAX=32_768;
const ids={
 sdk:{registry:"npm",name:"@tidelight/sdk",url:"https://www.npmjs.com/package/@tidelight/sdk"},
 mcp:{registry:"npm",name:"@tidelight/mcp",url:"https://www.npmjs.com/package/@tidelight/mcp"},
 react:{registry:"npm",name:"@tidelight/react",url:"https://www.npmjs.com/package/@tidelight/react"},
 cli:{registry:"npm",name:"@tidelight/cli",url:"https://www.npmjs.com/package/@tidelight/cli"},
 python:{registry:"pypi",name:"tidelight",url:"https://pypi.org/project/tidelight/"},
} as const;
export type RegistryId=keyof typeof ids;
export type RegistryRelease={id:RegistryId;registry:"npm"|"pypi";name:string;url:string;version:string;summary:string|null;integrity:string|null;tarball:string|null;files:Array<{filename?:string;sha256?:string;size?:number}>};
const versionPattern=/^(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})$/;
function object(x:unknown):Record<string,unknown>|null{return x && typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:null;}
function instant(x:unknown,now:number){if(typeof x!=="string")return NaN;const n=Date.parse(x);return Number.isFinite(n)&&n<=now&&new Date(n).toISOString()===x?n:NaN;}
function validate(id:RegistryId,input:unknown,observed:number,now:number){
 const row=object(input), expected=ids[id];
 if(!row||row.id!==id||row.registry!==expected.registry||row.name!==expected.name||row.url!==expected.url||row.status!=="published"||typeof row.version!=="string"||!versionPattern.test(row.version))return null;
 const at=instant(row.checkedAt,now);
 if(!Number.isFinite(at)||at>observed)return null;
 const ver=row.version;
 const expectedArchive=expected.registry==="npm"?"https://registry.npmjs.org/"+expected.name+"/-/"+id+"-"+ver+".tgz":null;
 const files=expected.registry==="pypi"&&Array.isArray(row.files)&&row.files.length<=20?row.files.flatMap(file=>{
  const f=object(file);
  return f&&typeof f.filename==="string"&&/^[A-Za-z0-9._-]{1,180}$/.test(f.filename)&&typeof f.sha256==="string"&&/^[0-9a-f]{64}$/i.test(f.sha256)&&typeof f.size==="number"&&Number.isSafeInteger(f.size)&&f.size>0?[{filename:f.filename,sha256:f.sha256,size:f.size}]:[];
 }):[];
 const release:RegistryRelease={id,...expected,version:ver,summary:typeof row.summary==="string"&&row.summary.length<=2000?row.summary:null,
    tarball:expectedArchive!==null&&row.tarball===expectedArchive?expectedArchive:null,
    integrity:expected.registry==="npm"&&typeof row.integrity==="string"&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(row.integrity)?row.integrity:null,files};
 return {release,at};
}
export function createRegistrySnapshotClient(load:typeof fetch, now:()=>number=Date.now) {
 const listeners=new Set<()=>void>();
 const last=new Map<RegistryId,{release:RegistryRelease;at:number}>();
 let current=new Set<RegistryId>(), expiry=0, retryAt=0, pending:Promise<void>|undefined;
 async function read(){
  const response=await load(PATH,{headers:{accept:"application/json"},credentials:"omit",redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!response.ok||!response.body||!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type")??""))throw Error("registry_response");
  const stream=response.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,raw="";
  try{for(;;){const part=await stream.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>MAX)throw Error("registry_size");raw+=decoder.decode(part.value,{stream:true});}raw+=decoder.decode();}
  catch(e){void stream.cancel().catch(()=>{});throw e;}finally{stream.releaseLock();}
  const payload=object(JSON.parse(raw)),time=now(),observed=instant(payload?.checkedAt,time),packages=object(payload?.packages);
  if(!packages||!Number.isFinite(observed))throw Error("registry_payload");
  const valid=new Set<RegistryId>();
  for(const id of Object.keys(ids) as RegistryId[]){
   const row=validate(id,packages[id],observed,time), prior=last.get(id);
   if(!row)continue;
   if(!prior||row.at>prior.at||(row.at===prior.at&&row.release.version===prior.release.version)){
    last.set(id,row);
    if(time<row.at+TTL)valid.add(id);
   }
  }
  current=valid;
  expiry=valid.size===Object.keys(ids).length?Math.min(...[...valid].map(id=>last.get(id)!.at+TTL)):0;
  retryAt=time+RETRY;
 }
 return {
  subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};},
  load(){const t=now();if(pending)return pending;if(t<expiry||t<retryAt)return Promise.resolve();
   pending=read().catch(()=>{current=new Set();expiry=0;retryAt=now()+RETRY;}).finally(()=>{pending=undefined;for(const listener of [...listeners]){if(listeners.has(listener))listener();}});return pending;},
  get(id:RegistryId){const x=last.get(id);if(!x)return {state:"unknown" as const,release:null,expiresAt:null};
    const fresh=current.has(id)&&now()<x.at+TTL;
    return fresh?{state:"current" as const,release:x.release,expiresAt:x.at+TTL}:{state:"stale" as const,release:x.release,expiresAt:null};},
 };
}
