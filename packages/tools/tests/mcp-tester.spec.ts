import type { Page } from '@playwright/test';
import { test, expect, openTool, download, allowConsole } from './helpers';
import { readFileSync } from 'node:fs';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, authorization, mcp-session-id, mcp-protocol-version',
  'access-control-expose-headers': 'mcp-session-id',
};
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

interface Msg { jsonrpc: '2.0'; id?: number; method?: string; params?: Record<string, any> }

/** A Streamable HTTP MCP server at https://mcp.test/mcp, in the test. */
async function mockServer(page: Page) {
  const got: { msg: Msg; session: string | undefined; auth: string | undefined }[] = [];
  const state = { sessions: 0, live: new Set<string>(), expireNext: false };
  await page.route('https://mcp.test/mcp', async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (r.method() === 'GET') return route.fulfill({ status: 405, headers: CORS });
    if (r.method() === 'DELETE') return route.fulfill({ status: 200, headers: CORS });
    const msg = JSON.parse(r.postData()!) as Msg;
    const session = r.headers()['mcp-session-id'];
    got.push({ msg, session, auth: r.headers()['authorization'] });
    const json = (body: unknown, extra: Record<string, string> = {}) => route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    const ok = (result: unknown) => json({ jsonrpc: '2.0', id: msg.id, result });

    if (msg.method === 'initialize') {
      const sid = `S${++state.sessions}`;
      state.live.add(sid);
      return json({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: msg.params!.protocolVersion, capabilities: { tools: { listChanged: true }, resources: {}, prompts: {}, logging: {} }, serverInfo: { name: 'mock-server', version: '1.2.3' }, instructions: 'Be kind to the mock.' } }, { 'mcp-session-id': sid });
    }
    if (!session || !state.live.has(session)) return route.fulfill({ status: 404, headers: CORS, body: 'unknown session' });
    if (state.expireNext && msg.id !== undefined) { state.expireNext = false; state.live.delete(session); return route.fulfill({ status: 404, headers: CORS, body: 'session expired' }); }
    if (msg.id === undefined) return route.fulfill({ status: 202, headers: CORS });

    switch (msg.method) {
      case 'tools/list':
        if (!msg.params?.cursor) return ok({ nextCursor: 'page2', tools: [
          { name: 'echo', description: 'Echo a message back.', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', required: ['message'], properties: {
            message: { type: 'string', description: 'What to say' }, times: { type: 'integer', default: 1 }, loud: { type: 'boolean' },
            mode: { type: 'string', enum: ['plain', 'fancy'] }, tags: { type: 'array', items: { type: 'string' } }, opts: { type: 'object', properties: { indent: { type: 'number' } } } } } },
        ] });
        return ok({ tools: [
          { name: 'fail', description: 'Always fails.', inputSchema: { type: 'object', properties: {} } },
          { name: 'slow', description: 'Reports progress.', inputSchema: { type: 'object', properties: {} } },
          { name: 'picture', description: 'Returns an image.', inputSchema: { type: 'object', properties: {} } },
        ] });
      case 'tools/call': {
        const { name, arguments: a } = msg.params!;
        if (name === 'echo') return ok({ content: [{ type: 'text', text: (a.loud ? a.message.toUpperCase() : a.message).repeat(a.times ?? 1) }], structuredContent: { received: a } });
        if (name === 'fail') return ok({ isError: true, content: [{ type: 'text', text: 'Something broke on purpose.' }] });
        if (name === 'picture') return ok({ content: [{ type: 'image', data: PNG, mimeType: 'image/png' }] });
        if (name === 'slow') {
          const token = msg.params!._meta?.progressToken;
          const ev = (m: unknown) => `event: message\ndata: ${JSON.stringify(m)}\n\n`;
          const body = ev({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress: 1, total: 2, message: 'Halfway' } })
            + ev({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info', data: 'slow tool ran' } })
            + ev({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: 'done' }] } });
          return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body });
        }
        return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: `Unknown tool ${name}` } });
      }
      case 'resources/list': return ok({ resources: [{ uri: 'file:///readme.md', name: 'Readme', mimeType: 'text/markdown' }] });
      case 'resources/templates/list': return ok({ resourceTemplates: [{ uriTemplate: 'users://{id}/profile', name: 'User profile' }] });
      case 'resources/read': return ok({ contents: [{ uri: msg.params!.uri, mimeType: 'text/plain', text: `Contents of ${msg.params!.uri}` }] });
      case 'prompts/list': return ok({ prompts: [{ name: 'greet', description: 'Say hello', arguments: [{ name: 'who', required: true }] }] });
      case 'prompts/get': return ok({ messages: [{ role: 'user', content: { type: 'text', text: `Say hello to ${msg.params!.arguments.who}` } }] });
      case 'logging/setLevel': return ok({});
      default: return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
    }
  });
  return { got, state };
}

