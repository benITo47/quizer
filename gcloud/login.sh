#!/usr/bin/env bash
# Jednorazowe logowanie i konfiguracja gcloud dla tego projektu.
# Użycie (z katalogu głównego repo):  gcloud/login.sh
set -euo pipefail
source "$(dirname "$0")/env.sh"

echo "==> 1/5 Logowanie do gcloud (otworzy się przeglądarka)"
gcloud auth login

if [ -z "$PROJECT_ID" ]; then
  echo
  echo "Twoje projekty:"
  gcloud projects list
  echo
  echo "Wpisz PROJECT_ID do gcloud/config.env i uruchom gcloud/login.sh ponownie."
  exit 1
fi

echo "==> 2/5 Ustawienie domyślnego projektu i regionu"
gcloud config set project "$PROJECT_ID"
gcloud config set run/region "$REGION"
gcloud config set functions/region "$REGION"

echo "==> 3/5 Poświadczenia dla Terraform (Application Default Credentials)"
gcloud auth application-default login
# Limity i opłaty za wywołania API idą na ten projekt.
gcloud auth application-default set-quota-project "$PROJECT_ID"

echo "==> 4/5 API, których Terraform potrzebuje, żeby włączać pozostałe API (infra/main.tf)"
gcloud services enable cloudresourcemanager.googleapis.com serviceusage.googleapis.com

echo "==> 5/5 Sprawdzenie"
"$(dirname "$0")/check.sh"
