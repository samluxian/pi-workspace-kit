---
name: test-development
description: Design or add tests and regression cases (補測試). Not diagnosing failing tests or routine checks.
---

# Test observable contracts

1. Identify the behavior and trustworthy oracle: an agreed requirement,
   consumer expectation or known regression. Don't duplicate the implementation
   to compute expected results. For a test plan only, return cases without edits.
2. Inspect nearby tests, runner configuration, fixtures and setup/teardown.
   Choose the lowest layer that exercises the risk: pure rule, boundary
   adapter or integrated flow. Use the project's existing runner and style.
3. Select cases by distinct failure mode. Pair a representative success with
   meaningful boundaries, invalid inputs or failure paths. For a threshold,
   check just below, at and above it. Assert the returned value, visible state,
   error or absence of an unintended side effect.
4. For authorized test changes, isolate external dependencies at their boundary.
   Control time, random seeds and asynchronous completion. Use disposable data
   and clean it up. Avoid real credentials, shared infrastructure, sleeps,
   brittle implementation spies and blanket snapshot updates.
5. Run the selected tests and confirm they actually executed. For regressions
   verify failure for the intended reason before the fix when possible; don't
   revert user changes to demonstrate it. Check neighboring tests for isolation.
   Report any untested behavior. A test-only request does not authorize a
   production fix or lowering assertions.
