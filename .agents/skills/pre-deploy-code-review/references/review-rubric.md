# Business-first review rubric

Use applicable checks, not an exhaustive compliance audit. Trace a critical flow
from entry through dependencies, durable changes and response/event delivery.
Facts need current evidence; label inferences and unknowns. No concrete case,
no confirmed finding. Cite the caller and relevant protection, not just a smell.

## Correctness and data

- Validate inputs, tenant/object ownership, state transitions and error handling.
- Trace transaction boundaries and partial failures across DB, queues and APIs.
- Check duplicate delivery, idempotency keys, retry timing and acknowledgement.
  Example: a timed-out payment may already have succeeded; blind retry can charge
  twice. Do not recommend retries without checking side effects.
- Check races, ordering and check-then-write behavior under concurrent callers.
- Inspect relevant existing tests and uncovered critical branches. Missing tests
  are coverage gaps unless a specific failure is independently established.

## Network and dependencies

- Follow listener address/port/protocol through routing to the required dependency.
  Distinguish configured endpoints from proven DNS/TLS/routing/connectivity.
- Inspect timeout budgets, cancellation propagation, pooling, connection lifetime,
  retry count/backoff/jitter and retry multiplication across layers.
- Check bounded concurrency and backpressure during slow/downstream failures.
  One unavailable optional dependency should not necessarily fail all readiness.
- Do not prescribe circuit breakers or parallelism without a concrete failure mode
  and comparison against simpler bounded retries/timeouts/concurrency controls.

## Performance and capacity

- N+1: identify collection size and per-item DB/network calls; inspect effective
  eager/lazy loading, batching, pagination and caches. Give call-count expressions
  when evidenced. A call in a loop is a candidate, not proof of avoidable N+1.
- Nested loops: derive independent bounds, such as O(a*b*c), and inspect fixed
  limits, early exits and frequency. Triple loops do not necessarily mean O(n^3)
  or a defect. Tiny bounded loops may be simpler than an index/cache.
- Trace repeated scans/sorts, serialization and allocation to reachable hot paths.
- Check unbounded results, uploads, queue depth, memory growth, blocked workers and
  pool exhaustion. Include per-replica and total downstream connection budgets.
- Do not fabricate load, latency or improvement percentages. Distinguish derived
  complexity from measurement. If scale is unknown, state the conditional risk.

## DevSecOps

- Inspect authentication versus object/action authorization, trust boundaries,
  injection defenses, SSRF exposure, unsafe deserialization and input/resource abuse.
- Examine non-secret identity/permission configuration for least privilege; never
  inspect secret payloads. Detect risky logging by code paths, not sensitive logs.
- Where authorized evidence exists, check reproducible artifact identity, dependency
  and image scan results, critical test coverage and release provenance. Connect
  reports to the reviewed revision/artifact; absence of evidence is a gap, not proof
  of a vulnerability. Do not install scanners or execute untrusted CI helpers.
- OWASP ASVS is a selectable verification baseline, not certification from source.

## FinOps and KISS

- Relate spend to business value, reliability and useful work, not cheapest runtime.
- Look for duplicated calls/jobs, retry storms, over-allocation, scaling amplification,
  cross-region egress, unbounded log/storage retention and idle resources only where
  the service's actual configuration/evidence supports the claim.
- Consider cost per useful request/job when metrics exist. Without billing, scale or
  usage evidence, do not claim savings or right-size by guessing resource numbers.
- Evaluate cache freshness, invalidation, memory, security and operational costs.
  Avoid adding dependencies or architecture merely to satisfy a checklist.
- Prefer the smallest sufficient change; preserve established business behavior.
  No measurable/credible material impact means no required optimization finding.

## Findings and conclusion

- **Pre-deployment blocker:** concrete evidence of a serious reachable correctness,
  security, data-loss or availability failure under established required conditions.
- **Conditional risk:** a specific mechanism and serious possible impact, but a key
  runtime/scale/configuration condition is not yet verified. Name that condition.
- **Non-blocking improvement:** demonstrated benefit without threatening current
  required behavior. Include its costs; omit style preferences and speculative work.
- **Validation gap:** missing evidence or failed inspection. Never silently mark it
  as passed or inflate it into a confirmed application defect.

For each: evidence (path:line/artifact and layer), trigger, business consequence,
minimal remedy, confidence and unverified conditions. Explain why a simpler fix
would not suffice if proposing added complexity. A reviewer does not make release
or risk-acceptance decisions. Do not turn independent reviewers into majority voting.

## Sources and conceptual provenance

- Method attribution: https://github.com/DietrichGebert/ponytail . This rubric is original
  guidance inspired by its method, not copied upstream review text.
- OWASP ASVS: https://asvs.owasp.org/
- FinOps business-value principles: https://www.finops.org/framework/principles/

Standards guide questions; they do not override target evidence, permissions,
existing service contracts or higher-priority host restrictions.
