# Agent Reliability Lab

What happens if an AI agent has already issued a refund when its reply fails validation? This small, deterministic simulator separates provider attempts, refund execution and response generation. Try [the interactive version](https://leonshala.dev/#ai/playground/duplicate) or run it locally with Node.js 20 or later. No install, API keys or external requests.

[Architecture and assumptions](./ARCHITECTURE.md) · [Retrieval experiment](https://leonshala.dev/#ai/retrieval) · [Compare simulated models](https://leonshala.dev/#ai/models)

## Run

Copy this directory, enter it and run

```sh
node --test
node example.js
```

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

## Scope

This is an educational state machine with fictional inputs. Its virtual clock never sleeps. It models a sequential, atomic in-memory refund ledger, independent timeouts and a deterministic validation rule. It cannot model provider correlations, concurrency, durable idempotency, actual model quality, production failure rates or real payments. A real payment system would need durable storage, reconciliation and provider-side safeguards. No employer code, customer data or credentials are included.

The [MIT license](./LICENSE) applies only to the files in this directory.
