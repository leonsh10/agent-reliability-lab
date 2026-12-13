const test = require('node:test')
const assert = require('node:assert/strict')
const {retrieve,questions,compare,profiles,evaluate} = require('./experiments.js')
test('all three expanded queries find the expected policy',()=>{
  questions.forEach((q,i)=>{
    const r=retrieve(i)
    assert.equal(r.source.index,q[2])
    assert(r.source.shared.length>=2)
    assert.equal(retrieve(i,false).source,null)
    assert.equal(retrieve(i,true,true).source,null)
    assert(r.ranked.every(d=>d.score>=0 && d.score<=1))
  })
})
test('no invalid indexes',()=>{
  assert.throws(()=>retrieve(3),RangeError)
  assert.throws(()=>compare(-1),RangeError)
})
test('routing cost includes failed attempts, results use paired seeds',()=>{
  profiles.forEach(({price},i)=>{
    const r=compare(i,0,true)
    assert.equal(r.attempts,200)
    assert.equal(r.dollars,price / 5)
    assert.equal(r.resolved+r.handoffs,100)
    assert.deepEqual(compare(i,2),compare(i,2))
  })
})
test('a four-point net gain hides nine regressions',()=>{
  const {kept,lost,gained,failed}=evaluate()
  assert.deepEqual([kept.length,lost.length,gained.length,failed.length],[75,9,13,3])
  assert.equal(new Set([...kept,...lost,...gained,...failed].map(r=>r.id)).size,100)
  assert.deepEqual(evaluate([]),{kept:[],lost:[],gained:[],failed:[]})
})
