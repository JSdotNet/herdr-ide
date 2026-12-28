import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { get } from 'node:http';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

import { cardCount, renderCards } from './board.js';
import { createBoardServer, startBoard } from './server.mjs';

test('a card shows its title, owner and state', () => {
  const html = renderCards([{ title: 'Mend the fence', owner: 'Ada', state: 'doing' }]);

  assert.match(html, />Mend the fence</);
  assert.match(html, />Ada</);
  assert.match(html, />doing</);
});

test('markup in a card is shown as text', () => {
  const html = renderCards([
    { title: '<b>T</b> & "co"', owner: "<i>O'Neil</i>", state: '"><script>s</script>' },
  ]);

  assert.doesNotMatch(html, /<(b|i|script)>/);
  assert.match(html, /&lt;b&gt;T&lt;\/b&gt; &amp; &quot;co&quot;/);
  assert.match(html, /&lt;i&gt;O&#39;Neil&lt;\/i&gt;/);
  assert.match(html, /data-state="&quot;&gt;&lt;script&gt;s&lt;\/script&gt;"/);
});

test('the count says card for one card and cards for any other number', () => {
  const card = { title: 'Mend the fence', owner: 'Ada', state: 'doing' };

  assert.equal(cardCount([]), '0 cards');
  assert.equal(cardCount([card]), '1 card');
});

test('cards.json holds five well-formed cards', async () => {
  const cards = JSON.parse(await readFile(new URL('./cards.json', import.meta.url), 'utf8'));

  assert.equal(cards.length, 5);
  for (const card of cards) {
    assert.deepEqual(Object.keys(card).sort(), ['owner', 'state', 'title']);
    assert.match(card.title, /\S/);
    assert.match(card.owner, /\S/);
    assert.ok(['todo', 'doing', 'done'].includes(card.state), `state is ${card.state}`);
  }
});

async function serveBoard(t) {
  const server = createBoardServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

test('A person opens the board', async (t) => {
  const url = await serveBoard(t);

  const page = await fetch(`${url}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /^text\/html/);
  assert.match(await page.text(), /<h1>Herd board<\/h1>/);

  const cards = await (await fetch(`${url}/cards.json`)).json();
  const script = await (await fetch(`${url}/board.js`)).text();
  const served = await import(`data:text/javascript,${encodeURIComponent(script)}`);
  const html = served.renderCards(cards);
  for (const { title, owner, state } of cards) {
    for (const value of [title, owner, state]) assert.ok(html.includes(`>${value}<`), value);
  }
});

test('A person sees the card count', async (t) => {
  const url = await serveBoard(t);

  const page = await (await fetch(`${url}/`)).text();
  assert.match(page, /<\/h1>\s*<p id="card-count"><\/p>/);

  // Run the page's own script against a stand-in for the elements it fills.
  const elements = {};
  globalThis.document = { querySelector: (selector) => (elements[selector] ??= {}) };
  t.after(() => delete globalThis.document);
  const load = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (path) => load(new URL(path, url)));

  const [, script] = page.match(/<script type="module">(.*?)<\/script>/s);
  const board = new URL('./board.js', import.meta.url).href;
  await import(`data:text/javascript,${encodeURIComponent(script.replace('./board.js', board))}`);

  assert.equal(elements['#problem']?.textContent, undefined);
  assert.equal(elements['#card-count'].textContent, '5 cards');
});

test("the page's own files are served with their type", async (t) => {
  const url = await serveBoard(t);

  for (const [file, type] of [
    ['index.html', 'text/html'],
    ['style.css', 'text/css'],
    ['board.js', 'text/javascript'],
    ['cards.json', 'application/json'],
  ]) {
    const response = await fetch(`${url}/${file}?v=1`);
    assert.equal(response.status, 200, file);
    assert.ok(response.headers.get('content-type').startsWith(type), file);
  }
});

test('anything outside the folder or missing answers 404', async (t) => {
  const url = await serveBoard(t);
  const { port } = new URL(url);

  // fetch resolves `..` before it sends, so these paths go out raw.
  for (const path of [
    '/../../README.md',
    '/%2e%2e/%2e%2e/README.md',
    '/..%2f..%2fREADME.md',
    '/..%5c..%5cREADME.md',
    '/%E0%A4%A',
    '/%00',
    '/%2e',
    '/../herdr-board',
    '/missing.html',
  ]) {
    const [response] = await once(get({ host: '127.0.0.1', port, path }), 'response');
    response.resume();
    assert.equal(response.statusCode, 404, path);
  }
});

/** Starts the board under `env` with `listen` faked, and returns the options it was called with. */
function listenOptions(t, env) {
  const server = createBoardServer();
  const listen = t.mock.method(server, 'listen', () => server);
  startBoard(env, server);
  assert.equal(listen.mock.callCount(), 1);
  return listen.mock.calls[0].arguments[0];
}

test('PORT is not set', (t) => {
  assert.deepEqual(listenOptions(t, {}), { port: 4317, host: '127.0.0.1' });
  assert.deepEqual(listenOptions(t, { PORT: '' }), { port: 4317, host: '127.0.0.1' });
});

test('PORT moves the board', (t) => {
  assert.deepEqual(listenOptions(t, { PORT: '4318' }), { port: 4318, host: '127.0.0.1' });
});

test('the started server logs its pid and a URL that answers', { timeout: 10_000 }, async (t) => {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: import.meta.dirname,
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());

  let line = '';
  for await (line of createInterface({ input: child.stdout })) break;
  const [, url, pid] = line.match(/(http:\/\/127\.0\.0\.1:\d+\/) \(pid (\d+)\)/) ?? [];
  assert.ok(url, `the start line was: ${line}`);
  assert.equal(Number(pid), child.pid);
  assert.equal((await fetch(url)).status, 200);
});
