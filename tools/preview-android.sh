#!/usr/bin/env bash
# Runs FreeMyTV.apk on a local Android TV emulator (AVD TopazeOS_TV).
#   tools/preview-android.sh          # start emulator if needed, build, install, open home
#   tools/preview-android.sh --home   # only open the home screen (emulator already up)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export PATH="/opt/homebrew/bin:$JAVA_HOME/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"

AVD="${AVD:-TopazeOS_TV}"
SERIAL=""

pick_emu() {
  SERIAL="$(adb devices | awk '/^emulator-/{print $1; exit}')"
}

if [ "${1:-}" = "--home" ]; then
  pick_emu
  [ -n "$SERIAL" ] || { echo "No emulator running. Start with: $0"; exit 1; }
  adb -s "$SERIAL" shell am start -n io.freemytv/.HomeActivity
  exit 0
fi

pick_emu
if [ -z "$SERIAL" ]; then
  [ -d "$HOME/.android/avd/${AVD}.avd" ] || {
    echo "AVD $AVD missing. Create it once with:"
    echo "  sdkmanager \"system-images;android-34;android-tv;arm64-v8a\""
    echo "  echo no | avdmanager create avd -n $AVD -k \"system-images;android-34;android-tv;arm64-v8a\" -d tv_1080p"
    exit 1
  }
  "$ANDROID_HOME/emulator/emulator" -avd "$AVD" -no-metrics -no-snapshot-save >/tmp/topazeos-emulator.log 2>&1 &
  echo "Starting emulator $AVD…"
  for _ in $(seq 1 60); do
    pick_emu
    boot="$(adb -s "${SERIAL:-none}" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
    [ "$boot" = "1" ] && break
    sleep 5
  done
  pick_emu
  [ -n "$SERIAL" ] || { echo "Emulator did not boot. See /tmp/topazeos-emulator.log"; exit 1; }
fi

./build.sh
adb -s "$SERIAL" install -r FreeMyTV.apk
adb -s "$SERIAL" shell am start -n io.freemytv/.HomeActivity
echo "Opened Free My TV on $SERIAL (arrows/Enter = remote)."
