import test from 'node:test'
import assert from 'node:assert/strict'
import { runtimeConfig } from '../src/lib/runtime-config.ts'

test('build sem modo não abre demo; configuração conectada incompleta não faz fallback', () => {
  assert.equal(runtimeConfig({}, false).mode, 'unconfigured')
  assert.equal(runtimeConfig({}, true).mode, 'demo')
  const config = runtimeConfig({ mode: 'connected' }, true)
  assert.equal(config.mode, 'connected')
  assert.ok(config.error)
})
test('configuração rejeita segredo, URL inválida, HTTP remoto e credenciais na URL', () => {
  const key = 'sb_publishable_example'
  for (const url of [
    'invalid',
    'http://example.com',
    'https://user:pass@example.com',
    'https://example.com/incorrect',
  ]) {
    assert.ok(runtimeConfig({ mode: 'connected', url, key }, false).error)
  }
  assert.ok(
    runtimeConfig(
      { mode: 'connected', url: 'https://example.com', key: 'sb_secret_do_not_use' },
      false,
    ).error,
  )
  assert.equal(
    runtimeConfig({ mode: 'connected', url: 'https://example.com', key }, false).error,
    null,
  )
  assert.equal(
    runtimeConfig({ mode: 'connected', url: 'http://127.0.0.1:56321', key }, false).error,
    null,
  )
})
