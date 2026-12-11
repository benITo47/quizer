terraform {
  required_version = ">= 1.6"
  required_providers {
    google  = { source = "hashicorp/google", version = "~> 7.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    archive = { source = "hashicorp/archive", version = "~> 2.4" }
    time    = { source = "hashicorp/time", version = "~> 0.12" }
    null    = { source = "hashicorp/null", version = "~> 3.2" }
  }
}

variable "project_id" {
  description = "GCP project ID. gcloud/env.sh sets it from gcloud/config.env as TF_VAR_project_id."
  type        = string
}

variable "region" {
  description = "Region for every regional resource."
  type        = string
  default     = "europe-central2"
}

provider "google" {
  project = var.project_id
  region  = var.region
  # You log in with a user account (ADC), so API quota is billed to this project.
  user_project_override = true
  billing_project       = var.project_id
}

locals {
  apis = [
    "aiplatform.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudbuild.googleapis.com",
    "cloudfunctions.googleapis.com",
    "eventarc.googleapis.com",
    "firestore.googleapis.com",
    "iam.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "pubsub.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "storage.googleapis.com",
  ]
}

resource "google_project_service" "apis" {
  for_each = toset(local.apis)
  service  = each.value
  # APIs stay enabled after `terraform destroy`; disabling them can break other resources in the project.
  disable_on_destroy = false
}

# Newly enabled APIs create their service agents in the background. Without this
# pause the first `apply` on a fresh project often fails with permission errors.
resource "time_sleep" "apis" {
  depends_on      = [google_project_service.apis]
  create_duration = "60s"
}
