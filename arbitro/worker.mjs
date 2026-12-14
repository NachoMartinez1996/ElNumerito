import {DurableObject} from 'cloudflare:workers';
import {step,view,GameError} from './engine.mjs';
const project='elnumerito';
const origin='https://nachomartinez1996.github.io';
const jwks='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let keys=null,expires=0;
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const json=s=>JSON.parse(new TextDecoder().decode(decode(s)));
async function verify(req){
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
  if(!token)throw new GameError('Autenticación requerida',401);
  try{
    const p=token.split('.');if(p.length!==3)throw Error();
    const h=json(p[0]),c=json(p[1]),now=Math.floor(Date.now()/1000);
    if(h.alg!=='RS256'||typeof h.kid!=='string'||c.aud!==project||c.iss!=='https://securetoken.google.com/'+project||typeof c.sub!=='string'||!c.sub||c.sub.length>128||!Number.isFinite(c.exp)||c.exp<=now||!Number.isFinite(c.iat)||c.iat>now||!Number.isFinite(c.auth_time)||c.auth_time>now)throw Error();
    if(!keys||Date.now()>=expires){
      const res=await fetch(jwks);if(!res.ok)throw Error();
      const data=await res.json();const map=new Map();
      for(const k of data.keys||[]){if(k.kty==='RSA'&&k.kid)map.set(k.kid,await crypto.subtle.importKey('jwk',k,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));}
      keys=map;expires=Date.now()+Math.min(3600,Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300))*1000;
    }
    const key=keys.get(h.kid);if(!key||!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(p[2]),new TextEncoder().encode(p[0]+'.'+p[1])))throw Error();
    return c.sub;
  }catch{throw new GameError('Identidad no verificada',401);}
}
function response(data,status=200){return Response.json(data,{status,headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store','Vary':'Origin'}});}
function error(e){return response({error:e instanceof GameError?e.message:'Error interno'},e instanceof GameError?e.status:500);}
async function body(req){
  const reader=req.body?.getReader();if(!reader)throw new GameError('Falta acción');
  let total=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>2048){await reader.cancel();throw new GameError('Solicitud demasiado grande',413);}chunks.push(value);}}finally{reader.releaseLock();}
  try{return JSON.parse(new TextDecoder().decode(Uint8Array.from(chunks.flatMap(c=>Array.from(c)))));}catch{throw new GameError('JSON inválido');}
}
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>alphabet[b%32]).join('');
export default {async fetch(req,env){
  if(req.headers.get('Origin')!==origin)return response({error:'Origen no autorizado'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}});
  if(req.method!=='POST')return response({error:'Método no permitido'},405);
  try{
    const uid=await verify(req),a=await body(req);
    if(!a||typeof a!=='object')throw new GameError('Acción inválida');
    const path=new URL(req.url).pathname;
    const create=path==='/v1/rooms';
    const match=path.match(/^\/v1\/rooms\/([A-HJ-NP-Z2-9]{6})$/);
    if(!create&&!match)throw new GameError('Ruta inválida',404);
    if(create&&a.tipo!=='crear'||!create&&a.tipo==='crear')throw new GameError('Acción inválida');
    for(let i=0;i<(create?5:1);i++){
      const id=create?code():match[1];
      const stub=env.ROOMS.get(env.ROOMS.idFromName(id));
      const r=await stub.execute(uid,a);
      if(create&&r.status===409)continue;
      return response(r.error?{error:r.error}:{codigo:id,sala:r.sala},r.status);
    }
    throw new GameError('No se pudo asignar sala',503);
  }catch(e){return error(e);}
}};
export class Room extends DurableObject {
  async execute(uid,a){
    try{
      // Serializar operaciones concurrentes y confirmar estado antes de responder.
      return await this.ctx.blockConcurrencyWhile(async()=>{
        let s=await this.ctx.storage.get('room');
        if(s&&s.vence<=Date.now()){await this.ctx.storage.deleteAll();s=null;}
        const next=step(s,uid,a);
        if(next!==s){await this.ctx.storage.put('room',next);await this.ctx.storage.setAlarm(next.vence);}
        return {status:200,sala:view(next,uid)};
      });
    }catch(e){return {status:e instanceof GameError?e.status:500,error:e instanceof GameError?e.message:'Error interno'};}
  }
  async alarm(){const s=await this.ctx.storage.get('room');if(s&&s.vence>Date.now())await this.ctx.storage.setAlarm(s.vence);else await this.ctx.storage.deleteAll();}
}
