# Every value is set explicitly in this environment's terraform.tfvars.
# No environment inherits from another.

variable "terraform_quota_project" {
  description = "Project used for API quota and billing of Terraform calls."
  type        = string
}

variable "project_id" {
  description = "Globally unique project ID."
  type        = string
}

variable "project_name" {
  description = "Human-readable project name."
  type        = string
}

variable "folder_id" {
  description = "Numeric folder ID."
  type        = string
}

variable "billing_account" {
  description = "Billing account ID."
  type        = string
}

variable "labels" {
  description = "Project labels."
  type        = map(string)
}

variable "activate_apis" {
  description = "APIs to enable on top of the module baseline."
  type        = set(string)
}

variable "enforce_project_org_policies" {
  description = "Set baseline org policies on the project when the folder cannot carry them."
  type        = bool
}

variable "allowed_policy_member_customer_ids" {
  description = "Cloud Identity customer IDs allowed in IAM policies."
  type        = list(string)
}

variable "allowed_resource_locations" {
  description = "Allowed resource locations."
  type        = list(string)
}

variable "group_roles" {
  description = "Google group email => project roles."
  type        = map(set(string))
}

variable "service_accounts" {
  description = "Workload service accounts and their project roles."
  type = map(object({
    display_name  = string
    project_roles = optional(set(string), [])
  }))
}

variable "network" {
  description = "Custom-mode VPC and subnets."
  type = object({
    name = string
    subnets = map(object({
      region           = string
      ip_cidr_range    = string
      secondary_ranges = optional(map(string), {})
    }))
  })
}

variable "data_access_audit_services" {
  description = "Services with Data Access audit logs enabled."
  type        = set(string)
}

variable "log_sink_destination" {
  description = "Central log bucket, or null when an aggregated sink already exists."
  type        = string
}

variable "budget" {
  description = "Monthly budget alert."
  type = object({
    currency_code                    = string
    amount_units                     = number
    alert_threshold_ratios           = list(number)
    monitoring_notification_channels = optional(list(string), [])
  })
}

variable "essential_contacts" {
  description = "Email => notification categories."
  type        = map(set(string))
}
