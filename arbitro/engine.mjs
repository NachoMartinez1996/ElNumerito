// Motor puro, sin Firebase ni acceso a datos del cliente fuera de la acción.
export const TTL=24*60*60*1000;
export class GameError extends Error {constructor(message,status=400){super(message);this.status=status;}}
const fail=(message,status)=>{throw new GameError(message,status);};
const valid=n=>typeof n==='string'&&/^\d{4}$/.test(n)&&new Set(n).size===4;
const other=r=>r==='jugador_1'?'jugador_2':'jugador_1';
const player=(uid,nombre)=>({uid,nombre,secreto:null,listo:false,intentos:[]});
const role=(s,uid)=>s.jugador_1.uid===uid?'jugador_1':s.jugador_2?.uid===uid?'jugador_2':null;
function name(n){if(typeof n!=='string'||!n.trim()||n.trim().length>12)fail('Nombre inválido');return n.trim();}
export function randomSecret(){
  const pool=[...'0123456789'];let out='';
  for(let i=0;i<4;i++){let b;do{b=crypto.getRandomValues(new Uint8Array(1))[0];}while(b>=Math.floor(256/pool.length)*pool.length);out+=pool.splice(b%pool.length,1)[0];}
  return out;
}
export function score(secret,guess){let buenos=0,regulares=0;for(let i=0;i<4;i++){if(secret[i]===guess[i])buenos++;else if(secret.includes(guess[i]))regulares++;}return {buenos,regulares};}
export function view(s,uid){
  const r=role(s,uid);if(!r)fail('Sala no disponible',404);
  const out={modo:s.modo,estado:s.estado,turno:s.turno,ronda:s.ronda,ganador:s.ganador,version:s.version,partida:s.partida,rol:r};
  for(const k of ['jugador_1','jugador_2']){
    const p=s[k];if(!p){out[k]=null;continue;}
    out[k]={nombre:p.nombre,listo:p.listo};
    // En legendario, ver los intentos del otro durante la partida facilitaría acertar.
    if(s.modo!=='legendario'||k===r||s.estado==='terminado')out[k].intentos=p.intentos.map(i=>({...i}));
    if(s.modo!=='legendario'&&(k===r||s.estado==='terminado'))out[k].secreto=p.secreto;
  }
  if(s.modo==='legendario'&&s.estado==='terminado')out.secretoComun=s.secretoComun;
  return out;
}
export function step(previous,uid,a,now=Date.now(),generate=randomSecret){
  if(!uid||!a||typeof a!=='object')fail('Acción inválida');
  if(!previous){
    if(a.tipo!=='crear')fail('Sala no disponible',404);
    if(!['normal','legendario'].includes(a.modo))fail('Modo inválido');
    return {modo:a.modo,estado:'esperando',turno:'jugador_1',ronda:1,ganador:null,version:1,partida:1,vence:now+TTL,jugador_1:player(uid,name(a.nombre)),jugador_2:null,secretoComun:a.modo==='legendario'?generate():null};
  }
  if(previous.vence<=now)fail('Sala vencida',404);
  if(a.tipo==='crear')fail('Código ocupado',409);
  const s=structuredClone(previous),r=role(s,uid);
  if(a.tipo==='unirse'){
    if(r)return previous;
    if(s.estado!=='esperando'||s.jugador_2)fail('Sala no disponible',404);
    s.jugador_2=player(uid,name(a.nombre));
    if(s.modo==='legendario'){s.jugador_1.listo=s.jugador_2.listo=true;s.estado='jugando';}
    else s.estado='configurando';
  }else{
    if(!r)fail('Sala no disponible',404);
    if(a.tipo==='consultar')return previous;
    if(a.version!==s.version)fail('Estado desactualizado; recuperá la sala',409);
    const p=s[r];
    if(a.tipo==='secreto'){
      if(s.modo!=='normal'||!['esperando','configurando'].includes(s.estado)||p.listo||!valid(a.numero))fail('Número o estado inválido');
      p.secreto=a.numero;
    }else if(a.tipo==='listo'){
      if(s.modo!=='normal'||s.estado!=='configurando'||!p.secreto)fail('No podés confirmar todavía');
      p.listo=true;
      if(s.jugador_1.listo&&s.jugador_2.listo)s.estado='jugando';
    }else if(a.tipo==='intento'){
      if(!['jugando','ultima_chance'].includes(s.estado)||s.turno!==r||!valid(a.numero))fail('Intento inválido o fuera de turno');
      if(p.intentos.length>=200)fail('Límite de intentos alcanzado');
      const op=s[other(r)],target=s.modo==='legendario'?s.secretoComun:op.secreto;
      const result=score(target,a.numero);p.intentos.push({numero:a.numero,...result});
      if(s.estado==='ultima_chance'){s.estado='terminado';s.ganador=result.buenos===4?'empate':other(r);}
      else if(result.buenos===4){
        if(r==='jugador_1'&&op.intentos.length<s.ronda){s.estado='ultima_chance';s.turno='jugador_2';}
        else{s.estado='terminado';s.ganador=r;}
      }else if(p.intentos.length>=200&&r==='jugador_2'){s.estado='terminado';s.ganador='empate';}
      else {s.turno=other(r);if(r==='jugador_2')s.ronda++;}
    }else if(a.tipo==='revancha'){
      if(s.estado!=='terminado'||!s.jugador_2)fail('La partida no terminó');
      s.partida++;s.ronda=1;s.turno='jugador_1';s.ganador=null;
      for(const k of ['jugador_1','jugador_2']){s[k].intentos=[];s[k].secreto=null;s[k].listo=s.modo==='legendario';}
      s.estado=s.modo==='legendario'?'jugando':'configurando';s.secretoComun=s.modo==='legendario'?generate():null;
    }else if(a.tipo==='abandonar'){
      // Cierre explícito; no se registra como victoria ni se exponen secretos.
      s.estado='cerrado';s.ganador=null;s.vence=now+60_000;s.version++;return s;
    }else fail('Acción desconocida');
  }
  s.version++;s.vence=now+TTL;return s;
}
