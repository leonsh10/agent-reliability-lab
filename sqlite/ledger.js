// Two independent commits model the gap between a payment and its acknowledgement.
const { DatabaseSync } = require('node:sqlite')
const { join } = require('node:path')

function connect(file, schema) {
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL;')
    db.exec(schema)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

function openLedger(directory) {
  const app = connect(join(directory, 'app.sqlite'), `
    CREATE TABLE IF NOT EXISTS requests (
      operation TEXT PRIMARY KEY NOT NULL,
      cents INTEGER NOT NULL CHECK (cents > 0),
      receipt INTEGER UNIQUE
    ) STRICT`)
  let provider
  try {
    provider = connect(join(directory, 'provider.sqlite'), `
      CREATE TABLE IF NOT EXISTS refunds (
        receipt INTEGER PRIMARY KEY,
        operation TEXT UNIQUE NOT NULL,
        cents INTEGER NOT NULL CHECK (cents > 0)
      ) STRICT`)
  } catch (error) {
    app.close()
    throw error
  }

  const request = app.prepare('SELECT cents, receipt FROM requests WHERE operation = ?')
  const refund = provider.prepare('SELECT cents, receipt FROM refunds WHERE operation = ?')
  const reserve = app.prepare(`INSERT INTO requests(operation, cents) VALUES (?, ?)
    ON CONFLICT(operation) DO NOTHING`)
  const issue = provider.prepare(`INSERT INTO refunds(operation, cents) VALUES (?, ?)
    ON CONFLICT(operation) DO NOTHING`)
  const acknowledge = app.prepare(`UPDATE requests SET receipt = ?
    WHERE operation = ? AND cents = ? AND receipt IS NULL`)

  // Both workers can see a pending request. Neither owns an exclusive lease.
  function prepare(operation, cents) {
    if (typeof operation !== 'string' || !operation.trim() || operation.includes('\0') ||
        !Number.isSafeInteger(cents) || cents <= 0) throw new RangeError('Invalid refund')
    reserve.run(operation, cents)
    const prior = request.get(operation)
    if (prior.cents !== cents) throw new Error('Mismatched amount for existing key')

    return function complete(afterCommit = () => {}) {
      if (prior.receipt !== null) return { ...prior, source: 'local receipt' }

      // The unique constraint at the provider is what prevents a second effect.
      // Each statement commits independently. A retry uses the same operation key.
      const { changes } = issue.run(operation, cents)
      const result = refund.get(operation)
      if (result.cents !== cents) throw new Error('Provider amount mismatch')
      afterCommit()
      acknowledge.run(result.receipt, operation, cents)
      if (request.get(operation).receipt !== result.receipt) throw new Error('Receipt mismatch')
      return { ...result, source: changes ? 'new refund' : 'provider replay' }
    }
  }

  return {
    prepare,
    status(operation) {
      return {
        local: request.get(operation)?.receipt ?? null,
        provider: refund.get(operation)?.receipt ?? null,
        refunds: provider.prepare('SELECT count(*) AS n FROM refunds').get().n
      }
    },
    close() {
      provider.close()
      app.close()
    }
  }
}

module.exports = { openLedger }
