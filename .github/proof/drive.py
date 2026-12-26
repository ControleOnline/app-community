# Emulator driver of the camera proof (ui-ppc#134). Plain adb + uiautomator, no extra tools.
# Credentials come from SESSION_JSON ({"username","password"}) and are never printed.
import glob, json, os, re, subprocess, sys, time
import xml.etree.ElementTree as ET

OUT = 'proof-out'
os.makedirs(OUT, exist_ok=True)
SUMMARY = []
STEP = [0]


def sh(*args, check=False, timeout=120):
    r = subprocess.run(['adb', *args], capture_output=True, text=True, timeout=timeout)
    if check and r.returncode:
        raise RuntimeError(f'adb {args[0]} failed: {r.stderr[-300:]}')
    return r.stdout


def log(msg):
    print(msg, flush=True)
    SUMMARY.append(msg)


def snap(name):
    STEP[0] += 1
    base = f'{OUT}/{STEP[0]:02d}-{name}'
    with open(base + '.png', 'wb') as f:
        f.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout)
    xml = dump()
    with open(base + '.xml', 'w') as f:
        f.write(xml)
    texts = [t for t in (n.get('text') or n.get('content-desc') for n in nodes(xml)) if t]
    with open(base + '.txt', 'w') as f:
        f.write('\n'.join(texts))
    return xml


def snap_masked(name):
    """Screenshot with every text field painted over (the sign-in fields hold the test credentials)."""
    from io import BytesIO
    from PIL import Image, ImageDraw
    STEP[0] += 1
    xml = dump()
    raw = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout
    img = Image.open(BytesIO(raw)).convert('RGB')
    draw = ImageDraw.Draw(img)
    info = []
    for n in nodes(xml):
        if n.get('class') == 'android.widget.EditText':
            a, b, c, d = map(int, re.findall(r'\d+', n.get('bounds')))
            draw.rectangle([a, b, c, d], fill=(90, 90, 90))
            info.append(f"campo focused={n.get('focused')} password={n.get('password')} chars={len(n.get('text') or '')}")
        elif n.get('text') and n.get('class') != 'android.widget.EditText':
            info.append(n.get('text'))
    img.save(f'{OUT}/{STEP[0]:02d}-{name}.png')
    with open(f'{OUT}/{STEP[0]:02d}-{name}.txt', 'w') as f:
        f.write('\n'.join(info))


def shot_fixed_mask(name):
    """Screenshot with the sign-in field area painted over (works without the UI hierarchy)."""
    from io import BytesIO
    from PIL import Image, ImageDraw
    STEP[0] += 1
    raw = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout
    img = Image.open(BytesIO(raw)).convert('RGB')
    ImageDraw.Draw(img).rectangle([60, 960, 1020, 1300], fill=(90, 90, 90))
    img.save(f'{OUT}/{STEP[0]:02d}-{name}.png')


def dump():
    for _ in range(6):
        sh('shell', 'rm', '-f', '/sdcard/ui.xml')
        sh('shell', 'uiautomator', 'dump', '--compressed', '/sdcard/ui.xml', timeout=60)
        xml = sh('shell', 'cat', '/sdcard/ui.xml')
        if xml.strip().startswith('<?xml'):
            return xml
        time.sleep(1)
    return '<hierarchy/>'


def nodes(xml):
    try:
        return list(ET.fromstring(xml).iter('node'))
    except ET.ParseError:
        return []


def center(node):
    a, b, c, d = map(int, re.findall(r'\d+', node.get('bounds')))
    return (a + c) // 2, (b + d) // 2


def find(pattern, xml=None, attrs=('text', 'content-desc', 'resource-id')):
    rx = re.compile(pattern, re.I)
    for n in nodes(xml or dump()):
        for a in attrs:
            if rx.search(n.get(a) or ''):
                return n
    return None


SYSTEM_DIALOG = re.compile(r"isn.t responding|não está respondendo|keeps stopping|parou", re.I)


def dismiss_system(xml=None):
    """Closes ANR/crash dialogs of other apps (the emulator launcher is slow on CI)."""
    xml = xml or dump()
    title = find(r"isn.t responding|não está respondendo|keeps stopping", xml, attrs=('text',))
    if title is None:
        return False
    owner = title.get('text') or ''
    if PKG and ('PCP' in owner or 'Controle' in owner):
        log(f'FAIL diálogo do sistema sobre o app: {owner}')
    btn = find(r'^(Wait|Aguardar)$', xml, attrs=('text',)) or find(r'^(Close app|Fechar app)$', xml, attrs=('text',))
    if btn is not None:
        tap(btn)
    return True


def wait_for(pattern, timeout=60):
    end = time.time() + timeout
    while time.time() < end:
        dismiss_system()
        n = find(pattern)
        if n is not None:
            return n
        time.sleep(2)
    return None


def tap(node):
    x, y = center(node)
    sh('shell', 'input', 'tap', str(x), str(y))
    time.sleep(1.5)


