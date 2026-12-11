# One service account per role, each with only the permissions it needs.

# Runs the quizer app on Cloud Run.
resource "google_service_account" "app" {
  account_id   = "quizer-app"
  display_name = "Quizer app (Cloud Run)"
  depends_on   = [time_sleep.apis]
}

# Runs the report function and invokes it from the Pub/Sub trigger.
resource "google_service_account" "report" {
  account_id   = "quizer-report"
  display_name = "Quizer report function"
  depends_on   = [time_sleep.apis]
}

# Builds the app image (Cloud Build) and the function (Cloud Functions build).
resource "google_service_account" "builder" {
  account_id   = "quizer-builder"
  display_name = "Quizer builds"
  depends_on   = [time_sleep.apis]
}

resource "google_project_iam_member" "app_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = google_service_account.app.member
}

# Lets the app call Gemini on Vertex AI (quiz generator).
resource "google_project_iam_member" "app_vertex_ai" {
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = google_service_account.app.member
}

resource "google_pubsub_topic_iam_member" "app_publish" {
  topic  = google_pubsub_topic.session_finished.id
  role   = "roles/pubsub.publisher"
  member = google_service_account.app.member
}

resource "google_secret_manager_secret_iam_member" "app_admin_key" {
  secret_id = google_secret_manager_secret.admin_key.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.app.member
}

resource "google_storage_bucket_iam_member" "report_write" {
  bucket = local.reports_bucket
  role   = "roles/storage.objectCreator"
  member = google_service_account.report.member
}

resource "google_project_iam_member" "report_event_receiver" {
  project = var.project_id
  role    = "roles/eventarc.eventReceiver"
  member  = google_service_account.report.member
}

resource "google_project_iam_member" "builder" {
  for_each = toset([
    "roles/artifactregistry.writer", # push images
    "roles/logging.logWriter",       # write build logs
    "roles/storage.objectViewer",    # read uploaded sources
  ])
  project = var.project_id
  role    = each.value
  member  = google_service_account.builder.member
}

# New IAM bindings take a moment to apply; builds started right away can fail.
resource "time_sleep" "iam" {
  depends_on      = [google_project_iam_member.builder]
  create_duration = "30s"
}
