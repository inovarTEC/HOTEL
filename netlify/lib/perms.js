// Permissões no servidor. O papel vem da tabela users, nunca do que o aparelho diz.
export const LISTS = ['pessoas','chamados','limpezas','quartos','presencas','catalogo','modelos','assinatura','imoveis','tipos','ambientes','sugestoes','auditoria','leituras','equipamentos','planos','contratos','estoque','movs','regras','liberacoes','hospedagens','pecas','lancamentos','despesas','compras','ferramentas','arquivos','convidados'];

export const ROLES = ['gerente', 'supervisor', 'funcionario', 'profissional', 'recepcao'];

// Listas que cada papel pode gravar. Gerente grava tudo, menos o que é só do servidor.
export const SERVER_ONLY = ['assinatura'];
const WRITE = {
  gerente: LISTS.filter((k) => !SERVER_ONLY.includes(k)),
  supervisor: ['chamados','limpezas','quartos','presencas','sugestoes','auditoria','leituras','estoque','movs','pecas','liberacoes','lancamentos','hospedagens','convidados'],
  recepcao: ['quartos','hospedagens','presencas','chamados','sugestoes','auditoria','leituras'],
  funcionario: ['chamados','limpezas','presencas','quartos','sugestoes','auditoria','leituras','estoque','movs'],
  profissional: ['chamados','presencas','sugestoes','auditoria','leituras','estoque','movs','lancamentos','pecas'],
};

// Listas que o papel não recebe (financeiro e contratos só para o gerente).
const HIDE = {
  gerente: [],
  supervisor: ['despesas','compras','arquivos','contratos','assinatura','lancamentos'],
  recepcao: ['despesas','compras','arquivos','contratos','assinatura','lancamentos','ferramentas','estoque','movs'],
  funcionario: ['despesas','compras','arquivos','contratos','assinatura','lancamentos','ferramentas'],
  profissional: ['despesas','compras','arquivos','contratos','assinatura'],
};

const PAY_FIELDS = ['salario', 'vinculo', 'exSal'];
export const SEES_TOKENS = ['gerente', 'supervisor'];

export const canWrite = (role, key) => (WRITE[role] || []).includes(key);
export const arr = (v) => (Array.isArray(v) ? v : []);

export function vazio() {
  const d = { hotel: { nome: '' }, locais: [], seq: 1 };
  LISTS.forEach((k) => { d[k] = []; });
  return d;
}

// Versão do documento que o papel pode ver.
export function filtrarLeitura(doc, role, personId) {
  const out = { ...doc };
  for (const k of HIDE[role] || LISTS) out[k] = [];
  if (role === 'profissional') out.lancamentos = arr(doc.lancamentos).filter((l) => l.pessoa === personId);
  if (role !== 'gerente') {
    out.pessoas = arr(doc.pessoas).map((p) => { const c = { ...p }; PAY_FIELDS.forEach((f) => delete c[f]); return c; });
  }
  if (!SEES_TOKENS.includes(role)) {
    out.chamados = arr(doc.chamados).map((c) => {
      if (!c.convite) return c;
      const { token, ...resto } = c.convite;
      return { ...c, convite: resto };
    });
  }
  return out;
}
