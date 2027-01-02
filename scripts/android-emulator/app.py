"""App install, launch and login with the screen-smoke test user (app-community#2347)."""
import os
import re

from device import (OUT, APK, USER, PASSWORD, SECRETS, state, dumper, log, redact, adb, shell, sleep, dump,
                    label, find, find_text, center, tap, type_text, wait_for, screenshot, write_text)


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


def dismiss_update_notice(nodes):
    """The notice of a newer published version may come at any time and pushes the whole page down."""
    later = find_text(nodes, r'depois|later', exact=True) if find_text(nodes, r'nova vers[aã]o|new version') else None
    if not later:
        return False
    tap(later)
    log('dismissed the notice of a newer version')
    sleep(2)
    return True


def settled_node(pattern, tries=6):
    """The node once it is in the same place in two reads in a row, with the update notice gone."""
    box = None
    node = None
    for _ in range(tries):
        nodes, _ = dump()
        if dismiss_update_notice(nodes):
            box = None
            continue
        node = find_text(nodes, pattern, exact=True)
        if node and node['box'] == box:
            return node
        box = node['box'] if node else None
        sleep(1)
    return node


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
    dismiss_update_notice(nodes)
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
        button = settled_node(r'entrar|login|sign in')
        if button:
            log(f'login attempt {attempt}: tapping the button at {center(button)}')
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
