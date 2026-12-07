// Postgres de verdade para testes e para rodar local, sem instalar nada além do npm install.
import { readFileSync, readdirSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

export async function startPg({ port = 54330, dir } = {}) {
  const databaseDir = dir || mkdtempSync(join(tmpdir(), 'hotel-pg-'));
  const ep = new EmbeddedPostgres({
    databaseDir, user: 'hotel', password: 'hotel', port, persistent: !!dir,
    createPostgresUser: process.getuid && process.getuid() === 0,
    onLog: () => {}, onError: () => {},
  });
  if (!existsSync(databaseDir) || !readdirSync(databaseDir).length) await ep.initialise();
  await ep.start();
  await ep.createDatabase('hotel').catch(() => {});
  const pool = new pg.Pool({ host: 'localhost', port, user: 'hotel', password: 'hotel', database: 'hotel', max: 5 });
  await migrar(pool);
  return { pool, stop: async () => { await pool.end(); await ep.stop(); } };
}

export async function migrar(pool) {
  const base = new URL('../netlify/database/migrations/', import.meta.url);
  await pool.query('create table if not exists _migracoes (nome text primary key)');
  for (const f of readdirSync(base).filter((x) => x.endsWith('.sql')).sort()) {
    if ((await pool.query('select 1 from _migracoes where nome = $1', [f])).rowCount) continue;
    await pool.query(readFileSync(new URL(f, base), 'utf8'));
    await pool.query('insert into _migracoes (nome) values ($1)', [f]);
  }
}
