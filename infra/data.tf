# Firestore and the reports bucket live in the data layer (infra/data/), so
# `terraform -chdir=infra destroy` removes this layer and keeps the data.
data "terraform_remote_state" "data" {
  backend = "local"
  config  = { path = "${path.module}/data/terraform.tfstate" }
}

locals {
  reports_bucket = data.terraform_remote_state.data.outputs.reports_bucket
}

# Pub/Sub: the app publishes the results of every finished session here.
resource "google_pubsub_topic" "session_finished" {
  name       = "session-finished"
  depends_on = [time_sleep.apis]
}

# Cloud Storage: build sources (the app for Cloud Build, the zipped function).
resource "google_storage_bucket" "build" {
  name                        = "${var.project_id}-quizer-build"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = true
  depends_on                  = [time_sleep.apis]
}

# Secret Manager: the admin key for the quiz admin panel.
resource "random_password" "admin_key" {
  length  = 20
  special = false
}

resource "google_secret_manager_secret" "admin_key" {
  secret_id = "quizer-admin-key"
  replication {
    auto {}
  }
  depends_on = [time_sleep.apis]
}

resource "google_secret_manager_secret_version" "admin_key" {
  secret      = google_secret_manager_secret.admin_key.id
  secret_data = random_password.admin_key.result
}