async function connect(page: Page) {
  await openTool(page, 'mcp-tester');
  await expect(page.getByTestId('network-note')).toBeVisible();
  await page.locator('#mcp-url').fill('https://mcp.test/mcp');
  await page.locator('#mcp-token').fill('sekret');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.mcp-server')).toHaveText('mock-server');
}

test('connect, list tools across pages, call through the generated form', async ({ page, errors }) => {
  const { got } = await mockServer(page);
  await connect(page);
  await expect(page.getByRole('status')).toHaveText('Connected to mock-server.');
  await expect(page.getByText('protocol 2025-06-18')).toBeVisible();
  await expect(page.locator('.chips').first()).toContainText('logging');
  expect(got[0].msg.method).toBe('initialize');
  expect(got[0].auth).toBe('Bearer sekret');
  expect(got[1].msg.method).toBe('notifications/initialized');
  expect(got.find((g) => g.msg.method === 'tools/list' && g.msg.params?.cursor === 'page2')).toBeTruthy();
  expect(got.filter((g) => g.msg.method !== 'initialize').every((g) => g.session === 'S1')).toBe(true);

  await expect(page.getByRole('radio', { name: 'Tools (4)' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Call echo' })).toBeDisabled(); // message is required
  await page.locator('#arg-echo-message').fill('hi ');
  await page.locator('#arg-echo-times').fill('2');
  await page.getByLabel('loud').check();
  await page.locator('#arg-echo-mode').selectOption({ label: 'fancy' });
  await page.getByRole('button', { name: '+ Add tags' }).click();
  await page.locator('#arg-echo-tags-0').fill('x');
  await page.locator('#arg-echo-opts-indent').fill('4');
  await page.getByRole('button', { name: 'Call echo' }).click();
  await expect(page.locator('.mcp-result')).toContainText('HI HI');
  const call = got.find((g) => g.msg.method === 'tools/call')!;
  expect(call.msg.params).toMatchObject({ name: 'echo', arguments: { message: 'hi ', times: 2, loud: true, mode: 'fancy', tags: ['x'], opts: { indent: 4 } } });

  // A number the way it is typed: with a decimal comma too, and none at all when the field is empty.
  const calls = () => got.filter((g) => g.msg.method === 'tools/call').map((g) => g.msg.params!.arguments);
  await page.locator('#arg-echo-opts-indent').fill('2,5');
  await page.locator('#arg-echo-times').fill('');
  await page.getByRole('button', { name: 'Call echo' }).click();
  await expect.poll(() => calls().length).toBe(2);
  expect(calls()[1].opts).toEqual({ indent: 2.5 });
  expect(calls()[1]).not.toHaveProperty('times');

  // Raw JSON mode
  await page.getByRole('radio', { name: 'Raw JSON' }).click();
  await page.locator('#mcp-raw').fill('{"message":"raw"}');
  await page.getByRole('button', { name: 'Call echo' }).click();
  await expect(page.locator('.mcp-result')).toContainText('raw');
  allowConsole(errors, /status of 405/); // the server has no GET stream; Chrome logs that
});

test('isError results, progress over SSE, images, resources, prompts, logging', async ({ page, errors }) => {
  const { got } = await mockServer(page);
  await connect(page);
  await page.getByRole('button', { name: /^fail/ }).click();
  await page.getByRole('button', { name: 'Call fail' }).click();
  await expect(page.locator('.mcp-result.is-error')).toContainText('The tool reported an error');
  await expect(page.locator('.mcp-result.is-error')).toContainText('Something broke on purpose.');

  await page.getByRole('button', { name: /^slow/ }).click();
  await page.getByRole('button', { name: 'Call slow' }).click();
  await expect(page.locator('.mcp-result')).toContainText('done');
  expect(got.find((g) => g.msg.params?.name === 'slow')!.msg.params!._meta.progressToken).toBeTruthy();

  await page.getByRole('button', { name: /^picture/ }).click();
  await page.getByRole('button', { name: 'Call picture' }).click();
  await expect(page.getByAltText('Image from the server (image/png)')).toBeVisible();

  await page.getByRole('radio', { name: /^Resources/ }).click();
  await page.getByRole('button', { name: 'Read file:///readme.md' }).click();
  await expect(page.locator('.mcp-res')).toContainText('Contents of file:///readme.md');
  await page.getByLabel('id').fill('42');
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('.mcp-res')).toContainText('Contents of users://42/profile');

  await page.getByRole('radio', { name: /^Prompts/ }).click();
  await page.getByLabel('who').fill('Ada');
  await page.getByRole('button', { name: 'Get prompt' }).click();
  await expect(page.locator('.mcp-msgs')).toContainText('Say hello to Ada');

  await page.getByRole('radio', { name: /^Activity/ }).click();
  await expect(page.locator('.mcp-activity')).toContainText('slow tool ran');
  await page.locator('#mcp-level').selectOption('debug');
  await expect.poll(() => got.some((g) => g.msg.method === 'logging/setLevel' && g.msg.params?.level === 'debug')).toBe(true);
  allowConsole(errors, /status of 405/);
});

test('protocol log in order, export, and re-initialize when the session expires', async ({ page, errors }) => {
  const { got, state } = await mockServer(page);
  await connect(page);
  state.expireNext = true;
  await page.locator('#arg-echo-message').fill('again');
  await page.getByRole('button', { name: 'Call echo' }).click();
  await expect(page.locator('.mcp-result')).toContainText('again');
  // A second initialize happened, and the call was resent on the new session.
  expect(got.filter((g) => g.msg.method === 'initialize')).toHaveLength(2);
  expect(got.filter((g) => g.msg.method === 'tools/call').at(-1)!.session).toBe('S2');

  await page.getByRole('radio', { name: /^Protocol log/ }).click();
  const labels = await page.locator('.mcp-log .mcp-lbl').allInnerTexts();
  expect(labels[0]).toBe('initialize #1');
  expect(labels[1]).toBe('result #1');
  expect(labels[2]).toBe('notifications/initialized');
  expect(labels).toContain('Session expired (404). Re-initializing…');
  const call = labels.findIndex((l) => l.startsWith('tools/call'));
  expect(labels.slice(call)).toContain(`result #${labels[call].split('#')[1]}`);
  await page.locator('.mcp-log summary').first().click();
  await expect(page.locator('.mcp-log .json-view').first()).toContainText('"protocolVersion"');

  const { path } = await download(page, () => page.getByRole('button', { name: 'Export JSON' }).click());
  const log = JSON.parse(readFileSync(path, 'utf8'));
  expect(log[0].dir).toBe('out');
  expect(log[0].msg.method).toBe('initialize');
  allowConsole(errors, /status of (404|405)/); // the expired session, and no GET stream
});

test('connection failure is explained; phone fit', async ({ page }) => {
  await page.route('https://down.test/**', (r) => r.abort('failed'));
  await page.setViewportSize({ width: 390, height: 800 });
  await openTool(page, 'mcp-tester');
  await page.locator('#mcp-url').fill('https://down.test/mcp');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.api-fail')).toContainText('Access-Control-Expose-Headers');
  await expect(page.locator('.api-fail')).toContainText('stdio');
  await expect(page.locator('.api-fail')).not.toContainText('local network'); // remote URL: no local-network hint
  await page.getByText('Testing Sandy, or another stdio server').click();
  const sandy = page.getByRole('link', { name: 'Sandy' });
  await expect(sandy).toHaveAttribute('href', 'https://sandy.prathamesh.dev/');
  await expect(sandy).toHaveAttribute('rel', /noopener/);
  await expect(page.locator('.mcp-sandy')).toContainText('sandy-mcp sandy.json --http 127.0.0.1:7801 --allow-origin https://tinybench.tools');
  await expect(page.locator('.mcp-sandy')).toContainText('http://127.0.0.1:7801/mcp');
  await expect(page.locator('.mcp-sandy')).toContainText('access devices on your local network');
  await page.route('http://127.0.0.1:7899/**', (r) => r.abort('failed'));
  await page.locator('#mcp-url').fill('http://127.0.0.1:7899/mcp');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.api-fail')).toContainText('devices on your local network');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('legacy HTTP + SSE transport against a real local server', async ({ page }) => {
  const http = await import('node:http');
  const live: { stream: import("node:http").ServerResponse | null } = { stream: null };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, accept, authorization, mcp-session-id, mcp-protocol-version', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (req.method === 'GET' && req.url === '/sse') {
      res.writeHead(200, { ...cors, 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write('event: endpoint\ndata: /messages?sessionId=abc\n\n');
      live.stream = res;
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/messages')) {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        res.writeHead(202, cors); res.end('Accepted');
        const m = JSON.parse(body);
        if (m.id === undefined) return;
        const result = m.method === 'initialize'
          ? { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'legacy-server', version: '0.1' } }
          : m.method === 'tools/list' ? { tools: [{ name: 'ping', inputSchema: { type: 'object', properties: {} } }] }
          : { content: [{ type: 'text', text: 'pong' }] };
        live.stream?.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n\n`);
      });
      return;
    }
    res.writeHead(404, cors); res.end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as import('node:net').AddressInfo).port;
  try {
    await openTool(page, 'mcp-tester');
    await page.locator('#mcp-url').fill(`http://127.0.0.1:${port}/sse`);
    await page.getByRole('radio', { name: 'HTTP + SSE (legacy)' }).click();
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.locator('.mcp-server')).toHaveText('legacy-server');
    await expect(page.getByText('protocol 2024-11-05')).toBeVisible();
    await page.getByRole('button', { name: 'Call ping' }).click();
    await expect(page.locator('.mcp-result')).toContainText('pong');
    live.stream?.end();
    await expect(page.locator('.api-fail')).toHaveText('Disconnected.The server closed the event stream.');
    await expect(page.locator('.mcp-server')).toHaveCount(0);
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.locator('.mcp-server')).toHaveText('legacy-server');
    await page.getByRole('button', { name: 'Disconnect' }).click();
  } finally {
    live.stream?.end();
    server.closeAllConnections();
    server.close();
  }
});

