locals {
  baseline_apis = [
    "billingbudgets.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "compute.googleapis.com",
    "essentialcontacts.googleapis.com",
    "iam.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "orgpolicy.googleapis.com",
  ]

  project_apis = var.enable_apis ? setunion(local.baseline_apis, var.activate_apis) : toset([])
}

resource "google_project" "main" {
  project_id      = var.project_id
  name            = var.project_name
  folder_id       = var.folder_id
  billing_account = var.billing_account
  labels          = var.labels

  # Do not keep the default network; its firewall rules allow SSH/RDP from anywhere.
  auto_create_network = false
  deletion_policy     = "PREVENT"
}

resource "google_project_service" "main" {
  for_each = local.project_apis

  project = google_project.main.project_id
  service = each.key

  disable_on_destroy         = false
  disable_dependent_services = false
}

resource "google_essential_contacts_contact" "main" {
  for_each = var.essential_contacts

  parent                              = "projects/${google_project.main.project_id}"
  email                               = each.key
  language_tag                        = "zh-TW"
  notification_category_subscriptions = each.value

  # The Essential Contacts API must be enabled first; there is no attribute to reference.
  depends_on = [google_project_service.main]
}
