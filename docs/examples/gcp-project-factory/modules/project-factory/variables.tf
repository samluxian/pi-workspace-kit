variable "project_id" {
  description = "Globally unique project ID."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "project_id must be 6-30 characters: lowercase letters, digits and hyphens, starting with a letter."
  }
}

variable "project_name" {
  description = "Human-readable project name."
  type        = string
}

variable "folder_id" {
  description = "Numeric ID of the folder that owns the project. Org policies set on the folder are inherited."
  type        = string
}

variable "billing_account" {
  description = "Billing account ID, for example 000000-000000-000000."
  type        = string
}

variable "labels" {
  description = "Labels applied to the project."
  type        = map(string)
  default     = {}
}

variable "enable_apis" {
  description = "Whether this module enables project APIs. APIs are never disabled on destroy."
  type        = bool
  default     = true
}

variable "activate_apis" {
  description = "Additional APIs to enable on top of the baseline set."
  type        = set(string)
  default     = []
}

variable "enforce_project_org_policies" {
  description = "Set baseline org policies on the project itself. Prefer folder-level policies; use this only when the folder cannot carry them."
  type        = bool
  default     = false
}

variable "allowed_policy_member_customer_ids" {
  description = "Cloud Identity customer IDs (for example C0xxxxxxx) allowed in IAM policies. Used only when enforce_project_org_policies is true."
  type        = list(string)
  default     = []
}

variable "allowed_resource_locations" {
  description = "Values for gcp.resourceLocations, for example [\"in:asia-east1-locations\"]. Used only when enforce_project_org_policies is true."
  type        = list(string)
  default     = []
}

variable "group_roles" {
  description = "Google group email => project roles. Basic roles are rejected."
  type        = map(set(string))
  default     = {}

  validation {
    condition = alltrue(flatten([
      for roles in values(var.group_roles) : [
        for role in roles : !contains(["roles/owner", "roles/editor", "roles/viewer"], role)
      ]
    ]))
    error_message = "Do not grant basic roles (roles/owner, roles/editor, roles/viewer); use predefined roles."
  }
}

variable "service_accounts" {
  description = "Workload service accounts keyed by account ID, each with its project roles."
  type = map(object({
    display_name  = string
    project_roles = optional(set(string), [])
  }))
  default = {}

  validation {
    condition = alltrue(flatten([
      for sa in values(var.service_accounts) : [
        for role in sa.project_roles : !contains(["roles/owner", "roles/editor", "roles/viewer"], role)
      ]
    ]))
    error_message = "Do not grant basic roles to service accounts."
  }
}

variable "network" {
  description = "Custom-mode VPC. Each subnet key becomes the subnet name. Cloud NAT is created in every subnet region."
  type = object({
    name = string
    subnets = map(object({
      region           = string
      ip_cidr_range    = string
      secondary_ranges = optional(map(string), {})
    }))
  })
}

variable "health_check_target_tags" {
  description = "Network tags that may receive Google load balancer health checks."
  type        = list(string)
  default     = ["allow-lb-health-check"]
}

variable "iap_ssh_target_tags" {
  description = "Network tags that accept SSH from IAP TCP forwarding."
  type        = list(string)
  default     = ["allow-iap-ssh"]
}

variable "data_access_audit_services" {
  description = "Services whose Data Access audit logs (DATA_READ, DATA_WRITE) are enabled."
  type        = set(string)
  default = [
    "iam.googleapis.com",
    "secretmanager.googleapis.com",
    "storage.googleapis.com",
  ]
}

variable "log_sink_destination" {
  description = "Optional central log bucket, for example logging.googleapis.com/projects/LOG_PROJECT/locations/global/buckets/BUCKET. Leave null when an org- or folder-level aggregated sink already exists."
  type        = string
  default     = null
}

variable "log_sink_filter" {
  description = "Filter for the project log sink."
  type        = string
  default     = "logName:\"cloudaudit.googleapis.com\""
}

variable "budget" {
  description = "Monthly budget. Budgets only send alerts; they do not stop spending."
  type = object({
    currency_code                    = string
    amount_units                     = number
    alert_threshold_ratios           = list(number)
    monitoring_notification_channels = optional(list(string), [])
  })
}

variable "essential_contacts" {
  description = "Email => notification categories, for example [\"SECURITY\", \"TECHNICAL\"]. Use team addresses, not individuals."
  type        = map(set(string))
  default     = {}
}
