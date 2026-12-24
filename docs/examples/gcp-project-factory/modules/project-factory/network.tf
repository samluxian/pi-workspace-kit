locals {
  # Google Front End ranges used by external Application Load Balancers and health checks.
  google_lb_health_check_ranges = ["130.211.0.0/22", "35.191.0.0/16"]
  iap_tcp_forwarding_range      = ["35.235.240.0/20"]

  nat_regions = toset([for subnet in values(var.network.subnets) : subnet.region])
}

resource "google_compute_network" "main" {
  project                 = google_project.main.project_id
  name                    = var.network.name
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"

  # The Compute Engine API must be enabled first; there is no attribute to reference.
  depends_on = [google_project_service.main]
}

resource "google_compute_subnetwork" "main" {
  for_each = var.network.subnets

  project                  = google_project.main.project_id
  name                     = each.key
  region                   = each.value.region
  network                  = google_compute_network.main.id
  ip_cidr_range            = each.value.ip_cidr_range
  private_ip_google_access = true

  dynamic "secondary_ip_range" {
    for_each = each.value.secondary_ranges

    content {
      range_name    = secondary_ip_range.key
      ip_cidr_range = secondary_ip_range.value
    }
  }

  log_config {
    aggregation_interval = "INTERVAL_5_MIN"
    flow_sampling        = 0.5
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

# Explicit deny so the intent is visible and denied traffic can be logged.
# Implied VPC rules already deny ingress at priority 65535.
resource "google_compute_firewall" "deny_all_ingress" {
  project   = google_project.main.project_id
  name      = "${var.network.name}-deny-all-ingress"
  network   = google_compute_network.main.id
  direction = "INGRESS"
  priority  = 65534

  source_ranges = ["0.0.0.0/0"]

  deny {
    protocol = "all"
  }

  log_config {
    metadata = "EXCLUDE_ALL_METADATA"
  }
}

resource "google_compute_firewall" "allow_lb_health_check" {
  project   = google_project.main.project_id
  name      = "${var.network.name}-allow-lb-health-check"
  network   = google_compute_network.main.id
  direction = "INGRESS"
  priority  = 1000

  source_ranges = local.google_lb_health_check_ranges
  target_tags   = var.health_check_target_tags

  allow {
    protocol = "tcp"
  }
}

resource "google_compute_firewall" "allow_iap_ssh" {
  project   = google_project.main.project_id
  name      = "${var.network.name}-allow-iap-ssh"
  network   = google_compute_network.main.id
  direction = "INGRESS"
  priority  = 1000

  source_ranges = local.iap_tcp_forwarding_range
  target_tags   = var.iap_ssh_target_tags

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

resource "google_compute_router" "nat" {
  for_each = local.nat_regions

  project = google_project.main.project_id
  name    = "${var.network.name}-nat-${each.key}"
  region  = each.key
  network = google_compute_network.main.id
}

resource "google_compute_router_nat" "main" {
  for_each = local.nat_regions

  project                            = google_project.main.project_id
  name                               = "${var.network.name}-nat-${each.key}"
  region                             = each.key
  router                             = google_compute_router.nat[each.key].name
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"

  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}
