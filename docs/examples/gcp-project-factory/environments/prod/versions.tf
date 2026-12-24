terraform {
  required_version = "~> 1.16.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.12.0"
    }
  }
}

provider "google" {
  # Budgets and some org-level APIs need a quota project when using user ADC.
  billing_project       = var.terraform_quota_project
  user_project_override = true
}
