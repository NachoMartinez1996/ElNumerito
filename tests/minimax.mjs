import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elegirMinimax } from '../minimax.mjs';
test('Minimax resuelve los 5040 secretos en siete intentos o menos', () => {
  const numeros=[];
  for(let i=0;i<10000;i++){
    const n=String(i).padStart(4,'0');
    if(new Set(n).size===4)numeros.push(n);
  }
  function score(s,t){
    let b=0,r=0;
    for(let i=0;i<4;i++)if(s[i]===t[i])b++;else if(s.includes(t[i]))r++;
    return b*5+r;
  }
  const counts={};
  function recorrer(cs,prev){
    assert.ok(prev.length<7,'Una rama superó los siete intentos');
    const g=elegirMinimax(prev,cs,numeros);
    assert.ok(g);
    const grupos=new Map();
    for(const c of cs){
      const s=score(c,g.numero);
      if(s===20){counts[prev.length+1]=(counts[prev.length+1]||0)+1;continue;}
      if(!grupos.has(s))grupos.set(s,[]);
      grupos.get(s).push(c);
    }
    for(const [s,grupo] of grupos)recorrer(grupo,[...prev,{numero:g.numero,buenos:Math.floor(s/5),regulares:s%5}]);
  }
  recorrer(numeros,[]);
  assert.deepEqual(counts,{1:1,2:3,3:44,4:558,5:2218,6:2043,7:173});
});
