const { fork } = require('node:child_process')
const { openLedger } = require('./ledger.js')

const crashCode = 73

if (require.main === module) {
  const [directory, key, amount, mode] = process.argv.slice(2)
  const ledger = openLedger(directory)
  const complete = ledger.prepare(key, Number(amount))
  process.once('message', () => {
    const result = complete(() => {
      // Simulate a lost acknowledgement. Exit without closing or updating the app.
      if (mode === 'crash') process.exit(crashCode)
    })
    ledger.close()
    process.send(result, () => process.disconnect())
  })
  process.send('ready')
}

// Each child has its own SQLite connections. Wait until every worker has
// reserved the operation before allowing any of them to contact the provider.
async function deliver(directory, key, cents, { workers = 1, crash = false } = {}) {
  if (!Number.isInteger(workers) || workers < 1 || workers > 8) throw new RangeError('workers')
  const children = []
  let ready = 0
  try {
    const deliveries = Array.from({ length: workers }, () => new Promise((resolve, reject) => {
      const child = fork(__filename, [directory, key, String(cents), crash ? 'crash' : 'run'],
        { execArgv: [], windowsHide: true, timeout: 15000 })
      children.push(child)
      let result
      child.on('message', message => {
        if (message === 'ready') {
          if (++ready === workers) for (const peer of children) peer.send('go')
        } else {
          result = message
        }
      })
      child.on('error', reject)
      child.on('close', (code, signal) => {
        if (crash && code === crashCode) resolve({ source: 'crashed' })
        else if (code === 0 && result) resolve(result)
        else reject(new Error('Worker stopped unexpectedly: ' + (signal || code)))
      })
    }))
    return await Promise.all(deliveries)
  } finally {
    await Promise.all(children.map(child => {
      if (child.exitCode !== null || child.signalCode !== null) return
      return new Promise(resolve => {
        child.once('close', resolve)
        child.kill()
      })
    }))
  }
}

module.exports = { deliver }
