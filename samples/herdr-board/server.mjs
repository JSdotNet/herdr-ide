import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';

const root = import.meta.dirname;

const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.mjs': 'text/javascript',
};

/** Serves the files in this folder, `index.html` at `/`, and answers 404 for anything else. */
export function createBoardServer() {
  return createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(request.url.split('?')[0]);
      const file = join(root, path === '/' ? 'index.html' : path);
      if (!file.startsWith(root + sep)) throw new Error('outside the folder');
      const body = await readFile(file);
      const type = types[extname(file)] ?? 'application/octet-stream';
      response.writeHead(200, { 'content-type': `${type}; charset=utf-8` }).end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found\n');
    }
  });
}

/**
 * Starts `server` on `env.PORT`, or on the default port when that is unset or empty, and logs its
 * URL and pid. See .devbook/domain/herdr-board/requirements.md#requirement-the-board-has-a-known-port
 */
export function startBoard(env, server = createBoardServer()) {
  server.listen({ port: Number(env.PORT || 4317), host: '127.0.0.1' }, () => {
    console.log(`Herd board on http://127.0.0.1:${server.address().port}/ (pid ${process.pid})`);
  });
}

if (import.meta.main) startBoard(process.env);
