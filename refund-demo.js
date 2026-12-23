const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')

async function main() {
  if (!require('node:module').isBuiltin('node:sqlite')) {
    throw new Error('Use Node.js 24 or newer for the SQLite demo. No npm install needed.')
  }
  const { deliver } = require('./sqlite/workers.js')
  const { openLedger } = require('./sqlite/ledger.js')
  const directory = mkdtempSync(join(tmpdir(), 'refund-demo-'))
  const key = 'shop-1:return:482:item-1'
  try {
    const ledger = openLedger(directory)
    try {
      console.log('1. Two workers receive the same $39 refund.')
      const pair = await deliver(directory, key, 3900, { workers: 2 })
      console.table(pair)
      assert.equal(pair[0].receipt, pair[1].receipt)
      assert.equal(ledger.status(key).refunds, 1)
      console.log('One refund. Both workers got the same receipt.')

      console.log('\n2. A different order. The worker exits after the provider commits.')
      const next = 'shop-1:return:483:item-1'
      await deliver(directory, next, 3900, { crash: true })
      const pending = ledger.status(next)
      console.log('Before restart:', pending)
      assert.equal(pending.local, null)
      assert.ok(pending.provider)
      const [recovered] = await deliver(directory, next, 3900)
      console.log('Fresh worker:', recovered)
      assert.equal(recovered.source, 'provider replay')
      assert.equal(recovered.receipt, pending.provider)
      const final = ledger.status(next)
      assert.equal(final.local, final.provider)
      assert.equal(final.refunds, 2)
      console.log('Two orders, two refunds. The restart recovered the missing receipt.')
    } finally {
      ledger.close()
    }
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
