/* Entry point: `npm start`. Configuration comes from environment variables (see README). */
import { createServer } from 'node:http';
import { openDb } from './db.js';
import { createHandler } from './routes.js';

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const db = openDb();

const server = createServer(createHandler(db, {
  adminKey: process.env.ADMIN_KEY || '',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  maxBodyBytes: (Number(process.env.MAX_BODY_MB) || 25) * 1048576,
}));

server.listen(port, host, () => {
  console.log(`gamatutor server on http://${host === '127.0.0.1' ? 'localhost' : host}:${port}`);
  console.log(`database: ${db.location() ?? ':memory:'}`);
  if (!process.env.ADMIN_KEY) console.log('GET /analytics is off (set ADMIN_KEY to turn it on)');
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
