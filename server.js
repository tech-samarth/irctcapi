
import http from 'node:http';
import { handler } from './functions/api.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

const server = http.createServer(async (incoming, outgoing) => {
  try {
    const host = incoming.headers.host || `localhost:${PORT}`;
    const url = new URL(incoming.url || '/', `http://${host}`);
    const request = new Request(url, {
      method: incoming.method || 'GET',
      headers: incoming.headers
    });

    const response = await handler(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    outgoing.end(await response.text());
  } catch (error) {
    outgoing.writeHead(500, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify({ success: false, error: error.message }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Local API running at http://${HOST}:${PORT}`);
  console.log('Try: http://localhost:' + PORT + '/api/health');
});