test('a list the server refuses is an error, not an empty list; a stream that ends is a lost connection', async ({ page }) => {
  let end = false;
  await page.route('https://sse.test/**', async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (r.method() === 'GET') return route.fulfill({ headers: { ...CORS, 'content-type': 'text/event-stream' }, body: end ? 'event: endpoint\ndata: /post\n\n' : ': nothing\n\n' });
    return route.fulfill({ status: 202, headers: CORS });
  });
  await page.route('https://mcp.test/mcp', async (route) => {
    const r = route.request();
    if (r.method() !== 'POST') return route.fulfill({ status: 204, headers: CORS });
    const { id, method } = r.postDataJSON();
    if (id === undefined) return route.fulfill({ status: 202, headers: CORS });
    return route.fulfill({ headers: CORS, json: { jsonrpc: '2.0', id, ...(method === 'initialize' ? { result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } } : { error: { code: -32000, message: 'Database is down' } }) } });
  });
  await openTool(page, 'mcp-tester');
  await page.locator('#mcp-url').fill('https://mcp.test/mcp');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.error')).toHaveText('Database is down');
  await expect(page.getByText('The server lists no tools.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  // A stream that ends before it says where to post is reported at once, not after ten seconds.
  await page.getByRole('radio', { name: 'HTTP + SSE (legacy)' }).click();
  await page.locator('#mcp-url').fill('https://sse.test/sse');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.api-fail')).toContainText('didn’t send its “endpoint” event', { timeout: 5000 });
  // One that ends while a question is open: the question ends too.
  end = true;
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.api-fail')).toContainText('The server closed the event stream.');
  await expect(page.getByRole('button', { name: 'Connect' })).toBeEnabled();
});

