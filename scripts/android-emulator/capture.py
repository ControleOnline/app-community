#!/usr/bin/env python3
"""Android emulator captures for QA evidence (app-community#2347).

Runs inside reactivecircus/android-emulator-runner (adb already connected). Installs the APK, signs in
with the screen-smoke test user and captures the scenario in light (`cmd uimode night no`) and dark
(`night yes`) mode. Output: PNGs plus summary.md in SCREENS_DIR.

Scenarios:
  widget          Gestor home-screen widget (app-community#2253): 2x1 and 4x2 added through the launcher
                  widget picker, logged-out state, configuration page, configured widgets with data.
  screen:home     The app home screen after login.
  screen:<route>  Opens <route> through the app's deep-link scheme (fails clearly when the app has none).
  health          On Act (app-community#2442): writes readings to Health Connect with a test-only app, allows the
                  reading in On Act, syncs the watch and captures the home, devices, profile and scale screens.
  tabs:<A|B|C>    Taps each bottom tab by its label and captures the top and the end of every page.

Secrets rule: credentials only reach `adb shell input text`; nothing here prints them, no screenshot is
taken while they are on screen, and every text file written to SCREENS_DIR is redacted.
"""
import os
import re
import shlex
import subprocess
import sys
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


def fill_field(index, node, value):
    """Set an EditText through accessibility (uiautomator2 set_text), falling back to `input text`.

    Run 52500213272 focused the React Native fields but `input text` left both empty, so the login never
    left the form. ACTION_SET_TEXT goes through the EditText's TextWatcher, which feeds onChangeText.
    """
    for attempt in range(2):
        # dump() closes a system ANR dialog first; with one on top the EditText selector finds nothing.
        dump()
        try:
            import uiautomator2
            device = dumper['u2'] or uiautomator2.connect()
            dumper['u2'] = device
            device(className='android.widget.EditText', instance=index).set_text(value, timeout=10)
            return 'uiautomator2'
        except Exception as error:  # noqa: BLE001 - never surface the error text, it may carry the value
            log(f'set_text on field {index} failed (attempt {attempt + 1}): {type(error).__name__}')
    tap(node)
    sleep(1)
    type_text(value)
    return 'input text'


def field_filled(node):
    """True when the field shows something other than its hint (password fields show dots)."""
    text = (node.get('text') or '').strip()
    return bool(text) and text != (node.get('hint') or '').strip()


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


# --- app ------------------------------------------------------------------------------------------

def packages():
    return {line.split(':', 1)[1].strip() for line in shell('pm list packages -3').splitlines() if ':' in line}


def install():
    if not APK or not os.path.isfile(APK):
        raise RuntimeError(f'APK not found: {APK}')
    before = packages()
    adb('install', '-r', '-g', APK, timeout=600)
    added = sorted(packages() - before)
    if not added:
        raise RuntimeError('APK installed but no new package showed up')
    state['package'] = added[0]
    log(f'installed {state["package"]}')


def launch_app():
    shell(f'monkey -p {state["package"]} -c android.intent.category.LAUNCHER 1', check=False)


def password_field(nodes):
    return find(nodes, lambda node: node.get('password') == 'true')


def app_ready(nodes):
    """The app drew something of its own (not only the splash/launcher)."""
    own = [node for node in nodes if node.get('package') == state['package'] and label(node)]
    return own or None


def save_app_logs(name='login-logcat.txt'):
    """ReactNativeJS / network lines for a failed step (credentials redacted by write_text)."""
    try:
        lines = [line for line in shell('logcat -d -v time', check=False, timeout=60).splitlines()
                 if re.search(r'ReactNativeJS|okhttp|Network|AndroidRuntime|' + re.escape(state['package']), line)]
        text = '\n'.join(lines[-300:]) + '\n'
        # API tokens/JWTs may show up in JS logs: mask any long opaque value as well.
        text = re.sub(r'(?i)(bearer\s+|token["\':= ]+|api-token["\':= ]+)[\w.\-]{12,}', r'\1***', text)
        text = re.sub(r'eyJ[\w-]+\.[\w-]+\.[\w-]+', '***', text)
        os.makedirs(os.path.join(OUT, 'debug'), exist_ok=True)
        write_text(os.path.join('debug', name), text)
    except Exception as error:  # noqa: BLE001 - best effort evidence
        log(f'app logs failed: {error}')


