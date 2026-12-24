module "project" {
  source = "../../modules/project-factory"

  project_id      = var.project_id
  project_name    = var.project_name
  folder_id       = var.folder_id
  billing_account = var.billing_account
  labels          = var.labels
  activate_apis   = var.activate_apis

  enforce_project_org_policies       = var.enforce_project_org_policies
  allowed_policy_member_customer_ids = var.allowed_policy_member_customer_ids
  allowed_resource_locations         = var.allowed_resource_locations

  group_roles      = var.group_roles
  service_accounts = var.service_accounts
  network          = var.network

  data_access_audit_services = var.data_access_audit_services
  log_sink_destination       = var.log_sink_destination
  budget                     = var.budget
  essential_contacts         = var.essential_contacts
}

output "project_id" {
  description = "Project ID."
  value       = module.project.project_id
}

output "project_number" {
  description = "Project number."
  value       = module.project.project_number
}

output "service_account_emails" {
  description = "Workload service account emails keyed by account ID."
  value       = module.project.service_account_emails
}

output "log_sink_writer_identity" {
  description = "Grant roles/logging.bucketWriter to this identity on the central log bucket."
  value       = module.project.log_sink_writer_identity
}
