import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../serverApp.ts';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.searchParams.get('__sb_route');
  if (route === 'health') {
    req.url = '/api/health';
  } else if (route && /^[a-z-]+$/.test(route)) {
    req.url = `/api/ai/${route}`;
  }
  return app(req, res);
}