def login():
    launch_app()
    ready, nodes = wait_for(lambda n: password_field(n) or app_ready(n), timeout=180)
    if not ready:
        raise RuntimeError('the app did not draw its first screen within 180 s')
    if not password_field(nodes):
        # The splash/loading view is the app's own too: give the form time to show (run 52497260110
        # assumed a session while the login form was still loading).
        found, later = wait_for(password_field, timeout=45, step=3)
        nodes = later if found else nodes
    if not password_field(nodes):
        # A landing page may come before the form: follow its "Entrar" button.
        enter = find_text(nodes, r'entrar|login|sign in', exact=True)
        if enter:
            tap(enter)
            _, nodes = wait_for(password_field, timeout=30)
    password = password_field(nodes)
    if not password:
        log('no login form on screen; assuming an active session')
        return
    screenshot('00-login', 'Login screen before typing (credentials never captured)')
    if not SECRETS or len(SECRETS) < 2:
        raise RuntimeError('SMOKE_ADMIN_USERNAME / SMOKE_ADMIN_PASSWORD are not set')
    fields = [node for node in nodes if 'EditText' in (node.get('class') or '')]
    username = next((node for node in fields if node.get('password') != 'true'), None)
    if not username:
        raise RuntimeError('login form has no username field')
    state['sensitive'] = True
    how = [fill_field(fields.index(username), username, USER), fill_field(fields.index(password), password, PASSWORD)]
    sleep(1)
    nodes, _ = dump()
    fields = [node for node in nodes if 'EditText' in (node.get('class') or '')]
    filled = [field_filled(node) for node in fields[:2]]
    log(f'login fields filled via {how}: {filled}')
    if fields and not all(filled):
        # Retry through the keyboard for whichever field is still empty.
        for node, done, value in zip(fields[:2], filled, (USER, PASSWORD) if fields[0].get('password') != 'true'
                                     else (PASSWORD, USER)):
            if not done:
                tap(node)
                sleep(1)
                type_text(value)
    # Hide the keyboard so the button is reachable; BACK without a keyboard would leave the login screen.
    if 'mInputShown=true' in shell('dumpsys input_method', check=False):
        shell('input keyevent KEYCODE_BACK', check=False)
    sleep(1)
    shell('logcat -c', check=False)
    gone = None
    for attempt in range(1, 4):
        # Run 52506998607 stayed on a filled form with no error shown: re-tap "Entrar" before giving up.
        nodes, _ = dump()
        if not password_field(nodes) and app_ready(nodes):
            gone = True
            break
        button = find_text(nodes, r'entrar|login|sign in', exact=True)
        if button:
            tap(button)
        else:
            shell('input keyevent KEYCODE_ENTER', check=False)
        gone, nodes = wait_for(lambda n: (not password_field(n) and app_ready(n)) or None, timeout=45, step=3)
        if gone:
            break
        messages = [label(node) for node in nodes if node.get('package') == state['package'] and label(node)
                    and not re.fullmatch(r'entrar|nova conta|esqueci minha senha|usuário|senha|[\W_]*', label(node), re.I)
                    and node.get('class', '').find('EditText') < 0]
        log(redact(f'login attempt {attempt}: still on the form; texts: {messages[:6]}'))
    if not gone:
        save_app_logs()
        raise RuntimeError('login did not leave the form after 3 taps on "Entrar" (wrong test user or API down?)')
    # The form is gone, so no credential is on screen anymore.
    state['sensitive'] = False
    sleep(6)
    log('signed in')


# --- widget scenario ------------------------------------------------------------------------------

