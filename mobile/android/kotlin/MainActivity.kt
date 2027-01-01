package com.kartly.kartly_mobile

import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "kartly/native").setMethodCallHandler { call, result ->
            if (call.method == "open") {
                startActivity(Intent(this, NativeLabActivity::class.java))
                result.success(null)
            } else {
                result.notImplemented()
            }
        }
    }
}
