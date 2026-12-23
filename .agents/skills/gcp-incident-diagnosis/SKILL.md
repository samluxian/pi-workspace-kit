---
name: gcp-incident-diagnosis
description: Read-only live GCP Cloud Run/GKE diagnosis via Logging and Monitoring (線上故障). Not local SDK errors.
---

# GCP Incident Diagnosis

Own the investigation, not the remediation. Run permitted evidence checks; do not
hand the user a checklist instead of using the available tools. The workspace
contract still controls repository scope, secret handling and remote writes.
For GKE also use `kubernetes-platform-guidance` and its context rules.

## Pin the incident

Use supplied or already verified environment/project, resource and failure time.
Do not use the active gcloud default as a substitute for a target project. Use a
short UTC window around the incident (typically 10–30 minutes). For an ongoing
symptom without an exact time, start with the last 30 minutes and report that
choice. If the target cannot be resolved uniquely and safely, ask one specific
question before any live query. Follow the workspace PROD confirmation rule for
port-forward; this workflow does not require port-forward.

## Collect and discriminate

Use the shared tools below from the workspace root. Reuse results already
collected by `sre-investigation`. Use whole-second RFC3339 times with timezone
and verified selectors only.

```bash
config_dir="$(dirname -- "$(realpath -e -- ./AGENTS.md)")"
tools="$config_dir/scripts/alert_tools.ts"
window=(--project PROJECT --start START --end END)
case "$platform" in
  cloud-run) target=(--platform cloud-run --location REGION --service SERVICE)
             metric=requests ;;
  gke) target=(--platform gke --location CLUSTER_LOCATION --cluster CLUSTER --namespace NAMESPACE --pod POD --container CONTAINER)
       metric=restarts ;;
  *) exit 2 ;;
esac
node "$tools" query_cloud_logs "${window[@]}" "${target[@]}"
node "$tools" query_cloud_metrics "${window[@]}" "${target[@]}" --metric "$metric"
```

Set `platform` to `cloud-run` or `gke` before running. Run independent queries
even if one fails.

- Logging uses the existing gcloud CLI identity and explicit project. The helper
  only returns selected metadata, not payloads, headers, URLs or audit data.
  The default query matches warning/error severity or HTTP status >=400. If the
  symptom can be an INFO-level/business failure, use `--log-scope all` for the
  scoped metadata or a schema-aware query against a known non-secret code field.
- Monitoring in `alert_tools.ts` calls the Monitoring REST API with a token
  from the active gcloud identity, held in memory only. If unavailable, continue
  Logging and other independent checks. Do not fall back to the standalone ADC
  collector (`incident_evidence.ts`), install clients,
  log in, enable APIs, change account or grant permissions while diagnosing.
  Cloud Run request counts only cover requests reaching the revision; GKE
  restart counts are cumulative per container, not error or OOM counts. The
  helper reads one bounded metrics page and up to 50 matching logs. Treat a cap,
  partial error, delay or empty result as a coverage limit, not proof of absence.
- Use the first results to identify the failing layer. Carry out the next safe
  discriminating query yourself: compare a healthy revision or pre-incident
  window; check the exact operation and known safe error code; compare the
  deployed revision, termination reason or verified dependency status. Inspect
  source and configuration only within the authorized repo. Confirm configured
  and actual identity separately for access failures. Correlate records with a
  known safe trace field or show that the linkage is only temporal. Never fetch
  raw log payloads to redact later or copy raw incident artifacts into this repo.
- If a source is unavailable, continue independent permitted checks. Do not
  confuse denied access, missing client/auth, timeout, no matching evidence, and
  affirmative evidence against a hypothesis. Stop when the cause and repair are
  supported, or when a specific boundary makes remaining checks impossible.

## Finish with the answer

1. **Cause and impact:** state the demonstrated failure mechanism, affected
   scope and UTC bounds. Cite the observations that connect symptom to cause;
   distinguish a secondary symptom from its cause.
2. **Executable fix:** specify the verified owning config/code/resource, exactly
   what must change and why it will address that mechanism. Provide a concrete
   diff/command when its inputs and impact are known. Label live mutations as
   user-run and prefer GitOps for managed resources. Do not execute them or
   invent identifiers, permissions, commands or values. Distinguish a proposed
   fix from one already delivered and verified.
3. **Verification:** state the exact expected runtime signal and how it proves
   the affected path recovered. Do not infer recovery from a quiet window alone.

If either cause or fix cannot be established after permitted investigation,
lead with that fact in the user's language ("root cause not confirmed" or
"fix not verified"; 無法確認根因 or 無法驗證修復方案 in Chinese). Give the strongest
confirmed finding and the precise blocker. Do not append generic next steps,
list speculative causes, or substitute an unverified remediation.
