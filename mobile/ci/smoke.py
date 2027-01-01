"""Drives the installed app through adb and the accessibility tree, the same view Appium uses."""
import re, subprocess, sys, time, xml.etree.ElementTree as ET

def adb(*a):
    return subprocess.run(["adb", *a], capture_output=True, timeout=90).stdout

def nodes():
    adb("shell", "rm", "-f", "/sdcard/ui.xml")
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    xml = adb("exec-out", "cat", "/sdcard/ui.xml")
    try:
        return list(ET.fromstring(xml).iter("node"))
    except ET.ParseError:
        return []

def label(n):
    return " ".join(n.get(k, "") for k in ("text", "content-desc", "resource-id", "hint"))

def find(what, timeout=40):
    end = time.time() + timeout
    seen = []
    while time.time() < end:
        seen = nodes()
        for n in seen:
            if what in label(n):
                return n
        for n in seen:  # dismiss emulator "isn't responding" popups
            if n.get("text") == "Wait":
                tap_node(n)
        time.sleep(2)
    visible = [label(n).strip() for n in seen if label(n).strip()][:25]
    raise AssertionError(f"'{what}' not found. On screen: {visible}")

def tap_node(n):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))

def tap(what):
    tap_node(find(what))
    time.sleep(1.5)

def back():
    adb("shell", "input", "keyevent", "4")
    time.sleep(1.5)

def lab(name):
    """Opens one lab from any top-level screen."""
    tap("Lab\n")  # the bottom tab; "Lab" alone also matches the website's "Test Lab" link
    tap(name)

def leave():
    back()
    find("Mobile Lab", 15)

def scroll_to(what, swipes=15):
    for _ in range(swipes):
        if any(what in label(n) for n in nodes()):
            return
        adb("shell", "input", "swipe", "500", "1700", "500", "700", "400")
        time.sleep(1)
    find(what, 5)

def shot(name):
    with open(f"shots/{name}.png", "wb") as f:
        f.write(adb("exec-out", "screencap", "-p"))

def store():
    find("Kartly Store"); find("Headphones", 90)

def scrolling():
    lab("Scrolling"); find("Item 1"); scroll_to("Load more"); tap("Load more"); scroll_to("Item 40"); leave()

def gestures():
    lab("Gestures"); tap("Touch target"); find("Last gesture: tap"); leave()

def mapview():
    lab("Map\n"); find("Tap the map or a marker"); tap("Chennai store"); find("Showing Chennai store"); time.sleep(5); shot("map"); leave()

def widgets():
    lab("Flutter widgets"); tap("I agree"); tap("flutter_submit"); find("Saved"); leave()

def native():
    lab("Native Android"); tap("native_terms"); tap("native_submit"); find("Saved")
    tap("native_dialog"); tap("android:id/button2"); find("Cancelled"); leave()

def webview():
    lab("WebView\n"); find("Test Lab", 90); leave()

failed = 0
for check in (store, scrolling, gestures, mapview, widgets, native, webview):
    try:
        check()
        shot(check.__name__)
        print(f"::notice title=Passed::{check.__name__}")
    except Exception as e:
        failed += 1
        shot(check.__name__ + "-failed")
        print(f"::error title=Failed {check.__name__}::{str(e)[:900]}".replace("\n", " "))
        adb("shell", "am", "start", "-S", "-n", "com.kartly.kartly_mobile/.MainActivity")
        time.sleep(8)
sys.exit(1 if failed else 0)
