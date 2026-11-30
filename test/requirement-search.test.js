import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createAuth } from '../src/auth.js';
import { createApp } from '../src/server.js';
import { createStore } from '../src/store.js';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(rootDir, 'public');
const projects = [
  { id: 'project-one', code: 'ONE', name: 'Project One' },
  { id: 'project-two', code: 'TWO', name: 'Project Two' }
];
const config = {
  load: () => ({
    projects,
    types: [
      { id: 'functional', name: 'Функциональное' },
      { id: 'non-functional', name: 'Нефункциональное' },
      { id: 'security', name: 'Безопасность' }
    ],
    statuses: [{ id: 'new', name: 'Новая' }, { id: 'draft', name: 'Черновик' }],
    priorities: [{ id: 'medium', name: 'Средняя' }, { id: 'high', name: 'Высокая' }],
    complexities: [{ id: 'low', name: 'Низкая' }, { id: 'medium', name: 'Средняя' }]
  })
};
const requirements = [
  { id: 'req-description', number: 'ONE-001', description: 'Экспорт отчета в PDF', detailsMarkdown: 'Поддерживается печать.', type: 'functional', priority: 'medium', status: 'new', complexity: 'low', release: '1.0', projectId: 'project-one' },
  { id: 'req-details', number: 'ONE-002', description: 'Скорость формирования отчета', detailsMarkdown: 'Отчет формируется не дольше 3 секунд.', type: 'non-functional', priority: 'high', status: 'draft', complexity: 'medium', release: '2.0', projectId: 'project-one' },
  { id: 'req-number-only', number: 'ONE-777', description: 'Требование без совпадений', detailsMarkdown: '', type: 'functional', priority: 'medium', status: 'new', complexity: 'low', release: '1.0', projectId: 'project-one' },
  { id: 'req-type-only', number: 'ONE-003', description: 'Требование про защиту данных', detailsMarkdown: '', type: 'security', priority: 'medium', status: 'new', complexity: 'low', release: '1.0', projectId: 'project-one' },
  { id: 'req-other-project', number: 'TWO-001', description: 'Экспорт отчета в PDF', detailsMarkdown: 'Отчет формируется не дольше 3 секунд.', type: 'functional', priority: 'medium', status: 'new', complexity: 'low', release: '1.0', projectId: 'project-two' }
];

async function createTestServer(t) {
  const directory = mkdtempSync(join(tmpdir(), 'rms-requirement-search-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const dataFile = join(directory, 'database.json');
  const passwordHash = createHash('sha256').update('test-password').digest('hex');
  const store = createStore(dataFile, {
    users: [
      { id: 'admin', username: 'admin', passwordHash, name: 'Admin', role: 'Администратор', projectIds: [], permissions: { create: true, read: true, update: true, delete: true } }
    ],
    requirements
  });
  const auth = createAuth(store);
  store.data.users.push(
    { id: 'reader', username: 'reader', passwordHash, name: 'Reader', role: 'Пользователь', projectIds: ['project-one'], projectPermissions: { 'project-one': { create: false, read: true, update: false, delete: false } } }
  );
  store.save();
  const app = await createApp({ port: 0, publicDir, store, config, auth });
  await new Promise((resolve) => app.listen(resolve));
  t.after(() => new Promise((resolve, reject) => app.close((error) => error ? reject(error) : resolve())));
  const address = app.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function login(username) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'test-password' })
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }

  async function request(cookie, path) {
    const response = await fetch(`${baseUrl}${path}`, { headers: { cookie } });
    return { status: response.status, payload: await response.json() };
  }

  return { request, login };
}

async function searchIds(server, cookie, params) {
  const query = new URLSearchParams({ projectId: 'project-one', ...params });
  const response = await server.request(cookie, `/api/requirements?${query}`);
  assert.equal(response.status, 200);
  return response.payload.requirements.map((item) => item.id);
}

test('searches requirements by short and detailed description only', async (t) => {
  const server = await createTestServer(t);
  const reader = await server.login('reader');

  assert.deepEqual(await searchIds(server, reader, { search: 'ЭКСПОРТ' }), ['req-description']);
  assert.deepEqual(await searchIds(server, reader, { search: '3 СЕКУНД' }), ['req-details']);
  assert.deepEqual(await searchIds(server, reader, { search: 'защиту' }), ['req-type-only']);
  assert.deepEqual(await searchIds(server, reader, { search: 'PDF Поддерживается' }), []);
});

test('does not search by requirement number or type', async (t) => {
  const server = await createTestServer(t);
  const reader = await server.login('reader');

  assert.deepEqual(await searchIds(server, reader, { search: 'ONE-777' }), []);
  assert.deepEqual(await searchIds(server, reader, { search: 'security' }), []);
  assert.deepEqual(await searchIds(server, reader, { search: 'Безопасность' }), []);
  assert.deepEqual(await searchIds(server, reader, { search: 'Функциональное' }), []);
});

test('combines search with field filters and keeps the active project scope', async (t) => {
  const server = await createTestServer(t);
  const reader = await server.login('reader');

  assert.deepEqual(await searchIds(server, reader, { search: 'отчета', type: 'non-functional' }), ['req-details']);
  assert.deepEqual(await searchIds(server, reader, { search: 'отчета' }), ['req-description', 'req-details']);
});