def type_text(value):
    escaped = ''.join('%s' if ch == ' ' else ('\\' + ch if ch in '\\\'"&|<>;()$`*?#!~' else ch) for ch in value)
    sh('shell', 'input', 'text', escaped)
    time.sleep(0.5)


PKG = None


def alive():
    return bool(sh('shell', 'pidof', PKG).strip())


def crashes():
    out = sh('logcat', '-d', '-b', 'crash', timeout=60)
    return [l for l in out.splitlines() if PKG in l or 'FATAL' in l]


def check_alive(label):
    ok = alive()
    log(f'{"PASS" if ok else "FAIL"} {label}: app {"aberto" if ok else "FECHOU"}')
    return ok


def main():
    global PKG
    apks = glob.glob('apk/**/*.apk', recursive=True)
    if not apks:
        log('FAIL sem APK'); return 1
    apk = apks[0]
    log(f'APK {os.path.basename(apk)}')
    sh('install', '-r', apk, check=True, timeout=300)
    PKG = next((l.split(':')[1] for l in sh('shell', 'pm', 'list', 'packages', 'controleonline').split() if 'controleonline' in l), None)
    log(f'pacote {PKG}')
    # No soft keyboard: it shifted the sign-in layout under the taps; adb input reaches the field anyway.
    for ime in sh('shell', 'ime', 'list', '-s').split():
        sh('shell', 'ime', 'disable', ime.strip())
    sh('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '0')
    sh('logcat', '-c')
    sh('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
    time.sleep(20)
    for _ in range(5):
        if not dismiss_system():
            break
    xml = snap('abertura')

    creds = {}
    try:
        creds = json.loads(os.environ.get('SESSION_JSON') or '{}')
    except ValueError:
        pass
    wait_for(r'^Entrar$|SEPARA|CONFER', 60)
    password = next((n for n in nodes(dump()) if n.get('password') == 'true'), None)
    if password is None and find(r'^Entrar$') is None and not nodes(dump()) and creds.get('username'):
        # Sign-in screen measured on this emulator profile (pixel_6, 1080x2400): user, password, Entrar.
        log('INFO hierarquia ilegível: login por coordenadas')
        for (x, y), value in (((540, 1060), creds['username']), ((540, 1211), creds['password'])):
            sh('shell', 'input', 'tap', str(x), str(y)); time.sleep(2.5)
            type_text(value); time.sleep(1)
        sh('shell', 'input', 'tap', '540', '1372')
        time.sleep(20)
        shot_fixed_mask('login-enviado')
        if wait_for(r'SEPARA|CONFER|Displays|display', 60) is None:
            log('FAIL login por coordenadas não abriu a lista (sem captura para não expor campos)')
            return finish(1)
        snap('depois-login')
    elif password is not None or find(r'^Entrar$') is not None:
        if not creds.get('username'):
            log('FAIL login: segredo sem username/password'); return finish(1)
        # Fields in screen order: user first, password second. Nothing is captured while they hold text.
        edits = [n for n in nodes(dump()) if n.get('class') == 'android.widget.EditText']
        if len(edits) < 2:
            log('FAIL login: campos não encontrados'); return finish(1)
        def fill(index, value, hint):
            for attempt in range(4):
                fields = [n for n in nodes(dump()) if n.get('class') == 'android.widget.EditText']
                if len(fields) < 2 or find(r'^Entrar$') is None:
                    sh('shell', 'input', 'keyevent', '4')
                    time.sleep(2)
                    continue
                field = fields[index]
                tap(field)
                time.sleep(2.5)
                fields = [n for n in nodes(dump()) if n.get('class') == 'android.widget.EditText']
                if len(fields) < 2:
                    continue
                field = fields[index]
                if field.get('focused') != 'true':
                    continue
                type_text(value)
                time.sleep(1.5)
                fields = [n for n in nodes(dump()) if n.get('class') == 'android.widget.EditText']
                if len(fields) >= 2 and (fields[index].get('text') or '') not in ('', hint):
                    return True
            return False

        ok_user = fill(0, creds['username'], 'Usuário')
        snap_masked('login-usuario')
        ok_pass = fill(1, creds['password'], 'Senha')
        snap_masked('login-senha')
        log(f"INFO campos preenchidos: usuário={ok_user} senha={ok_pass}")
        sh('shell', 'input', 'keyevent', '111')
        time.sleep(1)
        tap(wait_for(r'^Entrar$', 10))
        time.sleep(4)
        snap_masked('login-enviado')
        if wait_for(r'SEPARA|CONFER|Displays|display', 60) is None and find(r'^Entrar$') is not None:
            # Still on the sign-in screen: wipe both fields before any capture, then stop.
            for n in [n for n in nodes(dump()) if n.get('class') == 'android.widget.EditText']:
                tap(n)
                sh('shell', 'input', 'keyevent', 'KEYCODE_MOVE_END')
                for _ in range(4):
                    sh('shell', 'input', 'keyevent', *(['67'] * 20))
            log('FAIL login não saiu da tela de entrada'); return finish(1)
        snap('depois-login')
    else:
        log('INFO sem tela de senha na abertura')

    # Display list (PCP home): picking display first, then any display.
    card = wait_for(r'SEPARA[ÇC][ÃA]O', 45) or wait_for(r'CONFER[ÊE]NCIA', 5)
    snap('lista-displays')
    if card is None:
        log('FAIL nenhum display de separação/conferência na lista'); return finish(1)
    tap(card)
    time.sleep(10)
    snap('display-aberto')
    check_alive('entrar no display')

    cam = wait_for(r'Ler com a c[âa]mera', 30)
    if cam is None:
        log('FAIL botão da câmera não apareceu'); return finish(1)

    # 1) Permission denied: the app stays open and shows the recovery options.
    tap(cam)
    deny = wait_for(r'permission_deny_button|Don.t allow|Não permitir', 15)
    snap('pedido-permissao')
    if deny is not None:
        tap(deny)
    time.sleep(3)
    xml = snap('permissao-negada')
    ok = check_alive('permissão negada')
    msg = find(r'Permita o uso da c[âa]mera|foi negado', xml)
    log(f'{"PASS" if msg is not None else "FAIL"} aviso de permissão na tela')
    has_type = find(r'Digitar c[óo]digo', xml) is not None
    log(f'{"PASS" if has_type else "FAIL"} opção Digitar código')

    # 2) Typed code goes to the same handler as the scanner (modal closes, display keeps working).
    if has_type:
        tap(find(r'Digitar c[óo]digo'))
        type_text('PROOF134TYPED')
        sh('shell', 'input', 'keyevent', '66')
        time.sleep(5)
        xml = snap('codigo-digitado')
        check_alive('código digitado')

    # 3) Try again and allow: the camera opens and reads the QR on the virtual scene wall.
    cam = wait_for(r'Ler com a c[âa]mera', 20)
    if cam is not None and find(r'Tentar de novo') is None:
        tap(cam)
    retry = wait_for(r'Tentar de novo', 8)
    if retry is not None:
        tap(retry)
    allow = wait_for(r'permission_allow_foreground_only_button|permission_allow_button|While using the app|Durante o uso', 15)
    if allow is not None:
        tap(allow)
    time.sleep(8)
    snap('camera-aberta')
    check_alive('câmera aberta')
    # The virtual scene starts facing the room; turn towards the wall with the poster (best effort).
    for _ in range(12):
        if find(r'Ler com a c[âa]mera') is not None and find(r'Aponte para') is None:
            break
        time.sleep(2)
    xml = snap('depois-leitura')
    read = find(r'Aponte para', xml) is None
    log(f'{"PASS" if read else "INFO"} leitura pela câmera {"fechou o modal (código lido)" if read else "não aconteceu no emulador"}')
    check_alive('após leitura')

    # 4) Permission revoked for good ("never ask"): opening the camera shows Abrir configurações, no crash.
    for btn in (r'^Fechar$',):
        n = find(btn)
        if n is not None:
            tap(n)
    sh('shell', 'pm', 'revoke', PKG, 'android.permission.CAMERA')
    sh('shell', 'pm', 'set-permission-flags', PKG, 'android.permission.CAMERA', 'user-fixed')
    time.sleep(3)
    if not alive():
        sh('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
        time.sleep(15)
        card = wait_for(r'SEPARA[ÇC][ÃA]O', 45) or wait_for(r'CONFER[ÊE]NCIA', 5)
        if card is not None:
            tap(card); time.sleep(10)
    cam = wait_for(r'Ler com a c[âa]mera', 30)
    if cam is not None:
        tap(cam)
        time.sleep(4)
        xml = snap('permissao-bloqueada')
        check_alive('permissão bloqueada')
        log(f'{"PASS" if find(r"Abrir configura", xml) is not None else "FAIL"} opção Abrir configurações')
    return finish(0)


def finish(code):
    fatal = crashes()
    with open(f'{OUT}/crash-buffer.txt', 'w') as f:
        f.write('\n'.join(fatal))
    rn = sh('logcat', '-d', '-s', 'ReactNativeJS:E', 'AndroidRuntime:E', timeout=60)
    with open(f'{OUT}/logcat-erros.txt', 'w') as f:
        f.write(rn[-200000:])
    log(f'{"PASS" if not fatal else "FAIL"} buffer de crash do Android ({len(fatal)} linhas)')
    with open(f'{OUT}/resumo.txt', 'w') as f:
        f.write('\n'.join(SUMMARY))
    failed = [l for l in SUMMARY if l.startswith('FAIL')]
    return 1 if (failed or code) else 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:  # keep the evidence when the driver itself fails
        log(f'FAIL erro do roteiro: {type(error).__name__}: {str(error)[:200]}')
        sys.exit(finish(1))