def open_widget_picker():
    home()
    width, height = screen_size()
    for y in (int(height * 0.45), int(height * 0.35), int(height * 0.55)):
        long_press(width // 2, y)
        sleep(2)
        nodes, _ = dump()
        widgets = find_text(nodes, r'widgets?', exact=True)
        if widgets:
            tap(widgets)
            sleep(3)
            return
        home()
    raise RuntimeError('launcher menu without "Widgets"')


def locate_widget(widget_label):
    nodes, _ = dump()
    search = find(nodes, lambda node: 'EditText' in (node.get('class') or ''))
    if search:
        tap(search)
        sleep(1)
        type_text(APP_NAME)
        sleep(3)
        shell('input keyevent KEYCODE_BACK', check=False)  # keyboard
        sleep(1)
    width, height = screen_size()
    for _ in range(8):
        nodes, _ = dump()
        node = find_text(nodes, re.escape(widget_label), exact=True)
        if node:
            return node
        header = find(nodes, lambda n: re.search(re.escape(APP_NAME), label(n), re.IGNORECASE)
                      and 'EditText' not in (n.get('class') or ''))
        if header and header.get('expanded') != 'true':
            tap(header)
            sleep(2)
            continue
        shell(f'input swipe {width // 2} {int(height * 0.8)} {width // 2} {int(height * 0.4)} 400')
        sleep(2)
    raise RuntimeError(f'widget "{widget_label}" not found in the picker')


def preview_point(nodes, name_node):
    """Center of the widget preview image: the WidgetCell area above the widget name.

    Pixel Launcher (API 34) only starts a drag from the preview; the name label ignores long-press.
    """
    nx, ny = center(name_node)

    def inside(outer, point):
        return outer['box'][0] <= point[0] <= outer['box'][2] and outer['box'][1] <= point[1] <= outer['box'][3]

    cell = find(nodes, lambda n: 'WidgetCell' in (n.get('class') or '') and inside(n, (nx, ny)))
    if not cell:
        return nx, max(ny - 150, 0)
    # uiautomator2 dumps expose the preview itself (widget_preview_container / LauncherAppWidgetHostView,
    # whose content-desc also matches the widget label): drag from its center (run 52497260110).
    preview = find(nodes, lambda n: inside(cell, center(n)) and n is not cell and (
        (n.get('resource-id') or '').endswith('widget_preview_container')
        or 'AppWidgetHostView' in (n.get('class') or '')))
    if preview:
        return center(preview)
    name = find(nodes, lambda n: (n.get('resource-id') or '').endswith('widget_name') and inside(cell, center(n)))
    top = (name or name_node)['box'][1]
    return (cell['box'][0] + cell['box'][2]) // 2, (cell['box'][1] + top) // 2


def drag_to_home(nodes, node, drop_ratio):
    """The picker has no "Add" button: long-press the preview and drop it on the workspace.

    One `input draganddrop` gesture (long-press, then move) keeps a single down time; separate
    `input motionevent` calls each start a new gesture and the launcher never began a drag (run 52493649172).
    """
    x, y = preview_point(nodes, node)
    width, height = screen_size()
    target = (width // 2, int(height * drop_ratio))
    how = 'uiautomator2 hold-and-move'
    try:
        # Explicit 1.5 s hold on the preview (first segment does not move), then the move to the workspace;
        # `input draganddrop` only waits the bare long-press timeout, which is borderline on the emulator.
        import uiautomator2
        device = dumper['u2'] or uiautomator2.connect()
        dumper['u2'] = device
        device.swipe_points([(x, y), (x, y), (x, y + 40), target, target], 4.0)
    except Exception as error:  # noqa: BLE001 - fall back to the shell gesture
        how = f'input draganddrop (uiautomator2 failed: {str(error)[:80]})'
        shell(f'input draganddrop {x} {y} {target[0]} {target[1]} 2500', check=False, timeout=60)
    log(f'dragged preview from {x},{y} to {target[0]},{target[1]} via {how}')


def bound_widgets():
    """Widget ids bound to the app's providers, from `dumpsys appwidget` (independent of UI dumps)."""
    text = shell('dumpsys appwidget', check=False)
    section = text.split('Widgets:', 1)[-1].split('Hosts:', 1)[0] if 'Widgets:' in text else ''
    return len(re.findall(r'provider=ProviderId\{[^}]*' + re.escape(state['package']) + '/', section))


def save_widget_logs(size):
    """Launcher/AppWidget logcat lines and the appwidget dump: why a dropped widget did not stay."""
    try:
        lines = [line for line in shell('logcat -d -v time', check=False, timeout=60).splitlines()
                 if re.search(r'appwidget|widget|launcher|configure|' + re.escape(state['package']), line, re.I)]
        os.makedirs(os.path.join(OUT, 'debug'), exist_ok=True)
        write_text(os.path.join('debug', f'widget-{size}-logcat.txt'), '\n'.join(lines[-400:]) + '\n')
        write_text(os.path.join('debug', f'widget-{size}-dumpsys-appwidget.txt'),
                   shell('dumpsys appwidget', check=False))
    except Exception as error:  # noqa: BLE001 - best effort evidence
        log(f'widget logs {size} failed: {error}')


def add_widget(size, widget_label):
    home()
    shell('logcat -c', check=False)
    before = len(widget_hosts(dump()[0]))
    bound_before = bound_widgets()
    open_widget_picker()
    node = locate_widget(widget_label)
    debug_capture(f'widget-{size}-1-picker')
    picker_nodes, _ = dump()
    node = find_text(picker_nodes, re.escape(widget_label), exact=True) or node
    tap(preview_point(picker_nodes, node))
    sleep(2)
    nodes, _ = dump()
    debug_capture(f'widget-{size}-2-preview-tapped')
    add = find_text(nodes, r'add|adicionar|add to home screen|adicionar à tela inicial', exact=True)
    if add:
        tap(add)
    else:
        # Tapping a preview only shows a "touch & hold" hint on Pixel Launcher; drag it instead.
        nodes, _ = dump()
        node = find_text(nodes, re.escape(widget_label), exact=True) or node
        drag_to_home(nodes, node, 0.3 if size == '2x1' else 0.55)
    sleep(4)
    debug_capture(f'widget-{size}-3-after-add')
    # The configure activity brings the app forward ("toque para configurar"); go back to the launcher.
    nodes, _ = dump()
    allow = find_text(nodes, r'create|criar|allow|permitir', exact=True)
    if allow:  # bind permission dialog of some launchers
        tap(allow)
        sleep(3)
    back_to_launcher()
    after = len(widget_hosts(dump()[0]))
    bound_after = bound_widgets()
    debug_capture(f'widget-{size}-4-home')
    save_widget_logs(size)
    log(f'widget {size}: bound ids {bound_before} -> {bound_after}')
    placed = after > before or bound_after > bound_before
    how = '"Add" button' if add else 'drag and drop'
    state['notes'].append(f'widget {size} ("{widget_label}") ' + (f'placed on the home screen ({how})' if placed
                          else f'NOT on the home screen after {how} (see debug/widget-{size}-*)'))
    state['missing_widgets'] += 0 if placed else 1
    log(f'widget {size}: {"placed" if placed else "missing"} ({before} -> {after} hosts)')


def widget_hosts(nodes):
    """Widget roots on the launcher: the app's RemoteViews nodes report the app package, the launcher does not."""
    own = state['package']
    return [node for node in nodes if 'AppWidgetHostView' in (node.get('class') or '')
            or (own and node.get('package') == own and node.get('parent_package') not in ('', own))]


def crop_widgets(source, prefix):
    try:
        from PIL import Image
    except ImportError:
        return
    nodes, _ = dump()
    found = widget_hosts(nodes)

    def contains(outer, inner):
        return outer is not inner and outer['box'][0] <= inner['box'][0] and outer['box'][1] <= inner['box'][1] \
            and outer['box'][2] >= inner['box'][2] and outer['box'][3] >= inner['box'][3]

    # Inner RemoteViews nodes also match: keep only outermost roots, one crop per widget.
    roots = [host for host in found if not any(contains(other, host) for other in found)]
    hosts = sorted({tuple(host['box']): host for host in roots}.values(),
                   key=lambda node: (node['box'][2] - node['box'][0]) * (node['box'][3] - node['box'][1]))
    if not hosts:
        return
    image = Image.open(source)
    for index, host in enumerate(hosts[:2]):
        size = '2x1' if index == 0 and len(hosts) > 1 else '4x2' if len(hosts) > 1 else 'widget'
        name = f'{prefix}-{size}'
        image.crop(host['box']).save(os.path.join(OUT, f'{name}.png'))
        state['shots'].append((f'{name}.png', f'crop of {source.rsplit("/", 1)[-1]}'))


def capture_home(prefix, note):
    for dark in (False, True):
        set_night(dark)
        home()
        sleep(4)
        theme = 'escuro' if dark else 'claro'
        path = screenshot(f'{prefix}-{theme}', f'{note} · tema {theme}')
        crop_widgets(path, f'{prefix}-{theme}')
    set_night(False)


def on_config_page(nodes):
    """DashboardWidgetConfigPage header (#2253 texts). Checkable nodes alone also match the home period chips."""
    return bool(find_text(nodes, r'widget do painel|escolha o que este widget mostra|salvar widget'))


def is_card_checkbox(node):
    return 'CheckBox' in (node.get('class') or '')


def config_load_error(nodes):
    """DashboardWidgetConfigPage `load_error` state: the catalog request (/report/dashboard/cards?widget=1) failed."""
    return bool(find_text(nodes, r'carregar as informa[cç][oõ]es do painel|tentar de novo'))


def configure_open_page(index):
    """The app is on DashboardWidgetConfigPage: pick the first cards and save."""
    ready = lambda n: on_config_page(n) and (find(n, is_card_checkbox) or config_load_error(n))
    page, nodes = wait_for(ready, timeout=60)
    for _ in range(2):
        if not (page and config_load_error(nodes)):
            break
        retry = find_text(nodes, r'tentar de novo')
        if retry:
            tap(retry)
        sleep(10)
        page, nodes = wait_for(ready, timeout=30)
    if page and config_load_error(nodes):
        # The app itself works; the API did not serve the widget catalog. Keep the error state as evidence.
        save_app_logs('widget-config-logcat.txt')
        for dark in (False, True):
            set_night(dark)
            theme = 'escuro' if dark else 'claro'
            screenshot(f'03-widget-configuracao-erro-{theme}', f'Configuration page could not load the catalog · tema {theme}')
        set_night(False)
        raise RuntimeError('widget configuration page could not load the dashboard catalog '
                           f'(GET /report/dashboard/cards?widget=1 on {os.environ.get("APP_API", "the API")}); '
                           'is the #2253 backend deployed on that environment?')
    if not page:
        raise RuntimeError('widget configuration page did not show its options')
    for dark in (False, True):
        if index == 0:
            set_night(dark)
            theme = 'escuro' if dark else 'claro'
            screenshot(f'03-widget-configuracao-{theme}', f'Configuration page (launcher "configure") · tema {theme}')
    set_night(False)
    nodes, _ = dump()
    boxes = [node for node in nodes if is_card_checkbox(node)] or \
        [node for node in nodes if node.get('checkable') == 'true']
    for box in boxes[:4]:
        if box.get('checked') != 'true':
            tap(box)
            sleep(1)
    nodes, _ = dump()
    save = find_text(nodes, r'salvar widget|salvar|save')
    if not save:
        width, height = screen_size()
        shell(f'input swipe {width // 2} {int(height * 0.8)} {width // 2} {int(height * 0.2)} 400')
        sleep(2)
        nodes, _ = dump()
        save = find_text(nodes, r'salvar widget|salvar|save')
    if not save:
        raise RuntimeError('save button not found on the configuration page')
    tap(save)
    sleep(5)


def scenario_widget():
    for size, widget_label in WIDGET_SIZES:
        add_widget(size, widget_label)
    sleep(3)
    capture_home('01-widget-sem-sessao', 'Widgets 2x1 and 4x2 before login (sem dados: "Entre no app")')
    login()
    configured = 0
    for index in range(len(WIDGET_SIZES)):
        nodes, _ = dump()
        on_config = on_config_page(nodes)
        if not on_config:
            # Pending launches keep only the latest widget: open the others from their "Toque para configurar".
            home()
            sleep(2)
            if index == 0:
                capture_home('02-widget-sem-configuracao', 'Widgets after login, not configured yet')
            nodes, _ = dump()
            pending = find_text(nodes, r'toque para configurar|escolha o que este widget mostra|tap to configure')
            if not pending:
                break
            tap(pending)
            sleep(6)
        configure_open_page(configured)
        configured += 1
    if not configured:
        raise RuntimeError('no widget reached the configuration page')
    home()
    sleep(15)  # first fetch of the batch summary
    capture_home('04-widget-com-dados', f'Configured widgets ({configured}) with data')
    if state['missing_widgets']:
        raise RuntimeError(f'{state["missing_widgets"]} widget(s) did not reach the home screen')


def deep_link_schemes():
    dumpsys = shell(f'dumpsys package {state["package"]}', check=False)
    return sorted(set(re.findall(r'Scheme: "([a-z][a-z0-9+.-]*)"', dumpsys)) - {'http', 'https'})


def scenario_screen(route):
    login()
    if route not in ('', 'home', '/'):
        schemes = deep_link_schemes()
        if not schemes:
            raise RuntimeError(f'the app declares no deep-link scheme, so screen:{route} cannot be opened; use screen:home')
        url = f'{schemes[0]}://{route.lstrip("/")}'
        shell(f'am start -W -a android.intent.action.VIEW -d {shlex.quote(url)} {state["package"]}', check=False)
        sleep(8)
    name = re.sub(r'[^a-z0-9]+', '-', (route or 'home').lower()).strip('-') or 'home'
    for dark in (False, True):
        set_night(dark)
        launch_app() if route in ('', 'home', '/') else None
        sleep(4)
        theme = 'escuro' if dark else 'claro'
        screenshot(f'01-{name}-{theme}', f'screen:{route or "home"} · tema {theme}')
    set_night(False)


def scenario_tabs(labels):
    login()
    nodes, _ = dump()
    later = find_text(nodes, r'depois|later', exact=True)  # update notice of builds older than production
    if later:
        tap(later)
        sleep(2)
    width, height = screen_size()
    seen = {}
    for index, name in enumerate(labels):
        nodes, _ = dump()
        tab = max((node for node in nodes if label(node).lower() == name.lower()),
                  key=lambda node: node['box'][3], default=None)
        if not tab or tab['box'][1] < height * 0.75:
            raise RuntimeError(f'bottom tab "{name}" not found')
        tap(tab)
        sleep(6)
        nodes, _ = dump()
        content = frozenset(label(node) for node in nodes if label(node))
        same = next((other for other, texts in seen.items() if texts == content), None)
        if same:
            raise RuntimeError(f'tab "{name}" shows the same page as "{same}"')
        seen[name] = content
        slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
        screenshot(f'{index + 1:02d}-{slug}-topo', f'aba {name}')
        for _ in range(3):
            shell(f'input swipe {width // 2} {int(height * 0.7)} {width // 2} {int(height * 0.25)} 300')
            sleep(1)
        screenshot(f'{index + 1:02d}-{slug}-fim', f'aba {name}, fim da página')


def tap_text(pattern, exact=True, timeout=40):
    found, _ = wait_for(lambda nodes: find_text(nodes, pattern, exact=exact), timeout=timeout)
    if not found:
        raise RuntimeError(f'"{pattern}" not found on screen')
    tap(found)
    sleep(3)


def accept_health_permissions(shot=''):
    """Health Connect's own screen (English system image): "Allow all", then "Allow"."""
    shown, _ = wait_for(lambda nodes: find_text(nodes, r'allow all|get started', exact=True), timeout=40)
    if shown and 'started' in label(shown).lower():  # Health Connect's welcome, only on its first use
        tap(shown)
        sleep(3)
    everything, _ = wait_for(lambda nodes: find_text(nodes, r'allow all', exact=True), timeout=40)
    if not everything:
        raise RuntimeError('the Health Connect permission screen did not open')
    tap(everything)
    sleep(2)
    if shot:
        screenshot(shot, 'Tela de permissão do Health Connect')
    tap_text(r'allow')


def seed_health():
    apk = os.path.join(os.environ.get('RUNNER_TEMP', OUT), 'health-seed.apk')
    subprocess.run([os.path.join(os.path.dirname(os.path.abspath(__file__)), 'health-seed', 'make-apk.sh'), apk], check=True)
    adb('install', '-r', apk)
    for attempt in range(3):
        shell('am start -S -W -n com.controleonline.healthseed/.SeedActivity', check=False)
        try:
            accept_health_permissions()
            break
        except RuntimeError:  # Health Connect still booting refuses at once, without its screen
            if attempt == 2:
                raise
            sleep(20)
    found, nodes = wait_for(lambda n: find_text(n, r'^(inserted|error) '), timeout=60)
    if not found or not label(found).startswith('inserted'):
        raise RuntimeError(f'Health Connect did not take the readings: {label(found) if found else "no answer"}')
    state['notes'].append(f'Health Connect: {label(found)} records written by the test app')


def app_back():
    shell('input keyevent KEYCODE_BACK')
    sleep(5)


def scroll_end():
    width, height = screen_size()
    for _ in range(3):
        shell(f'input swipe {width // 2} {int(height * 0.7)} {width // 2} {int(height * 0.25)} 300')
        sleep(1)


def prove_hourly_sync(health):
    """Turns the hourly sync on, closes the app, moves the clock past one hour and lets Android run the job."""
    nodes, _ = dump()
    switch = find(nodes, lambda node: 'Switch' in (node.get('class') or ''))
    if not switch:
        state['notes'].append('Hourly sync not offered: this Android has no background reading in Health Connect')
        return
    tap(switch)
    sleep(4)
    screenshot('05b-permissao-segundo-plano', 'Permissão de leitura em segundo plano')
    tap_text(r'allow')
    enabled, _ = wait_for(lambda n: find(n, lambda node: 'Switch' in (node.get('class') or '') and node.get('checked') == 'true'), timeout=30)
    screenshot('05c-de-hora-em-hora', 'Sincronização de hora em hora ligada')
    if not enabled:
        raise RuntimeError('the hourly sync switch did not stay on')
    package = state['package']
    home()
    sleep(3)
    shell(f'am kill {package}', check=False)
    sleep(3)
    running = shell(f'pidof {package}', check=False).strip()
    before = len(health.requests)
    adb('root', check=False)
    adb('wait-for-device')
    shell(f'date @{int(time.time()) + 4200}', check=False)
    sleep(3)
    jobs = set(re.findall(r'JOB #u\d+a\d+/(\d+):[^\n]*' + re.escape(package) + r'/androidx\.work', shell('dumpsys jobscheduler', check=False)))
    for job in jobs:
        shell(f'cmd jobscheduler run -f {package} {job}', check=False)
    deadline = time.time() + 150
    while time.time() < deadline and len(health.requests) == before:
        sleep(3)
    shell(f'date @{int(time.time())}', check=False)
    if len(health.requests) == before:
        write_text('hourly-logcat.txt', '\n'.join(line for line in shell('logcat -d -v time', check=False).splitlines()
                                                 if re.search(r'WM-|ActHealth|ReactNative|HealthConnect', line))[-60000:])
        raise RuntimeError(f'no background sync arrived (jobs {sorted(jobs)}, app running before: {bool(running)})')
    state['notes'].append(f'Hourly sync ran with the app closed (process alive before the job: {"yes" if running else "no"}) '
                          f'and sent {health.requests[-1]["count"]} readings')
    launch_app()
    sleep(6)


def prove_charts_and_import(health):
    """From the weight chart (app-community#2497): other measures, then the .xls of OKOK in, twice, and out again."""
    for name, slug in (('Passos', 'passos'), ('Água', 'agua-sem-dados')):
        tap_text(name)
        sleep(4)
        screenshot(f'07b-grafico-{slug}', f'Gráfico: {name}')
    fixture = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'okok-exemplo.xls')
    adb('push', fixture, '/sdcard/Download/okok-exemplo.xls')
    before = len(health.metrics)

    def choose_file(shot=False):
        tap_text(r'escolher arquivo')
        sleep(4)
        nodes, _ = dump()
        if not find_text(nodes, r'okok-exemplo'):  # the system picker may open on another folder
            tap(find(nodes, lambda node: 'show roots' in label(node).lower()) or find_text(nodes, r'downloads'))
            sleep(2)
            tap_text(r'downloads')
        tap_text(r'okok-exemplo', exact=False)
        if not wait_for(lambda n: find_text(n, r'confira os anos'), timeout=60)[0]:
            raise RuntimeError('the years were not shown')
        if shot:
            screenshot('07d-importar-anos', 'Anos do arquivo, para conferir')
        scroll_end()
        tap_text(r'os anos estão certos', timeout=60)

    scroll_end()
    tap_text(r'trazer pesagens antigas')
    screenshot('07d-importar', 'Importar pesagens antigas')
    choose_file(shot=True)
    wait_for(lambda n: find_text(n, r'o que vai entrar'), timeout=60)
    screenshot('07e-importar-previa', 'Prévia da importação')
    scroll_end()
    screenshot('07e-importar-previa-fim', 'Prévia da importação, fim')
    if len(health.metrics) != before:
        raise RuntimeError('the import saved something before the confirmation')
    tap_text(r'importar 35 pesagens')
    if not wait_for(lambda n: find_text(n, r'pronto: 35 pesagens'), timeout=90)[0]:
        raise RuntimeError('the import did not finish')
    imported = len(health.metrics)
    tap_text(r'ver o gráfico')
    sleep(5)
    screenshot('07f-grafico-importado', 'Peso com o histórico do OKOK, todo o período')
    tap_text('Gordura')
    sleep(5)
    screenshot('07f-grafico-gordura', 'Gordura: origem OKOK e outra origem')
    scroll_end()
    tap_text(r'trazer pesagens antigas')
    choose_file()
    if not wait_for(lambda n: find_text(n, r'nada novo para importar'), timeout=60)[0]:
        raise RuntimeError('the same file was offered again')
    screenshot('07g-importar-de-novo', 'O mesmo arquivo de novo: nada entra')
    scroll_end()
    tap_text(r'cancelar')
    scroll_end()
    tap_text(r'desfazer')
    wait_for(lambda n: find_text(n, r'apagar 35 pesagens'), timeout=30)
    scroll_end()
    screenshot('07h-desfazer', 'Pergunta antes de desfazer')
    tap_text(r'apagar')
    if not wait_for(lambda n: find_text(n, r'desfeito.*35 pesagens'), timeout=90)[0] or len(health.metrics) != before:
        raise RuntimeError(f'the undo left {len(health.metrics) - before} readings of the import')
    screenshot('07i-desfeito', 'Importação desfeita')
    state['notes'].append(f'OKOK file: {imported - before} readings in, none repeated on the second time, all out with the undo')

    width, height = screen_size()
    shell(f'input swipe {width // 2} {int(height * 0.3)} {width // 2} {int(height * 0.9)} 200')
    sleep(2)
    tap_text(r'buscar pesagens antigas')
    answers = r'o que vai entrar|nada novo para importar|ainda não entrega|não foi possível|só entrega'
    found, _ = wait_for(lambda n: find_text(n, answers) or find_text(n, r'allow', exact=True), timeout=60)
    if found and label(found).lower() == 'allow':
        screenshot('07j-permissao-historico', 'Permissão de dados antigos')
        tap(found)
        found, _ = wait_for(lambda n: find_text(n, answers), timeout=60)
    screenshot('07j-historico-health-connect', f'Pesagens antigas do Health Connect: {label(found) if found else "sem resposta"}')
    if not found or 'não foi possível' in label(found).lower():
        raise RuntimeError(f'the old weighings of Health Connect ended with: {label(found) if found else "nothing"}')
    state['notes'].append(f'Old weighings of Health Connect: {label(found)}')
    app_back()
    app_back()


def prove_agenda(health):
    """From the home (app-community#2498): an evaluation and its PDF, then the follow-up spreadsheet in and out."""
    tap_text(r'avaliações físicas')
    sleep(5)
    screenshot('07k-avaliacoes', 'Avaliações físicas')
    tap_text(r'72,4 kg', exact=False)
    sleep(5)
    screenshot('07k-avaliacao', 'Uma avaliação')
    scroll_end()
    tap_text(r'gerar e compartilhar pdf')
    sleep(8)
    screenshot('07k-avaliacao-pdf', 'Compartilhar o PDF feito no celular')
    app_back()
    nodes, _ = dump()
    if find_text(nodes, r'não foi possível gerar'):
        raise RuntimeError('the PDF was not made')
    app_back()
    app_back()

    fixture = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'acompanhamento-exemplo.xlsx')
    adb('push', fixture, '/sdcard/Download/acompanhamento-exemplo.xlsx')
    tap_text(r'agenda de saúde')
    sleep(4)
    scroll_end()
    tap_text(r'importar planilha de acompanhamento')
    tap_text(r'escolher arquivo')
    sleep(4)
    nodes, _ = dump()
    if not find_text(nodes, r'acompanhamento-exemplo'):
        tap(find(nodes, lambda node: 'show roots' in label(node).lower()) or find_text(nodes, r'downloads'))
        sleep(2)
        tap_text(r'downloads')
    tap_text(r'acompanhamento-exemplo', exact=False)
    if not wait_for(lambda n: find_text(n, r'registros novos: 3'), timeout=60)[0]:
        raise RuntimeError('the sheets were not read')
    screenshot('07l-planilha-previa', 'Prévia por aba')
    if health.log or health.plans:
        raise RuntimeError('the spreadsheet was saved before the confirmation')
    scroll_end()
    field, _ = wait_for(lambda n: find(n, lambda node: 'EditText' in (node.get('class') or '')), timeout=20)
    fill_field(0, field, '01/12/2026')
    sleep(2)
    scroll_end()
    tap_text(r'importar o que escolhi')
    if not wait_for(lambda n: find_text(n, r'pronto\. entraram: 5'), timeout=60)[0]:
        raise RuntimeError('the spreadsheet import did not finish')
    tap_text(r'abrir a agenda')
    sleep(4)
    for _ in range(24):
        nodes, _ = dump()
        if find_text(nodes, r'dezembro de 2026'):
            break
        tap(find_text(nodes, r'mês anterior'))
        sleep(3)
    screenshot('07m-agenda', 'Agenda, dezembro')
    scroll_end()
    screenshot('07m-agenda-fim', 'Agenda, registros por assunto e planos')
    tap_text(r'protocolo')
    sleep(3)
    screenshot('07m-protocolo', 'Protocolo, só registro')
    app_back()
    scroll_end()
    tap_text(r'importar planilha de acompanhamento')
    tap_text(r'desfazer')
    tap_text(r'apagar')
    if not wait_for(lambda n: find_text(n, r'desfeito'), timeout=30)[0] or health.log or health.plans:
        raise RuntimeError('the undo of the spreadsheet left records')
    screenshot('07n-planilha-desfeita', 'Importação da planilha desfeita')
    state['notes'].append('Follow-up spreadsheet: 3 records and 2 plans in, all out with the undo')
    app_back()
    app_back()


