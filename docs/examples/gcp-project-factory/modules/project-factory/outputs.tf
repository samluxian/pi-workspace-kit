output "project_id" {
  description = "Project ID."
  value       = google_project.main.project_id
}

output "project_number" {
  description = "Project number."
  value       = google_project.main.number
}

output "network_id" {
  description = "VPC network ID."
  value       = google_compute_network.main.id
}

output "subnet_ids" {
  description = "Subnet IDs keyed by subnet name."
  value       = { for name, subnet in google_compute_subnetwork.main : name => subnet.id }
}

output "service_account_emails" {
  description = "Workload service account emails keyed by account ID."
  value       = { for id, sa in google_service_account.workload : id => sa.email }
}

output "log_sink_writer_identity" {
  description = "Identity that needs roles/logging.bucketWriter on the central log bucket, or null when no sink is created."
  value       = one(google_logging_project_sink.central[*].writer_identity)
}

output "budget_id" {
  description = "Billing budget resource ID."
  value       = google_billing_budget.main.id
}
