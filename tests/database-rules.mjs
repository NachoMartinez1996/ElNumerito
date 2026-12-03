import test from 'node:test';
import assert from 'node:assert/strict';

const namespace = 'demo-elnumerito-default-rtdb';
const code = 'ABC234';
const roomPath = 'partidas_v2/' + code;
async function identity() {
  const res = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({returnSecureToken:true})
  });
  assert.equal(res.ok,true,await res.clone().text());
  const {localId,idToken} = await res.json();
  return {uid:localId,token:idToken};
}
async function request(path, user, method='GET', value) {
  const url = new URL('http://127.0.0.1:9000/' + path + '.json');
  url.searchParams.set('ns',namespace);
  if(user) url.searchParams.set('auth',user.token);
  return fetch(url,{method,headers:{'Content-Type':'application/json'},...(value !== undefined?{body:JSON.stringify(value)}:{})});
}
async function allowed(response) { assert.equal(response.ok,true,await response.clone().text()); }
async function denied(response) { assert.ok([401,403].includes(response.status),response.status+' '+await response.text()); }
const player = (u,n) => ({id:u.uid,nombre:n,conectado:true,listo:false});
const empty = {nombre:'',conectado:false,listo:false};
test('Access control, join, turn updates, leaving and deletion',async()=>{
  const host = await identity(), guest = await identity(), stranger = await identity();
  const room = {creadorId:host.uid,estado:'esperando',turno:'jugador_1',ronda:1,jugador_1:player(host,'Host'),jugador_2:empty};
  await denied(await request(roomPath,null,'PUT',room));
  await denied(await request(roomPath,stranger,'PUT',room));
  await allowed(await request(roomPath,host,'PUT',room));
  await denied(await request('partidas_v2',host));
  await denied(await request(roomPath,null));
  await denied(await request(roomPath,stranger));
  await denied(await request(roomPath+'/jugador_2',host,'PUT',player(host,'Host')));
  await denied(await request(roomPath+'/jugador_2',guest,'PUT',{...player(guest,'Guest'),secreto:'0123'}));
  await allowed(await request(roomPath+'/jugador_2',guest,'PUT',player(guest,'Guest')));
  await denied(await request(roomPath+'/jugador_2',stranger,'PUT',player(stranger,'Other')));
  await allowed(await request(roomPath,guest));
  await allowed(await request(roomPath,host,'PATCH',{estado:'configurando'}));
  await allowed(await request(roomPath+'/jugador_1',host,'PATCH',{secreto:'0123',listo:true}));
  await allowed(await request(roomPath+'/jugador_2',guest,'PATCH',{secreto:'4567',listo:true}));
  await allowed(await request(roomPath,guest,'PATCH',{estado:'jugando',turno:'jugador_1'}));
  await allowed(await request(roomPath,host,'PATCH',{'jugador_1/intentos':[{numero:'4567',buenos:4,regulares:0}],estado:'ultima_chance',turno:'jugador_2'}));
  await denied(await request(roomPath,stranger,'PATCH',{estado:'terminado',ganador:'jugador_1'}));
  await denied(await request(roomPath+'/jugador_2/id',host,'PUT',stranger.uid));
  await denied(await request(roomPath,guest,'DELETE'));
  await denied(await request(roomPath,stranger,'DELETE'));
  await denied(await request(roomPath+'/jugador_1/intentos/0/numero',host,'PUT','<img>'));
  await allowed(await request(roomPath,guest,'PATCH',{estado:'esperando',jugador_2:empty}));
  await denied(await request(roomPath,guest));
  await allowed(await request(roomPath+'/jugador_2',stranger,'PUT',player(stranger,'Other')));
  await allowed(await request(roomPath,host,'DELETE'));
  await denied(await request('partidas/ABCD',null,'PUT',{test:true}));
});
test('Legendario: creation, joining, shared secret and rematch',async()=>{
  const host=await identity(), guest=await identity();
  const path='partidas_v2/XYZ789';
  await allowed(await request(path,host,'PUT',{creadorId:host.uid,estado:'esperando',turno:'jugador_1',ronda:1,modo:'legendario',secretoComun:'6789',jugador_1:player(host,'Host'),jugador_2:empty}));
  await allowed(await request(path+'/jugador_2',guest,'PUT',player(guest,'Guest')));
  await allowed(await request(path+'/estado',guest,'PUT','jugando'));
  await allowed(await request(path,host,'PATCH',{estado:'terminado',ganador:'jugador_1'}));
  await allowed(await request(path,guest,'PATCH',{estado:'jugando',turno:'jugador_1',ronda:1,ganador:null,secretoComun:'0123','jugador_1/intentos':null,'jugador_2/intentos':null}));
  await allowed(await request(path,host,'DELETE'));
});

async function googleIdentity(sub) {
  const postBody=new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub,email:sub+'@example.com',email_verified:true})}).toString();
  const res=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody,returnSecureToken:true})});
  assert.equal(res.ok,true,await res.clone().text());
  const {localId,idToken}=await res.json();return {uid:localId,token:idToken};
}
test('Historial privado: Google propietario, sin lectura cruzada ni reemplazo',async()=>{
  const owner=await googleIdentity('sync-owner'),other=await googleIdentity('sync-other'),anonymous=await identity();
  const path='historial_v1/'+owner.uid+'/id-1';
  const data=JSON.stringify({id:'id-1',intentos:[]});
  await denied(await request(path,null,'PUT',data));
  await denied(await request('historial_v1/'+anonymous.uid+'/id-1',anonymous,'PUT',data));
  await denied(await request(path,other,'PUT',data));
  await allowed(await request(path,owner,'PUT',data));
  await allowed(await request(path,owner,'PUT',data));
  await denied(await request(path,owner,'PUT','diferente'));
  await denied(await request(path,owner,'DELETE'));
  await denied(await request(path,other));
  await denied(await request('historial_v1',owner));
  await allowed(await request('historial_v1/'+owner.uid,owner));
  await denied(await request('historial_v1/'+owner.uid+'/bad!id',owner,'PUT',data));
});
