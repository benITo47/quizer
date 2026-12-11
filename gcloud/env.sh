# Ustawia zmienne środowiskowe dla gcloud i Terraform w bieżącej powłoce.
# Użycie (z katalogu głównego repo):  source gcloud/env.sh

# Katalog tego pliku; działa w bash i zsh.
GCLOUD_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-${(%):-%x}}")" && pwd)"

# Cała konfiguracja gcloud (konto, projekt, tokeny) trafia do gcloud/.config
# zamiast do ~/.config/gcloud. Projekt nie miesza się z innymi kontami Google
# na tym komputerze, a wszystko, co gcloud zapisał, możesz przejrzeć w tym katalogu.
export CLOUDSDK_CONFIG="$GCLOUD_DIR/.config"

# Poświadczenia dla Terraform i bibliotek Google (Application Default Credentials).
# Tworzy je `gcloud auth application-default login` w gcloud/login.sh.
export GOOGLE_APPLICATION_CREDENTIALS="$CLOUDSDK_CONFIG/application_default_credentials.json"

# PROJECT_ID i REGION z config.env (kopia config.env.example, poza gitem).
if [ ! -f "$GCLOUD_DIR/config.env" ]; then
  echo "gcloud/env.sh: brak gcloud/config.env. Uruchom: cp gcloud/config.env.example gcloud/config.env" >&2
  return 1 2>/dev/null || exit 1
fi
set -a
source "$GCLOUD_DIR/config.env"
set +a

# Terraform czyta zmienne TF_VAR_* jako wartości zmiennych z infra/main.tf.
export TF_VAR_project_id="$PROJECT_ID"
export TF_VAR_region="$REGION"

if [ -z "$PROJECT_ID" ]; then
  echo "gcloud/env.sh: PROJECT_ID w gcloud/config.env jest pusty. Uruchom gcloud/login.sh." >&2
fi
