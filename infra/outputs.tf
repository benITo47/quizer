output "app_url" {
  description = "Open this URL to play. The admin panel is at /admin."
  value       = google_cloud_run_v2_service.app.uri
}

output "admin_key" {
  description = "Admin panel key. Show it with: terraform output -raw admin_key"
  value       = random_password.admin_key.result
  sensitive   = true
}

output "reports_bucket" {
  description = "CSV reports of finished sessions."
  value       = "https://console.cloud.google.com/storage/browser/${local.reports_bucket}?project=${var.project_id}"
}

output "dashboard" {
  description = "Cloud Monitoring dashboard with the custom metrics."
  value       = "https://console.cloud.google.com/monitoring/dashboards/builder/${element(split("/", google_monitoring_dashboard.quizer.id), 3)}?project=${var.project_id}"
}

output "app_logs" {
  description = "Structured app logs in Cloud Logging."
  value       = "https://console.cloud.google.com/logs/query;query=${urlencode("resource.labels.service_name=\"quizer\"")}?project=${var.project_id}"
}
