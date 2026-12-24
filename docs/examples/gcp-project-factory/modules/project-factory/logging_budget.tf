resource "google_logging_project_sink" "central" {
  count = var.log_sink_destination == null ? 0 : 1

  project                = google_project.main.project_id
  name                   = "central-audit-logs"
  destination            = var.log_sink_destination
  filter                 = var.log_sink_filter
  unique_writer_identity = true

  # Grant roles/logging.bucketWriter to the writer_identity output in the
  # logging project's own Terraform root; this module does not own that IAM.
}

resource "google_billing_budget" "main" {
  billing_account = var.billing_account
  display_name    = "${var.project_id}-monthly"

  budget_filter {
    projects = ["projects/${google_project.main.number}"]
  }

  amount {
    specified_amount {
      currency_code = var.budget.currency_code
      units         = tostring(var.budget.amount_units)
    }
  }

  dynamic "threshold_rules" {
    for_each = var.budget.alert_threshold_ratios

    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "CURRENT_SPEND"
    }
  }

  all_updates_rule {
    monitoring_notification_channels = var.budget.monitoring_notification_channels
    disable_default_iam_recipients   = false
  }
}
