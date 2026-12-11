# Data layer: Firestore and the CSV reports bucket.
# It has its own Terraform state: `terraform -chdir=infra destroy` removes the app
# and keeps the data; `terraform -chdir=infra/data destroy` removes the data too.

terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 7.0" }
    time   = { source = "hashicorp/time", version = "~> 0.12" }
  }
}

variable "project_id" {
  description = "GCP project ID. gcloud/env.sh sets it as TF_VAR_project_id."
  type        = string
}

variable "region" {
  description = "Region for the database and the bucket."
  type        = string
  default     = "europe-central2"
}

provider "google" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}

resource "google_project_service" "apis" {
  for_each           = toset(["firestore.googleapis.com", "storage.googleapis.com"])
  service            = each.value
  disable_on_destroy = false
}

resource "time_sleep" "apis" {
  depends_on      = [google_project_service.apis]
  create_duration = "30s"
}

# Firestore: the app's database.
resource "google_firestore_database" "db" {
  name        = "(default)" # the free tier applies only to the default database
  location_id = var.region
  type        = "FIRESTORE_NATIVE"

  # Destroying this layer deletes the database with its data.
  deletion_policy         = "DELETE"
  delete_protection_state = "DELETE_PROTECTION_DISABLED"

  depends_on = [time_sleep.apis]
}

# Cloud Storage: CSV reports written by the report function.
resource "google_storage_bucket" "reports" {
  name                        = "${var.project_id}-quizer-reports"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = true # destroying this layer also deletes the reports
  depends_on                  = [time_sleep.apis]
}

output "reports_bucket" {
  description = "Name of the CSV reports bucket; infra/ reads it through terraform_remote_state."
  value       = google_storage_bucket.reports.name
}
