# Architektura Quizer na Google Cloud

Quizer to gra quizowa na żywo, podobna do Kahoot. Prowadzący tworzy quiz i uruchamia
sesję, uczestnicy dołączają kodem z telefonu i odpowiadają na czas. Po sesji system
sam generuje ranking CSV, a każda odpowiedź trafia do logów i metryk.

## Diagram C4, poziom 2 (kontenery)

[c4-container.png](c4-container.png).

Notacja: ciemnoniebieskie bloki to osoby, niebieskie to kontenery, czyli osobno
wdrażane aplikacje i magazyny danych. W nawiasach kwadratowych jest technologia,
na strzałkach cel i protokół. Linia przerywana to granica projektu GCP.

```mermaid
flowchart TB
  admin["👤 <b>Prowadzący quiz</b><br/><i>[Osoba]</i><br/>Tworzy quizy, prowadzi sesje"]
  player["👤 <b>Uczestnik</b><br/><i>[Osoba]</i><br/>Dołącza kodem, gra z telefonu"]

  subgraph gcp["Google Cloud · projekt GCP · europe-central2"]
    app["<b>Quizer app</b><br/><i>[Cloud Run: Node.js, Express, socket.io, React]</i><br/>Frontend, REST API i WebSocket; prowadzi grę"]
    secret["<b>Admin key</b><br/><i>[Secret Manager]</i><br/>Klucz do panelu admina"]
    gemini["<b>Generator quizów</b><br/><i>[Vertex AI: Gemini 3.8 Flash]</i><br/>Pytania na zadany temat"]
    db[("<b>Baza danych</b><br/><i>[Firestore]</i><br/>Quizy, sesje, gracze, odpowiedzi")]
    topic["<b>session-finished</b><br/><i>[Pub/Sub topic]</i><br/>Wyniki zakończonej sesji"]
    fn["<b>Generator raportów</b><br/><i>[Cloud Functions: Node.js]</i><br/>Wyniki → ranking CSV"]
    bucket[("<b>Raporty</b><br/><i>[Cloud Storage]</i><br/>Pliki CSV")]
    mon["<b>Monitoring</b><br/><i>[Cloud Logging, Cloud Monitoring]</i><br/>Logi JSON, 3 metryki, dashboard"]
  end

  admin -- "Zarządza quizami i sesją<br/>[HTTPS, WebSocket]" --> app
  player -- "Dołącza i odpowiada<br/>[HTTPS, WebSocket]" --> app
  app -- "Czyta ADMIN_KEY<br/>[zmienna środowiskowa]" --> secret
  app -- "Generuje pytania<br/>[HTTPS, schemat JSON]" --> gemini
  app -- "Czyta i zapisuje<br/>[gRPC]" --> db
  app -- "Publikuje wyniki<br/>[gRPC]" --> topic
  topic -- "Wyzwala<br/>[Eventarc]" --> fn
  fn -- "Zapisuje CSV<br/>[HTTPS]" --> bucket
  app -. "Logi JSON<br/>[stdout]" .-> mon
  fn -. "Logi JSON<br/>[stdout]" .-> mon

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef container fill:#1168bd,stroke:#0b4884,color:#fff
  class admin,player person
  class app,secret,gemini,db,topic,fn,bucket,mon container
  style gcp fill:none,stroke:#777,stroke-dasharray:6 4,color:#333
```

## Kontenery

| Kontener | Serwis GCP | Odpowiedzialność |
|---|---|---|
| Quizer app | Cloud Run | Jeden kontener: frontend React, REST API (Express) i WebSocket (socket.io). Prowadzi grę: pytania, timery, punkty. |
| Baza danych | Firestore (Native) | Quizy, pytania, sesje, uczestnicy, odpowiedzi. |
| Admin key | Secret Manager | Klucz do panelu `/admin`. Cloud Run wstrzykuje go jako zmienną `ADMIN_KEY`. |
| Generator quizów | Vertex AI (Gemini) | Tworzy pytania na zadany temat. |
| session-finished | Pub/Sub | Przenosi wyniki zakończonej sesji od aplikacji do funkcji raportów. |
| Generator raportów | Cloud Functions (2. generacja) | Zamienia wyniki w ranking CSV. |
| Raporty | Cloud Storage | Pliki CSV z rankingami. |
| Monitoring | Cloud Logging, Cloud Monitoring | Logi JSON, metryki z logów, dashboard. |

