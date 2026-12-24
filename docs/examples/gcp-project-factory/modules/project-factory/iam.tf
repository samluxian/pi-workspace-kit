locals {
  # One IAM member per group/role pair, keyed by "group/role".
  group_role_bindings = {
    for binding in flatten([
      for group, roles in var.group_roles : [
        for role in roles : {
          key    = "${group}/${role}"
          member = "group:${group}"
          role   = role
        }
      ]
    ]) : binding.key => binding
  }

  # One IAM member per service-account/role pair, keyed by "account_id/role".
  workload_role_bindings = {
    for binding in flatten([
      for account_id, sa in var.service_accounts : [
        for role in sa.project_roles : {
          key        = "${account_id}/${role}"
          account_id = account_id
          role       = role
        }
      ]
    ]) : binding.key => binding
  }
}

# Additive members only: this module does not own the full project IAM policy.
resource "google_project_iam_member" "group" {
  for_each = local.group_role_bindings

  project = google_project.main.project_id
  role    = each.value.role
  member  = each.value.member
}

# No keys are created. Workloads use Workload Identity Federation instead.
resource "google_service_account" "workload" {
  for_each = var.service_accounts

  project      = google_project.main.project_id
  account_id   = each.key
  display_name = each.value.display_name

  depends_on = [google_project_service.main]
}

resource "google_project_iam_member" "workload" {
  for_each = local.workload_role_bindings

  project = google_project.main.project_id
  role    = each.value.role
  member  = google_service_account.workload[each.value.account_id].member
}

resource "google_project_iam_audit_config" "data_access" {
  for_each = var.data_access_audit_services

  project = google_project.main.project_id
  service = each.key

  audit_log_config {
    log_type = "DATA_READ"
  }

  audit_log_config {
    log_type = "DATA_WRITE"
  }
}
