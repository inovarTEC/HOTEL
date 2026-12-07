import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { makeRepo } from './repo.js';
import { makeMp } from './mp.js';
import { makeEmail } from './email.js';

let repo;
const fotos = {
  put: (chave, bytes, tipo) => getStore({ name: 'fotos', consistency: 'strong' }).set(chave, bytes, { metadata: { tipo } }),
  async get(chave) {
    const r = await getStore({ name: 'fotos', consistency: 'strong' }).getWithMetadata(chave, { type: 'arrayBuffer' });
    return r ? { bytes: Buffer.from(r.data), type: (r.metadata && r.metadata.tipo) || 'image/jpeg' } : null;
  },
};

export function deps() {
  repo = repo || makeRepo(() => getDatabase().pool);
  return {
    repo, fotos,
    mp: makeMp(() => process.env.MP_ACCESS_TOKEN),
    email: makeEmail((k) => process.env[k] || ''),
    now: () => Date.now(),
    env: (k) => process.env[k] || '',
    secret: () => process.env.JWT_SECRET || '',
    siteUrl: () => (process.env.URL || process.env.SITE_URL || '').replace(/\/$/, ''),
    secure: () => !/^https?:\/\/(localhost|127\.)/.test(process.env.URL || process.env.SITE_URL || 'https://'),
  };
}