def scenario_health():
    from health_proxy import start
    health = start(os.environ['PROXY_API'], 'https://api.controleonline.com', 'act.controleonline.com')
    state['notes'].append('Health endpoints simulated on the runner by the published contract')
    state['notes'].append('Test API down: login and account simulated too' if health.offline
                          else 'Login and the other data come from the test API')
    shell('cmd time_zone_detector set_auto_detection_enabled false', check=False)
    shell('cmd alarm set-timezone America/Sao_Paulo', check=False)
    shell('settings put system time_12_24 24', check=False)
    seed_health()
    # `install -g` may have granted them: the person's path starts without any.
    for name in re.findall(r'android\.permission\.health\.READ_\w+', shell(f'dumpsys package {state["package"]}', check=False)):
        shell(f'pm revoke {state["package"]} {name}', check=False)
    login()
    nodes, _ = dump()
    later = find_text(nodes, r'depois|later', exact=True)
    if later:
        tap(later)
    if not wait_for(lambda n: find_text(n, r'nenhuma pesagem ainda'), timeout=60)[0]:
        raise RuntimeError('the home without data did not show its empty state')
    screenshot('01-home-sem-dados', 'Home antes de conectar')
    scroll_end()
    screenshot('02-home-sem-dados-fim', 'Home antes de conectar, fim')
    launch_app()

    tap_text(r'conectar relógio')
    screenshot('03-relogio', 'Tela do relógio, sem permissão')
    tap_text(r'procurar relógio')
    found, _ = wait_for(lambda n: find_text(n, r'nenhum relógio reconhecido|toque no seu relógio|não conseguiu iniciar|bluetooth está desligado'), timeout=40)
    screenshot('03b-relogio-busca', f'Busca do relógio: {label(found) if found else "sem resposta"}')
    if not found:
        raise RuntimeError('the watch search did not end')
    scroll_end()
    tap_text(r'permitir leitura')
    accept_health_permissions('04-permissao')
    done, _ = wait_for(lambda n: find_text(n, r'dados do fit e do celular atualizados|não foi possível|ainda não tem dados|guardados no celular'), timeout=90)
    screenshot('05-fit-atualizado', f'Resultado: {label(done) if done else "sem resposta"}')
    if not done or 'atualizados' not in label(done).lower():
        raise RuntimeError(f'watch sync ended with: {label(done) if done else "nothing"}')
    tap_text(r'atualizar dados do fit e do celular')
    wait_for(lambda n: find_text(n, r'dados do fit e do celular atualizados'), timeout=60)
    scroll_end()
    prove_hourly_sync(health)
    nodes, _ = dump()
    if find_text(nodes, r'abrir o health connect'):
        app_back()
    missing = [text for text in (r'72,4', r'8\.123', r'1\.950', r'6h 40min', r'61 bpm', r'21,5%')
               if not wait_for(lambda n, wanted=text: find_text(n, wanted) or (scroll_end() if wanted == r'61 bpm' else None), timeout=25)[0]]
    launch_app()
    write_text('sync-requests.txt', '\n'.join(map(str, health.requests)) + '\n')
    width, height = screen_size()
    shell(f'input swipe {width // 2} {int(height * 0.3)} {width // 2} {int(height * 0.8)} 200')
    sleep(6)
    screenshot('06-home-com-dados', 'Home com os dados do relógio')
    scroll_end()
    screenshot('07-home-com-dados-fim', 'Home com os dados do relógio, fim')
    if missing:
        raise RuntimeError(f'values written to Health Connect missing on the home: {missing}')
    state['notes'].append('Every value written to Health Connect was found on the home')

    launch_app()
    tap_text(r'ver histórico', exact=False)
    wait_for(lambda n: find_text(n, r'30 dias'), timeout=30)
    sleep(4)
    screenshot('07b-historico-peso', 'Histórico do peso, 30 dias')
    prove_charts_and_import(health)
    prove_agenda(health)
    tap_text(r'conectar relógio')
    wait_for(lambda n: find_text(n, r'quem gravou estes dados'), timeout=60)
    scroll_end()
    screenshot('07c-relogios', 'Quem gravou no Health Connect')
    app_back()

    for index, (tab, slug) in enumerate((('Pesquisar serviços', 'servicos'), ('Minhas informações', 'informacoes'), ('Perfil', 'perfil'))):
        tap_text(re.escape(tab))
        sleep(6)
        screenshot(f'{index + 8:02d}-{slug}', f'aba {tab}')
    tap_text(r'meus dispositivos')
    wait_for(lambda n: find_text(n, r'health connect', exact=True), timeout=30)
    screenshot('11-dispositivos', 'Dispositivos conectados')
    tap_text(r'conectar balança')
    screenshot('12-balanca', 'Tela da balança')
    tap_text(r'procurar balança')
    sleep(25)
    screenshot('13-balanca-buscando', 'Busca da balança (o emulador não tem Bluetooth real)')


