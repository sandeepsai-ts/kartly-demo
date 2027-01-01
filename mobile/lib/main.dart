import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import 'labs.dart';

const site = 'https://sandeepsai-ts.github.io/kartly-demo/';
const releases = 'https://github.com/sandeepsai-ts/kartly-demo/releases/download/mobile-latest/';
const buildNumber = int.fromEnvironment('BUILD'); // set by the GitHub workflow

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  AndroidWebViewController.enableDebugging(true); // lets Appium switch to the WebView context
  runApp(MaterialApp(
    title: 'Kartly',
    theme: ThemeData(colorSchemeSeed: const Color(0xFFEE7449)),
    home: const Home(),
  ));
}

// Gives a widget a stable resource-id for automation.
Widget tid(String id, Widget child) => Semantics(identifier: id, container: true, child: child);

class Home extends StatefulWidget {
  const Home({super.key});
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  int tab = 0;
  final web = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..setNavigationDelegate(NavigationDelegate())
    ..loadRequest(Uri.parse('${site}index.html'));

  @override
  void initState() {
    super.initState();
    checkForUpdate();
  }

  // Quietly does nothing when offline or when no release has been published yet.
  Future<void> checkForUpdate() async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      final response = await (await client.getUrl(Uri.parse('${releases}version.json'))).close();
      if (response.statusCode != 200) return;
      final latest = jsonDecode(await response.transform(utf8.decoder).join())['build'];
      if (latest is! int || latest <= buildNumber || !mounted) return;
      final update = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Update available'),
          content: Text('Build $latest is ready. You have build $buildNumber. Download it, then open the file to install.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Later')),
            TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Update')),
          ],
        ),
      );
      if (update == true) {
        await const MethodChannel('kartly/native').invokeMethod('browse', '${releases}kartly.apk');
      }
    } catch (e) {
      debugPrint('Update check failed: $e');
    } finally {
      client.close();
    }
  }

  Future<void> syncDialog() async {
    final input = TextEditingController();
    final code = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sync with web'),
        content: tid('sync_input', TextField(controller: input, decoration: const InputDecoration(labelText: 'Sync code', hintText: '6 to 32 letters, digits or hyphens'))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(context, input.text.trim().toLowerCase()), child: const Text('Connect')),
        ],
      ),
    );
    if (code == null || !mounted) return;
    if (!RegExp(r'^[a-z0-9-]{6,32}$').hasMatch(code)) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Invalid sync code')));
      return;
    }
    // The changing query forces a full page load, so the site reads the new code.
    web.loadRequest(Uri.parse('${site}index.html?t=${DateTime.now().millisecondsSinceEpoch}#sync=$code'));
    setState(() => tab = 0);
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        if (tab == 0 && await web.canGoBack()) {
          web.goBack();
        } else {
          SystemNavigator.pop();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(tab == 0 ? 'Kartly Store' : 'Mobile Lab'),
          actions: [
            tid('sync_button', IconButton(tooltip: 'Sync with web', icon: const Icon(Icons.sync), onPressed: syncDialog)),
            if (tab == 0) IconButton(tooltip: 'Reload', icon: const Icon(Icons.refresh), onPressed: web.reload),
          ],
        ),
        body: IndexedStack(index: tab, children: [WebViewWidget(controller: web), const LabList()]),
        bottomNavigationBar: NavigationBar(
          selectedIndex: tab,
          onDestinationSelected: (i) => setState(() => tab = i),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.storefront), label: 'Store'),
            NavigationDestination(icon: Icon(Icons.science), label: 'Lab'),
          ],
        ),
      ),
    );
  }
}
