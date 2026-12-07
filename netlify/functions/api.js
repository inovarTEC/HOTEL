import { handle } from '../lib/handlers.js';
import { deps } from '../lib/deps.js';

export default (req) => handle(req, deps());
export const config = { path: '/api/*' };
