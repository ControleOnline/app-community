"""adb, UI dumps and screen helpers shared by the capture scenarios (app-community#2347).

Holds the run configuration and the mutable `state`; every other module imports from here.
Secrets rule: credentials only reach `adb shell input text` / uiautomator2 set_text; nothing here prints
them and every text file written to SCREENS_DIR goes through redact().
"""
import os
import re
import shlex
import subprocess
import time
import xml.etree.ElementTree as ET

OUT = os.environ.get('SCREENS_DIR') or os.path.abspath('android-screens')
APK = os.environ.get('APK_PATH', '')
SCENARIO = os.environ.get('SCENARIO', 'screen:home').strip()
USER = os.environ.get('SMOKE_ADMIN_USERNAME', '')
PASSWORD = os.environ.get('SMOKE_ADMIN_PASSWORD', '')
APP_NAME = os.environ.get('APP_DISPLAY_NAME', 'Gestor')
WIDGET_SIZES = [('2x1', 'Painel'), ('4x2', 'Painel (grande)')]
SECRETS = [value for value in (USER, PASSWORD) if value]

state = {'sensitive': False, 'package': '', 'shots': [], 'notes': [], 'missing_widgets': 0}


def log(message):
    print(f'[capture] {message}', flush=True)


def redact(text):
    for value in SECRETS:
        text = text.replace(value, '***')
    return text


def adb(*args, check=True, timeout=120, quiet=False):
    result = subprocess.run(['adb', *args], capture_output=True, text=True, timeout=timeout)
    if check and result.returncode != 0:
        # Never echo the arguments: `input text` carries the credentials.
        command = ' '.join(args[:2]) if not quiet else args[0]
        raise RuntimeError(redact(f'adb {command} failed: {result.stderr.strip()[:300]}'))
    return result.stdout


def shell(command, **kwargs):
    return adb('shell', command, **kwargs)


def sleep(seconds):
    time.sleep(seconds)


def wait_boot():
    adb('wait-for-device', timeout=300)
    for _ in range(120):
        if shell('getprop sys.boot_completed', check=False).strip() == '1':
            return
        sleep(2)
    raise RuntimeError('emulator did not finish booting')


def screen_size():
    match = re.search(r'(\d+)x(\d+)', shell('wm size'))
    return (int(match.group(1)), int(match.group(2))) if match else (1080, 2400)


def parse_bounds(text):
    numbers = [int(value) for value in re.findall(r'\d+', text or '')]
    return tuple(numbers) if len(numbers) == 4 else (0, 0, 0, 0)


dumper = {'u2': None, 'active': False, 'failed': False}


def u2_dump():
    """uiautomator2 reads the hierarchy without waiting for an idle UI thread.

    `uiautomator dump` gives up with "could not get idle state" while a React Native screen keeps
    animating (the runtime footer marquee does), so every dump of the app came back empty (run 52485550665).
    """
    if dumper['failed']:
        return ''
    try:
        if dumper['u2'] is None:
            import uiautomator2
            dumper['u2'] = uiautomator2.connect()
            log('switched UI dumps to uiautomator2')
        return dumper['u2'].dump_hierarchy(compressed=True)
    except Exception as error:  # noqa: BLE001 - fall back to `uiautomator dump`
        dumper['failed'] = True
        dumper['active'] = False
        log(f'uiautomator2 unavailable: {redact(str(error))[:200]}')
        return ''


def parse_dump(raw):
    nodes = []

    def walk(element, parent_package):
        for child in element.findall('node'):
            attributes = dict(child.attrib)
            attributes['box'] = parse_bounds(attributes.get('bounds'))
            attributes['parent_package'] = parent_package
            nodes.append(attributes)
            walk(child, attributes.get('package', ''))

    walk(ET.fromstring(raw), '')
    return nodes


def dump():
    """UI hierarchy as a flat list of nodes (each knows its parent's package)."""
    for attempt in range(5):
        raw = ''
        if not dumper['active']:
            shell('rm -f /sdcard/co-ui.xml', check=False)
            result = subprocess.run(['adb', 'shell', 'uiautomator dump --compressed /sdcard/co-ui.xml'],
                                    capture_output=True, text=True, timeout=60)
            raw = adb('exec-out', 'cat', '/sdcard/co-ui.xml', check=False)
            # The "could not get idle state" error goes to stderr (run 52493649172 never saw it in stdout),
            # so any dump without a hierarchy switches to uiautomator2.
            if '<hierarchy' not in raw and not dumper['failed']:
                output = (result.stdout + ' ' + result.stderr).strip()
                log(f'uiautomator dump returned no hierarchy ({output[:120] or "no output"}); trying uiautomator2')
                dumper['active'] = True
        if dumper['active']:
            raw = u2_dump()
        if '<hierarchy' in raw:
            raw = raw[raw.index('<'):]
            nodes = parse_dump(raw)
            if dismiss_system_dialog(nodes):
                continue
            return nodes, raw
        sleep(1 + attempt)
    return [], ''