Obraz aplikacji buduje Cloud Build i przechowuje Artifact Registry. To narzędzia
wdrożeniowe, więc nie ma ich na diagramie.

## Przepływ jednej sesji

1. Prowadzący tworzy quiz w panelu `/admin`, ręcznie albo generatorem AI. Aplikacja
   zapisuje quiz w Firestore.
2. Prowadzący uruchamia sesję. Uczestnicy dołączają 6-znakowym kodem.
3. Pytania i wyniki płyną przez WebSocket. Każda odpowiedź trafia do Firestore
   i do logów jako zdarzenie `answer_submitted`.
4. Po ostatnim pytaniu aplikacja publikuje pełne wyniki na topic `session-finished`.
5. Eventarc wywołuje funkcję `quizer-session-report`, która zapisuje
   `reports/<data>/<quiz>-<kod>.csv` w buckecie raportów.

Pub/Sub oddziela grę od raportów: aplikacja nie czeka na zapis CSV, a gdy funkcja
zawiedzie, Pub/Sub ponawia dostarczenie.

## Generator quizów (AI)

W edytorze quizu wpisujesz temat, liczbę pytań i poziom trudności. Aplikacja wywołuje
Gemini na Vertex AI (`app/backend/src/ai.js`) ze schematem JSON (structured output),
odrzuca niepoprawne pytania i zwraca szkic, który poprawiasz przed zapisaniem.

Aplikacja łączy się z Vertex AI jako konto serwisowe `quizer-app` z rolą
`roles/aiplatform.user`, więc nie potrzebuje klucza API. Najnowsze modele Gemini
działają przez endpoint `global`, a nie w `europe-central2`.

## Monitoring

| Co | Gdzie | Definicja |
|---|---|---|
| Logi aplikacji i funkcji (JSON, jedno zdarzenie na linię) | Cloud Logging | `app/backend/src/log.js` |
| `quizer/answers_submitted`: liczba odpowiedzi według wyniku i typu pytania | metryka z logów | `infra/monitoring.tf` |
| `quizer/answer_latency`: rozkład czasu odpowiedzi (p50, p95) | metryka z logów | `infra/monitoring.tf` |
| `quizer/ai_tokens`: tokeny Gemini na wygenerowany quiz | metryka z logów | `infra/monitoring.tf` |
| Dashboard „Quizer” | Cloud Monitoring | `infra/monitoring.tf` |

## Infrastruktura (Terraform)

Środowisko ma dwie warstwy z osobnymi stanami, bo dane żyją dłużej niż aplikacja:

| Warstwa | Zasoby |
|---|---|
| `infra/data/` | Firestore, bucket raportów |
| `infra/` | Cloud Run, Artifact Registry i build obrazu, Pub/Sub, funkcja, Secret Manager, konta serwisowe, metryki, dashboard |

`terraform -chdir=infra destroy` zdejmuje aplikację i zostawia dane. Dopiero
`terraform -chdir=infra/data destroy` usuwa także bazę i raporty.

Każdy komponent ma własne konto serwisowe z minimalnymi uprawnieniami:

| Konto | Uprawnienia |
|---|---|
| `quizer-app` | Firestore, publikowanie na topic, odczyt sekretu, Vertex AI |
| `quizer-report` | Zapis do bucketu raportów, odbiór zdarzeń Eventarc |
| `quizer-builder` | Odczyt źródeł, zapis obrazów do Artifact Registry, logi buildu |

## Ograniczenia

- Cloud Run działa na jednej instancji (`max_instance_count = 1`), bo socket.io trzyma
  pokoje i timery pytań w pamięci. Skalowanie wymaga adaptera Redis dla socket.io
  (Memorystore) i przeniesienia timerów, np. do Cloud Tasks.
- Cloud Functions tworzy poza Terraformem bucket `gcf-v2-sources-…` ze źródłami
  funkcji. Po usunięciu całego środowiska trzeba go skasować ręcznie.
