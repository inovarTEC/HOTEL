// Sincronização por registro: o aparelho manda só o que mudou e recebe só o que mudou.
// Cada registro guarda `sv`, a versão do hotel em que foi alterado pela última vez.
import { isDeepStrictEqual } from 'node:util';
import mergeMod from '../../js/merge.js';
import { LISTS, canWrite, SEES_TOKENS, arr, vazio } from './perms.js';

const { mergeReg } = mergeMod;
export const MAX_REGISTROS = 3000;

const semSv = (r) => { if (!r) return r; const { sv, ...resto } = r; return resto; };
const igual = (a, b) => isDeepStrictEqual(JSON.parse(JSON.stringify(semSv(a))), semSv(b));

// Aplica as mudanças do aparelho ao documento. Devolve o que de fato mudou.
export function aplicarMudancas(doc, mudancas, role, versao) {
  const r = { mudou: false, pessoas: false };
  if (!mudancas || typeof mudancas !== 'object') return r;
  for (const k of LISTS) {
    const lista = arr(mudancas[k]);
    if (!lista.length || !canWrite(role, k)) continue;
    doc[k] = arr(doc[k]);
    const pos = new Map(doc[k].map((x, i) => [x.id, i]));
    for (const inc of lista.slice(0, MAX_REGISTROS)) {
      if (!inc || typeof inc !== 'object' || Array.isArray(inc) || typeof inc.id !== 'string' || !inc.id || inc.id.length > 120) continue;
      const reg = semSv(inc);
      const i = pos.get(reg.id), antigo = i === undefined ? null : doc[k][i];
      if (k === 'chamados' && !SEES_TOKENS.includes(role)) {
        if (antigo && antigo.convite) reg.convite = antigo.convite; else delete reg.convite;
      }
      const novo = antigo ? (k === 'convidados' ? reg : mergeReg(antigo, reg)) : reg;
      if (antigo && igual(novo, antigo)) continue;
      novo.sv = versao;
      if (antigo) doc[k][i] = novo; else { pos.set(novo.id, doc[k].length); doc[k].push(novo); }
      r.mudou = true;
      if (k === 'pessoas') r.pessoas = true;
    }
  }
  return r;
}

// Só o que mudou depois de `desde`, em listas compactas. desde < 0 devolve o documento inteiro.
export function recorte(doc, desde) {
  if (!(desde >= 0)) return doc;
  const out = { seq: doc.seq };
  for (const k of LISTS) {
    const rs = arr(doc[k]).filter((x) => (x.sv || 0) > desde);
    if (rs.length) out[k] = rs;
  }
  return out;
}

export const documento = (doc) => ({ ...vazio(), ...doc });
