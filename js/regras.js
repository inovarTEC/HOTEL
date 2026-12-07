// Regras do chamado: status, prioridade e transições.
const R={
 STATUS:{aberto:'Aguardando supervisor',recusado:'Recusado, reatribuir',atribuido:'Aguardando aceite',aceito:'Aceito',andamento:'Em andamento',aprovacao:'Aguardando aprovação',concluido:'Concluído'},
 PRIO:{1:'Urgente',2:'Alta',3:'Programada'},
 nome:(db,id)=>(db.pessoas.concat(db.convidados||[]).find(p=>p.id===id)||{nome:'—'}).nome,
 NIVEL:{completo:'executar, conversar e anexar nota',comunicar:'executar e conversar',executar:'apenas executar'},
 log(c,txt,quem){c.hist.push({t:new Date().toISOString(),txt,quem})},
 criar(db,{local,cat,item,desc,foto,autor,id}){
  const k=db.catalogo.find(x=>x.id===cat),it=k.itens[item],mt=R.meta(k.id,it.n),eq=mt.eq&&(db.equipamentos||[]).find(e=>e.local===local&&e.tipo===mt.eq&&e.ativo!==false);
  const c={id:id||'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),cr:Date.now(),local,cat:k.nome,esp:it.esp||mt.esp,equip:eq?eq.id:null,problema:it.n,prio:it.p,desc:desc||'',foto:foto||null,autor,status:'aberto',responsavel:null,horario:null,msgs:[],hist:[]};
  R.log(c,'Registrou o problema',autor);if(c.prio===1&&R.regra(db,'urg_bloq',false)&&db.quartos.some(q=>q.id===local)){c.bloqueia=true;R.log(c,'Quarto bloqueado automaticamente por urgência',null)}db.chamados.unshift(c);R.autoAtribuir(db,c);return c},
 atribuir(db,c,resp,prio,hora,q,data){c.data=data||null;c.responsavel=resp;c.prio=+prio;c.horario=hora;c.status='atribuido';R.log(c,`Atribuiu a ${R.nome(db,resp)} para as ${hora}`,q)},
 aceitar(c,q){c.status='aceito';R.log(c,'Aceitou o chamado',q)},
 recusar(c,q,m){c.status='recusado';c.responsavel=null;c.horario=null;R.log(c,'Não consegue atender: '+m,q)},
 iniciar(c,q){c.status='andamento';R.log(c,'Iniciou o serviço',q)},
 concluir(c,q,t){c.status='aprovacao';R.log(c,'Concluiu: '+(t||'sem detalhes'),q)},
 aprovar(c,q){c.status='concluido';R.log(c,'Aprovou o serviço',q)},
 corrigir(c,q,t){c.status='andamento';R.log(c,'Pediu correção: '+t,q)},
 msg(c,q,t){c.msgs.push({de:q,txt:t,t:new Date().toISOString()})},
 DIAS3:['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'],
 SIT:{presente:'Presente',atrasado:'Atrasado',nao_registrou:'Ainda não registrou',a_chegar:'Turno ainda não começou',folga:'Folga',saida:'Saída registrada',ausencia:'Ausência informada'},
 FUNCOES:[{t:'Camareira',p:'funcionario'},{t:'Recepcionista',p:'recepcao'},{t:'Auxiliar de limpeza',p:'funcionario'},{t:'Supervisor(a)',p:'supervisor'},{t:'Gerente',p:'gerente'},{t:'Eletricista',p:'profissional',e:['eletrica']},{t:'Encanador',p:'profissional',e:['hidraulica']},{t:'Refrigerista',p:'profissional',e:['ar']},{t:'Técnico de TV e internet',p:'profissional',e:['tv']},{t:'Piscineiro',p:'profissional',e:['piscina']},{t:'Faz-tudo',p:'profissional',e:['eletrica','hidraulica','moveis','tv']}],
 dia:d=>{const z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())},
 escalaDe:p=>({dias:p.dias||[1,2,3,4,5],ini:p.ini||'08:00',fim:p.fim||'17:00'}),
 diasTxt:e=>e.dias.map(i=>R.DIAS3[i]).join(', ')||'sem dias',
 prc(db,p,d){const id='pr_'+p.id+'_'+d;let x=db.presencas.find(y=>y.id===id);if(!x){x={id,pessoa:p.id,data:d,entrada:null,saida:null,aus:false,just:'',cr:Date.now()};db.presencas.push(x)}return x},
 entrada(db,p,iso,just){const w=R.turnoJanela(db,p),x=R.prc(db,p,w?w.dia:R.dia(new Date()));x.entrada=iso||new Date().toISOString();x.saida=null;x.aus=false;if(just)x.just=just},
 saida(db,p){const w=R.turnoJanela(db,p);R.prc(db,p,w?w.dia:R.dia(new Date())).saida=new Date().toISOString()},
 ausencia(db,p,f){R.prc(db,p,R.dia(new Date())).aus=f},
 situacao(db,p,now=new Date()){
  const hoje=R.dia(now),pr=R.presencaDe(db,p,now),e=R.escalaDe(p),lim=new Date(new Date(hoje+'T'+e.ini+':00').getTime()+10*60000);
  if(pr&&pr.aus)return 'ausencia';if(pr&&pr.saida)return 'saida';
  if(pr&&pr.entrada)return new Date(pr.entrada)>lim?'atrasado':'presente';
  if(!e.dias.includes(now.getDay()))return 'folga';
  return now>lim?'nao_registrou':'a_chegar'},
 cadastrar(db,nome,idx,contato){const f=R.FUNCOES[idx];db.pessoas.push({id:'p'+Date.now().toString(36),nome,papel:f.p,titulo:f.t,esp:f.e,contato,dias:[1,2,3,4,5],ini:'08:00',fim:'17:00',cr:1})},
 lido(db,uid,c){const l=(db.leituras||[]).find(x=>x.id==='lt_'+uid+'_'+c.id);return l?l.t:0},
 novos(db,uid,c){const lr=Math.max(R.lido(db,uid,c),Date.now()-3*864e5);return(c.msgs||[]).filter(m=>m.de!==uid&&Date.parse(m.t)>lr).length+(c.hist||[]).filter(h=>h.quem!==uid&&Date.parse(h.t)>lr).length},
 marcarLido(db,uid,c){if(R.novos(db,uid,c)===0)return false;db.leituras=db.leituras||[];const id='lt_'+uid+'_'+c.id;let l=db.leituras.find(x=>x.id===id);if(!l){l={id,pessoa:uid,ref:c.id,t:0,cr:Date.now()};db.leituras.push(l)}l.t=Date.now();return true},
 slot(db,p,now=new Date()){const e=R.escalaDe(p),z=n=>String(n).padStart(2,'0'),hh=d=>z(d.getHours())+':'+z(d.getMinutes());
  for(let i=0;i<7;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i);if(!e.dias.includes(d.getDay()))continue;
   const dia=R.dia(d),fim=new Date(dia+'T'+e.fim+':00');let t=new Date(dia+'T'+e.ini+':00');
   if(i===0&&now.getTime()+15*6e4>t.getTime())t=new Date(now.getTime()+15*6e4);
   db.chamados.filter(c=>c.responsavel===p.id&&c.status!=='concluido'&&c.horario&&(c.data||R.dia(now))===dia).sort((a,b)=>a.horario<b.horario?-1:1).forEach(c=>{const x=new Date(dia+'T'+c.horario+':00'),fx=new Date(x.getTime()+30*6e4);if(fx>t&&x<new Date(t.getTime()+30*6e4))t=fx});
   if(t<fim)return{data:dia,hora:hh(t)}}
  return null},
 sugerirProf(db,c){let cand=db.pessoas.filter(p=>p.papel==='profissional'&&p.ativo!==false&&(p.esp||[]).includes(c.esp));if(!cand.length)cand=db.pessoas.filter(p=>p.papel==='profissional'&&p.ativo!==false&&(p.esp||[]).length>=3);if(!cand.length)return null;
  const pen={presente:0,atrasado:0,a_chegar:1,nao_registrou:2},sc=p=>(pen[R.situacao(db,p)]??5)*10+db.chamados.filter(x=>x.responsavel===p.id&&x.status!=='concluido').length;
  const p=cand.slice().sort((a,b)=>sc(a)-sc(b))[0];return{p,slot:R.slot(db,p)}},
 EQUIP:{ar:{nome:'Ar-condicionado',un:'BTUs',esp:'ar'},tv:{nome:'TV',un:'pol',esp:'tv'},frigobar:{nome:'Frigobar ou geladeira',un:'L',esp:'eletrica'},chuveiro:{nome:'Chuveiro elétrico',un:'W',esp:'eletrica'},bomba:{nome:'Bomba de piscina',un:'cv',esp:'piscina'},outro:{nome:'Outro equipamento',un:'',esp:'moveis'}},
 PREV:{ar:[['Limpeza de filtros',30,'ar'],['Higienização completa',180,'ar']],chuveiro:[['Revisão de resistência e conexões',180,'eletrica']],bomba:[['Revisão da bomba e do filtro',30,'piscina']],frigobar:[['Limpeza e verificação do frigobar',180,'eletrica']],tv:[],outro:[]},
 DIAG:{ar:['O controle tem pilha e está apontado para o aparelho','O disjuntor do ar-condicionado está ligado','Há água pingando ou o filtro está sujo'],eletrica:['Outras tomadas e luzes do quarto funcionam','O disjuntor não está desarmado'],tv:['A TV está na entrada (HDMI ou antena) correta','O controle tem pilha'],hidraulica:['O registro está aberto']},
 meta(cat,n){let esp=cat,eq=null;if(cat==='ar')eq='ar';if(cat==='tv'&&/TV|Controle/.test(n))eq='tv';if(cat==='eletrica'&&/Chuveiro/.test(n))eq='chuveiro';if(cat==='piscina'){if(/Bomba/.test(n))eq='bomba';if(/Ilumina/.test(n))esp='eletrica'}return{esp,eq}},
 somaDias(iso,n){const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return R.dia(d)},
 fdata:d=>d?d.split('-').reverse().join('/'):'',
 diasAte(iso){return Math.round((new Date(iso+'T12:00:00')-new Date(R.dia(new Date())+'T12:00:00'))/864e5)},
 estadoPlano(p){const h=R.dia(new Date());return p.proxima<h?'atrasada':p.proxima<=R.somaDias(h,15)?'breve':'ok'},
 estadoContrato(c){const d=R.diasAte(c.venc);return d<0?'vencido':d<=(c.aviso||30)?'breve':'ok'},
 garantiaTxt(e){return e.garantia?(e.garantia<R.dia(new Date())?'vencida em ':'até ')+R.fdata(e.garantia):'não informada'},
 recorrencia(db,eid){return db.chamados.filter(c=>c.equip===eid&&!c.plano&&(c.cr||0)>Date.now()-180*864e5).length>=3},
 criarEquip(db,{local,tipo,marca,modelo,spec,instalacao,garantia}){const id='eq_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),h=R.dia(new Date());
  const e={id,local,tipo,marca,modelo,spec,instalacao,garantia,ativo:true,cr:Date.now()};db.equipamentos.push(e);
  (R.PREV[tipo]||[]).forEach(([s,dias,esp],i)=>db.planos.push({id:'pl_'+id+'_'+i,equip:id,servico:s,dias,esp,ultima:null,proxima:R.somaDias(h,dias),ativo:true,cr:Date.now()}));return e},
 gerarPrev(db,p,q){const e=db.equipamentos.find(x=>x.id===p.equip);if(!e||db.chamados.some(c=>c.plano===p.id&&c.status!=='concluido'))return null;
  const c={id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),cr:Date.now(),local:e.local,cat:R.EQUIP[e.tipo].nome,esp:p.esp,equip:e.id,plano:p.id,problema:p.servico,prio:3,desc:'Manutenção preventiva programada.',foto:null,autor:q,status:'aberto',responsavel:null,horario:null,msgs:[],hist:[]};
  R.log(c,'Gerou a tarefa preventiva',q);db.chamados.unshift(c);R.autoAtribuir(db,c);return c},
 fechaPlano(db,c){if(!c.plano)return;const p=db.planos.find(x=>x.id===c.plano);if(p){p.ultima=R.dia(new Date());p.proxima=R.somaDias(p.ultima,p.dias)}},
 REGRAS_DEF:{limite_valor:300,auto_atrib:false,urg_bloq:false,alvo_diaria:25,alvo_checkout:40,alvo_preparacao:15,alvo_posmanut:20,urg_min:15,insp_min:30,verif_sempre:true,turno_ativo:false,turno_antes:30,turno_depois:30,janela_min:60,saida_atraso:15,peca_pago:'hotel'},
 regra(db,id,d){const x=(db.regras||[]).find(r=>r.id===id);return x?x.v:d},
 setRegra(db,id,v){db.regras=db.regras||[];let x=db.regras.find(r=>r.id===id);if(!x){x={id,v,cr:Date.now()};db.regras.push(x)}x.v=v},
 valor(v){v=String(v||'');return v.includes(',')?parseFloat(v.replace(/\./g,'').replace(',','.'))||0:parseFloat(v)||0},
 RESTRITOS:['funcionario','profissional','recepcao'],
 liberado(db,pid,now=new Date()){return(db.liberacoes||[]).some(l=>l.pessoa===pid&&l.ate>now.toISOString())},
 liberarAcesso(db,pid,horas,quem){const ate=new Date(Date.now()+horas*36e5).toISOString();db.liberacoes=db.liberacoes||[];db.liberacoes.push({id:'lb'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),pessoa:pid,ate,por:quem,cr:Date.now()});return ate},
 encerrarLiberacao(db,pid){const agora=new Date().toISOString();(db.liberacoes||[]).filter(l=>l.pessoa===pid&&l.ate>agora).forEach(l=>l.ate=agora)},
 turnoJanela(db,p,now=new Date()){const e=R.escalaDe(p),t=now.getTime(),antes=R.regra(db,'turno_antes',30)*6e4,depois=R.regra(db,'turno_depois',30)*6e4;
  for(const off of[0,-1]){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+off);if(!e.dias.includes(d.getDay()))continue;
   const dia=R.dia(d),s=new Date(dia+'T'+e.ini+':00').getTime();let en=new Date(dia+'T'+e.fim+':00').getTime();if(en<=s)en+=864e5;
   if(t>=s-antes&&t<=en+depois)return{dia,s,en}}
  return null},
 presencaDe(db,p,now=new Date()){const w=R.turnoJanela(db,p,now);for(const d of[w?w.dia:null,R.dia(now)]){if(!d)continue;const x=(db.presencas||[]).find(y=>y.id==='pr_'+p.id+'_'+d);if(x)return x}return null},
 podeEntrada(db,p,now=new Date()){if(!R.regra(db,'turno_ativo',false)||!R.RESTRITOS.includes(p.papel)||p.livre||R.liberado(db,p.id,now))return true;return !!R.turnoJanela(db,p,now)},
 acesso(db,p,now=new Date()){if(!R.regra(db,'turno_ativo',false)||!R.RESTRITOS.includes(p.papel)||p.livre)return 'turno';if(R.liberado(db,p.id,now))return 'liberado';
  const w=R.turnoJanela(db,p,now),dia=w?w.dia:R.dia(now),pr=(db.presencas||[]).find(x=>x.id==='pr_'+p.id+'_'+dia);
  if(pr&&pr.entrada&&!pr.saida&&!pr.aus&&(w||now.getTime()<=new Date(dia+'T'+R.escalaDe(p).fim+':00').getTime()+R.regra(db,'turno_depois',30)*6e4))return 'turno';return 'fora'},
 proxTurno(db,p,now=new Date()){const e=R.escalaDe(p);for(let i=0;i<8;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i);if(!e.dias.includes(d.getDay()))continue;const dia=R.dia(d);if(i===0&&now.getTime()>new Date(dia+'T'+e.fim+':00').getTime())continue;return{i,dow:d.getDay(),data:dia,ini:e.ini,fim:e.fim}}return null},
 emergencia(db,p,local,txt){const c={id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),cr:Date.now(),local,cat:'Emergência',esp:'eletrica',problema:'Emergência: '+txt,prio:1,desc:txt,foto:null,autor:p.id,status:'aberto',responsavel:null,horario:null,msgs:[],hist:[],emergencia:true};R.log(c,'Registrou uma emergência fora do turno',p.id);db.chamados.unshift(c);return c},
 FOTO_DEF:{problema:'opcional',diaria:'opcional',checkout:'obrigatoria',preparacao:'opcional',posmanut:'opcional',corretiva:'obrigatoria',preventiva:'obrigatoria'},
 FOTO_PACOTES:{simples:{problema:'nao',diaria:'nao',checkout:'opcional',preparacao:'nao',posmanut:'nao',corretiva:'opcional',preventiva:'nao'},padrao:{problema:'opcional',diaria:'opcional',checkout:'obrigatoria',preparacao:'opcional',posmanut:'opcional',corretiva:'obrigatoria',preventiva:'obrigatoria'},rigoroso:{problema:'obrigatoria',diaria:'obrigatoria',checkout:'obrigatoria',preparacao:'obrigatoria',posmanut:'obrigatoria',corretiva:'obrigatoria',preventiva:'obrigatoria'}},
 fotoReg(db,k){return R.regra(db,'foto_'+k,R.FOTO_DEF[k]||'opcional')},
 flags(db,c){const f=[],r=c.convite&&c.convite.resultado,e=c.resultado;
  if(r){const v=R.valor(r.valor);if(v>R.regra(db,'limite_valor',300))f.push('Valor acima do limite');if(v>0&&!r.nota)f.push('Sem nota fiscal')}
  const foto=(e&&e.foto)||(r&&r.foto),limpo=(e&&e.limpo)||(r&&r.limpo),sem=(e&&e.semFoto)||(r&&r.semFoto);
  if(!foto&&R.fotoReg(db,c.plano?'preventiva':'corretiva')==='obrigatoria')f.push(sem?'Sem foto: '+sem:'Sem foto do resultado');if(!limpo)f.push('Local não declarado limpo');return f},
 limpezaPos(db,c,q){const l=R.novaLimpeza(db,c.local,'posmanut',null,q);l.ref=c.id;R.log(l,'Criada após a manutenção: '+c.problema,q);return l},
 autoAtribuir(db,c){if(!R.regra(db,'auto_atrib',false))return false;const s=R.sugerirProf(db,c);if(!s||!s.slot)return false;R.atribuir(db,c,s.p.id,c.prio,s.slot.hora,null,s.slot.data);c.auto=true;R.log(c,'Atribuição automática. Revise se necessário.',null);return true},
 ordemLimp(db,a){const ch=l=>{const q=db.quartos.find(x=>x.id===l.quarto);return q&&q.chegada?q.chegada:'9999'},pt={checkout:0,preparacao:1,diaria:2};
  return a.slice().sort((x,y)=>(ch(x)<ch(y)?-1:ch(x)>ch(y)?1:0)||((pt[x.tipo]||0)-(pt[y.tipo]||0))||((y.cr||0)-(x.cr||0)))},
 MOVL:{entrada:'Entrada',baixa:'Reposição nos quartos',ajuste:'Ajuste de contagem',enviar:'Enviado à lavanderia',receber:'Recebido da lavanderia',dano:'Dano',perda:'Perda',servico:'Usado em serviço'},
 // Estoque por movimentações: o saldo é sempre a abertura (`base`) mais as movimentações. Dois aparelhos nunca sobrescrevem um ao outro.
 EFEITO:{entrada:[1,0,0,0],baixa:[-1,0,0,0],ajuste:[1,0,0,0],servico:[-1,0,0,0],enviar:[-1,1,0,0],receber:[1,-1,0,0],dano:[-1,0,1,0],perda:[-1,0,0,1]},
 saldos(e,movs){const b=e.base||{},s=[+b.q||0,+b.lav||0,+b.dan||0,+b.per||0];movs.forEach(m=>{const f=R.EFEITO[m.tipo];if(f)f.forEach((x,i)=>{s[i]+=x*(+m.qtd||0)})});return s},
 recalc(db,e){const s=R.saldos(e,db.movs.filter(m=>m.item===e.id));e.qtd=s[0];e.lav=s[1];e.dan=s[2];e.per=s[3]},
 recalcTodos(db){const por={};(db.movs||[]).forEach(m=>{(por[m.item]=por[m.item]||[]).push(m)});(db.estoque||[]).forEach(e=>{if(!e.base)return;const s=R.saldos(e,por[e.id]||[]);e.qtd=s[0];e.lav=s[1];e.dan=s[2];e.per=s[3]})},
 // Itens antigos (sem abertura): a abertura é o saldo atual menos o que as movimentações já explicam.
 migrarEstoque(db){let m=false;(db.estoque||[]).forEach(e=>{if(e.base)return;const d=R.saldos({},(db.movs||[]).filter(x=>x.item===e.id));e.base={q:(e.qtd||0)-d[0],lav:(e.lav||0)-d[1],dan:(e.dan||0)-d[2],per:(e.per||0)-d[3]};m=true});return m},
 mov(db,item,tipo,qtd,quem,ref){db.movs.push({id:'mv'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),item,tipo,qtd,quem,ref:ref||null,cr:Date.now()});const e=db.estoque.find(x=>x.id===item);if(e&&e.base)R.recalc(db,e)},
 baixo:e=>e.tipo!=='patrimonio'&&(e.min||0)>0&&e.qtd<=e.min,
 minSugerido(db,e){let t=0;db.quartos.filter(q=>q.ativo!==false).forEach(q=>R.kitDe(db,q.id).forEach(k=>{if(k.n.toLowerCase()===e.nome.toLowerCase())t+=k.q}));return t},
 baixaKit(db,l,q){if(l.baixa)return;l.itens.filter(i=>i.kit&&i.ok&&i.kn).forEach(i=>{const e=db.estoque.find(x=>x.ativo!==false&&x.tipo==='consumivel'&&x.nome.toLowerCase()===i.kn.toLowerCase());if(!e)return;const n=Math.min(e.qtd,i.kq||1);if(n>0)R.mov(db,e.id,'baixa',n,q,l.quarto)});l.baixa=true},
 excecoes(db,now=new Date()){const out=[],t=now.getTime(),mn=n=>n*6e4,rg=(k,d)=>R.regra(db,k,d),dentro=(ts,lim)=>t-ts>lim&&t-ts<3*864e5;
  db.chamados.filter(c=>c.emergencia&&['aberto','recusado'].includes(c.status)&&t-(c.cr||0)<3*864e5).forEach(c=>out.push({m:'EMERGÊNCIA: '+c.local+'. '+c.desc,go:['chamado',c.id]}));
  db.chamados.filter(c=>c.prio===1&&!c.emergencia&&['aberto','recusado'].includes(c.status)&&dentro(c.cr||0,mn(rg('urg_min',15)))).forEach(c=>out.push({m:'Urgente sem responsável: '+c.local+', '+c.problema,go:['chamado',c.id]}));
  db.chamados.filter(c=>c.status==='aceito'&&c.horario).forEach(c=>{const ini=new Date((c.data||R.dia(now))+'T'+c.horario+':00').getTime();if(dentro(ini,mn(15)))out.push({m:'Aceito e não iniciado: '+c.local+', '+c.problema+' (previsto às '+c.horario+')',go:['chamado',c.id]})});
  db.limpezas.filter(l=>['andamento','correcao'].includes(l.status)).forEach(l=>{const h=l.hist.slice().reverse().find(x=>x.txt==='Iniciou a limpeza');if(!h)return;const alvo=rg('alvo_'+l.tipo,R.REGRAS_DEF['alvo_'+l.tipo]);if(dentro(Date.parse(h.t),mn(alvo)))out.push({m:'Limpeza acima da meta de '+alvo+' min: '+l.quarto,go:['limpeza',l.id]})});
  db.limpezas.filter(l=>l.status==='inspecao').forEach(l=>{const h=l.hist.slice().reverse().find(x=>x.txt.startsWith('Finalizou'));if(h&&dentro(Date.parse(h.t),mn(rg('insp_min',30))))out.push({m:'Esperando inspeção há mais de '+rg('insp_min',30)+' min: '+l.quarto,go:['limpeza',l.id]})});
  db.limpezas.filter(l=>l.status==='pendente'&&!l.resp&&dentro(l.cr||0,mn(15))).forEach(l=>out.push({m:'Limpeza sem responsável há mais de 15 min: '+l.quarto+' ('+R.TIPO[l.tipo]+')',go:['limpeza',l.id]}));
  const fun=db.pessoas.filter(p=>p.papel==='funcionario'&&p.ativo!==false),pres=fun.filter(p=>['presente','atrasado'].includes(R.situacao(db,p,now))).length,esc=fun.filter(p=>R.escalaDe(p).dias.includes(now.getDay())).length,pend=db.limpezas.filter(l=>['pendente','andamento','correcao'].includes(l.status)).length;
  if(pend>0&&esc>0&&(pres===0||pend/pres>6))out.push({m:pres===0?'Há '+pend+' limpeza(s) e nenhuma camareira presente':pend+' limpezas para '+pres+' camareira(s) presente(s)',go:['quartos']});
  db.quartos.filter(q=>q.ativo!==false).forEach(q=>{const a=R.atual(db,q.id);if(a&&a.fim){const f=Date.parse(a.fim);if(dentro(f,mn(rg('saida_atraso',15))))out.push({m:'Saída atrasada: '+q.id+' (prevista às '+R.fh(f)+')',go:['quarto',q.id]})}
   if(R.conflitos(db,q.id))out.push({m:'Hospedagens sobrepostas: '+q.id,go:['quarto',q.id]});
   R.janelas(db,q.id).filter(j=>j.curta&&j.ate>t&&j.de<t+6*36e5).forEach(j=>out.push({m:'Janela curta ('+R.dur(j.min)+') no '+q.id+': '+R.fh(j.de)+' às '+R.fh(j.ate),go:['quarto',q.id]}))});
  const eb=db.estoque.filter(e=>e.ativo!==false&&R.baixo(e)).length;if(eb)out.push({m:eb+' item(ns) de estoque abaixo do mínimo',go:['estoque']});
  return out},
 CHECK_AREA:{
  ar:['Conferir se o aparelho liga com o controle','Verificar disjuntor e tomada','Limpar os filtros','Verificar dreno e vazamento de água','Testar frio e ventilação','Fotografar a etiqueta com modelo e BTUs'],
  eletrica:['Desligar o disjuntor antes de mexer','Identificar o ponto com defeito','Trocar lâmpada, tomada ou interruptor','Religar e testar','Conferir se há cheiro de queimado ou aquecimento'],
  hidraulica:['Fechar o registro','Localizar o vazamento ou o entupimento','Reparar ou trocar a peça','Abrir o registro e testar','Secar o local'],
  tv:['Conferir os cabos HDMI e a antena','Trocar as pilhas do controle','Reiniciar a TV','Testar canais e entradas'],
  moveis:['Identificar a peça com defeito','Ajustar ou reparar','Testar abertura e fechamento','Remover resíduos'],
  piscina:['Verificar bomba e filtro','Medir cloro e pH','Limpar o filtro e a borda','Conferir a iluminação','Registrar os produtos usados'],
  padrao:['Identificar o problema','Executar o reparo','Testar o resultado','Remover resíduos']},
 areaPadrao(esp){return R.CHECK_AREA[esp]||R.CHECK_AREA.padrao},
 areaItens(db,esp){const m=(db.modelos||[]).find(x=>x.id==='area_'+esp);return m?m.itens:R.areaPadrao(esp)},
 resolveAreas(db,p){return p.resolve||db.catalogo.map(k=>k.id)},
 seedAreas(db){db.catalogo.forEach(k=>{if(!db.modelos.some(m=>m.id==='area_'+k.id))db.modelos.push({id:'area_'+k.id,nome:'Checklist: '+k.nome,itens:[...R.areaPadrao(k.id)],u:1})})},
 seedBase(db){let m=false;
  if(!db.modelos.length){db.modelos=['diaria','checkout','preparacao'].map(id=>({id,nome:R.TIPO[id],itens:[...R.CHECK[id]],u:1}));m=true}
  const n=db.modelos.length;R.seedAreas(db);if(db.modelos.length!==n)m=true;
  if(!db.imoveis.length){const p=R.pacote('hotel',2);db.imoveis=[{id:'im1',nome:db.hotel.nome,tipo:'hotel',classe:2,u:1}];db.tipos=[{id:'tp_im1_padrao',imovel:'im1',nome:p.tipoQuarto,kit:p.kit,u:1}];db.ambientes=p.areas.map(a=>({id:'am_im1_'+R.slug(a),imovel:'im1',nome:a,u:1}));m=true}
  return m},
 assumir(db,c,pid){c.responsavel=pid;c.status='andamento';c.horario=null;c.data=null;c.auto=false;c.chk=R.areaItens(db,c.esp).map(t=>({t,ok:false}));R.log(c,'Assumiu o serviço e abriu o checklist',pid)},
 naoConsegui(db,c,q,m){c.status='aberto';c.responsavel=null;c.chk=null;R.log(c,'Não conseguiu resolver e chamou um profissional'+(m?': '+m:''),q)},
 ESPS:[['eletrica','Elétrica'],['ar','Ar-condicionado'],['hidraulica','Hidráulica'],['piscina','Piscina'],['jardim','Jardinagem'],['tv','TV e internet'],['moveis','Móveis e portas'],['limpeza','Limpeza'],['outro','Outro']],
 PECA_KW:[[/l[aâ]mpada/i,'lâmpada'],[/tomada/i,'tomada'],[/interruptor/i,'interruptor'],[/chuveiro/i,'chuveiro|resist'],[/torneira/i,'torneira|vedação'],[/descarga/i,'descarga|válvula'],[/bomba|filtro/i,'filtro|bomba'],[/ar-?cond|n[aã]o gela|n[aã]o liga|pinga/i,'filtro'],[/controle/i,'controle|pilha'],[/fechadura|porta/i,'fechadura|dobradiça']],
 norm:s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),
 pecasPara(db,c){const kw=(R.PECA_KW.find(([re])=>re.test(c.problema||''))||[])[1];if(!kw)return[];const rx=new RegExp(R.norm(kw),'i');return(db.pecas||[]).filter(p=>p.ativo!==false&&p.local===c.local&&rx.test(R.norm(p.nome)))},
 lanc(db,c,o){db.lancamentos=db.lancamentos||[];db.lancamentos.push({id:'lc'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),chamado:c.id,local:c.local,pessoa:o.pessoa||c.responsavel||null,tipo:o.tipo,desc:o.desc,qtd:o.qtd||1,valor:Math.round((o.valor||0)*100)/100,pagoPor:o.pagoPor||'hotel',pago:false,data:new Date().toISOString(),cr:Date.now()})},
 fecharMateriais(db,c,q){if(c.fechado)return;c.fechado=true;const m=c.mat;
  if(m){(m.itens||[]).forEach(it=>{const usou=+it.usou||0;if(usou<=0)return;const nomeP=it.nome||'Peça',pro=it.pago==='profissional',st=(db.estoque||[]).find(e=>e.ativo!==false&&(e.id===it.estoqueId||R.norm(e.nome)===R.norm(nomeP)));let custo=R.valor(it.valor);
    if(!pro&&st){const n=Math.min(st.qtd,usou);if(n>0)R.mov(db,st.id,'servico',n,q,c.local);if(!custo&&st.preco)custo=st.preco*usou}
    R.lanc(db,c,{tipo:'peca',desc:usou+' × '+nomeP+(it.spec?' ('+it.spec+')':''),qtd:usou,valor:custo,pagoPor:pro?'profissional':'hotel'})});
   if(m.mao>0)R.lanc(db,c,{tipo:'mao_obra',desc:'Mão de obra',valor:m.mao,pagoPor:'hotel'})}
  else{const r=c.convite&&c.convite.resultado;if(r&&R.valor(r.valor)>0)R.lanc(db,c,{tipo:'mao_obra',desc:'Serviço do convidado',valor:R.valor(r.valor),pessoa:'g'+c.convite.token.slice(0,6)})}},
 sugTxt(db,s){const a=s.alvo;
  if(a==='checklist')return 'Adicionar "'+s.n+'" ao checklist: '+(R.TIPO[s.ref]||s.ref);
  if(a==='kit'){const t=db.tipos.find(x=>x.id===s.ref);return 'Adicionar "'+s.n+'" ('+s.q+') ao kit: '+(t?t.nome:s.ref)}
  if(a==='catalogo'){const k=db.catalogo.find(x=>x.id===s.ref);return 'Adicionar "'+s.n+'" ('+R.PRIO[s.p]+') ao catálogo: '+(k?k.nome:s.ref)}
  return 'Outra mudança: '+s.obs},
 aplicarSug(db,s){
  if(s.alvo==='checklist'){const m=db.modelos.find(x=>x.id===s.ref);if(m)m.itens.push(s.n)}
  else if(s.alvo==='kit'){const t=db.tipos.find(x=>x.id===s.ref);if(t)t.kit.push({n:s.n,q:s.q,g:s.g})}
  else if(s.alvo==='catalogo'){const k=db.catalogo.find(x=>x.id===s.ref);if(k)k.itens.push({n:s.n,p:s.p})}},
 audit(db,quem,txt){db.auditoria.push({id:'a'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),quem,txt,cr:Date.now(),t:new Date().toISOString()})},
 GRUPOS:{banho:'Kit de banho',enxoval:'Enxoval',frigobar:'Frigobar',especiais:'Itens especiais'},
 TIPOS_IMOVEL:{pousada:'Pousada',hotel:'Hotel',motel:'Motel',resort:'Resort',casa:'Casa de temporada'},
 CLASSES:{1:'Classe 1: simples',2:'Classe 2: intermediária',3:'Classe 3: luxo'},
 KIT:{
  base:[['Sabonete',2,'banho'],['Papel higiênico',2,'banho'],['Toalha de banho',2,'enxoval'],['Toalha de rosto',2,'enxoval'],['Lençol casal',2,'enxoval'],['Fronha',4,'enxoval']],
  c2:[['Shampoo',2,'banho'],['Condicionador',2,'banho'],['Chinelo descartável',2,'especiais'],['Água no frigobar',2,'frigobar'],['Refrigerante no frigobar',2,'frigobar']],
  c3:[['Roupão',2,'especiais'],['Cápsula de café',4,'especiais'],['Kit amenities premium',1,'banho'],['Travesseiro extra',2,'enxoval'],['Cerveja no frigobar',2,'frigobar'],['Snack no frigobar',2,'frigobar']],
  extra:{hotel:[['Cobertor',1,'enxoval']],motel:[['Preservativo',2,'especiais'],['Lubrificante',1,'especiais'],['Toalha extra',2,'enxoval']],resort:[['Toalha de piscina',2,'enxoval']],casa:[['Pano de prato',2,'enxoval'],['Papel toalha',1,'banho']]}},
 AREAS:{pousada:[['Recepção','Área de café','Jardim'],['Piscina'],['Churrasqueira','Spa']],hotel:[['Recepção','Corredores','Restaurante','Lavanderia'],['Academia','Piscina'],['Salão de jogos','Spa']],motel:[['Recepção','Corredores','Lavanderia'],['Estacionamento'],['Área de convivência']],resort:[['Recepção','Restaurante','Piscina','Jardim','Lavanderia'],['Academia','Churrasqueira'],['Spa','Salão de jogos','Quadra']],casa:[['Sala','Cozinha','Jardim'],['Piscina','Churrasqueira'],['Academia','Sala de jogos']]},
 slug:s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_'),
 pacote(tipo,classe){const K=R.KIT,A=R.AREAS[tipo];let kit=[...K.base],areas=[...A[0]];
  if(classe>=2){kit=kit.concat(K.c2);areas=areas.concat(A[1])}if(classe>=3){kit=kit.concat(K.c3);areas=areas.concat(A[2])}
  kit=kit.concat(K.extra[tipo]||[]);return{tipoQuarto:'Quarto '+['Standard','Superior','Luxo'][classe-1],kit:kit.map(([n,q,g])=>({n,q,g})),areas}},
 tipoDe:q=>(q&&q.tipo)||'tp_im1_padrao',
 kitDe(db,id){const q=(db.quartos||[]).find(x=>x.id===id),t=q&&(db.tipos||[]).find(x=>x.id===R.tipoDe(q));return t?t.kit:[]},
 criarImovel(db,nome,tipo,classe){const id='im'+Date.now().toString(36),p=R.pacote(tipo,classe);db.imoveis.push({id,nome,tipo,classe});db.tipos.push({id:'tp_'+id+'_padrao',imovel:id,nome:p.tipoQuarto,kit:p.kit});p.areas.forEach(n=>db.ambientes.push({id:'am_'+id+'_'+R.slug(n),imovel:id,nome:n}));return id},
 padraoTipo(db,t){const im=db.imoveis.find(i=>i.id===t.imovel);t.kit=R.pacote(im.tipo,im.classe).kit.map(k=>({...k}))},
 fmt(iso){const d=new Date(iso),z=n=>String(n).padStart(2,'0');return z(d.getDate())+'/'+z(d.getMonth()+1)+' às '+z(d.getHours())+':'+z(d.getMinutes())},
 prontoEm(db,id){const s=R.statusQuarto(db,id);if(s==='liberado')return 'Agora';if(s==='ocupado')return 'Ocupado';
  if(s==='manutencao'){const m=db.chamados.filter(c=>c.local===id&&c.bloqueia&&c.status!=='concluido'&&c.libera).map(c=>c.libera).sort().pop();return m?'Previsto '+R.fmt(m):'Sem previsão'}
  return 'Em preparação'},
 risco(db,id,now=new Date()){const s=R.statusQuarto(db,id),q=db.quartos.find(x=>x.id===id),ch=q&&q.chegada?new Date(q.chegada):null,out=[];
  if(s==='manutencao'){const m=db.chamados.filter(c=>c.local===id&&c.bloqueia&&c.status!=='concluido'&&c.libera).map(c=>c.libera).sort().pop();
   if(m&&new Date(m)<now)out.push('Previsão de liberação atrasada');
   if(ch&&ch>now&&(!m||new Date(m)>ch))out.push(m?'Manutenção termina depois da chegada':'Chegada marcada e manutenção sem previsão')}
  else if(ch&&ch>now&&ch-now<90*6e4&&s!=='liberado')out.push(s==='ocupado'?'Ainda ocupado perto da chegada':'Quarto ainda não está pronto para a chegada');
  return out},
 PLANOS:Object.fromEntries(Object.entries(PLANOS_CFG.niveis).map(([k,v])=>[k,{...v,preco:v.precos.mensal}])),
 modelo:(db,tipo)=>((db.modelos||[]).find(m=>m.id===tipo)||{itens:R.CHECK[tipo]}).itens,
 limiteAtingido:db=>db.pessoas.filter(p=>p.ativo!==false).length>=R.PLANOS[(db.assinatura[0]||{plano:'profissional'}).plano].func,
 relatorio(db,dias){
  const lim=Date.now()-dias*864e5,ok=x=>!dias||(x.cr||0)>=lim,val=v=>{v=String(v||'');return v.includes(',')?parseFloat(v.replace(/\./g,'').replace(',','.'))||0:parseFloat(v)||0};
  const ls=db.limpezas.filter(ok),cs=db.chamados.filter(ok);
  const prod=db.pessoas.filter(p=>p.papel==='funcionario').map(p=>{const m=ls.filter(l=>l.resp===p.id),t=[];
   m.forEach(l=>{const a=l.hist.find(h=>h.txt==='Iniciou a limpeza'),b=l.hist.find(h=>h.txt.startsWith('Finalizou'));if(a&&b)t.push((new Date(b.t)-new Date(a.t))/6e4)});
   return{nome:p.nome,total:m.length,conc:m.filter(l=>l.status==='concluida').length,corr:m.reduce((s,l)=>s+l.hist.filter(h=>h.txt.startsWith('Pediu correção')).length,0),tempo:t.length?Math.round(t.reduce((a,b)=>a+b,0)/t.length):null}});
  const cat={},loc={};
  const lcs=(db.lancamentos||[]).filter(l=>l.ativo!==false&&ok(l));
  cs.forEach(c=>{cat[c.cat]=(cat[c.cat]||0)+1;const o=loc[c.local]||(loc[c.local]={n:0,custo:0});o.n++;if(!lcs.some(l=>l.chamado===c.id))o.custo+=val(c.convite&&c.convite.resultado&&c.convite.resultado.valor)});
  lcs.forEach(l=>{const o=loc[l.local]||(loc[l.local]={n:0,custo:0});o.custo+=l.valor||0});
  return{prod,abertos:cs.filter(c=>c.status!=='concluido').length,conc:cs.filter(c=>c.status==='concluido').length,porCat:Object.entries(cat).sort((a,b)=>b[1]-a[1]),locais:Object.entries(loc).sort((a,b)=>b[1].n-a[1].n)}},
 CHECK:{
  posmanut:['Remover resíduos e embalagens do reparo','Limpar o local do serviço','Conferir se o equipamento reparado funciona','Recolocar objetos no lugar'],
  diaria:['Arrumar a cama','Trocar toalhas conforme o procedimento','Limpar o banheiro','Limpar espelhos e móveis','Recolher o lixo','Aspirar ou limpar o piso','Conferir produtos de higiene'],
  checkout:['Retirar roupas de cama e toalhas','Trocar a roupa de cama','Higienizar o banheiro por completo','Limpar armários e gavetas','Conferir objetos esquecidos','Conferir o frigobar','Repor produtos de higiene','Testar TV e ar-condicionado','Aspirar ou limpar o piso'],
  preparacao:['Conferir cama e toalhas','Conferir sabonetes e papel higiênico','Testar a iluminação','Testar TV e ar-condicionado','Conferir cheiro e apresentação geral']},
 TIPO:{diaria:'Limpeza diária',checkout:'Limpeza de check-out',preparacao:'Preparação pré-check-in',posmanut:'Limpeza pós-manutenção'},
 LSTATUS:{pendente:'Aguardando início',andamento:'Em limpeza',inspecao:'Aguardando inspeção',correcao:'Correção pedida',concluida:'Concluída'},
 QSTATUS:{liberado:'Liberado',ocupado:'Ocupado',aguardando_limpeza:'Aguardando limpeza',limpeza:'Em limpeza',inspecao:'Aguardando inspeção',manutencao:'Em manutenção'},
 novaLimpeza(db,quarto,tipo,resp,q){const l={id:'L'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),quarto,tipo,resp:resp||null,status:'pendente',itens:R.modelo(db,tipo).map(t=>({t,ok:false,rep:false})).concat(tipo==='checkout'?R.kitDe(db,quarto).map(k=>({t:'Repor '+k.n.toLowerCase()+': '+k.q,ok:false,rep:false,kit:true,kn:k.n,kq:k.q})):[]),fotos:[],nota:'',cr:Date.now(),hist:[]};R.log(l,'Criou a tarefa: '+R.TIPO[tipo],q);db.limpezas.unshift(l);return l},
 statusQuarto(db,id){
  if(db.chamados.some(c=>c.local===id&&c.bloqueia&&c.status!=='concluido'))return 'manutencao';
  const ls=db.limpezas.filter(l=>l.quarto===id&&l.status!=='concluida');
  if(ls.some(l=>['andamento','correcao'].includes(l.status)))return 'limpeza';
  if(ls.some(l=>l.status==='inspecao'))return 'inspecao';
  if(ls.some(l=>l.tipo!=='diaria'&&l.status==='pendente'&&!(l.tipo==='posmanut'&&(db.quartos.find(q=>q.id===id)||{}).ocupado)))return 'aguardando_limpeza';
  const x=db.quartos.find(q=>q.id===id);return x&&x.ocupado?'ocupado':'liberado'},
 fh(ms){const d=new Date(ms),z=n=>String(n).padStart(2,'0');return(R.dia(d)===R.dia(new Date())?'':z(d.getDate())+'/'+z(d.getMonth()+1)+' ')+z(d.getHours())+':'+z(d.getMinutes())},
 dur(m){return m>=60?Math.floor(m/60)+' h'+(m%60?' '+(m%60)+' min':''):m+' min'},
 hIni(h){const v=Date.parse(h.real_ini||h.ini);return isNaN(v)?null:v},
 hFim(h){const v=Date.parse(h.real_fim||h.fim);return isNaN(v)?null:v},
 hospsAtivas(db,id){return(db.hospedagens||[]).filter(h=>h.quarto===id&&h.ativo!==false)},
 atual(db,id){return R.hospsAtivas(db,id).filter(h=>h.real_ini&&!h.real_fim).sort((a,b)=>Date.parse(b.real_ini)-Date.parse(a.real_ini))[0]||null},
 proximaHosp(db,id){return R.hospsAtivas(db,id).filter(h=>!h.real_ini&&!h.real_fim&&h.ini).sort((a,b)=>a.ini<b.ini?-1:1)[0]||null},
 syncChegada(db,id){const q=db.quartos.find(x=>x.id===id);if(!q)return;const lim=new Date(Date.now()-6*36e5).toISOString(),n=R.hospsAtivas(db,id).filter(h=>!h.real_ini&&!h.real_fim&&h.ini&&h.ini>lim).sort((a,b)=>a.ini<b.ini?-1:1)[0];q.chegada=n?n.ini:null},
 addHosp(db,id,ini,fim,ref){db.hospedagens=db.hospedagens||[];const h={id:'hp'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),quarto:id,ini,fim,real_ini:null,real_fim:null,ref:ref||'',ativo:true,cr:Date.now()};db.hospedagens.push(h);R.syncChegada(db,id);return h},
 cancelHosp(db,h){h.ativo=false;R.syncChegada(db,h.quarto)},
 sobrepoe(db,id,ini,fim){const a=Date.parse(ini),b=Date.parse(fim);return R.hospsAtivas(db,id).some(h=>{const s=R.hIni(h),e=R.hFim(h);return s!=null&&e!=null&&a<e&&b>s})},
 intervalos(db,id){return R.hospsAtivas(db,id).map(h=>({s:R.hIni(h),e:R.hFim(h)})).filter(x=>x.s!=null).sort((a,b)=>a.s-b.s)},
 janelas(db,id){const hs=R.intervalos(db,id),out=[],mn=R.regra(db,'janela_min',60);
  for(let i=0;i<hs.length;i++){const a=hs[i],b=hs[i+1];if(a.e==null)continue;if(b){if(a.e<b.s)out.push({de:a.e,ate:b.s,min:Math.round((b.s-a.e)/6e4)})}else out.push({de:a.e,ate:null,min:null})}
  return out.map(j=>({...j,curta:j.ate!=null&&j.min<mn}))},
 proxJanela(db,id){const t=Date.now();return R.janelas(db,id).find(j=>j.ate==null||j.ate>t)||null},
 conflitos(db,id){const hs=R.intervalos(db,id);let n=0;for(let i=0;i<hs.length-1;i++)if(hs[i].e!=null&&hs[i].e>hs[i+1].s)n++;return n},
 hospCont(db,id,now=Date.now()){const hs=R.intervalos(db,id),v=(a,b)=>hs.filter(x=>x.s<=b&&(x.e==null?x.s:x.e)>=a).length;return{ult:v(now-864e5,now),prox:hs.filter(x=>x.s>now&&x.s<=now+864e5).length}},
 eventosQuarto(db,id,de,ate){const ev=[];
  R.hospsAtivas(db,id).forEach(h=>{const s=R.hIni(h),e=R.hFim(h);if(s==null&&e==null)return;const a=s==null?e:s,b=e==null?s:e;if(b<de||a>ate)return;ev.push({t:a,k:'n',tag:h.real_fim?'Saiu':h.real_ini?'Hospedado':'Prevista',txt:'Hospedagem '+(s!=null?R.fh(s):'?')+(e!=null?' às '+R.fh(e):'')+(h.ref?' ('+h.ref+')':'')})});
  R.janelas(db,id).forEach(j=>{const b=j.ate==null?j.de+864e5:j.ate;if(b<de||j.de>ate)return;ev.push({t:j.de,k:j.curta?'o':'b',tag:j.curta?'Janela curta':'Janela livre',txt:'Janela '+R.fh(j.de)+(j.ate?' às '+R.fh(j.ate)+' ('+R.dur(j.min)+')':' em diante')})});
  db.chamados.filter(c=>c.local===id&&c.status!=='concluido'&&c.data&&c.horario).forEach(c=>{const t=new Date(c.data+'T'+c.horario+':00').getTime();if(t>=de&&t<=ate)ev.push({t,k:'r',tag:'Serviço',txt:c.horario+' '+c.problema})});
  return ev.sort((x,y)=>x.t-y.t)},
 ocupar(db,id,flag,q,stayId){const x=db.quartos.find(y=>y.id===id),now=new Date().toISOString();x.ocupado=flag;db.hospedagens=db.hospedagens||[];
  const novo=()=>{const h={id:'hp'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),quarto:id,ini:null,fim:null,real_ini:null,real_fim:null,ref:'',ativo:true,cr:Date.now()};db.hospedagens.push(h);return h};
  if(flag){let s=stayId?db.hospedagens.find(h=>h.id===stayId):R.proximaHosp(db,id);if(!s){s=novo();s.ini=now}s.real_ini=now}
  else{let s=stayId?db.hospedagens.find(h=>h.id===stayId):R.atual(db,id);if(!s)s=novo();s.real_fim=now;R.novaLimpeza(db,id,'checkout',null,q)}
  R.syncChegada(db,id)},
 atribuirL(db,l,resp,q){l.resp=resp;R.log(l,'Atribuiu a '+R.nome(db,resp),q)},
 iniciarL(l,q){l.status='andamento';R.log(l,'Iniciou a limpeza',q)},
 toggle(l,i){const x=l.itens[i];x.ok=!x.ok;if(x.ok)x.rep=false},
 finalizarL(l,q){l.status='inspecao';R.log(l,'Finalizou e enviou para inspeção',q)},
 aprovarL(l,q){l.status='concluida';R.log(l,'Aprovou o quarto',q)},
 corrigirL(l,q,nota){const n=l.itens.filter(i=>i.rep);n.forEach(i=>i.ok=false);l.status='correcao';l.nota=nota||'';R.log(l,`Pediu correção de ${n.length} item(ns)`,q)},
 convidar(db,c,nome,contato,q){const t=Math.random().toString(36).slice(2,10)+Date.now().toString(36);c.convite={token:t,nome,contato,fase:'visualizacao',nivel:null,interesse:null,cond:null,pergunta:null,resposta:null,validade:new Date(Date.now()+48*36e5).toISOString()};R.log(c,`Gerou link de convidado para ${nome}`,q)},
 estado(c){const v=c.convite;if(v.fase==='cancelado')return 'cancelado';if(v.fase==='visualizacao'&&new Date(v.validade)<new Date())return 'expirado';return c.status==='concluido'?'encerrado':v.fase},
 interesse(c,tipo,cond){const v=c.convite;v.interesse=tipo;v.cond=cond;R.log(c,tipo==='nao'?`Convidado ${v.nome} não pode atender`:`Convidado ${v.nome} tem interesse`,null)},
 liberar(db,c,nivel,q){const v=c.convite,g={id:'g'+v.token.slice(0,6),nome:v.nome};db.convidados=db.convidados||[];if(!db.convidados.some(x=>x.id===g.id))db.convidados.push(g);v.fase='liberado';v.nivel=nivel;c.responsavel=g.id;c.horario=(v.cond&&v.cond.hora)||null;c.status='aceito';R.log(c,`Liberou ${v.nome} (${R.NIVEL[nivel]})`,q)},
 cancelar(c,q){c.convite.fase='cancelado';if(String(c.responsavel).startsWith('g')&&c.status!=='concluido'){c.responsavel=null;c.horario=null;c.status='aberto'}R.log(c,'Cancelou o link do convidado',q)},
};
// ===== F2 (despesas, extrato, arquivamento), F3 (ferramentas, conferência, compras), F4 (atualização) =====
Object.assign(R,{
 r2:n=>Math.round((+n||0)*100)/100,
 GRUPOS_DESP:{contas:'Contas fixas',pessoal:'Pessoal',impostos:'Impostos e taxas',operacao:'Operação',outros:'Outros'},
 TIPOS_DESP:{contas:['Energia','Água','Gás','Internet','Telefone'],pessoal:['Salários','Encargos (valor do contador)','Contador','Prestador avulso'],impostos:['IPTU','Alvará','Taxas','Seguro'],operacao:['Lavanderia terceirizada','Insumos','Enxoval','Compras'],outros:['Comissão de plataformas','Taxa de cartão','Software','Vigilância']},
 MESES:['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'],
 mesAtual:()=>R.dia(new Date()).slice(0,7),
 mesSoma(m,n){const [y,x]=m.split('-').map(Number),d=new Date(y,x-1+n,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')},
 mesTxt(m){const [y,x]=m.split('-');return R.MESES[+x-1]+'/'+y},
 diaMes(m,dd){const [y,x]=m.split('-').map(Number),ult=new Date(y,x,0).getDate();return m+'-'+String(Math.min(dd,ult)).padStart(2,'0')},
 dataL:l=>R.dia(new Date(l.data)),
 aPagarL:l=>l.tipo==='mao_obra'||(l.tipo==='peca'&&l.pagoPor==='profissional'),
 lancAtivos:db=>(db.lancamentos||[]).filter(l=>l.ativo!==false&&l.data),
 despAtivas:db=>(db.despesas||[]).filter(d=>d.ativo!==false&&d.data),
 fixo:p=>p.vinculo?p.vinculo==='fixo':p.papel!=='profissional',
 novaDesp(db,o){const d={id:'ds'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),grupo:o.grupo||'outros',tipo:o.tipo||'',desc:o.desc||o.tipo||'Despesa',valor:R.r2(o.valor),data:o.data||R.dia(new Date()),pago:!!o.pago,pagoEm:o.pago?new Date().toISOString():null,rec:!!o.rec,origem:o.origem||null,cr:Date.now()};db.despesas.push(d);return d},
 pagarDesp(d,flag){d.pago=flag;d.pagoEm=flag?new Date().toISOString():null},
 gerarMes(db,mes){let n=0;
  R.despAtivas(db).filter(d=>d.rec&&d.data.slice(0,7)<mes).forEach(d=>{if(R.despAtivas(db).some(x=>x.origem===d.id&&x.data.slice(0,7)===mes))return;R.novaDesp(db,{grupo:d.grupo,tipo:d.tipo,desc:d.desc,valor:d.valor,origem:d.id,data:R.diaMes(mes,+d.data.slice(8,10))});n++});
  db.pessoas.filter(p=>p.ativo!==false&&R.fixo(p)&&(p.salario||0)>0).forEach(p=>{const o='sal_'+p.id;if(R.despAtivas(db).some(x=>x.origem===o&&x.data.slice(0,7)===mes))return;R.novaDesp(db,{grupo:'pessoal',tipo:'Salários',desc:'Salário: '+p.nome,valor:p.salario,data:R.diaMes(mes,5),origem:o});n++});
  return n},
 totaisMes(db,mes){const g={};Object.keys(R.GRUPOS_DESP).forEach(k=>g[k]={t:0,p:0,n:0});g.prest={t:0,p:0,n:0};
  R.despAtivas(db).filter(d=>d.data.slice(0,7)===mes).forEach(d=>{const o=g[d.grupo]||g.outros;o.t=R.r2(o.t+d.valor);o.n++;if(d.pago)o.p=R.r2(o.p+d.valor)});
  R.lancAtivos(db).filter(l=>R.aPagarL(l)&&R.dataL(l).slice(0,7)===mes).forEach(l=>{g.prest.t=R.r2(g.prest.t+l.valor);g.prest.n++;if(l.pago)g.prest.p=R.r2(g.prest.p+l.valor)});
  const t=R.r2(Object.values(g).reduce((s,o)=>s+o.t,0)),p=R.r2(Object.values(g).reduce((s,o)=>s+o.p,0));return{g,t,p,a:R.r2(t-p)}},
 periodo(k,now=new Date()){const d0=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  if(k==='semana'){const s=new Date(d0);s.setDate(d0.getDate()-((d0.getDay()+6)%7));const e=new Date(s);e.setDate(s.getDate()+7);return{de:s.getTime(),ate:e.getTime(),txt:'Semana de '+R.fdata(R.dia(s))}}
  if(k==='mes'||k==='mesAnt'){const m=R.mesSoma(R.dia(now).slice(0,7),k==='mes'?0:-1),[y,x]=m.split('-').map(Number);return{de:new Date(y,x-1,1).getTime(),ate:new Date(y,x,1).getTime(),txt:R.mesTxt(m)}}
  return{de:0,ate:Infinity,txt:'Todo o período'}},
 extrato(db,per,pid){const m=new Map();
  R.lancAtivos(db).filter(l=>l.pessoa&&(!pid||l.pessoa===pid)).forEach(l=>{const t=Date.parse(l.data);if(!(t>=per.de&&t<per.ate))return;
   const o=m.get(l.pessoa)||m.set(l.pessoa,{pid:l.pessoa,itens:[],devido:0,pago:0,hotel:0}).get(l.pessoa);o.itens.push(l);
   if(R.aPagarL(l)){o.devido=R.r2(o.devido+l.valor);if(l.pago)o.pago=R.r2(o.pago+l.valor)}else o.hotel=R.r2(o.hotel+l.valor)});
  return[...m.values()].map(o=>({...o,pend:R.r2(o.devido-o.pago),itens:o.itens.sort((a,b)=>a.data<b.data?-1:1)})).sort((a,b)=>b.pend-a.pend)},
 pagarLanc(db,pid,per){let n=0,v=0;const agora=new Date().toISOString();
  R.lancAtivos(db).filter(l=>l.pessoa===pid&&R.aPagarL(l)&&!l.pago).forEach(l=>{const t=Date.parse(l.data);if(t>=per.de&&t<per.ate){l.pago=true;l.pagoEm=agora;n++;v+=l.valor}});return{n,v:R.r2(v)}},
 corte(tipo,now=new Date()){const y=now.getFullYear(),m=now.getMonth();
  if(tipo==='ano')return R.dia(new Date(y-1,11,31));
  if(tipo==='sem')return R.dia(m>=6?new Date(y,5,30):new Date(y-1,11,31));
  return R.dia(new Date(y,m,0))},
 arquivavel(db,corte){const desp=R.despAtivas(db).filter(d=>d.pago&&d.data<=corte),lanc=R.lancAtivos(db).filter(l=>R.dataL(l)<=corte&&(!R.aPagarL(l)||l.pago));
  const pend={desp:R.despAtivas(db).filter(d=>!d.pago&&d.data<=corte).length,lanc:R.lancAtivos(db).filter(l=>R.dataL(l)<=corte&&R.aPagarL(l)&&!l.pago).length};return{desp,lanc,pend}},
 arqCsv(db,a){const rows=[['Tipo','Data','Grupo ou local','Descrição','Pessoa','Valor','Pago']];
  a.desp.forEach(d=>rows.push(['Despesa',R.fdata(d.data),R.GRUPOS_DESP[d.grupo]||d.grupo,d.desc,'',R.r2(d.valor).toFixed(2).replace('.',','),'Sim']));
  a.lanc.forEach(l=>rows.push([R.aPagarL(l)?'Prestador':'Peça do estoque',R.fdata(R.dataL(l)),l.local,l.desc,l.pessoa?R.nome(db,l.pessoa):'',R.r2(l.valor).toFixed(2).replace('.',','),R.aPagarL(l)?'Sim':'Estoque do hotel']));return rows},
 arquivar(db,corte,quem){const a=R.arquivavel(db,corte),id='aq'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),som=(o,k,v)=>{o[k]=R.r2((o[k]||0)+v)};
  const A={id,ate:corte,de:corte,por:quem,t:new Date().toISOString(),cr:Date.now(),n:a.desp.length+a.lanc.length,total:0,consumo:0,grupos:{},pessoas:{},locais:{},pend:a.pend};
  a.desp.forEach(d=>{if(d.data<A.de)A.de=d.data;som(A.grupos,R.GRUPOS_DESP[d.grupo]||'Outros',d.valor);A.total=R.r2(A.total+d.valor)});
  a.lanc.forEach(l=>{const dd=R.dataL(l);if(dd<A.de)A.de=dd;som(A.locais,l.local||'—',l.valor);if(R.aPagarL(l)){som(A.grupos,'Prestadores',l.valor);som(A.pessoas,R.nome(db,l.pessoa),l.valor);A.total=R.r2(A.total+l.valor)}else A.consumo=R.r2(A.consumo+l.valor)});
  [...a.desp,...a.lanc].forEach(x=>{const i0=x.id,c0=x.cr;Object.keys(x).forEach(k=>delete x[k]);x.id=i0;x.cr=c0;x.ativo=false;x.arq=id});
  db.arquivos=db.arquivos||[];db.arquivos.push(A);return A},
 CATS:null,
 ESTADO_F:{bom:'Bom',regular:'Regular',ruim:'Ruim, trocar',manutencao:'Em conserto',perdida:'Perdida'},
 catConf:e=>e.esp||(e.tipo==='enxoval'?'enxoval':'limpeza'),
 catNome:k=>(R.CATS.find(c=>c[0]===k)||[k,k])[1],
 ideal:e=>e.max>0?e.max:(e.min||0)*2,
 pendCompras:db=>(db.compras||[]).filter(c=>c.ativo!==false&&c.status==='pendente'),
 ferrLog(f,txt,quem,k){f.hist=f.hist||[];f.hist.push({t:new Date().toISOString(),txt,quem:quem||null,k:k||'n'})},
 novaFerr(db,o,quem){const f={id:'fr'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),nome:o.nome,esp:o.esp||'geral',estado:o.estado||'bom',com:null,preco:R.r2(o.preco),compra:o.compra||R.dia(new Date()),obs:o.obs||'',ativo:true,hist:[],cr:Date.now()};R.ferrLog(f,'Cadastrada',quem);db.ferramentas.push(f);return f},
 ferrRetirar(f,pid,quem,nomeP){f.com=pid;R.ferrLog(f,'Retirada por '+nomeP,quem,'ret')},
 ferrDevolver(f,quem){if(!f.com)return;f.com=null;R.ferrLog(f,'Devolvida e guardada',quem,'dev')},
 ferrEstado(f,estado,quem){if(f.estado===estado)return false;const de=R.ESTADO_F[f.estado];f.estado=estado;R.ferrLog(f,'Estado: '+de+' para '+R.ESTADO_F[estado],quem);return true},
 ferrUsoMs(f,now=Date.now()){let ab=null,t=0;(f.hist||[]).slice().sort((a,b)=>a.t<b.t?-1:1).forEach(h=>{if(h.k==='ret'){if(ab==null)ab=Date.parse(h.t)}else if(h.k==='dev'&&ab!=null){t+=Date.parse(h.t)-ab;ab=null}});if(ab!=null&&f.com)t+=now-ab;return t},
 usoTxt(ms){const m=Math.round(ms/6e4);if(m<1)return 'sem uso registrado';if(m<90)return m+' min';const h=Math.round(m/60);return h<48?h+' h':Math.round(h/24)+' dias'},
 addCompra(db,o){db.compras=db.compras||[];const ex=R.pendCompras(db).find(c=>(o.estoqueId&&c.estoqueId===o.estoqueId)||(o.ferr&&c.ferr===o.ferr));
  if(ex){if(o.qtd>ex.qtd)ex.qtd=o.qtd;if(!ex.preco&&o.preco)ex.preco=o.preco;return ex}
  const c={id:'cp'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),cat:o.cat||'outro',nome:o.nome,un:o.un||'un',estoqueId:o.estoqueId||'',ferr:o.ferr||'',qtd:Math.max(1,+o.qtd||1),preco:R.r2(o.preco),status:'pendente',cr:Date.now()};db.compras.push(c);return c},
 sugerirCompras(db,cat){let n=0;
  db.estoque.filter(e=>e.ativo!==false&&R.baixo(e)&&(!cat||R.catConf(e)===cat)).forEach(e=>{R.addCompra(db,{estoqueId:e.id,nome:e.nome,un:e.un,cat:R.catConf(e),qtd:Math.max(1,R.ideal(e)-e.qtd),preco:e.preco||0});n++});
  (db.ferramentas||[]).filter(f=>f.ativo!==false&&['ruim','perdida'].includes(f.estado)&&(!cat||f.esp===cat)).forEach(f=>{R.addCompra(db,{ferr:f.id,nome:'Ferramenta: '+f.nome,cat:f.esp,qtd:1,preco:f.preco||0});n++});return n},
 conferir(db,cat,cont,est,quem){let aj=0,es=0;
  db.estoque.filter(e=>e.ativo!==false&&R.catConf(e)===cat&&cont[e.id]!=null&&cont[e.id]!=='').forEach(e=>{const n=+cont[e.id];if(!(n>=0)||n===e.qtd)return;R.mov(db,e.id,'ajuste',n-e.qtd,quem,'conferência');aj++});
  (db.ferramentas||[]).filter(f=>f.ativo!==false&&f.esp===cat&&est[f.id]).forEach(f=>{if(R.ferrEstado(f,est[f.id],quem))es++});
  R.setRegra(db,'conf_'+cat,new Date().toISOString());
  return{aj,es,compras:R.sugerirCompras(db,cat)}},
 comprar(db,itens,quem){const por={};let total=0,n=0;const agora=new Date().toISOString();
  itens.forEach(({id,qtd,preco})=>{const c=db.compras.find(x=>x.id===id&&x.status==='pendente');if(!c)return;c.qtd=Math.max(1,+qtd||c.qtd);c.preco=R.r2(preco);
   if(c.estoqueId){const e=db.estoque.find(x=>x.id===c.estoqueId);if(e){if(c.preco>0)e.preco=c.preco;R.mov(db,e.id,'entrada',c.qtd,quem,'compra')}}
   if(c.ferr){const f=db.ferramentas.find(x=>x.id===c.ferr);if(f){R.ferrEstado(f,'bom',quem);R.ferrLog(f,'Reposta ou substituída na compra',quem);if(c.preco>0)f.preco=c.preco}}
   c.status='comprado';c.dataCompra=agora;n++;const v=R.r2(c.qtd*c.preco);total=R.r2(total+v);por[c.cat]=R.r2((por[c.cat]||0)+v)});
  Object.entries(por).forEach(([cat,v])=>{if(v>0)R.novaDesp(db,{grupo:'operacao',tipo:'Compras',desc:'Compras: '+R.catNome(cat),valor:v,pago:true})});
  return{n,total}},
 totalCompras(db,cat){return R.r2(R.pendCompras(db).filter(c=>!cat||c.cat===cat).reduce((s,c)=>s+c.qtd*c.preco,0))},
});
R.CATS=R.ESPS.concat([['enxoval','Enxoval'],['geral','Ferramentas gerais']]);
// ===== Lembretes =====
Object.assign(R,{
 lembretes(db,now=new Date()){const out=[],hoje=R.dia(now),cd=R.regra(db,'compra_dia','');
  const pend=R.pendCompras(db);
  if(cd&&pend.length){const d=R.diasAte(cd),tot=R.totalCompras(db).toFixed(2).replace('.',',');
   if(d===0)out.push({m:'Hoje é dia de compras: '+pend.length+' item(ns), total previsto R$ '+tot,go:['compras']});
   else if(d===1)out.push({m:'Compra agendada para amanhã: '+pend.length+' item(ns), total previsto R$ '+tot,go:['compras']});
   else if(d<0)out.push({m:'A compra agendada para '+R.fdata(cd)+' passou e ainda há '+pend.length+' item(ns) pendente(s)',go:['compras']})}
  const dias=+R.regra(db,'conf_dias',7);
  if(dias>0)R.CATS.forEach(([k,n])=>{if(!db.estoque.some(e=>e.ativo!==false&&R.catConf(e)===k)&&!(db.ferramentas||[]).some(f=>f.ativo!==false&&f.esp===k))return;
   const u=R.regra(db,'conf_'+k,null);if(!u)return;const p=Math.floor((now.getTime()-Date.parse(u))/864e5);
   if(p>=dias)out.push({m:'Conferência de '+n+': última há '+p+' dia(s)',go:['conferencia']})});
  return out}
});
const _exc=R.excecoes;R.excecoes=(db,now)=>_exc(db,now).concat(R.lembretes(db,now||new Date()));


if(typeof module!=='undefined')module.exports=R;
