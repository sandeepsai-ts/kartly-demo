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

def pixels():
    raw = adb("exec-out", "screencap")
    return raw[16:]  # skip the width/height header

def changed(before, after):
    """Percentage of screen rows that differ, ignoring the status bar."""
    row = 1080 * 4
    rows = range(150, min(len(before), len(after)) // row)
    return 100 * sum(before[i * row:(i + 1) * row] != after[i * row:(i + 1) * row] for i in rows) // max(1, len(rows))

def diagnose(step, action):
    before = pixels(); action(); time.sleep(2)
    focus = re.findall(rb"mCurrentFocus=.*", adb("shell", "dumpsys", "window"))
    print(f"::notice title=Diagnose {step}::{changed(before, pixels())}% of rows changed; {focus[-1].decode() if focus else 'no focus'}")

def visible(what):
    return any(what in label(n) for n in nodes())

def lab(name):
    """Opens one lab from any top-level screen."""
    for _ in range(4):  # a tap can be lost while the app is still starting
        tap("Lab\n")  # the bottom tab; "Lab" alone also matches the website's "Test Lab" link
        if visible("Mobile Lab"):
            break
    tap(name)

def leave():
    diagnose("back", back)
    if visible("Mobile Lab"):
        return
    for _ in range(2):  # the emulator sometimes drops a key press
        back()
        if visible("Mobile Lab"):
            return
    find("Mobile Lab", 5)

def swipe_up():
    w, h = map(int, re.findall(rb"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1])
    adb("shell", "input", "swipe", str(w // 2), str(h * 7 // 10), str(w // 2), str(h * 3 // 10), "500")
    time.sleep(1.5)

def scroll_to(what, swipes=15):
    diagnose("swipe", swipe_up)
    for _ in range(swipes):
        if visible(what):
            return
        swipe_up()
    size = adb("shell", "wm", "size").decode().strip().replace("\n", "; ")
    print(f"::warning title=Scroll::{what} not reached. {size}")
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
log = adb("logcat", "-d", "-s", "flutter:*", "AndroidRuntime:E").decode(errors="replace").splitlines()
bad = [l.split(": ", 1)[-1] for l in log if re.search("Exception|Error|FATAL|overflow", l)]
print(f"::notice title=App log::{len(bad)} problem lines. " + " | ".join(bad[:12])[:1500])
sys.exit(1 if failed else 0)
