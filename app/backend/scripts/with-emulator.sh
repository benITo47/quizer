#!/usr/bin/env bash
# Starts the Firestore emulator, runs the given command against it, then stops it.
# Usage: scripts/with-emulator.sh npm run dev
# Needs Java 25+ (`brew install openjdk`) and the emulator
# (`gcloud components install cloud-firestore-emulator`).
set -euo pipefail
EMULATOR_PORT=8681
LOG=/tmp/firestore-emulator.log

# Homebrew's openjdk is keg-only, so it is not on PATH by default.
[ -d /opt/homebrew/opt/openjdk/bin ] && export PATH="/opt/homebrew/opt/openjdk/bin:$PATH"

gcloud emulators firestore start --host-port="localhost:$EMULATOR_PORT" --quiet >"$LOG" 2>&1 &
EMULATOR_PID=$!
trap 'pkill -P $EMULATOR_PID 2>/dev/null; kill $EMULATOR_PID 2>/dev/null' EXIT
until curl -s "localhost:$EMULATOR_PORT" >/dev/null; do
  kill -0 $EMULATOR_PID 2>/dev/null || { echo "Firestore emulator failed to start:" >&2; cat "$LOG" >&2; exit 1; }
  sleep 0.5
done
FIRESTORE_EMULATOR_HOST="localhost:$EMULATOR_PORT" GOOGLE_CLOUD_PROJECT="${GOOGLE_CLOUD_PROJECT:-quizer-local}" "$@"
