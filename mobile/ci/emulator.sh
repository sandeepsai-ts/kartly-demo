#!/usr/bin/env bash
set -uo pipefail
mkdir -p shots
adb install -r kartly.apk
adb shell am start -n com.kartly.kartly_mobile/.MainActivity
sleep 15
python3 mobile/ci/smoke.py
