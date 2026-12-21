---
name: codebase-exploration
description: Read-only source and data-flow tracing (理解專案、追呼叫關係). Not saved knowledge.
---

# Trace a path through the code

1. Bound the question to the authorized repository and behavior. For a broad
   orientation, identify the build units and select one representative flow.
   For a named symbol, start there rather than surveying the entire tree.
2. Find the real entry point from executable evidence: startup code, route
   registration, command dispatch, exported API or an invoking test. Follow
   concrete callers and implementations, not just similarly named symbols.
3. Trace inputs through validation, transformations, state changes and outputs.
   Check error paths and configuration switches that change the answer.
   For injection, events or generated bindings, verify the wiring separately.
   Stop at external boundaries; identify the contract without opening another repo.
4. Cross-check the path against a focused test or a second caller. Distinguish
   statically observed behavior from runtime assumptions. Flag unresolved
   dispatch instead of drawing a definite edge.
5. Answer the question first. Give a short ordered path with file and symbol
   references, the key invariant and any gap. Don't edit files, generate docs
   or turn orientation into a general audit.
