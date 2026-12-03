// Minimax exacto por jugada; la primera jugada es simétrica por permutación de dígitos.
// En empates: priorizar candidato compatible, luego menor suma de cuadrados, luego orden de entrada.
export function elegirMinimax(intentos,candidatos,numeros) {
  if (!candidatos.length) return null;
  if(candidatos.length===1)return {numero:candidatos[0],suma:1,peor:1,esperado:1,compatible:true};
  const usados=new Set(intentos.map(t=>t.numero));
  const conjunto=new Set(candidatos);
  const datos=n=>({numero:n,mascara:[...n].reduce((m,d)=>m|(1<<Number(d)),0),codigo:Number.parseInt(n,16)});
  const opciones=candidatos.map(datos);
  const propuestas=intentos.length?numeros.filter(n=>!usados.has(n)): [candidatos[0]];
  const contar=new Uint8Array(1024);
  for(let i=1;i<1024;i++)contar[i]=contar[i>>1]+(i&1);
  let mejor=null;
  const grupos=new Uint16Array(25);
  for(const numero of propuestas){
    const p=datos(numero);
    grupos.fill(0);
    let peor=0;
    for(const c of opciones){
      const x=c.codigo^p.codigo;
      const b=Number((x&15)===0)+Number((x&240)===0)+Number((x&3840)===0)+Number((x&61440)===0);
      const r=contar[c.mascara&p.mascara]-b;
      const n=++grupos[b*5+r];
      if(n>peor)peor=n;
      if(mejor&&peor>mejor.peor)break;
    }
    if(mejor&&peor>mejor.peor)continue;
    const compatible=conjunto.has(numero);
    const suma=grupos.reduce((a,n)=>a+n*n,0);
    if(!mejor||peor<mejor.peor||(peor===mejor.peor&&(Number(compatible)>Number(mejor.compatible)||(compatible===mejor.compatible&&suma<mejor.suma)))){
      mejor={numero,suma,peor,esperado:suma/candidatos.length,compatible};
    }
    if(mejor.peor===1&&mejor.compatible)break;
  }
  return mejor;
}
