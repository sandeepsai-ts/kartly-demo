import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'main.dart';

const _native = MethodChannel('kartly/native');

class LabList extends StatelessWidget {
  const LabList({super.key});

  @override
  Widget build(BuildContext context) {
    final labs = <(String, String, IconData, Widget?)>[
      ('Scrolling', 'Long list, carousel, pull to refresh, load more', Icons.swap_vert, const ScrollLab()),
      ('Gestures', 'Long press, double tap, swipe, drag, pinch', Icons.touch_app, const GestureLab()),
      ('Map', 'Pan, zoom, markers and tap coordinates', Icons.map, const MapLab()),
      ('Flutter widgets', 'Fields, switches, dialogs, bottom sheet', Icons.widgets, const WidgetLab()),
      ('Native Android', 'Android views with resource ids', Icons.android, null),
      ('WebView', 'Web Test Lab inside the app', Icons.public, const WebLab()),
    ];
    return ListView(
      children: [
        for (final (name, about, icon, page) in labs)
          ListTile(
            leading: Icon(icon),
            title: Text(name),
            subtitle: Text(about),
            onTap: () => page == null ? _native.invokeMethod('open') : Navigator.push(context, MaterialPageRoute(builder: (_) => page)),
          ),
      ],
    );
  }
}

Widget _page(String title, Widget body) => Scaffold(appBar: AppBar(title: Text(title)), body: body);

void _say(BuildContext context, String message) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(message)));

class ScrollLab extends StatefulWidget {
  const ScrollLab({super.key});
  @override
  State<ScrollLab> createState() => _ScrollLabState();
}

class _ScrollLabState extends State<ScrollLab> {
  int count = 30, refreshed = 0;

  @override
  Widget build(BuildContext context) => _page(
        'Scrolling',
        RefreshIndicator(
          onRefresh: () async => setState(() => refreshed++),
          child: ListView.builder(
            itemCount: count + 3,
            itemBuilder: (context, i) {
              if (i == 0) return ListTile(title: Text('Refreshed $refreshed times'), subtitle: const Text('Pull down to refresh'));
              if (i == 1) {
                return SizedBox(
                  height: 90,
                  child: ListView.builder(
                    scrollDirection: Axis.horizontal,
                    itemCount: 15,
                    itemBuilder: (context, c) => SizedBox(width: 120, child: Card(child: Center(child: Text('Card ${c + 1}')))),
                  ),
                );
              }
              if (i == count + 2) {
                return Padding(
                  padding: const EdgeInsets.all(16),
                  child: FilledButton(onPressed: () => setState(() => count += 30), child: const Text('Load more')),
                );
              }
              return ListTile(title: Text('Item ${i - 1}'), onTap: () => _say(context, 'Tapped item ${i - 1}'));
            },
          ),
        ),
      );
}

class GestureLab extends StatefulWidget {
  const GestureLab({super.key});
  @override
  State<GestureLab> createState() => _GestureLabState();
}

class _GestureLabState extends State<GestureLab> {
  String last = 'none';
  final swipe = ['Swipe me 1', 'Swipe me 2', 'Swipe me 3'];
  final order = ['Apple', 'Banana', 'Cherry'];

  @override
  Widget build(BuildContext context) => _page(
        'Gestures',
        ListView(
          padding: const EdgeInsets.all(16),
          children: [
            tid('gesture_result', Text('Last gesture: $last')),
            GestureDetector(
              onTap: () => setState(() => last = 'tap'),
              onDoubleTap: () => setState(() => last = 'double tap'),
              onLongPress: () => setState(() => last = 'long press'),
              child: const Card(child: SizedBox(height: 90, child: Center(child: Text('Touch target')))),
            ),
            for (final item in swipe)
              Dismissible(
                key: ValueKey(item),
                onDismissed: (_) => setState(() {
                  swipe.remove(item);
                  last = 'dismissed $item';
                }),
                background: Container(color: Colors.redAccent),
                child: ListTile(title: Text(item)),
              ),
            const Text('Long press and drag to reorder'),
            SizedBox(
              height: 180,
              child: ReorderableListView(
                onReorder: (from, to) => setState(() {
                  order.insert(to > from ? to - 1 : to, order.removeAt(from));
                  last = 'order ${order.join(", ")}';
                }),
                children: [for (final f in order) ListTile(key: ValueKey(f), title: Text(f))],
              ),
            ),
            const Text('Pinch to zoom'),
            SizedBox(height: 220, child: ClipRect(child: InteractiveViewer(maxScale: 5, child: const FlutterLogo(size: 200)))),
          ],
        ),
      );
}

