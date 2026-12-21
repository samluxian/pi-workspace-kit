---
name: api-design
description: Design API contracts, compatibility and versioning (介面設計). Not endpoint implementation.
---

# Specify a consumer-visible contract

1. Identify consumers, existing schemas, serialized examples, transport and
   compatibility commitments. Use actual callers where available. Distinguish
   wire behavior from internal types; do not assume REST.
2. Define required and optional inputs, defaults, omitted versus null values,
   validation, authorization boundaries, success and stable error semantics.
   For writes specify retry safety and what a repeated request returns. For
   lists specify ordering, tie-breakers and cursor behavior under concurrent writes.
3. Show a minimal success and failure example using synthetic values. For
   changes, compare old client/new provider and new client/old provider.
   Check strict decoders, enum additions, units, defaults and error changes;
   an additive field is not always compatible.
4. Prefer compatible evolution. For unavoidable breaks identify the version
   boundary, overlap window, retirement evidence and client migration order.
   Name contract tests that would detect each material regression.
5. Design is read-only. Only when asked to edit a contract, change its
   authoritative source, inspect generation hooks and verify schema and
   consumer compatibility. Do not publish, deploy or edit other repositories.
