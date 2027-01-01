#!/usr/bin/env bash
# Generates the Flutter Android project, then adds our code to it. Run from the repo root.
set -euo pipefail
flutter create --platforms=android --org com.kartly --project-name kartly_mobile build_app
cp mobile/lib/*.dart build_app/lib/
rm -rf build_app/test
main=build_app/android/app/src/main
cp mobile/android/kotlin/*.kt "$main/kotlin/com/kartly/kartly_mobile/"
mkdir -p "$main/res/layout"
cp mobile/android/res/layout/*.xml "$main/res/layout/"
python3 - "$main/AndroidManifest.xml" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read()
s = s.replace('<application', '<uses-permission android:name="android.permission.INTERNET"/>\n    <application', 1)
s = s.replace('android:label="kartly_mobile"', 'android:label="Kartly"')
s = s.replace('</application>', '    <activity android:name=".NativeLabActivity" android:theme="@android:style/Theme.Material.Light.DarkActionBar"/>\n    </application>')
open(p, 'w').write(s)
PY
cd build_app
flutter pub add webview_flutter webview_flutter_android flutter_map latlong2
