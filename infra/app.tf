# Artifact Registry + Cloud Build + Cloud Run: build the app image and run it.

resource "google_artifact_registry_repository" "quizer" {
  repository_id = "quizer"
  location      = var.region
  format        = "DOCKER"
  depends_on    = [time_sleep.apis]
}

locals {
  app_dir = "${path.module}/../app"
  # Files that end up in the image. Changing any of them changes the tag and triggers a rebuild.
  app_files = sort(setunion(
    fileset(local.app_dir, "backend/src/**"),
    fileset(local.app_dir, "frontend/src/**"),
    fileset(local.app_dir, "frontend/public/**"),
    [
      "Dockerfile", "cloudbuild.yaml",
      "backend/package.json", "backend/package-lock.json",
      "frontend/package.json", "frontend/package-lock.json", "frontend/index.html", "frontend/vite.config.js",
    ],
  ))
  app_hash  = substr(sha1(join("", [for f in local.app_files : filesha1("${local.app_dir}/${f}")])), 0, 12)
  app_image = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.quizer.repository_id}/app:${local.app_hash}"
}

# Terraform has no resource that builds images, so it runs Cloud Build through gcloud.
resource "null_resource" "app_image" {
  triggers = { image = local.app_image }

  provisioner "local-exec" {
    working_dir = local.app_dir
    command     = <<-EOT
      gcloud builds submit . \
        --project=${var.project_id} \
        --config=cloudbuild.yaml \
        --substitutions=_IMAGE=${local.app_image} \
        --service-account=${google_service_account.builder.id} \
        --gcs-source-staging-dir=gs://${google_storage_bucket.build.name}/app-source
    EOT
  }

  depends_on = [time_sleep.iam]
}

resource "google_cloud_run_v2_service" "app" {
  name                = "quizer"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false

  template {
    service_account = google_service_account.app.email
    # WebSocket connections count as requests; keep them open for up to an hour.
    timeout                          = "3600s"
    session_affinity                 = true
    max_instance_request_concurrency = 1000

    scaling {
      min_instance_count = 0
      # ponytail: socket.io keeps game state in memory, so one instance only.
      # More instances need the socket.io Redis adapter (Memorystore).
      max_instance_count = 1
    }

    containers {
      image = local.app_image
      ports {
        container_port = 8080
      }
      resources {
        limits = { cpu = "1", memory = "512Mi" }
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT" # Vertex AI client
        value = var.project_id
      }
      env {
        name  = "PUBSUB_TOPIC"
        value = google_pubsub_topic.session_finished.name
      }
      env {
        name = "ADMIN_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.admin_key.secret_id
            version = "latest"
          }
        }
      }
      startup_probe {
        http_get {
          path = "/health"
        }
      }
    }
  }

  depends_on = [
    null_resource.app_image,
    google_secret_manager_secret_version.admin_key,
    google_secret_manager_secret_iam_member.app_admin_key,
    google_project_iam_member.app_firestore,
    google_project_iam_member.app_vertex_ai,
  ]
}

# Anyone with the link can open the quiz.
resource "google_cloud_run_v2_service_iam_member" "public" {
  name     = google_cloud_run_v2_service.app.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
