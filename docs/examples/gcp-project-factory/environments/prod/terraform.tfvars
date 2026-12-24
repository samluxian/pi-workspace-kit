# Placeholder values. Replace every value before use; do not commit secrets here.

terraform_quota_project = "TERRAFORM_ADMIN_PROJECT"

project_id      = "example-app-prod"
project_name    = "example-app-prod"
folder_id       = "000000000000"
billing_account = "000000-000000-000000"

labels = {
  env    = "prod"
  system = "example-app"
  team   = "platform"
}

activate_apis = [
  "artifactregistry.googleapis.com",
  "container.googleapis.com",
  "secretmanager.googleapis.com",
]

# The prod folder already enforces the baseline; keep this false unless it does not.
enforce_project_org_policies       = false
allowed_policy_member_customer_ids = []
allowed_resource_locations         = []

group_roles = {
  "gcp-example-app-prod-admins@example.com" = [
    "roles/container.admin",
    "roles/compute.networkAdmin",
  ]
  "gcp-example-app-prod-viewers@example.com" = [
    "roles/browser",
    "roles/logging.viewer",
    "roles/monitoring.viewer",
  ]
}

service_accounts = {
  "gke-node" = {
    display_name  = "GKE node service account"
    project_roles = ["roles/container.defaultNodeServiceAccount"]
  }
  "app-backend" = {
    display_name  = "Backend workload (Workload Identity)"
    project_roles = []
  }
}

network = {
  name = "main"
  subnets = {
    "gke-asia-east1" = {
      region        = "asia-east1"
      ip_cidr_range = "10.10.0.0/20"
      secondary_ranges = {
        pods     = "10.20.0.0/14"
        services = "10.24.0.0/20"
      }
    }
  }
}

data_access_audit_services = [
  "iam.googleapis.com",
  "secretmanager.googleapis.com",
  "storage.googleapis.com",
]

# An org-level aggregated sink already collects audit logs.
log_sink_destination = null

budget = {
  currency_code          = "TWD"
  amount_units           = 30000
  alert_threshold_ratios = [0.5, 0.9, 1.0]
}

essential_contacts = {
  "platform-security@example.com" = ["SECURITY", "TECHNICAL"]
}
