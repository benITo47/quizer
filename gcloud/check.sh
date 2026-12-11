#!/usr/bin/env bash
# Pokazuje, kim jesteś w gcloud i jakie masz role w projekcie.
# Użycie (z katalogu głównego repo):  gcloud/check.sh
set -euo pipefail
source "$(dirname "$0")/env.sh"

ACCOUNT="$(gcloud config get-value account 2>/dev/null)"
echo "Konto:    $ACCOUNT"
echo "Projekt:  $PROJECT_ID"
echo "Region:   $REGION"
echo "Config:   $CLOUDSDK_CONFIG"
echo -n "ADC:      "; [ -f "$GOOGLE_APPLICATION_CREDENTIALS" ] && echo "OK" || echo "BRAK (uruchom gcloud/login.sh)"
echo -n "Billing:  "; gcloud billing projects describe "$PROJECT_ID" --format="value(billingEnabled)" 2>/dev/null || echo "nie da się sprawdzić (brak uprawnień do billingu)"
echo
echo "Twoje role w projekcie (Terraform potrzebuje roles/owner albo roles/editor + roles/resourcemanager.projectIamAdmin):"
gcloud projects get-iam-policy "$PROJECT_ID" \
  --flatten="bindings[].members" \
  --filter="bindings.members:user:$ACCOUNT" \
  --format="value(bindings.role)"
