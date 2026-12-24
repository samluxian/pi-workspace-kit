# Prefer setting these on the folder. This project-level fallback needs
# roles/orgpolicy.policyAdmin, which is granted at the organization level.

locals {
  enforced_boolean_constraints = toset([
    "compute.requireOsLogin",
    "compute.skipDefaultNetworkCreation",
    "iam.automaticIamGrantsForDefaultServiceAccounts",
    "iam.disableServiceAccountKeyUpload",
    "iam.managed.disableServiceAccountKeyCreation",
    "sql.restrictPublicIp",
    "storage.publicAccessPrevention",
    "storage.uniformBucketLevelAccess",
  ])

  project_boolean_policies   = var.enforce_project_org_policies ? local.enforced_boolean_constraints : toset([])
  project_policy_parent      = "projects/${google_project.main.project_id}"
  restrict_member_domains    = var.enforce_project_org_policies && length(var.allowed_policy_member_customer_ids) > 0
  restrict_resource_location = var.enforce_project_org_policies && length(var.allowed_resource_locations) > 0
}

resource "google_org_policy_policy" "boolean" {
  for_each = local.project_boolean_policies

  name   = "${local.project_policy_parent}/policies/${each.key}"
  parent = local.project_policy_parent

  spec {
    rules {
      enforce = "TRUE"
    }
  }

  # The Org Policy API must be enabled first; there is no attribute to reference.
  depends_on = [google_project_service.main]
}

resource "google_org_policy_policy" "deny_vm_external_ip" {
  count = var.enforce_project_org_policies ? 1 : 0

  name   = "${local.project_policy_parent}/policies/compute.vmExternalIpAccess"
  parent = local.project_policy_parent

  spec {
    rules {
      deny_all = "TRUE"
    }
  }

  depends_on = [google_project_service.main]
}

resource "google_org_policy_policy" "allowed_member_domains" {
  count = local.restrict_member_domains ? 1 : 0

  name   = "${local.project_policy_parent}/policies/iam.allowedPolicyMemberDomains"
  parent = local.project_policy_parent

  spec {
    rules {
      values {
        allowed_values = var.allowed_policy_member_customer_ids
      }
    }
  }

  depends_on = [google_project_service.main]
}

resource "google_org_policy_policy" "resource_locations" {
  count = local.restrict_resource_location ? 1 : 0

  name   = "${local.project_policy_parent}/policies/gcp.resourceLocations"
  parent = local.project_policy_parent

  spec {
    rules {
      values {
        allowed_values = var.allowed_resource_locations
      }
    }
  }

  depends_on = [google_project_service.main]
}
