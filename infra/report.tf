# Cloud Functions: turns each `session-finished` Pub/Sub message into a CSV report.

data "archive_file" "report" {
  type        = "zip"
  source_dir  = "${path.module}/../function"
  output_path = "${path.module}/.build/report.zip"
  excludes    = ["node_modules", "index.test.js"]
}

resource "google_storage_bucket_object" "report_source" {
  # The hash in the name makes Terraform redeploy the function when the code changes.
  name   = "report-source/${data.archive_file.report.output_md5}.zip"
  bucket = google_storage_bucket.build.name
  source = data.archive_file.report.output_path
}

resource "google_cloudfunctions2_function" "report" {
  name     = "quizer-session-report"
  location = var.region

  build_config {
    runtime     = "nodejs22"
    entry_point = "sessionReport"
    # Keep the function image in our registry, so `terraform destroy` removes it too.
    docker_repository = google_artifact_registry_repository.quizer.id
    service_account   = google_service_account.builder.id
    source {
      storage_source {
        bucket = google_storage_bucket.build.name
        object = google_storage_bucket_object.report_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 1
    available_memory      = "256M"
    service_account_email = google_service_account.report.email
    environment_variables = {
      REPORTS_BUCKET = local.reports_bucket
    }
  }

  event_trigger {
    trigger_region        = var.region
    event_type            = "google.cloud.pubsub.topic.v1.messagePublished"
    pubsub_topic          = google_pubsub_topic.session_finished.id
    retry_policy          = "RETRY_POLICY_DO_NOT_RETRY"
    service_account_email = google_service_account.report.email
  }

  depends_on = [time_sleep.iam, google_project_iam_member.report_event_receiver]
}

# The Pub/Sub trigger calls the function as the report service account.
resource "google_cloud_run_service_iam_member" "report_invoker" {
  service  = google_cloudfunctions2_function.report.name # 2nd gen functions run as a Cloud Run service of the same name
  location = var.region
  role     = "roles/run.invoker"
  member   = google_service_account.report.member
}
