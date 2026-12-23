const test = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { isBuiltin } = require('node:module')

const key = 'shop-1:return:482:item-1'
const amount = 3900

function experiment(title, run) {
  const skip = isBuiltin('node:sqlite') ? false : 'SQLite unavailable. Run with Node.js 24.'
  test(title, { skip, timeout: 30000 }, async t => {
    const { openLedger } = require('./ledger.js')
    const { deliver } = require('./workers.js')
    const directory = mkdtempSync(join(tmpdir(), 'ledger-test-'))
    t.after(() => rmSync(directory, { recursive: true, force: true, maxRetries: 3 }))
    await run(directory, openLedger, deliver)
  })
}

experiment('four pending deliveries race for one provider receipt', async (dir, open, deliver) => {
  const results = await deliver(dir, key, amount, { workers: 4 })
  assert.equal(results.filter(r => r.source === 'new refund').length, 1)
  assert.equal(results.filter(r => r.source === 'provider replay').length, 3)
  for (const result of results) {
    assert.equal(result.receipt, results[0].receipt)
    assert.equal(result.cents, amount)
  }
  const db = open(dir)
  try {
    const receipt = results[0].receipt
    assert.deepEqual(db.status(key), { local: receipt, provider: receipt, refunds: 1 })
    assert.equal(db.prepare(key, amount)().source, 'local receipt')
  } finally { db.close() }
})

experiment('lost acknowledgement survives two crashes and concurrent recovery', async (dir, open, deliver) => {
  for (let i = 0; i < 2; i++) {
    const [exit] = await deliver(dir, key, amount, { crash: true })
    assert.equal(exit.source, 'crashed')
    const db = open(dir)
    try {
      assert.deepEqual(db.status(key), { local: null, provider: 1, refunds: 1 })
      assert.throws(() => db.prepare(key, 4900), /Mismatched amount/)
    } finally { db.close() }
  }
  const recovery = await deliver(dir, key, amount, { workers: 2 })
  for (const reply of recovery) {
    assert.deepEqual(reply, { receipt: 1, cents: amount, source: 'provider replay' })
  }
  const [later] = await deliver(dir, key, amount)
  assert.deepEqual(later, { receipt: 1, cents: amount, source: 'local receipt' })
  const db = open(dir)
  try {
    assert.deepEqual(db.status(key), { local: 1, provider: 1, refunds: 1 })
  } finally { db.close() }
})

experiment('a pending request before payment can safely resume', async (dir, open) => {
  const first = open(dir)
  try {
    first.prepare(key, amount)
    assert.deepEqual(first.status(key), { local: null, provider: null, refunds: 0 })
  } finally { first.close() }
  const second = open(dir)
  try {
    assert.equal(second.prepare(key, amount)().source, 'new refund')
    assert.equal(second.status(key).refunds, 1)
  } finally { second.close() }
})

experiment('reject changed amounts and keep independent keys separate', async (dir, open) => {
  const db = open(dir)
  try {
    for (const value of [0, -1, 1.2, '3900', NaN]) {
      assert.throws(() => db.prepare(key, value), /Invalid refund/)
    }
    for (const invalid of ['', ' ', null, 'bad\0key']) {
      assert.throws(() => db.prepare(invalid, amount), /Invalid refund/)
    }
    const first = db.prepare(key, amount)()
    assert.throws(() => db.prepare(key, 4900), /Mismatched amount/)
    const second = db.prepare(key + ':other', amount)()
    assert.notEqual(first.receipt, second.receipt)
    assert.equal(db.status(key).refunds, 2)
  } finally { db.close() }
})
