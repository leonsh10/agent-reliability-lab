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

Within one run the ledger stores a result by operation key and rejects a different amount for that key. This is an in-memory model. Two workers or a lost network response after a charge require a durable record and reconciliation with the payment provider.

### Reproducibility

`simulate(options, seed)` advances a virtual clock and produces a trace. The deterministic failure draw uses the seed, provider and attempt. `batch` repeats this over a contiguous range of seeds. Change the retry budget and the first attempt for a given provider still sees the same fault. The model comparison uses the same draws with different thresholds. Routing costs include timed-out attempts and exclude validation, retrieval and hosting.

### Three independent experiments

- Retrieval uses a tiny corpus with binary word vectors. A hand-written hypothetical answer stands in for a generated document. Cosine similarity below 0.35 triggers abstention. This illustrates the idea behind HyDE. It cannot estimate a real embedding model’s recall.
- Model comparison runs the refund engine under three fictional latency, failure and pricing profiles.
- Paired evaluation uses a separate fixed set of 100 synthetic outcomes. It tracks which conversations changed status. The four-point gain and nine regressions are example data, independent of the refund simulation.

The [browser interface](https://leonshala.dev/#ai) runs these modules locally. No external endpoints or credentials are required.
