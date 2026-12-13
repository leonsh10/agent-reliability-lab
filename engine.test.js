const test=require('node:test')
const assert=require('node:assert/strict')
const {simulate, batch, presets, refundStore}=require('./engine.js')

test('refund on the primary path',()=>{
 const {metrics,status}=simulate()
 assert.equal(status,'resolved')
 assert.equal(metrics.ms,60+400+120+180)
 assert.equal(metrics.refunds,1)
 assert.equal(metrics.attempts,1)
})
test('retry with exponential delay, then switch providers',()=>{
 const {events,metrics}=simulate({...presets.outage,retries:3})
 assert.deepEqual(events.filter(e=>e.stage==='Backoff').map(e=>e.cost),[150,300,600])
 assert.equal(metrics.attempts,5)
 assert.equal(metrics.switches,1)
 assert.equal(metrics.ms,events.reduce((s,e)=>s+e.cost,0))
})
test('reversing the order skips the unavailable provider',()=>{
 const result=simulate({...presets.outage,primary:'B',latencyB:200})
 assert.equal(result.metrics.switches,0)
 assert.equal(result.metrics.ms,560)
})
test('no model left, no refund',()=>{
 for(const settings of [{availableA:false,availableB:false},{failure:100}]){
  const {metrics,status}=simulate(settings)
  assert.equal(metrics.refunds,0)
  assert.equal(metrics.attempts,4)
  assert.equal(status,'handoff')
 }
})
test('ownership is checked first',()=>{
 const r=simulate(presets.handoff)
 assert.equal(r.metrics.attempts,0)
 assert.equal(r.metrics.refunds,0)
})
test('replays return the stored result and mismatched amounts fail',()=>{
 const ledger=refundStore()
 assert.equal(ledger.submit('k',3900).id,ledger.submit('k',3900).id)
 assert.throws(()=>ledger.submit('k',4900),/Mismatched/)
 assert.equal(ledger.size,1)
})
test('a rejected draft is corrected without another refund',()=>{
 const r=simulate({copies:5,rejectedDrafts:1})
 assert.equal(r.status,'resolved')
 assert.equal(r.metrics.duplicates,4)
 assert.equal(r.metrics.refunds,1)
 assert.equal(r.metrics.rejected,1)
 assert.match(r.message,/39/)
})
test('two incorrect drafts cause a handoff after the action',()=>{
 const r=simulate({rejectedDrafts:2})
 assert.equal(r.status,'handoff')
 assert.equal(r.metrics.refunds,1)
 assert.equal(r.metrics.rejected,2)
})
test('repeatable comparison with the same seeds, including nearest-rank p95',()=>{
 const trials=batch(presets.intermittent)
 assert.deepEqual(trials,batch(presets.intermittent))
 assert.equal(trials.resolved,99)
 assert.equal(trials.p95,1990)
 assert.equal(batch({...presets.intermittent,retries:0}).resolved,91)
})
test('bound the input space',()=>{
 for(const o of [{retries:-1},{copies:0},{failure:101},{latencyA:NaN},{primary:'C'},{availableB:1},{typo:10}]){
   assert.throws(()=>simulate(o))
 }
 assert.throws(()=>batch({},10001))
})
test('bounded attempts and at most one effect across 4,800 combinations',()=>{
 for(let seed=0;seed<100;seed++)
 for(let retries=0;retries<=3;retries++)
 for(let rejectedDrafts=0;rejectedDrafts<3;rejectedDrafts++)
 for(const failure of [0,30,80,100]){
   const r=simulate({failure,retries,rejectedDrafts,copies:5},seed)
   assert(r.metrics.attempts<=2*(retries+1))
   assert(r.metrics.refunds<=1)
   assert.equal(r.metrics.duplicates,4*r.metrics.refunds)
   if(r.status==='resolved')assert.equal(r.metrics.refunds,1)
 }
})
