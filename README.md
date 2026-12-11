# Quizer na Google Cloud

Projekt zaliczeniowy: quiz na żywo w stylu Kahoot z generatorem pytań na Gemini (Vertex AI),
wdrożony na Google Cloud w całości przez Terraform. Architektura i monitoring: [docs/architecture.md](docs/architecture.md).

| Wymaganie | Gdzie |
|---|---|
| 3+ serwisy GCP | Cloud Run, Firestore, Pub/Sub, Cloud Functions, Cloud Storage, Vertex AI (oraz Secret Manager, Artifact Registry, Cloud Build) |
| Diagram C4, poziom 2 | [docs/architecture.md](docs/architecture.md) |
| Logi aplikacji i niestandardowa metryka | `app/backend/src/log.js`, `infra/monitoring.tf` |
| Tworzenie i usuwanie środowiska przez Terraform | `infra/`, `infra/data/` |

## Struktura

```
app/         aplikacja: backend (Express, socket.io, Firestore) i frontend (React); jeden obraz Dockera
function/    Cloud Function: wyniki sesji z Pub/Sub → raport CSV w Cloud Storage
infra/       Terraform, warstwa aplikacji: Cloud Run, funkcja, Pub/Sub, AI, monitoring
infra/data/  Terraform, warstwa danych: Firestore i bucket raportów
gcloud/      konfiguracja i logowanie gcloud
docs/        diagram C4 i opis architektury
```

## Wymagania

- `gcloud` i `terraform` (`brew install --cask google-cloud-sdk`, `brew install hashicorp/tap/terraform`)
- Projekt GCP z włączonym billingiem i rolą Owner
- Do lokalnych testów: Node.js 22+, Java 25+ (`brew install openjdk`) i emulator Firestore
  (`gcloud components install cloud-firestore-emulator`)

## Wdrożenie

Środowisko ma dwie warstwy Terraform z osobnymi stanami: `infra/data/` (Firestore, bucket
raportów) i `infra/` (aplikacja, funkcja, Pub/Sub, AI, monitoring). Najpierw stawiasz dane.

```bash
cp gcloud/config.env.example gcloud/config.env   # potem wpisz PROJECT_ID swojego projektu
gcloud/login.sh                     # jednorazowo: logowanie, projekt, poświadczenia dla Terraform
source gcloud/env.sh                # w każdej nowej karcie terminala

terraform -chdir=infra/data init
terraform -chdir=infra/data apply   # Firestore i bucket raportów
terraform -chdir=infra init
terraform -chdir=infra apply        # ok. 10 minut: build obrazu, Cloud Run, funkcja, monitoring

terraform -chdir=infra output                  # adres aplikacji, dashboard, logi, raporty
terraform -chdir=infra output -raw admin_key   # klucz do panelu /admin
```

`gcloud/config.env` nie trafia do gita: każdy wpisuje tam własny projekt. Repo zawiera
tylko szablon `gcloud/config.env.example`. Poza ID projektu i regionem w kodzie nie ma
nic zaszytego: nazwy bucketów, kont serwisowych i obrazu powstają z `PROJECT_ID`.

### Uruchomienie na własnym projekcie

- Projekt musi mieć włączony billing (Cloud Build, Vertex AI i Cloud Functions bez niego
  nie działają) i nie może mieć jeszcze bazy Firestore `(default)`.
- Potrzebujesz roli Owner w projekcie.
- Node.js nie jest potrzebny do wdrożenia: obraz buduje Cloud Build w chmurze.
- Jeśli pierwszy `apply` na świeżym projekcie skończy się błędem uprawnień (np. Eventarc
  albo Cloud Build), uruchom go jeszcze raz. Uprawnienia nowo włączonych API czasem
  potrzebują kilku minut.
- Jeśli organizacja blokuje publiczny dostęp do usług (polityka
  `iam.allowedPolicyMemberDomains`), Terraform nie nada roli `allUsers` dla Cloud Run
  i aplikacja nie będzie publicznie dostępna.

## Zdejmowanie środowiska: dwa tryby

```bash
# Zamykamy aplikację, dane zostają:
terraform -chdir=infra destroy

# Czyścimy wszystko, razem z danymi (kolejność ma znaczenie: najpierw aplikacja):
terraform -chdir=infra destroy
terraform -chdir=infra/data destroy
```

Po samym `terraform -chdir=infra destroy` kolejne `terraform -chdir=infra apply` stawia
aplikację na tych samych danych. W obu trybach włączone API zostają włączone.
Cloud Functions tworzy poza Terraformem bucket `gcf-v2-sources-…` ze źródłami funkcji;
po wyczyszczeniu wszystkiego usuń go ręcznie.

## Demo

1. Otwórz `app_url`, wejdź w `/admin` i zaloguj się kluczem `admin_key`.
2. Stwórz quiz, uruchom sesję i dołącz z telefonu kodem sesji.
3. Rozegraj quiz do końca. W ciągu minuty pojawią się:
   - raport CSV w bucketcie `reports_bucket`,
   - odpowiedzi na dashboardzie `dashboard` (metryki z logów mają ok. 1–2 minuty opóźnienia),
   - zdarzenia `answer_submitted` i `session_finished` w `app_logs`.

Grę bez telefonów rozegrają boty. Skrypt tworzy quiz, dołącza boty przez WebSocket
i gra do końca, więc dashboard i bucket zapełniają się danymi:

```bash
(cd app/backend && node scripts/demo-game.js "$(terraform -chdir=../../infra output -raw app_url)" \
  "$(terraform -chdir=../../infra output -raw admin_key)" 5)
```

## Lokalnie

Komendy uruchamiasz z katalogu głównego repo.

```bash
(cd app/backend && npm install && npm test)   # 50 testów API, socket.io i AI na emulatorze Firestore
(cd function && npm install && npm test)      # test generatora CSV

# Aplikacja na emulatorze: backend na :3001, frontend (Vite) na :5173, w dwóch terminalach
(cd app/backend && ADMIN_KEY=dev npm run dev)
(cd app/frontend && npm install && npm run dev)
```