# --- main -----------------------------------------------------------------------------------------

def summary(status, error=''):
    lines = [
        '## Android emulator screens',
        '',
        f'- Status: **{status}**',
        f'- Scenario: `{SCENARIO}`',
        f'- Ref: `{os.environ.get("TARGET_REF", "")}` · SHA `{os.environ.get("SHA", "")}`',
        f'- App: {os.environ.get("APP_DOMAIN", "")} · package `{state["package"]}` · API {os.environ.get("APP_API", "")}',
        f'- Emulator: API {os.environ.get("API_LEVEL", "34")} x86_64 (google_apis, pixel_6) · themes `night no` / `night yes`',
    ]
    if SCENARIO == 'widget':
        lines.append('- Widget sizes: ' + ', '.join(f'{size} ("{name}")' for size, name in WIDGET_SIZES))
    if error:
        lines += ['', f'Error: `{error}`']
    if state['notes']:
        lines += ['', *[f'- {note}' for note in state['notes']]]
    lines += ['', '| File | What |', '| --- | --- |', *[f'| `{name}` | {note} |' for name, note in state['shots']]]
    write_text('summary.md', '\n'.join(lines) + '\n')


def main():
    os.makedirs(OUT, exist_ok=True)
    try:
        wait_boot()
        shell('settings put global window_animation_scale 0', check=False)
        shell('settings put system screen_off_timeout 1800000', check=False)
        shell('svc power stayon true', check=False)
        shell('input keyevent KEYCODE_WAKEUP', check=False)
        shell('wm dismiss-keyguard', check=False)
        install()
        if SCENARIO == 'widget':
            scenario_widget()
        elif SCENARIO == 'health':
            scenario_health()
        elif SCENARIO.startswith('tabs:'):
            scenario_tabs([name.strip() for name in SCENARIO.split(':', 1)[1].split('|') if name.strip()])
        elif SCENARIO.startswith('screen:'):
            scenario_screen(SCENARIO.split(':', 1)[1].strip())
        else:
            raise RuntimeError(f'unknown scenario {SCENARIO}')
    except Exception as error:  # noqa: BLE001 - report every failure with evidence
        message = redact(str(error))
        log(f'FAILED: {message}')
        _, raw = dump()
        if raw:
            write_text('failure-ui.xml', raw)
        if not state['sensitive']:
            try:
                screenshot('failure', 'Screen at the failure')
            except Exception:  # noqa: BLE001
                pass
        crash = shell('logcat -d -s AndroidRuntime:E', check=False)
        if crash.strip():
            print(redact(crash[-4000:]), flush=True)
        summary('failed', message)
        sys.exit(1)
    summary('passed')
    log(f'done: {len(state["shots"])} captures in {OUT}')


if __name__ == '__main__':
    main()
