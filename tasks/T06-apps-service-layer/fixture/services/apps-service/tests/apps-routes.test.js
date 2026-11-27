// harness-bench (not in the source repository, which had no server tests at this commit): the HTTP behaviour of
// the apps router, driven through the express shim. It must hold before and after the refactor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import router from '../src/services/apps.js';

function handler(method, path) {
  const route = router.routes.find((r) => r.method === method && r.path === path);
  assert.ok(route, `${method.toUpperCase()} ${path} is registered`);
  return route.handlers.at(-1);
}

async function call(method, path, req = {}) {
  const res = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; } };
  let forwarded = null;
  await handler(method, path)({ body: {}, params: {}, ...req }, res, (err) => { forwarded = err; });
  if (forwarded) throw forwarded;
  return res;
}

test('POST / with a blank name answers 400 with the error message', async () => {
  const res = await call('post', '/', { body: { name: '   ' } });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: 'App name is required.' });
});

test('POST / creates the app with a trimmed name and answers 201', async () => {
  const res = await call('post', '/', { body: { name: '  Alpha ' } });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.name, 'Alpha');
  assert.ok(res.body._id);
});

test('GET / lists apps newest first', async () => {
  await call('post', '/', { body: { name: 'Beta' } });
  const res = await call('get', '/');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.map((a) => a.name), ['Beta', 'Alpha']);
});

test('DELETE /:id of an unknown app answers 404 with the error message', async () => {
  const res = await call('delete', '/:id', { params: { id: 'missing' } });
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'App not found.' });
});

test('DELETE /:id of an existing app answers 204', async () => {
  const created = await call('post', '/', { body: { name: 'Gamma' } });
  const res = await call('delete', '/:id', { params: { id: created.body._id } });
  assert.equal(res.statusCode, 204);
});
