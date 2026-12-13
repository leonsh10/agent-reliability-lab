// MIT © 2026 Leon Shala. See LICENSE in this directory.
// A synchronous, virtual-clock model. No network, money, model or patient data.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory()
  else root.ReliabilityLab = factory()
})(globalThis, function () {
  'use strict'
  const defaults = Object.freeze({
    primary: 'A', availableA: true, availableB: true,
    latencyA: 400, latencyB: 650, failure: 0, retries: 1,
    rejectedDrafts: 0, copies: 1, authorized: true
  })
  const presets = {
    success: {},
    validation: {rejectedDrafts: 1},
    outage: {availableA: false},
    handoff: {authorized: false},
    duplicate: {copies: 2},
    intermittent: {failure: 40}
  }
  function options(input = {}) {
    const o = {...defaults, ...input}
    for (const key of Object.keys(o)) {
      if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown setting '+key)
      if (typeof o[key] !== typeof defaults[key]) throw new TypeError(key)
    }
    if (!['A','B'].includes(o.primary)) throw new RangeError('primary')
    for (const [k,min,max] of [['latencyA',50,2500],['latencyB',50,2500],
        ['failure',0,100],['retries',0,3],['rejectedDrafts',0,2],['copies',1,5]]) {
      if (!Number.isInteger(o[k]) || o[k]<min || o[k]>max) throw new RangeError(k)
    }
    return o
  }

  // Indexed draws give identical failures for the same seed/provider/attempt
  // even when comparing two policies with different retry limits.
  function draw(seed, provider, attempt) {
    let x = (seed ^ (provider==='A' ? 0x2b992ddf : 0x4feb33ea) ^ Math.imul(attempt+1,0x9e3779b1)) >>> 0
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296
  }

  // One simulated store per run. This assumes atomic insert-or-return.
  // A production deployment needs durable shared storage and reconciliation.
  function refundStore() {
    const ledger = new Map()
    return {
      submit(key, cents) {
        if (!key || !Number.isSafeInteger(cents) || cents<=0) throw new RangeError('Invalid refund')
        if (ledger.has(key)) {
          const prior = ledger.get(key)
          if (prior.cents!==cents) throw new Error('Mismatched amount for existing key')
          return {...prior, replay:true}
        }
        const record = {id:'R-'+(ledger.size+82), cents}
        ledger.set(key,record)
        return {...record, replay:false}
      },
      get size() { return ledger.size }
    }
  }

  function simulate(input={}, seed=42) {
    if (!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff) throw new RangeError('seed')
    const settings=options(input), events=[], store=refundStore()
    const metrics={ms:0, attempts:0, retries:0, switches:0, refunds:0, duplicates:0, rejected:0}
    function emit(stage, detail, cost=0, tone='done') {
      metrics.ms+=cost
      events.push({stage, detail, cost, at:metrics.ms, tone})
    }
    function end(status, message) {
      return {settings,seed,status,message,events,metrics}
    }
    function handoff(reason) {
      emit('Human handoff',reason,0,'warn')
      return end('handoff',reason)
    }

    const order={number:482,amount:3900,owner:settings.authorized}
    emit('Order lookup','Order #482 · $39 return',60)
    if (!order.owner) return handoff('Ownership needs verification. No refund issued.')

    const chain=settings.primary==='A'?['A','B']:['B','A']
    let chosen=null
    for (let i=0;i<chain.length;i++) {
      const id=chain[i], latency=settings['latency'+id]
      if (i) {
        metrics.switches++
        emit('Failover','Restore order #482 on provider '+id+'.',30)
      }
      for (let n=0;n<=settings.retries;n++) {
        if (n) {
          metrics.retries++
          const delay=150*2**(n-1)
          emit('Backoff','Wait '+delay+' ms before retry '+n+'.',delay)
        }
        metrics.attempts++
        const failed=!settings['available'+id] || draw(seed,id,n)<settings.failure/100
        if (!failed) {
          chosen=id
          emit('Provider '+id,'Return eligible. Request a refund.',latency)
          break
        }
        emit('Provider '+id,'Request timed out.',latency,'warn')
      }
      if (chosen) break
    }
    if (!chosen) return handoff('Both providers failed. No refund issued.')

    // Every delivery of the same logical action uses the same key.
    const key='shop-1:return:'+order.number+':item-1'
    let receipt
    for (let i=0;i<settings.copies;i++) {
      receipt=store.submit(key,order.amount)
      if (receipt.replay) metrics.duplicates++
      metrics.refunds=store.size
      emit(receipt.replay?'Duplicate blocked':'Refund issued',
        receipt.replay?'Return existing receipt '+receipt.id+'.':'$39 recorded as '+receipt.id+'.',
        receipt.replay?10:120,receipt.replay?'warn':'done')
    }

    // Only regenerate the reply. Never re-enter the payment loop.
    for (let i=0;i<2;i++) {
      const draft={id:receipt.id,cents:i<settings.rejectedDrafts?4900:receipt.cents}
      if (i) emit('New draft','Reuse the receipt. No tool call.',settings['latency'+chosen])
      if (draft.cents!==receipt.cents || draft.id!==receipt.id) {
        metrics.rejected++
        emit('Reply rejected','Draft says $49. Receipt shows $39.',180,'warn')
        continue
      }
      emit('Reply verified','Amount and reference match the receipt.',180)
      return end('resolved','Your $39 refund was issued. Your reference is '+draft.id+'.')
    }
    return handoff('The refund was issued once. A person must verify the reply.')
  }

  function batch(input={}, count=100, seed=42) {
    if (!Number.isInteger(count)||count<1||count>10000) throw new RangeError('count')
    const totals={resolved:0,handoffs:0,switches:0,duplicates:0,refunds:0,attempts:0}
    const times=[]
    for(let i=0;i<count;i++) {
      const result=simulate(input,seed+i)
      times.push(result.metrics.ms)
      totals[result.status==='resolved'?'resolved':'handoffs']++
      for(const key of ['attempts','switches','refunds','duplicates']) totals[key]+=result.metrics[key]
    }
    times.sort((a,b)=>a-b)
    return {...totals,count,seed,p95:times[Math.ceil(.95*count)-1],mean:times.reduce((a,b)=>a+b,0)/count}
  }
  return Object.freeze({simulate,batch,options,presets,refundStore})
})