class MapLab extends StatefulWidget {
  const MapLab({super.key});
  @override
  State<MapLab> createState() => _MapLabState();
}

class _MapLabState extends State<MapLab> {
  static const stores = {'Chennai store': LatLng(13.0827, 80.2707), 'Bengaluru store': LatLng(12.9716, 77.5946), 'Hyderabad store': LatLng(17.3850, 78.4867)};
  final map = MapController();
  String picked = 'Tap the map or a marker';

  @override
  Widget build(BuildContext context) => _page(
        'Map',
        Column(
          children: [
            Padding(padding: const EdgeInsets.all(8), child: tid('map_result', Text(picked))),
            Wrap(
              spacing: 8,
              children: [
                for (final s in stores.entries)
                  ActionChip(label: Text(s.key), onPressed: () {
                    map.move(s.value, 12);
                    setState(() => picked = 'Showing ${s.key}');
                  }),
              ],
            ),
            Expanded(
              child: FlutterMap(
                mapController: map,
                options: MapOptions(
                  initialCenter: const LatLng(14.5, 78.5),
                  initialZoom: 6,
                  onTap: (_, p) => setState(() => picked = 'Picked ${p.latitude.toStringAsFixed(3)}, ${p.longitude.toStringAsFixed(3)}'),
                ),
                children: [
                  TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.kartly.kartly_mobile'),
                  MarkerLayer(markers: [
                    for (final s in stores.entries)
                      Marker(
                        point: s.value,
                        width: 48,
                        height: 48,
                        child: IconButton(tooltip: s.key, icon: const Icon(Icons.location_pin, color: Colors.red, size: 36), onPressed: () => setState(() => picked = 'Marker: ${s.key}')),
                      ),
                  ]),
                  const SimpleAttributionWidget(source: Text('OpenStreetMap contributors')),
                ],
              ),
            ),
          ],
        ),
      );
}

class WidgetLab extends StatefulWidget {
  const WidgetLab({super.key});
  @override
  State<WidgetLab> createState() => _WidgetLabState();
}

class _WidgetLabState extends State<WidgetLab> {
  final name = TextEditingController();
  bool agree = false, alerts = false;
  double rating = 3;
  String city = 'Chennai', result = 'Nothing submitted';

  @override
  Widget build(BuildContext context) => _page(
        'Flutter widgets',
        ListView(
          padding: const EdgeInsets.all(16),
          children: [
            tid('flutter_name', TextField(controller: name, decoration: const InputDecoration(labelText: 'Full name'))),
            CheckboxListTile(title: const Text('I agree'), value: agree, onChanged: (v) => setState(() => agree = v!)),
            SwitchListTile(title: const Text('Order alerts'), value: alerts, onChanged: (v) => setState(() => alerts = v)),
            Slider(value: rating, min: 1, max: 5, divisions: 4, label: '${rating.round()}', onChanged: (v) => setState(() => rating = v)),
            DropdownButton<String>(
              value: city,
              items: [for (final c in ['Chennai', 'Bengaluru', 'Hyderabad']) DropdownMenuItem(value: c, child: Text(c))],
              onChanged: (v) => setState(() => city = v!),
            ),
            tid('flutter_submit', FilledButton(
              onPressed: () => setState(() => result = agree ? 'Saved ${name.text}, $city, rating ${rating.round()}' : 'Please accept the terms'),
              child: const Text('Submit'),
            )),
            tid('flutter_result', Text(result)),
            TextButton(
              onPressed: () => showDialog(context: context, builder: (c) => AlertDialog(title: const Text('Flutter dialog'), actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))])),
              child: const Text('Open dialog'),
            ),
            TextButton(
              onPressed: () => showModalBottomSheet(context: context, builder: (_) => const SizedBox(height: 200, child: Center(child: Text('Bottom sheet content')))),
              child: const Text('Open bottom sheet'),
            ),
          ],
        ),
      );
}

class WebLab extends StatefulWidget {
  const WebLab({super.key});
  @override
  State<WebLab> createState() => _WebLabState();
}

class _WebLabState extends State<WebLab> {
  final web = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..setNavigationDelegate(NavigationDelegate())
    ..loadRequest(Uri.parse('${site}lab.html'));

  @override
  Widget build(BuildContext context) => _page('WebView', WebViewWidget(controller: web));
}
