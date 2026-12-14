# Agent Reliability Lab

[![Test the lab](https://github.com/leonsh10/agent-reliability-lab/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/leonsh10/agent-reliability-lab/actions/workflows/test.yml)

What happens if an AI agent has already issued a refund when its reply fails validation? This small, deterministic simulator separates provider attempts, refund execution and response generation. Try [the interactive version](https://leonshala.dev/#ai/playground/duplicate) or run it locally with Node.js 20 or later. No install, API keys or external requests.

[Architecture and assumptions](./ARCHITECTURE.md) · [Retrieval experiment](https://leonshala.dev/#ai/retrieval) · [Compare simulated models](https://leonshala.dev/#ai/models)

## Follow a duplicate request

In this [simulated order](https://leonshala.dev/#ai/playground/duplicate), two calls arrive with the same refund key. The second call returns the original receipt. Only one refund reaches the ledger.

![Execution trace showing two calls and one simulated $39 refund](https://leonshala.dev/previews/refund-trace.jpg)

## Run it locally

From the repository root, run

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

<details>
<summary>See the result of the 100-request experiment</summary>

One extra retry resolved eight more requests. The time to finish 95% of the runs rose by 550 ms. [Change the retry limit](https://leonshala.dev/#ai/playground/intermittent) to explore the same set of simulated failures.

![No retries compared with one retry per provider, resolving 91 and 99 out of 100 simulated requests](https://leonshala.dev/previews/retry-comparison.jpg)

</details>

## Scope

This is an educational state machine with fictional inputs. Its virtual clock never sleeps. It models a sequential, atomic in-memory refund ledger, independent timeouts and a deterministic validation rule. It cannot model provider correlations, concurrency, durable idempotency, actual model quality, production failure rates or real payments. A real payment system would need durable storage, reconciliation and provider-side safeguards. No employer code, customer data or credentials are included.

The [MIT license](./LICENSE) applies only to the files in this directory.
