// Run with Node.js 22 or later: node tests/smoke.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

// Only copy the server modules and web assets. The user's data and optional
// sample lesson never enter this test, even when installed in the checkout.
const root = fileURLToPath(new URL('../', import.meta.url))
const work = await mkdtemp(join(tmpdir(), 'listenote-test-'))
const initial = randomUUID()
let server, origin

async function start() {
  for (const entry of ['server.mjs', 'accounts.mjs', 'library.mjs', 'sharing.mjs',
    'language.mjs', 'public']) {
    await cp(join(root, entry), join(work, entry), { recursive: true })
  }
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  origin = 'http://127.0.0.1:' + port
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: work, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, LISTENOTE_DATA: join(work, 'data'), LISTENOTE_PORT: String(port),
      LISTENOTE_ADMIN_PASSWORD: initial, LISTENOTE_TRUST_PROXY: '0' }
  })
  let log = ''
  server.stdout.on('data', chunk => { log += chunk })
  await once(server, 'spawn')
  for (let attempt = 0; attempt < 300 && server.exitCode === null; attempt++) {
    if (log.includes(origin)) return
    await sleep(50)
  }
  throw Error('The isolated server did not start')
}

async function request(client, route, method = 'GET', value, status = 200, extra = {}) {
  const json = value !== undefined && !Buffer.isBuffer(value)
  const response = await fetch(origin + route, {
    method, redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { origin, 'x-listenote': '1', ...client, ...extra,
      ...(json ? { 'content-type': 'application/json' } : {}) },
    body: json ? JSON.stringify(value) : value
  })
  assert.equal(response.status, status, method + ' ' + route)
  if (response.headers.get('content-type')?.includes('application/json')) {
    const result = await response.json()
    if (response.headers.has('set-cookie') && result.user) {
      client.cookie = response.headers.get('set-cookie').split(';')[0]
      client['x-listenote-user'] = result.user.id
    }
    return result
  }
  return Buffer.from(await response.arrayBuffer())
}

async function onboard(username, admin) {
  const client = {}
  const password = admin ? randomUUID() : initial
  if (admin) await request(admin, '/api/users', 'POST', { username, password })
  const first = await request(client, '/api/login', 'POST', { username, password })
  assert.equal(first.user.mustChange, true)
  await request(client, '/api/library', 'GET', undefined, 403)
  const updated = await request(client, '/api/password', 'POST', {
    currentPassword: password, newPassword: randomUUID()
  })
  assert.equal(updated.user.mustChange, false)
  assert.deepEqual((await request(client, '/api/library')).items, [])
  return client
}

try {
  await start()
  assert.match((await request({}, '/')).toString(), /Listenote/)
  await request({}, '/api/library', 'GET', undefined, 401)
  for (const locale of ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'pt', 'ar']) {
    const preference = await request({}, '/api/language', 'GET', undefined, 200, { 'accept-language': locale })
    assert.equal(preference.locale, locale)
    const catalog = await request({}, '/locales/' + locale + '.json')
    assert.ok(Object.keys(catalog).length > 300, 'Incomplete catalog for ' + locale)
  }
  const admin = await onboard('admin')
  const owner = await onboard('owner', admin)
  const viewer = await onboard('viewer', admin)
  console.log('PASS language selection, mandatory password changes and empty libraries')

  const bytes = Buffer.from('Mock recording for the import test')
  const { id } = await request(owner, '/api/import', 'POST', bytes, 200, { 'x-format': 'mp3', 'x-duration': '4' })
  const own = '/api/items/' + id
  const lines = [{ start: 0, end: 4, text: 'See you soon.' }]
  await request(owner, own, 'PUT', { title: 'Farewells', lines, words: [] })
  await request(owner, own + '/state', 'PATCH', { notes: 'Owner note' })
  assert.deepEqual((await request(viewer, '/api/library')).items, [])
  await request(viewer, own + '/media', 'GET', undefined, 404)

  const management = '/api/admin/materials'
  await request(owner, management, 'GET', undefined, 403)
  const [item] = (await request(admin, management)).items
  assert.equal(item.shared, false)
  const review = management + '/' + item.id
  assert.ok(!Object.hasOwn(await request(admin, review), 'state'))
  await request(admin, review, 'PATCH', { shared: true, revision: item.revision })
  const [visible] = (await request(viewer, '/api/library')).items
  assert.equal(visible.readOnly, true)
  const shared = '/api/items/' + visible.id
  await request({}, shared + '/media', 'GET', undefined, 401)
  assert.deepEqual(await request(viewer, shared + '/media'), bytes)
  assert.deepEqual((await request(viewer, shared)).lines, lines)
  await request(viewer, shared, 'PUT', { title: 'Overwrite' }, 405)
  await request(viewer, shared + '/state', 'PATCH', { notes: 'Viewer note' })
  assert.equal((await request(owner, own)).state.notes, 'Owner note')
  assert.equal((await request(viewer, shared)).state.notes, 'Viewer note')

  const { revision } = await request(admin, review)
  await request(admin, review, 'PATCH', { shared: false, revision })
  assert.deepEqual((await request(viewer, '/api/library')).items, [])
  await request(viewer, shared + '/media', 'GET', undefined, 404)
  assert.deepEqual(await request(owner, own + '/media'), bytes)
  console.log('PASS private import, administrator sharing, isolated notes and withdrawal')
} finally {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await rm(work, { recursive: true, force: true, maxRetries: 5 })
}
