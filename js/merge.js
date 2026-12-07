// Junção de dados entre aparelhos. Usado pelo servidor e pelo navegador.
const uniao=(x,y,key)=>{const s=new Map();[...(x||[]),...(y||[])].forEach(e=>s.set(key(e),e));return[...s.values()].sort((p,q)=>p.t>q.t?1:p.t<q.t?-1:0)};
// Um registro: vale o mais recente; histórico e mensagens são somados.
function mergeReg(o,c){
 const n={...((c.u||0)>=(o.u||0)?c:o)};
 if(o.hist||c.hist)n.hist=uniao(o.hist,c.hist,e=>e.t+e.txt);
 if(o.msgs||c.msgs)n.msgs=uniao(o.msgs,c.msgs,e=>e.t+e.de+e.txt);
 return n}
function merge(a,b){
 a=a||{};b=b||{};
 const out={...b,...a};
 for(const k of['convidados']){const m=new Map();[...(a[k]||[]),...(b[k]||[])].forEach(x=>m.set(x.id,x));out[k]=[...m.values()]}
 for(const k of['pessoas','chamados','limpezas','quartos','presencas','catalogo','modelos','assinatura','imoveis','tipos','ambientes','sugestoes','auditoria','leituras','equipamentos','planos','contratos','estoque','movs','regras','liberacoes','hospedagens','pecas','lancamentos','despesas','compras','ferramentas','arquivos']){
  const m=new Map((a[k]||[]).map(c=>[c.id,c]));
  for(const c of b[k]||[]){
   const o=m.get(c.id);m.set(c.id,o?mergeReg(o,c):c)}
  out[k]=[...m.values()].sort((x,y)=>((y.cr||0)-(x.cr||0))||(x.id<y.id?-1:1))}
 out.seq=Math.max(a.seq||1,b.seq||1);
 return out}
if(typeof module!=='undefined')module.exports={merge,mergeReg};
