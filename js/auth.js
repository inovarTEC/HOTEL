// Conta e sessão. A sessão é um cookie HttpOnly: o JavaScript nunca vê o token.
const Auth=(()=>{
const KS='hoteltask.sessao';
const call=async(method,path,body)=>{
 const r=await fetch(path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
 let j={};try{j=await r.json()}catch(e){}
 return{ok:r.ok,status:r.status,j}};
const guarda=s=>{try{localStorage.setItem(KS,JSON.stringify(s))}catch(e){}};
const cache=()=>{try{return JSON.parse(localStorage.getItem(KS)||'null')}catch(e){return null}};
return{
 cache,
 // st: ok (entrou), anon (precisa entrar), offline (sem internet), erro (servidor)
 async me(){try{const r=await call('GET','/api/me');
  if(r.ok){const s={uid:r.j.user.person_id,role:r.j.user.role,hid:r.j.hotel.id,hotel:r.j.hotel.nome,login:r.j.user.login,plano:r.j.plano};guarda(s);return{st:'ok',...s}}
  if(r.status===401||r.status===403)return{st:'anon',erro:r.j.error};
  return{st:'erro'}}catch(e){return{st:'offline'}}},
 checkout:(tier,period)=>call('POST','/api/checkout',{tier,period}),
 login:(login,senha)=>call('POST','/api/login',{login,senha}),
 registrar:d=>call('POST','/api/hotel',d),
 confirmar:token=>call('POST','/api/confirmar',{token}),
 reenviar:()=>call('POST','/api/reenviar'),
 corrigirEmail:email=>call('POST','/api/email',{email}),
 esqueci:email=>call('POST','/api/esqueci',{email}),
 redefinir:(token,senha)=>call('POST','/api/redefinir',{token,senha}),
 aceitar:(codigo,senha)=>call('POST','/api/aceitar-acesso',{codigo,senha}),
 senha:(atual,nova)=>call('POST','/api/senha',{atual,nova}),
 acessos:()=>call('GET','/api/acessos'),
 criarAcesso:(person_id,login)=>call('POST','/api/acessos',{person_id,login}),
 novoCodigo:(person_id,login)=>call('POST','/api/acessos/novo-codigo',{person_id,login}),
 async sair(){try{await call('POST','/api/logout')}catch(e){}try{localStorage.removeItem(KS)}catch(e){}}
}})();
