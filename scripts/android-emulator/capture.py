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
from app import install, launch_app, login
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


# --- main -----------------------------------------------------------------------------------------

def summary(status, error=''):
    lines = [
        '## Android emulator screens',
        '',
        f'- Status: **{status}**',
        f'- Scenario: `{SCENARIO}`',
        f'- Ref: `{os.environ.get("TARGET_REF", "")}` · SHA `{os.environ.get("SHA", "")}`',
        f'- App: {os.environ.get("APP_DOMAIN", "")} · package `{state["package"]}` · API {os.environ.get("APP_API", "")}',
        f'- Emulator: API 34 x86_64 (google_apis, pixel_6) · themes `night no` / `night yes`',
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
