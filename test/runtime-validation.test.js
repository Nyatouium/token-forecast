import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runLiveDshValidation } from '../runtime-validation.js'

const connected = { agents: { get() {} } }

test('live probe verifies real session path and temporary storage round trip', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tf-runtime-'))
  try {
    const report = await runLiveDshValidation(connected, { dataDir: dir, sessionReadVerified: true })
    assert.equal(report.liveDshVerified, true)
    assert.deepEqual(report.evidence, { requiredCapabilities: true, sessionReadVerified: true, storageRoundTrip: true })
    assert.deepEqual(await readdir(dir), [])
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('live probe never verifies without a successful session read', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tf-runtime-'))
  try {
    const report = await runLiveDshValidation(connected, { dataDir: dir, sessionReadVerified: false })
    assert.equal(report.liveDshVerified, false)
    assert.equal(report.evidence.storageRoundTrip, true)
    assert.deepEqual(await readdir(dir), [])
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('live probe remains unverified when required host capability is absent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tf-runtime-'))
  try {
    const report = await runLiveDshValidation({}, { dataDir: dir, sessionReadVerified: true })
    assert.equal(report.liveDshVerified, false)
    assert.equal(report.evidence.requiredCapabilities, false)
    assert.deepEqual(await readdir(dir), [])
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('live probe reports storage failure and never claims verification', async () => {
  const report = await runLiveDshValidation(connected, { dataDir: null, sessionReadVerified: true })
  assert.equal(report.liveDshVerified, false)
  assert.equal(report.evidence.storageRoundTrip, false)
  assert.ok(report.storageError)
})
