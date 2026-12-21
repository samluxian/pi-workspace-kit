---
name: software-architecture
description: Compare system designs, boundaries and trade-offs (架構選型、模組拆分). Not existing code tracing.
---

# Choose an architecture

1. Identify the decision and what would make it worth changing the present
   design. Separate hard requirements from guesses about traffic, growth,
   reliability and team ownership. For a greenfield question state assumptions
   without inspecting unrelated projects.
2. For existing systems trace one representative operation through callers,
   state owners and external boundaries. Mark where consistency is required,
   who owns retries and what happens on partial failure.
3. Compare the simplest viable baseline (including no change) with a credible
   alternative. For example, before splitting a service, compare a module
   boundary in the same process with a network boundary. Account for latency,
   failure isolation, operational cost, compatibility and reversibility.
4. Stress the recommendation against a concrete failure or growth scenario.
   State which observation would change the decision and propose the smallest
   experiment to resolve remaining uncertainty.
5. Return the recommendation, rationale, responsibilities, trade-offs and
   validation criteria. Keep design advice read-only. Do not write an ADR,
   save a decision or begin implementation without a separate explicit request.
