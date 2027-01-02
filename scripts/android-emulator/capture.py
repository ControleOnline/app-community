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

Modules: device.py (adb, UI dumps, screen helpers, state), app.py (install and login), widget.py (widget
scenario); this entry point keeps the screen scenario, the summary and main().
"""
import os
import re
import shlex
import subprocess
import sys
import time

from device import OUT, SCENARIO, WIDGET_SIZES, state, log, redact, adb, shell, sleep, dump, screenshot, set_night, \
    wait_boot, write_text, label, find, find_text, tap, wait_for, home, screen_size
from app import install, launch_app, login, dismiss_update_notice
from widget import scenario_widget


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


def scenario_health():
    from health_proxy import start
    health = start(os.environ['PROXY_API'], 'https://api.controleonline.com', 'act.controleonline.com')
    state['notes'].append('Health endpoints simulated on the runner by the published contract')
    shell('cmd time_zone_detector set_auto_detection_enabled false', check=False)
    shell('cmd alarm set-timezone America/Sao_Paulo', check=False)
    shell('settings put system time_12_24 24', check=False)
    seed_health()
    # `install -g` may have granted them: the person's path starts without any.
    for name in re.findall(r'android\.permission\.health\.READ_\w+', shell(f'dumpsys package {state["package"]}', check=False)):
        shell(f'pm revoke {state["package"]} {name}', check=False)
    try:
        login()
    finally:
        state['notes'].append(f'Login answers of the test API (HTTP): {health.logins or "none"}')
        state['notes'].append('Test API down: login and account simulated too' if health.offline
                              else 'Login and the other data come from the test API')
    dismiss_update_notice(dump()[0])
    if not wait_for(lambda n: find_text(n, r'nenhuma pesagem ainda'), timeout=60)[0]:
        raise RuntimeError('the home without data did not show its empty state')
    screenshot('01-home-sem-dados', 'Home antes de conectar')
    scroll_end()
    screenshot('02-home-sem-dados-fim', 'Home antes de conectar, fim')
    launch_app()

    tap_text(r'conectar relógio')
    screenshot('03-relogio', 'Tela do relógio, sem permissão')
    tap_text(r'procurar relógio')
    found, _ = wait_for(lambda n: find_text(n, r'nenhum aparelho apareceu|toque no seu relógio|não conseguiu iniciar|bluetooth está desligado'), timeout=40)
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
    app_back()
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
