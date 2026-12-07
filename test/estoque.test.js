import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { PLANOS } from '../config/planos.js';

const R = vm.runInNewContext(readFileSync(new URL('../js/regras.js', import.meta.url), 'utf8') + ';R', { console, PLANOS_CFG: PLANOS });
const item = (extra = {}) => ({ id: 'e1', nome: 'Sabonete', tipo: 'consumivel', base: { q: 10, lav: 0, dan: 0, per: 0 }, qtd: 10, lav: 0, dan: 0, per: 0, ...extra });
const doc = (e) => ({ estoque: [e], movs: [] });

test('estoque: o saldo é a abertura mais as movimentações', () => {
  const d = doc(item());
  R.mov(d, 'e1', 'baixa', 3, 'p1');
  R.mov(d, 'e1', 'entrada', 5, 'p1');
  R.mov(d, 'e1', 'servico', 2, 'p1');
  assert.equal(d.estoque[0].qtd, 10);
  R.mov(d, 'e1', 'ajuste', -4, 'p1');
  assert.equal(d.estoque[0].qtd, 6);
});

test('estoque: dois aparelhos consumindo ao mesmo tempo não perdem nenhuma baixa', () => {
  const a = doc(item()), b = doc(item());
  R.mov(a, 'e1', 'baixa', 3, 'p1');
  R.mov(b, 'e1', 'baixa', 4, 'p2');
  // junção: as movimentações dos dois lados são somadas
  const todas = new Map([...a.movs, ...b.movs].map((m) => [m.id, m]));
  const junto = { estoque: [item()], movs: [...todas.values()] };
  R.recalcTodos(junto);
  assert.equal(junto.estoque[0].qtd, 3);
});

test('estoque: enxoval, lavanderia, dano e perda', () => {
  const d = doc(item({ tipo: 'enxoval', base: { q: 20, lav: 0, dan: 0, per: 0 }, qtd: 20 }));
  R.mov(d, 'e1', 'enviar', 6, 'p1');
  R.mov(d, 'e1', 'receber', 2, 'p1');
  R.mov(d, 'e1', 'dano', 1, 'p1');
  R.mov(d, 'e1', 'perda', 1, 'p1');
  const e = d.estoque[0];
  assert.deepEqual([e.qtd, e.lav, e.dan, e.per], [14, 4, 1, 1]);
});

test('estoque: item antigo ganha abertura sem mudar o saldo', () => {
  const d = { estoque: [{ id: 'e1', nome: 'X', qtd: 8, lav: 0, dan: 0, per: 0 }], movs: [{ id: 'm1', item: 'e1', tipo: 'baixa', qtd: 2, cr: 1 }] };
  assert.equal(R.migrarEstoque(d), true);
  assert.equal(d.estoque[0].base.q, 10);
  R.recalcTodos(d);
  assert.equal(d.estoque[0].qtd, 8);
  assert.equal(R.migrarEstoque(d), false);
});

test('merge: registros mais novos vencem e histórico é somado', async () => {
  const { mergeReg } = (await import('../js/merge.js')).default;
  const n = mergeReg({ id: 'a', u: 1, hist: [{ t: '1', txt: 'x' }] }, { id: 'a', u: 5, hist: [{ t: '2', txt: 'y' }] });
  assert.equal(n.u, 5);
  assert.equal(n.hist.length, 2);
});
