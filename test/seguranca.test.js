import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, signToken, verifyToken, newInviteCode, inviteHash, normalizeLogin } from '../netlify/lib/security.js';

const S = 'segredo-de-teste-com-mais-de-32-caracteres!!';

test('senha: confere a certa e recusa a errada', async () => {
  const h = await hashPassword('minha-senha-1');
  assert.ok(await verifyPassword('minha-senha-1', h));
  assert.ok(!(await verifyPassword('outra', h)));
  assert.ok(!(await verifyPassword('x', 'lixo')));
  assert.notEqual(h, await hashPassword('minha-senha-1'));
});

test('token: assina, expira e recusa adulteração', () => {
  const t = signToken({ sub: 'a' }, S, 60, 1_000_000);
  assert.equal(verifyToken(t, S, 1_000_000).sub, 'a');
  assert.equal(verifyToken(t, S, 1_000_000 + 61_000), null);
  assert.equal(verifyToken(t + 'x', S, 1_000_000), null);
  assert.equal(verifyToken(t, 'outro-segredo-com-mais-de-32-caracteres!!', 1_000_000), null);
  assert.throws(() => signToken({}, 'curto', 60));
});

test('código de acesso: formato e hash ignoram traço e caixa', () => {
  const c = newInviteCode();
  assert.match(c, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(inviteHash(c), inviteHash(c.toLowerCase().replace('-', ' ')));
});

test('login: aceita e-mail e celular, recusa o resto', () => {
  assert.equal(normalizeLogin(' Ana@Hotel.com '), 'ana@hotel.com');
  assert.equal(normalizeLogin('(81) 99999-1234'), '81999991234');
  assert.equal(normalizeLogin('abc'), null);
  assert.equal(normalizeLogin('123'), null);
});
