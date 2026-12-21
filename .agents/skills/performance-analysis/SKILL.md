---
name: performance-analysis
description: Local profiling, benchmarks, query counts and complexity (效能瓶頸). Not live incidents.
---

# Measure before optimizing

1. Define the workload, input scale and target metric. Distinguish elapsed
   time, throughput, allocation, peak memory and tail latency. If the request
   concerns a live incident, use the read-only incident workflow instead.
2. Trace the hot path. Count work per item, repeated I/O, allocations and
   contention. Separate static bounds from measured costs. For suspected N+1,
   compare query counts for one item and a larger batch before blaming a loop.
3. Use existing safe local benchmarks or supplied profiles. Bound time and
   memory, isolate external I/O, keep fixtures and build settings fixed,
   separate warm-up, repeat samples and report spread. No live load tests.
   If measurement is unavailable, label the hypothesis and missing evidence.
4. Compare one intervention at a time against the baseline. Check trade-offs
   such as batch size versus memory, or caching versus freshness. Implement
   only when requested and verify output equivalence and failure behavior.
5. Report workload, measurement method, before/after values when available,
   variability and remaining limits. Do not extrapolate a local speedup to
   production or present differences within noise as improvements.
