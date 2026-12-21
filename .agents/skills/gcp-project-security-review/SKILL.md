---
name: gcp-project-security-review
description: Read-only GCP exposure/IAM/SCC review (專案安全檢查). No active scans.
---

# GCP Project Security Review

This is a cloud-configuration review, not application DAST. Do not crawl, probe,
exploit, or mutate endpoints or cloud resources. Do not enable APIs, change IAM,
change the active gcloud configuration, fetch credentials, or retrieve secrets.
Use `gcp-incident-diagnosis` instead for a live service failure.

## Scope and acquisition

1. Resolve the exact user-authorized project ID before any cloud call. Do not fall
   back to the active project or expand to sibling projects, folders, or the org.
   Ask one scope question if the target is not uniquely known. Use only existing
   authorization. Do not create an SCC source or change SCC tiers/settings.
2. From this skill's directory, run the collector with the confirmed project ID:

   ```bash
   node scripts/project_security_review.ts --project PROJECT_ID
   ```

   `gcloud` and Node.js 24.12+ are required. The collector uses CAI inventory, active
   SCC findings in the specified `--scc-location` (default `global`), direct project
   and per-resource IAM/config, and the effective project storage PAP policy. It
   limits each asset type to 10 by default (`--max-assets-per-type` up to 50) and
   SCC to 50 signals. Collecting a bounded report does not prove complete inventory.
   Do not redirect live evidence into the workspace or store it in Git.
3. Reconcile discrepancies with scoped, field-selected, read-only checks on the
   named resource. An SCC signal is a reported finding, not verified current
   exposure; confirm the live setting. If a material result is truncated or has
   a coverage gap, narrow to known critical assets in the same project when
   permitted. Do not equate permission denial, skipped rows, missing API, failed
   queries, cap hits, empty results or unverified inherited policy with safety.

## Interpret the controls

- **Cloud Run:** distinguish ingress, default `run.app` URL, Invoker IAM check,
  and direct public grants. `confirmed_config_risk` means the supported config
  permits anonymous invocation on a configured default endpoint, not that an
  external request was sent or succeeded. A restricted ingress, a disabled
  default URL or `allAuthenticatedUsers` requires its own analysis; do not assert
  anonymous exposure. Do not rewrite legitimate public service policy without
  confirming its intended audience and delivery owner.
- **Cloud Storage:** evaluate PAP and distinguish public grants from effective
  access. An enforced PAP control blocks access through public IAM/ACL grants; it
  does not establish that signed URLs do not exist. An inherited PAP setting
  cannot be treated as disabled without a resolvable effective project policy.
  Legacy bucket/object ACLs are not inspected. Do not estimate data exposure or
  fetch objects. Match the reported operation to the precise role; a list grant,
  writer grant and object reader grant are not interchangeable.
- **IAM:** direct bindings in project and service-account policies are evidence
  of assignment, not of effective access, exploitability or policy intent. Flag
  scoped privileges for review, not automatic removal. Distinguish `actAs`, token
  creation and OIDC-only credentials. Custom roles, groups, inherited bindings,
  deny and condition evaluation are outside this collector. Never generate a
  credential or impersonate a service account to test a finding.

## Deliver the answer

Start with confirmed configuration risks ordered by impact. For each, give the
resource, observed setting and evidence source, why it matters, the smallest
supported fix in the owning delivery workflow, and a read-only verification
condition. Distinguish configuration from demonstrated live behavior. Treat SCC
and review-required IAM signals separately; do not call them verified incidents.
If ownership or repair feasibility is unverified, name that gap rather than
inventing a repository or exact command. Do not execute fixes.

End with coverage: list checked resource types, caps, failed sources, and material
areas not evaluated. If no risks were observed, say **no supported risks were
observed in the inspected evidence**, not **the project is safe**. Do not finish
with generic next steps while permitted, material checks are still available.

Official reference: [CAI asset names](https://docs.cloud.google.com/asset-inventory/docs/asset-names),
[SCC finding list](https://docs.cloud.google.com/sdk/gcloud/reference/scc/findings/list),
[Cloud Run public access](https://docs.cloud.google.com/run/docs/authenticating/public),
[Storage PAP](https://docs.cloud.google.com/storage/docs/public-access-prevention),
[service-account permissions](https://docs.cloud.google.com/iam/docs/service-account-permissions).
