// MIT © 2026 Leon Shala. No external requests, patient data or model weights.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./engine.js'))
  else root.Experiments = factory(root.ReliabilityLab)
})(globalThis, function (lab) {
  'use strict'
  // Small corpus and hand-written hypothetical answers make each score inspectable.
  const docs = [
    ['Returns', 'An eligible return can receive a refund to the original payment method. Check the order owner first.'],
    ['Shipping', 'Track a delayed parcel with the shipment link in your order confirmation.'],
    ['Subscriptions', 'Cancel your subscription to stop the next renewal. Confirm the account owner first.']
  ]
  const questions = [
    ['Can I get my money back?', 'Check whether the return is eligible for a refund to the original payment method.', 0],
    ['Where is my package?', 'Track a delayed parcel using the shipment link.', 1],
    ['How do I avoid another bill?', 'Cancel the subscription before the next renewal.', 2]
  ]
  function vector(text) {
    const terms = text.toLowerCase().match(/[a-z]+/g) || []
    return new Set(terms.filter(t => !/^(a|an|i|is|the|can|and|in|to|of|do|for|my|how|your|with)$/.test(t)))
  }
  function retrieve(id, expand=true, missing=false) {
    if (!Number.isInteger(id) || !questions[id]) throw new RangeError('question')
    const [question, hypothesis, target] = questions[id]
    const query = vector(expand ? hypothesis : question)
    const ranked = docs.map(([title,text], index) => {
      const terms = vector(text)
      const shared = [...query].filter(t => terms.has(t))
      return {index,title,text,shared,score:shared.length / Math.sqrt(query.size * terms.size)}
    }).filter(d => !missing || d.index !== target).sort((a,b) => b.score - a.score)
    return {question,hypothesis,ranked,source:ranked[0].score >= 0.35 ? ranked[0] : null}
  }

  // Fictional prices in tenths of a cent per routing attempt, including timeouts.
  const profiles = [
    {name:'Fast', latencyA:250, latencyB:400, failure:35, price:3},
    {name:'Balanced', latencyA:400, latencyB:650, failure:20, price:6},
    {name:'Careful', latencyA:800, latencyB:950, failure:5, price:12}
  ]
  function compare(index, retries=1, offline=false) {
    if (!Number.isInteger(index) || !profiles[index]) throw new RangeError('profile')
    const {name,latencyA,latencyB,failure,price} = profiles[index]
    const result=lab.batch({latencyA,latencyB,failure,retries,availableA:!offline})
    return {name,...result, dollars:price * result.attempts / 1000}
  }

  // Paired, synthetic eval fixtures for the accompanying essay.
  // Each row represents the same test case before and after a change.
  const cases = Array.from({length:100}, (_,i) => {
    const label = ['Ownership check','Tool choice','Receipt in reply'][i%3]
    return {id:i+1,label,before:i<84,after:i<75 || (i>=84 && i<97)}
  })
  function evaluate(rows=cases) {
    const pairs={kept:[],lost:[],gained:[],failed:[]}
    for (const r of rows) {
      pairs[r.before ? (r.after ? 'kept':'lost') : (r.after ? 'gained':'failed')].push(r)
    }
    return pairs
  }
  return {retrieve,questions,compare,profiles,evaluate}
})
