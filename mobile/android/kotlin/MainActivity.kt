package com.kartly.kartly_mobile

import android.content.Intent
import android.net.Uri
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
            } else if (call.method == "browse") {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(call.arguments as String)))
                result.success(null)
            } else {
                result.notImplemented()
            }
        }
    }
}
