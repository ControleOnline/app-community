"""Widget scenario: Gestor home-screen widget of app-community#2253 (2x1 and 4x2 through the launcher picker)."""
import os
import re

from device import (OUT, APP_NAME, WIDGET_SIZES, state, dumper, log, shell, sleep, screen_size, dump, find,
                    find_text, label, center, tap, long_press, type_text, wait_for, screenshot, debug_capture,
                    set_night, home, back_to_launcher, write_text)
from app import login, save_app_logs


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


def contains(outer, inner):
    return outer['box'][0] <= inner['box'][0] and outer['box'][1] <= inner['box'][1] and \
        outer['box'][2] >= inner['box'][2] and outer['box'][3] >= inner['box'][3]


def card_options(nodes):
    """Card rows of the "Informações" section (between its header and "Período").

    Each option is a clickable card with a round marker, not a CheckBox (QA on #2347, 2027-01-01): tap the
    outermost clickable row; without clickable rows, fall back to one title text per row.
    """
    header = find_text(nodes, r'informa[cç][oõ]es', exact=True)
    if not header:
        return []
    period = find_text(nodes, r'per[ií]odo', exact=True)
    top, bottom = header['box'][3], period['box'][1] if period else screen_size()[1]
    inside = [node for node in nodes
              if node['box'][3] > node['box'][1] and node['box'][1] >= top and node['box'][3] <= bottom]
    rows = [node for node in inside if node.get('clickable') == 'true']
    rows = [row for row in rows if not any(other is not row and contains(other, row) for other in rows)]
    if rows:
        return rows
    titles = []
    for node in inside:
        text = label(node)
        if text and not re.match(r'at[eé] \d', text, re.IGNORECASE) and \
                all(abs(node['box'][1] - title['box'][1]) > 90 for title in titles):
            titles.append(node)
    return titles


def is_selected(row, nodes):
    return any(node.get('checked') == 'true' or node.get('selected') == 'true'
               for node in nodes if contains(row, node))


def config_load_error(nodes):
    """DashboardWidgetConfigPage `load_error` state: the catalog request (/report/dashboard/cards?widget=1) failed."""
    return bool(find_text(nodes, r'carregar as informa[cç][oõ]es do painel|tentar de novo'))


def configure_open_page(index):
    """The app is on DashboardWidgetConfigPage: pick the first cards and save."""
    ready = lambda n: on_config_page(n) and (card_options(n) or config_load_error(n))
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
    # The night-mode switch can recreate the activity: wait for the options again before tapping (#2253).
    page, nodes = wait_for(ready, timeout=45)
    if not page:
        raise RuntimeError('configuration page lost its options after the theme switch')
    step = f'widget-config-{index + 1}'
    debug_capture(f'{step}-1-options')
    nodes, _ = dump()
    rows = card_options(nodes)
    if not rows:
        raise RuntimeError('configuration page shows no card option under "Informações"')
    for row in rows[:4]:  # the page takes up to 4 cards; tap order = widget order
        if not is_selected(row, nodes):
            tap(row)
            sleep(1.5)
    nodes, _ = dump()
    picked = [label(row) or row.get('resource-id', '') for row in card_options(nodes) if is_selected(row, nodes)]
    log(f'{step}: tapped {min(len(rows), 4)} of {len(rows)} card option(s); selected state read on {len(picked)}')
    screenshot(f'03b-widget-selecao-{index + 1}', f'Configuration page after tapping the cards (widget {index + 1})')
    debug_capture(f'{step}-2-selected')
    if not picked:  # not fatal by itself: a disabled save and the home check below still catch an unconfigured widget
        log(f'{step}: WARNING no card option reads as checked after tapping; see debug/{step}-2-selected.xml')
    width, height = screen_size()
    save = None
    for _ in range(4):  # the button sits below the fold; a node outside the screen can still be in the dump
        save = find_text(nodes, r'^salvar widget$|^salvar$')
        if save and 0 < save['box'][1] and save['box'][3] <= height * 0.92 and save['box'][3] > save['box'][1]:
            break
        save = None
        shell(f'input swipe {width // 2} {int(height * 0.8)} {width // 2} {int(height * 0.3)} 400')
        sleep(2)
        nodes, _ = dump()
    if not save:
        raise RuntimeError('save button not visible on the configuration page')
    if save.get('enabled') == 'false':
        raise RuntimeError('save button is disabled: the page has no card selected')
    tap(save)
    # Saving closes the page; if it stays open the app shows why (save_error / pick_company / widget_gone).
    left, nodes = wait_for(lambda n: not on_config_page(n), timeout=20)
    if not left:
        save_app_logs('widget-config-logcat.txt')
        screenshot(f'03-widget-salvar-falhou-{index + 1}', 'Configuration page still open after "Salvar widget"')
        errors = [label(node) for node in nodes if re.search(r'n[aã]o foi poss[ií]vel|escolha', label(node), re.I)]
        raise RuntimeError(f'configuration page did not close after saving: {errors or "no error text"}')
    log(f'{step}: saved with {len(picked)} card(s) read as selected')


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
    # First fetch of the batch summary: the widget leaves "Toque para configurar" once it has a config.
    wait_for(lambda n: not find_text(n, r'toque para configurar|tap to configure'), timeout=45)
    sleep(5)
    capture_home('04-widget-com-dados', f'Configured widgets ({configured}) with data')
    home()
    sleep(3)
    debug_capture('widget-home-after-save')
    nodes, _ = dump()
    if find_text(nodes, r'toque para configurar|tap to configure'):
        raise RuntimeError('a widget still shows "Toque para configurar" after saving its configuration; '
                           'see 03b-widget-selecao-* and debug/widget-config-*')
    if state['missing_widgets']:
        raise RuntimeError(f'{state["missing_widgets"]} widget(s) did not reach the home screen')
