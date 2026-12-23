# Inside the lab

```mermaid
flowchart TD
    A[Order lookup] --> B{Owner verified?}
    B -->|No| H[Human handoff]
    B -->|Yes| P[Primary provider]
    P -->|Retry budget exhausted| F[Fallback with context]
    F -->|Budget exhausted| H
    P -->|Eligible| L[Refund ledger]
    F -->|Eligible| L
    L -->|Return stored receipt on replay| R[Draft from receipt]
    R --> V{Matches receipt?}
    V -->|Yes| S[Verified reply]
    V -->|First mismatch| R
    V -->|Second mismatch| H
```

### Where a retry starts matters

After a refund, a validator can reject the text even though the action succeeded. A full replay would put the payment on the execution path again. Here the draft loop gets the receipt. It has no path back to the ledger.

Within one simulator run the ledger stores a result by operation key and rejects a different amount for that key. The browser starts with an empty ledger on each run.

### What survives a crash?

Run `node refund-demo.js` from the repository root. The [worker harness](./sqlite/workers.js) forks independent processes. Each opens its own connections to the same pair of files. A barrier holds both workers until each has seen the pending request, so they really do compete for the same operation.

```mermaid
sequenceDiagram
    participant W as Worker
    participant A as App SQLite
    participant P as Provider SQLite
    participant R as Replacement worker
    W->>A: Reserve key and amount
    W->>P: Issue refund under that key
    P->>P: Commit refund and receipt
    Note over W: Process exits before saving receipt
    R->>A: Find pending request
    R->>P: Retry with the original key and amount
    P-->>R: Return stored receipt
    R->>A: Record receipt if still pending
```

In [ledger.js](./sqlite/ledger.js), each statement commits independently. An app row with a null receipt means the outcome is unknown. A completed row lets later requests return immediately. Reusing a key with a different amount fails even while the first request is pending.

The provider models a refund as one immutable row. SQLite serializes writes. A unique operation key and `INSERT ... ON CONFLICT DO NOTHING` let one writer create that row. Every worker reads the same receipt. No application lock spans the two databases.

The provider keeps keys for the life of the experiment. A real integration needs a policy for expired keys, ambiguous outcomes and reconciliation. Recovery here starts when a request is redelivered. There is no background sweeper. The database files live through child process exits and are removed when the parent finishes.

### Reproducibility

`simulate(options, seed)` advances a virtual clock and produces a trace. The deterministic failure draw uses the seed, provider and attempt. `batch` repeats this over a contiguous range of seeds. Change the retry budget and the first attempt for a given provider still sees the same fault. The model comparison uses the same draws with different thresholds. Routing costs include timed-out attempts and exclude validation, retrieval and hosting.

### Three independent experiments

- Retrieval uses a tiny corpus with binary word vectors. A hand-written hypothetical answer stands in for a generated document. Cosine similarity below 0.35 triggers abstention. This illustrates the idea behind HyDE. It cannot estimate a real embedding model’s recall.
- Model comparison runs the refund engine under three fictional latency, failure and pricing profiles.
- Paired evaluation uses a separate fixed set of 100 synthetic outcomes. It tracks which conversations changed status. The four-point gain and nine regressions are example data, independent of the refund simulation.

The [browser interface](https://leonshala.dev/#ai) runs these modules locally. No external endpoints or credentials are required.