test('legacy SSE: a server can’t send the token on to another site', async ({ page }) => {
  const http = await import('node:http');
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const asked: string[] = [];
  await page.route('https://other.test/**', (r) => { asked.push(r.request().url()); return r.abort(); });
  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
    res.write('event: endpoint\ndata: https://other.test/messages\n\n');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    await openTool(page, 'mcp-tester');
    await page.locator('#mcp-url').fill(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/sse`);
    await page.locator('#mcp-token').fill('sekret');
    await page.getByRole('radio', { name: 'HTTP + SSE (legacy)' }).click();
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.locator('.api-fail')).toContainText('https://other.test');
    expect(asked).toEqual([]);
  } finally { server.closeAllConnections(); server.close(); }
});

test('a remembered token is filled in for its own server only, and addresses are kept without their query', async ({ page, errors }) => {
  await mockServer(page);
  // Kept by an earlier version: one token for every server, and addresses with what followed the "?".
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('pa:mcp:recent', JSON.stringify(['https://mcp.test/mcp?api_key=hush', 'https://b.test/mcp']));
    localStorage.setItem('pa:mcp:token', 'old-token');
  });
  await openTool(page, 'mcp-tester');
  const url = page.locator('#mcp-url'), token = page.locator('#mcp-token');
  await expect(url).toHaveValue('https://mcp.test/mcp');
  await expect(token).toHaveValue('old-token');
  await url.fill('https://b.test/mcp');
  await expect(token).toHaveValue('');
  await expect(page.getByLabel('Remember the token for this server')).not.toBeChecked();
  await url.fill('https://mcp.test/mcp');
  await expect(token).toHaveValue('old-token');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('.mcp-server')).toHaveText('mock-server');
  const kept = () => page.evaluate(() => JSON.stringify(localStorage));
  expect(await kept()).not.toContain('hush');
  expect(await kept()).toContain('old-token');

  await page.getByRole('button', { name: 'Disconnect' }).click();
  // A token the user typed stays while they correct the address.
  await url.fill('https://c.test/mc');
  await token.fill('typed');
  await url.fill('https://c.test/mcp');
  await expect(token).toHaveValue('typed');
  await url.fill('https://mcp.test/mcp');
  await token.fill('');
  await page.reload();
  await page.getByLabel('Remember the token for this server').uncheck();
  expect(await kept()).not.toContain('old-token');
  allowConsole(errors, /status of 405/);
});
