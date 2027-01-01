#!/usr/bin/env bash
set -uo pipefail
mkdir -p shots
adb install -r kartly.apk
# A slow runner can freeze the emulator's launcher; its "not responding" box then swallows taps meant for the app.
adb shell settings put global hide_error_dialogs 1
adb shell am force-stop com.google.android.apps.nexuslauncher
adb shell am start -n com.kartly.kartly_mobile/.MainActivity
sleep 15
python3 mobile/ci/smoke.py
