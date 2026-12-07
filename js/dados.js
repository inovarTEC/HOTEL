// Camada única de dados do aparelho. Tudo grava primeiro aqui; o envio ao servidor é em lote,
// só com os registros que mudaram, e o que não foi enviado fica numa fila guardada no aparelho.
const Dados=(()=>{
const K='hoteltask.v3',KH='hoteltask.hid',KV='hoteltask.ver',KF='hoteltask.fila',seen={};
const LISTS=['pessoas','chamados','limpezas','quartos','presencas','catalogo','modelos','assinatura','imoveis','tipos','ambientes','sugestoes','auditoria','leituras','equipamentos','planos','contratos','estoque','movs','regras','liberacoes','hospedagens','pecas','lancamentos','despesas','compras','ferramentas','arquivos'];
const REG=[...LISTS,'convidados'],LOTE=3e6,ESPERA=8000,TENTAR=30000;
const vazio=()=>{const d={hotel:{nome:''},locais:[],seq:1,convidados:[]};LISTS.forEach(k=>{d[k]=[]});return d};
const fix=d=>{const v=vazio();Object.keys(v).forEach(k=>{if(d[k]===undefined)d[k]=v[k]});return d};
const chave=(k,c)=>k+'|'+c.id,json=c=>JSON.stringify({...c,u:0,sv:0});
let ver=-1,fila={},bloqueado=false,onPlano=()=>{},enviando=null,lsOk=true,cb=()=>{},onAuth=()=>{},onErro=()=>{},onStatus=()=>{},hook=()=>{},timer=null,guest=null,atual=null;
const pendentes=()=>Object.keys(fila).length;
const salvaFila=()=>{if(!guest)try{localStorage.setItem(KF,JSON.stringify(fila))}catch(e){}onStatus(pendentes())};
const mark=db=>REG.forEach(k=>(db[k]||[]).forEach(c=>{seen[chave(k,c)]=json(c)}));
const stamp=db=>REG.forEach(k=>(db[k]||[]).forEach(c=>{const j=json(c);if(seen[chave(k,c)]!==j){c.u=Date.now();seen[chave(k,c)]=j;fila[chave(k,c)]=1}}));
const ls=db=>{if(guest)return;try{localStorage.setItem(K,JSON.stringify(db));lsOk=true}catch(e){lsOk=false;console.warn('Armazenamento cheio',e)}};
const persisteVer=()=>{if(!guest&&lsOk)try{localStorage.setItem(KV,String(ver))}catch(e){}};
const req=(m,u,b)=>fetch(u,{method:m,credentials:'same-origin',headers:b?{'Content-Type':'application/json'}:{},body:b?JSON.stringify(b):undefined});
const perdeu=r=>r.status===401||r.status===403;
const agenda=(db,ms)=>{clearTimeout(timer);timer=setTimeout(()=>push(db),ms)};
// Junta o que veio do servidor (inteiro ou só o que mudou) com o que está no aparelho.
function aplica(db,parcial){const m=merge(parcial,db);hook(m);if(JSON.stringify(db)===JSON.stringify(m))return false;Object.keys(db).forEach(k=>delete db[k]);Object.assign(db,m);mark(db);ls(db);cb();return true}
const restaura=env=>{fila={...env,...fila}};
async function envia(db){
 const chaves=Object.keys(fila),mud={},env={};let tam=0;
 for(const x of chaves){const i=x.indexOf('|'),k=x.slice(0,i),id=x.slice(i+1),r=(db[k]||[]).find(c=>c.id===id);
  if(!r){delete fila[x];continue}
  const t=JSON.stringify(r).length;if(tam&&tam+t>LOTE)break;tam+=t;(mud[k]=mud[k]||[]).push(r);env[x]=1;delete fila[x]}
 salvaFila();
 let ok=false;
 try{const r=await req('POST','/api/sync',{desde:ver,mudancas:mud,seq:db.seq});
  if(perdeu(r)){restaura(env);onAuth()}
  else{const j=await r.json().catch(()=>({}));
   if(r.ok){aplica(db,j.db);ver=j.ver;persisteVer();ok=true}
   else if(r.status===402&&j.code==='plano_vencido'){restaura(env);bloqueado=true;onPlano(j)}
   else if(r.status>=500||r.status===429)restaura(env);
   else if(j.error)onErro(j.error)}}
 catch(e){restaura(env)}
 salvaFila();
 if(pendentes())agenda(db,ok?800:TENTAR);
 return ok}
function push(db){if(guest)return pushConvidado(db);if(bloqueado)return Promise.resolve(false);if(enviando)return enviando;enviando=envia(db).finally(()=>{enviando=null});return enviando}
async function pushConvidado(db){
 try{const r=await req('POST','/api/convite',{token:guest,chamado:db.chamados[0]});
  const j=await r.json().catch(()=>({}));if(!r.ok){if(j.error)onErro(j.error);return false}
  const m=fix(j.db);if(JSON.stringify(db)!==JSON.stringify(m)){Object.keys(db).forEach(k=>delete db[k]);Object.assign(db,m);cb()}return true}catch(e){return false}}
async function pull(db){if(guest)return true;
 try{const rv=await req('GET','/api/ver');if(perdeu(rv)){onAuth();return false}
  const v=await rv.json();if(v.ver===ver)return true;
  const rd=await req('GET','/api/db?desde='+ver);if(perdeu(rd)){onAuth();return false}
  const j=await rd.json();aplica(db,j.db);ver=j.ver;persisteVer();return true}catch(e){return false}}
if(typeof window!=='undefined'){
 window.addEventListener('online',()=>{if(atual&&pendentes())push(atual)});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&atual&&pendentes())push(atual)})}
return{
 vazio,mark,pull,pendentes,
 onChange(f){cb=f},onAuth(f){onAuth=f},onErro(f){onErro=f},onStatus(f){onStatus=f},onPlano(f){onPlano=f},
 // Plano renovado: volta a enviar o que ficou na fila.
 liberar(db){bloqueado=false;return push(db)},onApply(f){hook=f},
 // Depois do login: se o aparelho tinha dados de outro hotel, apaga antes de carregar.
 entrar(hid){let d=null;
  try{if(localStorage.getItem(KH)!==hid){[K,KV,KF].forEach(x=>localStorage.removeItem(x))}localStorage.setItem(KH,hid);
   const s=localStorage.getItem(K);if(s)d=JSON.parse(s);
   ver=d?(+localStorage.getItem(KV)||-1):-1;fila=d?JSON.parse(localStorage.getItem(KF)||'{}'):{}}catch(e){d=null;ver=-1;fila={}}
  d=fix(d||vazio());hook(d);mark(d);atual=d;onStatus(pendentes());return d},
 limpar(){ver=-1;fila={};[K,KH,KV,KF].forEach(x=>{try{localStorage.removeItem(x)}catch(e){}})},
 save(db){if(!guest)stamp(db);atual=db;ls(db);salvaFila();clearTimeout(timer);timer=setTimeout(()=>push(db),guest?150:ESPERA)},
 // Envia tudo o que está na fila e espera terminar. Devolve true se não sobrou nada.
 async agora(db){atual=db;clearTimeout(timer);for(let i=0;i<20&&pendentes();i++){if(!(await push(db)))break}if(enviando)await enviando;return pendentes()===0},
 async force(db){ver=-1;return pull(db)},
 // Link de convidado: carrega só o chamado do link, sem guardar nada no aparelho.
 async convite(token){guest=token;try{const r=await req('GET','/api/convite?token='+encodeURIComponent(token));if(!r.ok)return null;return fix((await r.json()).db)}catch(e){return null}}
};
})();
