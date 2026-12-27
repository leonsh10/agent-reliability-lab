# Agent Reliability Lab

[![Test the lab](https://github.com/leonsh10/agent-reliability-lab/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/leonsh10/agent-reliability-lab/actions/workflows/test.yml)

I stopped a worker just after a simulated payment provider recorded a $39 refund. When I opened the app’s database, the order was still pending. From the app’s point of view, it looked safe to try again.

[Replay the crash](https://leonshala.dev/#ai/playground/recovery) to see what the next worker does, or [run the SQLite experiment](#run-it-locally) on your machine. The replay walks through the result. The local version starts real Node.js processes and uses a separate database for the provider.

I also built a [refund simulator](https://leonshala.dev/#ai/playground/duplicate) for experimenting with duplicate requests, timeouts and retries.

## Run it locally

Use **Node.js 24** for the full lab. Git and Node are all you need. Both demos run offline after cloning.

```sh
git clone https://github.com/leonsh10/agent-reliability-lab.git
cd agent-reliability-lab
node refund-demo.js
node --test
node example.js
```

The first command after cloning runs two experiments with fictional $39 orders. The worker that wins the race can change between runs. The number of refunds should always be the same.

| Experiment | What to look for |
| --- | --- |
| Two workers start with the same pending request | One new refund, one provider replay, the same receipt ID. |
| A worker exits after the next payment commits | The app has no receipt yet. A new process recovers the provider's receipt. The total stays at two refunds for two orders. |

The demo creates two temporary SQLite files and removes them when it finishes. The [tests](./sqlite/ledger.test.js) also race four workers, crash twice in a row and try to reuse a key with a different amount. On older Node versions without built-in SQLite, you can still run `node example.js` on Node 20 or later. The SQLite tests will be skipped.

[Architecture and assumptions](./ARCHITECTURE.md) · [Retrieval experiment](https://leonshala.dev/#ai/retrieval) · [Compare simulated models](https://leonshala.dev/#ai/models)

## Follow a duplicate request

In this [simulated order](https://leonshala.dev/#ai/playground/duplicate), two calls arrive with the same refund key. The second call returns the original receipt. Only one refund reaches the ledger.

![Execution trace showing two calls and one simulated $39 refund](https://leonshala.dev/previews/refund-trace.jpg)

## Try your own retry policy

Run the following from the repository root in a Node REPL or a JavaScript file.

```js
const { simulate, batch, presets } = require('./engine.js')

const opts = { ...presets.outage, copies: 3, rejectedDrafts: 1 }
console.table(simulate(opts).events)
console.table([0, 1, 2].map(retries => batch({ retries, failure: 40 })))
```

In a browser, include engine.js as a script and call ReliabilityLab.simulate(). The portfolio interface lives outside this package.

The experiments module exposes retrieve(questionIndex, expand, missing), compare(profileIndex, retries, offline) and evaluate(). Run the tests for examples of each.

## Parameters

| Setting | Default | Meaning |
|---|---|---|
| primary | A | A or B goes first. The other runs after exhausted retries. |
| availableA, availableB | true | False makes every call to that provider time out. |
| latencyA, latencyB | 400, 650 | Virtual milliseconds per provider attempt, including timeouts. Range 50–2500. |
| failure | 0 | Integer percent probability of an independent provider timeout. |
| retries | 1 | Extra attempts per provider, 0–3. Delays start at 150 ms and double. |
| rejectedDrafts | 0 | Force the first 0–2 drafts to disagree with the receipt. Two rejections trigger human review. |
| copies | 1 | Number of deliveries of the same refund operation, 1–5. |
| authorized | true | When false, stop before any model or refund call. |

The first trial uses seed 42. The deterministic draw depends on the trial seed, provider and attempt index. Comparing policies reuses the same draw for each matching attempt. The batch function accepts a count from 1 to 10,000 and returns totals, mean latency and nearest-rank P95. Times include work until resolution or handoff, never the wait for a person. The attempts field counts routing-stage model calls only. Draft corrections use a fixed delay. A run starts with an empty ledger.

## Try to break it

- Take A offline and move B first. Compare total delay and model calls.
- Reject two drafts with five deliveries. Expect one refund, four blocked duplicates and a handoff.
- With a 40% failure probability, compare zero and one retry on 100 requests starting at seed 42. This sample resolves 91 and 99 requests respectively. P95 rises from 1,440 to 1,990 ms. [Read the analysis](https://leonshala.dev/writing/retry-budget/).

<details>
<summary>See the result of the 100-request experiment</summary>

One extra retry resolved eight more requests. The time to finish 95% of the runs rose by 550 ms. [Change the retry limit](https://leonshala.dev/#ai/playground/intermittent) to explore the same set of simulated failures.

![No retries compared with one retry per provider, resolving 91 and 99 out of 100 simulated requests](https://leonshala.dev/previews/retry-comparison.jpg)

</details>

## Scope

The browser and `example.js` use an in-memory ledger, a virtual clock and independent provider timeouts. The SQLite demo uses real process boundaries and disk writes. Its payment provider is a local table that enforces a unique operation key. That guarantee is essential. If a real processor forgets a key or can't confirm the outcome, reconcile the payment before retrying. Neither experiment measures production failure rates or moves money. All inputs are fictional.

I use [StillTrue](https://github.com/leonsh10/stilltrue) on pushes and pull requests to catch broken file references in this README.

The [MIT license](./LICENSE) applies only to the files in this directory.
