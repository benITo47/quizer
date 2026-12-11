# Cloud Logging + Cloud Monitoring: custom metrics from the app's structured logs and a dashboard.
# The app logs one JSON line per answer (app/backend/src/socket/handlers.js), for example:
#   {"event":"answer_submitted","result":"correct","questionType":"multiple_choice","latency_ms":2300}

locals {
  answer_log_filter = join(" AND ", [
    "resource.type=\"cloud_run_revision\"",
    "resource.labels.service_name=\"${google_cloud_run_v2_service.app.name}\"",
    "jsonPayload.event=\"answer_submitted\"",
  ])
}

# Custom metric 1: answers counted by result (correct / wrong / pending) and question type.
resource "google_logging_metric" "answers" {
  name   = "quizer/answers_submitted"
  filter = local.answer_log_filter
  metric_descriptor {
    metric_kind  = "DELTA"
    value_type   = "INT64"
    unit         = "1"
    display_name = "Quizer: submitted answers"
    labels {
      key        = "result"
      value_type = "STRING"
    }
    labels {
      key        = "question_type"
      value_type = "STRING"
    }
  }
  label_extractors = {
    result        = "EXTRACT(jsonPayload.result)"
    question_type = "EXTRACT(jsonPayload.questionType)"
  }
  depends_on = [time_sleep.apis]
}

# Custom metric 2: how long players take to answer, as a distribution (p50, p95).
resource "google_logging_metric" "answer_latency" {
  name   = "quizer/answer_latency"
  filter = local.answer_log_filter
  metric_descriptor {
    metric_kind  = "DELTA"
    value_type   = "DISTRIBUTION"
    unit         = "ms"
    display_name = "Quizer: answer time"
  }
  value_extractor = "EXTRACT(jsonPayload.latency_ms)"
  bucket_options {
    exponential_buckets {
      num_finite_buckets = 20
      growth_factor      = 1.5
      scale              = 100
    }
  }
  depends_on = [time_sleep.apis]
}

# Custom metric 3: Gemini tokens per generated quiz. The distribution count is the number of generations.
resource "google_logging_metric" "ai_tokens" {
  name = "quizer/ai_tokens"
  filter = join(" AND ", [
    "resource.type=\"cloud_run_revision\"",
    "resource.labels.service_name=\"${google_cloud_run_v2_service.app.name}\"",
    "jsonPayload.event=\"ai_quiz_generated\"",
  ])
  metric_descriptor {
    metric_kind  = "DELTA"
    value_type   = "DISTRIBUTION"
    unit         = "1"
    display_name = "Quizer: Gemini tokens per generated quiz"
  }
  value_extractor = "EXTRACT(jsonPayload.tokens)"
  bucket_options {
    exponential_buckets {
      num_finite_buckets = 15
      growth_factor      = 2
      scale              = 100
    }
  }
  depends_on = [time_sleep.apis]
}

locals {
  ai_tokens_metric = "logging.googleapis.com/user/${google_logging_metric.ai_tokens.name}"
  answers_metric   = "logging.googleapis.com/user/${google_logging_metric.answers.name}"
  latency_metric   = "logging.googleapis.com/user/${google_logging_metric.answer_latency.name}"
}

resource "google_monitoring_dashboard" "quizer" {
  dashboard_json = jsonencode({
    displayName = "Quizer"
    mosaicLayout = {
      columns = 12
      tiles = [
        {
          xPos = 0, yPos = 0, width = 6, height = 4
          widget = {
            title = "Answers per minute by result"
            xyChart = {
              dataSets = [{
                plotType = "STACKED_BAR"
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "metric.type=\"${local.answers_metric}\""
                    aggregation = {
                      alignmentPeriod    = "60s"
                      perSeriesAligner   = "ALIGN_SUM"
                      crossSeriesReducer = "REDUCE_SUM"
                      groupByFields      = ["metric.label.result"]
                    }
                  }
                }
              }]
            }
          }
        },
        {
          xPos = 6, yPos = 0, width = 6, height = 4
          widget = {
            title = "Answer time (p50 and p95, ms)"
            xyChart = {
              dataSets = [
                for p in ["50", "95"] : {
                  plotType       = "LINE"
                  legendTemplate = "p${p}"
                  timeSeriesQuery = {
                    timeSeriesFilter = {
                      filter = "metric.type=\"${local.latency_metric}\""
                      aggregation = {
                        alignmentPeriod    = "60s"
                        perSeriesAligner   = "ALIGN_DELTA"
                        crossSeriesReducer = "REDUCE_PERCENTILE_${p}"
                      }
                    }
                  }
                }
              ]
            }
          }
        },
        {
          xPos = 0, yPos = 4, width = 6, height = 4
          widget = {
            title = "Cloud Run requests by response code"
            xyChart = {
              dataSets = [{
                plotType = "LINE"
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "metric.type=\"run.googleapis.com/request_count\" resource.type=\"cloud_run_revision\" resource.label.service_name=\"${google_cloud_run_v2_service.app.name}\""
                    aggregation = {
                      alignmentPeriod    = "60s"
                      perSeriesAligner   = "ALIGN_RATE"
                      crossSeriesReducer = "REDUCE_SUM"
                      groupByFields      = ["metric.label.response_code_class"]
                    }
                  }
                }
              }]
            }
          }
        },
        {
          xPos = 0, yPos = 8, width = 6, height = 4
          widget = {
            title = "Gemini tokens per generated quiz (mean)"
            xyChart = {
              dataSets = [{
                plotType = "LINE"
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "metric.type=\"${local.ai_tokens_metric}\""
                    aggregation = {
                      alignmentPeriod    = "300s"
                      perSeriesAligner   = "ALIGN_DELTA"
                      crossSeriesReducer = "REDUCE_MEAN"
                    }
                  }
                }
              }]
            }
          }
        },
        {
          xPos = 6, yPos = 4, width = 6, height = 4
          widget = {
            title = "App and function errors"
            logsPanel = {
              filter = "severity>=ERROR AND (resource.labels.service_name=\"${google_cloud_run_v2_service.app.name}\" OR resource.labels.service_name=\"${google_cloudfunctions2_function.report.name}\")"
            }
          }
        },
      ]
    }
  })
}
