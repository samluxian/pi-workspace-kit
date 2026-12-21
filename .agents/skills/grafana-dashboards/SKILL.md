---
name: grafana-dashboards
description: Grafana panel design, telemetry checks, JSON and GitOps delivery (儀表板、查詢、標籤). Not live incident investigation.
---

# Grafana dashboard work

Start with the operational question. Identify the environment, dashboard owner,
target folder and datasource. A request for a plan or inventory is read-only.

## Establish what can be plotted

- Inspect scoped queries and existing panels. Record each signal's source,
  unit, labels, aggregation and expected behavior when no series match.
  For GCP/GKE distinguish the metrics scope from the resource project.
- Only for requested live checks, use bounded read-only discovery. Compare a
  default selection with a known resource and time range. A local query does
  not establish access by Grafana's identity. Never request credentials or
  copy raw logs. Flag missing evidence rather than inventing a query.
- For blank panels isolate datasource access, time range, variable expansion,
  label filters and transformations. Never turn missing series into healthy zeros.

## Author and verify

- For authorized changes follow the existing dashboard format. Preserve UID,
  panel identities, folder and datasource references. Keep environment bindings
  separate; don't substitute production identifiers into development queries.
- Use a subject-based title and one to three searchable lowercase kebab-case
  tags for the monitored service or component, not its deployment tool or stage.
  Set units explicitly. Put limitations in panel descriptions, not note panels.
- Check variable dependencies, multi-select filters, default selection, links,
  unique panel IDs, query references and layout. Validate JSON and inspect
  the diff for unrelated changes. Check query behavior separately from syntax.
- Follow the owner: for Grafana Operator edit Git sources only, render the chart
  with the repository's checks and verify resource selectors and environment
  isolation. Never bypass GitOps with a UI/API update. For standalone Grafana
  prepare the dashboard payload for user review; do not publish from this skill.
- Report local checks, observed query results and unverified deployment or
  visibility separately. A successful render does not prove live delivery.
