import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'

test('update probe goes to the live app root, ignores login and detects only a changed entry', async () => {
  const handlers = []
  const location = new URL('https://app.test/')
  const self = { addEventListener(name, fn) { if (name === 'fetch') handlers.push(fn) } }
  vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, location, URL })
  const source = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const probe = source.slice(source.indexOf('const zkus = async', source.indexOf('function TmNovaVerze()')))
  const entry = '/assets/index-current.js'
  let asset = entry, shown = false, calls = 0, redirect = false
  const context = {
    zivy: true, nova: false, navigator: { onLine: true }, document: { visibilityState: 'visible' },
    TM_BEZICI_BUNDLE: entry, TM_BEZICI_REVIZE: null,
    setNova(value) { shown = value },
    fetch: async (path, init) => {
      const request = new Request(new URL(path, location), init)
      const event = { request, respondWith(response) { Promise.resolve(response).catch(() => {}); throw new Error('intercepted by offline cache') } }
      for (const handle of handlers) handle(event)
      if (request.url === location.href && request.redirect === 'manual') calls++
      return { ok: true, redirected: redirect, headers: new Headers({ 'content-type': 'text/html' }), text: async () => '<html></html>' }
    },
    DOMParser: class {
      parseFromString() {
        return { querySelector: selector => selector.startsWith('script[type="module"]') ? { getAttribute: () => asset } : null }
      }
    },
  }
  const check = vm.runInNewContext(probe.slice(0, probe.indexOf('const prvni =')) + '\nzkus', context)
  await check()
  assert.equal(shown, false)
  redirect = true
  asset = '/assets/index-next.js'
  await check()
  assert.equal(shown, false)
  redirect = false
  await check()
  assert.equal(calls, 3)
  assert.equal(shown, true)
})
