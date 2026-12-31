import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { paperlessFromEnv } from './paperless.ts';

const port = Number(process.env.PORT ?? 3011);
const host = process.env.HOST ?? '127.0.0.1';
const db = openDb(process.env.DATA_DIR ?? '../data');
const app = createApp(db, {
  secureCookie: process.env.COOKIE_SECURE === 'true',
  proxyHops: Number(process.env.TRUST_PROXY_HOPS ?? 0),
  setupCode: process.env.SETUP_CODE?.trim(),
  paperless: paperlessFromEnv(),
});

const server = app.listen(port, host, (error) => {
  if (error) throw error;
  console.log(`Pacts API on http://${host}:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}