# System apps whose ANR/crash dialogs only reflect a slow cold emulator boot.
SYSTEM_APPS = re.compile(r'pixel launcher|launcher|system ui|google|settings|phone services|android system', re.I)


def dismiss_system_dialog(nodes):
    """Close a system app's ANR/crash dialog that covers the screen.

    On a cold emulator boot "Pixel Launcher isn't responding" sat on top of the login form for the whole
    wait (run 52513987601), so every dump only saw the dialog. Dialogs about any other app (ours) are
    kept: they are evidence and must fail the run instead.
    """
    title = find(nodes, lambda node: node.get('resource-id') == 'android:id/alertTitle')
    wait = find(nodes, lambda node: node.get('resource-id') == 'android:id/aerr_wait')
    close = find(nodes, lambda node: node.get('resource-id') == 'android:id/aerr_close')
    if not title or not (wait or close) or not SYSTEM_APPS.search(label(title)):
        return False
    # "Wait" kept Pixel Launcher hung in run 52517052889: the ANR came back every ~9 s, covered the login
    # form while it was being filled and the password never reached the app. The first time we wait; when
    # the same dialog comes back, "Close app" restarts the system app (the launcher relaunches by itself).
    name = label(title)
    seen = state.setdefault('system_dialogs', {})
    seen[name] = seen.get(name, 0) + 1
    button = close if (close and seen[name] > 1) else (wait or close)
    log(f'dismissed system dialog ({"close" if button is close else "wait"}): {name}')
    tap(button)
    sleep(4 if button is close else 2)
    return True


def label(node):
    return (node.get('text') or node.get('content-desc') or '').strip()


def find(nodes, predicate):
    return next((node for node in nodes if predicate(node)), None)


def find_text(nodes, pattern, exact=False):
    regex = re.compile(pattern if not exact else f'^(?:{pattern})$', re.IGNORECASE)
    return find(nodes, lambda node: bool(regex.search(label(node))))


def center(node):
    left, top, right, bottom = node['box']
    return (left + right) // 2, (top + bottom) // 2


def tap(node_or_point):
    x, y = center(node_or_point) if isinstance(node_or_point, dict) else node_or_point
    shell(f'input tap {x} {y}')


def long_press(x, y, ms=1500):
    shell(f'input swipe {x} {y} {x} {y} {ms}')


def type_text(value):
    # `input text` takes %s for spaces; the whole value goes through the device shell quoted.
    shell('input text ' + shlex.quote(value.replace(' ', '%s')), quiet=True)


def wait_for(predicate, timeout=90, step=2):
    deadline = time.time() + timeout
    nodes = []
    while time.time() < deadline:
        nodes, _ = dump()
        found = predicate(nodes)
        if found:
            return found, nodes
        sleep(step)
    return None, nodes


def screenshot(name, note=''):
    if state['sensitive']:
        raise RuntimeError('screenshot refused while credentials may be on screen')
    path = os.path.join(OUT, f'{name}.png')
    with open(path, 'wb') as handle:
        handle.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout)
    state['shots'].append((f'{name}.png', note))
    log(f'captured {name}.png')
    return path


def debug_capture(step):
    """Screenshot + UI dump of an intermediate step into debug/ (never while credentials may show)."""
    if state['sensitive']:
        return
    folder = os.path.join(OUT, 'debug')
    os.makedirs(folder, exist_ok=True)
    try:
        with open(os.path.join(folder, f'{step}.png'), 'wb') as handle:
            handle.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout)
        _, raw = dump()
        if raw:
            write_text(os.path.join('debug', f'{step}.xml'), raw)
    except Exception as error:  # noqa: BLE001 - debug evidence is best effort
        log(f'debug capture {step} failed: {error}')


def set_night(enabled):
    shell(f'cmd uimode night {"yes" if enabled else "no"}', check=False)
    sleep(4)


def home():
    shell('input keyevent KEYCODE_HOME')
    sleep(2)


def resumed_package():
    text = shell('dumpsys activity activities', check=False, quiet=True)
    for key in ('topResumedActivity', 'mResumedActivity', 'ResumedActivity'):
        match = re.search(key + r'[^\n]*?\bu\d+ ([\w.]+)/', text)
        if match:
            return match.group(1)
    return ''


def back_to_launcher():
    """Leave the app with BACK instead of HOME after a widget drop.

    Pixel Launcher (Launcher3) receives the configure activity's result in its ProxyActivityStarter,
    which only resumes when the task above it goes away. BACK on the app's root moves the app task
    back and resumes the proxy, so RESULT_OK lands and the widget stays. HOME resumes the launcher's
    own task instead, the proxy is finished with RESULT_CANCELED and the bound widget is deleted
    ("appWidgetId (EXTRA_APPWIDGET_ID) was not returned"), as seen in run 52503730553.
    """
    own = state['package']
    for _ in range(4):
        if resumed_package() != own:
            break
        shell('input keyevent KEYCODE_BACK', check=False)
        sleep(2)
    top = resumed_package()
    log(f'after BACK the resumed package is {top or "unknown"}')
    sleep(2)


def write_text(name, content):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as handle:
        handle.write(redact(content))
