#!/usr/bin/env python3
"""Local API for the `health` scenario of capture.py.

Everything goes to the real test API, except:
  - /health_*: kept in memory, following the contract of api-platform-health (not deployed there yet);
  - the theme: public colors of the app's production domain, so captures show the real brand.
When the test API is down (5xx) the login and a minimal account are answered here too, so the app can
still be checked; `offline` tells the report about it.
Requests are never logged: they carry the test user's session.
"""
import json
import re
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import parse_qs, urlsplit
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8099
SKIP = {'host', 'connection', 'accept-encoding', 'content-length', 'transfer-encoding'}
COMPOSITION = ('bmi', 'body_fat', 'muscle_mass', 'lean_body_mass', 'body_water_mass', 'bone_mass', 'visceral_fat',
               'basal_metabolic_rate', 'height')


class Health:
    def __init__(self):
        self.metrics, self.devices, self.requests = {}, {}, []
        self.goals = {'weight': 70, 'steps': 10000, 'calories': 2200}
        self.lock = threading.Lock()
        self.last_id = 0
        self.log, self.plans = {}, {}

    def next_id(self):
        self.last_id += 1
        return self.last_id

    def keep(self, body, field, store):
        created = existing = 0
        for item in body[field]:
            if item['externalId'] in store:
                existing += 1
                continue
            created += 1
            record = {**item, 'id': self.next_id(), 'importId': body.get('importId')}
            store[item['externalId']] = record
            for kind, value in (item.get('measures') or {}).items():
                stamp = f"{item['date']}T00:00:00-03:00"
                self.metrics[(kind, f"log:{record['id']}")] = {
                    'id': self.next_id(), 'value': value, 'measuredAt': stamp, 'at': datetime.fromisoformat(stamp),
                    'device': {'id': None, 'provider': 'manual', 'kind': 'other'}}
        return {'created': created, 'updated': 0, 'existing': existing, 'errors': []}

    def agenda(self, method, path, body, query):
        """/health_log, /health_plans and /health_imports of app-community#2498."""
        name, _, key = path.partition('/')
        if method == 'POST':
            return self.keep(body, 'entries', self.log) if name == 'health_log' else self.keep(body, 'plans', self.plans)
        if name == 'health_plans':
            return {'plans': list(self.plans.values())}
        if name == 'health_log':
            first, last = (query.get(text, [edge])[0] for text, edge in (('from', '0'), ('to', '9')))
            found = [{**e, 'measures': {k: {'value': v, 'unit': 'cm'} for k, v in (e.get('measures') or {}).items()}}
                     for e in self.log.values() if first <= e['date'] <= last]
            return {'total': len(found), 'entries': sorted(found, key=lambda e: e['date'], reverse=True)}
        ids = {r['importId'] for r in [*self.log.values(), *self.plans.values()]} - {None}
        of = lambda store, wanted: [k for k, r in store.items() if r['importId'] == wanted]
        if method == 'DELETE':
            gone = {'entries': of(self.log, key), 'plans': of(self.plans, key)}
            logs = {f"log:{self.log[k]['id']}" for k in gone['entries']}
            before = len(self.metrics)
            self.metrics = {k: m for k, m in self.metrics.items() if k[1] not in logs}
            for store, keys in ((self.log, gone['entries']), (self.plans, gone['plans'])):
                for k in keys:
                    del store[k]
            return {**{k: len(v) for k, v in gone.items()}, 'measures': before - len(self.metrics)}
        return {'imports': [{'importId': i, 'createdAt': datetime.now(timezone.utc).isoformat(), 'entries': len(of(self.log, i)),
                             'plans': len(of(self.plans, i))} for i in ids]}

    def rows(self, kind, device, after):
        found = [(name, m) for name, m in self.metrics.items() if (not kind or name[0] == kind)
                 and (not device or str(m['device']['id']) == device)
                 and (not after or m['at'] >= datetime.fromisoformat(after.replace('Z', '+00:00')))]
        return [{'id': m['id'], 'type': name[0], 'value': m['value'], 'measuredAt': m['measuredAt'], 'endAt': m.get('endAt'),
                 'externalId': name[1], 'source': m['device']['provider'], 'healthDevice': m['device']['id'] and f"/health_devices/{m['device']['id']}"}
                for name, m in sorted(found, key=lambda item: item[1]['at'], reverse=True)]

    def sync(self, body):
        source, now = body['device'], datetime.now(timezone.utc).isoformat()
        key = (source['provider'], source['identifier'])
        device = self.devices.setdefault(key, {'id': len(self.devices) + 1, **source, 'active': True, 'creationDate': now})
        device['lastSyncAt'] = now
        created = updated = 0
        errors = []
        for index, metric in enumerate(body['metrics']):
            stamp = datetime.fromisoformat(metric['measuredAt'])
            if stamp.tzinfo is None:
                errors.append({'index': index, 'error': 'measuredAt needs a time zone'})
                continue
            name = (metric['type'], metric['externalId'])
            updated, created = (updated + 1, created) if name in self.metrics else (updated, created + 1)
            self.metrics[name] = {**metric, 'id': self.metrics[name]['id'] if name in self.metrics else self.next_id(), 'at': stamp, 'device': device}
        self.requests.append({'device': key, 'types': sorted({m['type'] for m in body['metrics']}), 'count': len(body['metrics']),
                              'created': created, 'updated': updated})
        return {'created': created, 'updated': updated, 'errors': errors, 'device': device}

    def of(self, kind):
        return sorted((m for (name, _), m in self.metrics.items() if name == kind), key=lambda m: m['at'], reverse=True)

    def daily_totals(self, kind, start, end):
        """The highest of each day is enough here: the test app is the only one writing."""
        zone, best = timezone(timedelta(hours=-3)), {}
        for metric in self.of(kind):
            day = (metric['at'].astimezone(zone) + timedelta(hours=6 if kind == 'sleep_duration' else 0)).date()
            best[day] = max(best.get(day, 0), metric['value'])
        first, last = (datetime.strptime(text, '%Y-%m-%d').date() for text in (start, end))
        days = [first + timedelta(days=index) for index in range((last - first).days + 1)]
        return {'type': kind, 'days': [{'date': day.isoformat(), 'value': best.get(day)} for day in days]}

    def reading(self, metric):
        return metric and {'value': metric['value'], 'measuredAt': metric['measuredAt'],
                           'device': {key: metric['device'].get(key) for key in ('id', 'name', 'kind')}}

    def latest(self, kind):
        found = self.of(kind)
        return self.reading(found[0]) if found else None

    def last(self, kinds):
        return max((d['lastSyncAt'] for d in self.devices.values() if d['kind'] in kinds), default=None)

    def summary(self):
        zone = timezone(timedelta(hours=-3))
        today = datetime.now(zone).date()
        total = lambda kind: next((m['value'] for m in self.of(kind) if m['at'].astimezone(zone).date() == today), None)
        weights, sleep = self.of('weight'), self.of('sleep_duration')
        weight = self.latest('weight')
        if weight:
            weight['change'] = round(weights[0]['value'] - weights[1]['value'], 2) if len(weights) > 1 else None
        return {
            'date': today.isoformat(), 'weight': weight,
            'composition': {kind: self.latest(kind) for kind in COMPOSITION},
            'today': {'steps': total('steps'), 'activeCalories': total('active_calories'),
                      'totalCalories': total('total_calories'), 'distance': None},
            'sleep': sleep and {'minutes': sleep[0]['value']} or None,
            'restingHeartRate': self.latest('resting_heart_rate'), 'heartRate': self.latest('heart_rate'),
            'lastWatchSync': self.last({'watch', 'band'}), 'lastScaleReading': self.last({'scale'}), 'goals': self.goals,
        }

    def handle(self, method, path, body, query=None):
        query = query or {}
        with self.lock:
            if path == 'health_metrics/sync':
                return self.sync(body)
            if method == 'GET' and path == 'health_metrics':
                page = int(query.get('page', ['1'])[0])
                rows = self.rows(*(query.get(name, [''])[0] for name in ('type', 'healthDevice', 'measuredAt[after]')))
                return {'member': rows[(page - 1) * 500:page * 500], 'totalItems': len(rows)}
            if method == 'DELETE' and path.startswith('health_metrics/'):
                self.metrics = {k: m for k, m in self.metrics.items() if str(m['id']) != path.split('/')[1]}
                return {}
            if path.split('/')[0] in ('health_log', 'health_plans', 'health_imports'):
                return self.agenda(method, path, body, query)
            if path == 'health_daily_totals':
                return self.daily_totals(*(query[name][0] for name in ('type', 'from', 'to')))
            if path == 'health_summary':
                return self.summary()
            if path == 'health_goals':
                self.goals.update(body or {})
                return self.goals
            if path == 'health_devices':
                return {'member': list(self.devices.values()), 'totalItems': len(self.devices)}
            if method == 'DELETE' and path.startswith('health_devices/'):
                self.devices = {k: d for k, d in self.devices.items() if str(d['id']) != path.split('/')[1]}
                return {}
        return None


def repaint(value, colors):
    if isinstance(value, dict):
        theme = value.get('theme')
        if isinstance(theme, dict) and 'colors' in theme:
            theme['colors'] = colors
        for child in value.values():
            repaint(child, colors)
    elif isinstance(value, list):
        for child in value:
            repaint(child, colors)


ACCOUNT = {'@id': '/people/1', 'id': 1, 'name': 'Pessoa de Teste', 'alias': '', 'peopleType': 'F', 'enable': True,
           'foundationDate': '1990-05-20T00:00:00+00:00'}
COMPANY = {'@id': '/people/2', 'id': 2, 'name': 'Empresa de Teste', 'alias': 'Empresa de Teste', 'enable': True,
           'peopleType': 'J', 'appType': 'ACT', 'permission': ['admin'], 'configs': {}, 'theme': {'colors': {}}}


def account_answer(method, path):
    collection = lambda *items: {'member': list(items), 'totalItems': len(items)}
    if path == 'token':
        return {'id': 1, 'username': 'teste', 'name': ACCOUNT['name'], 'people': 1, 'active': 1, 'api_key': 'offline-test'}
    if path == 'people/1':
        return ACCOUNT
    if path == 'people/company/default':
        return COMPANY
    if path == 'people/companies/my':
        return collection(COMPANY)
    if path == 'phones':
        return collection({'@id': '/phones/1', 'id': 1, 'ddi': 55, 'ddd': 11, 'phone': '900000000'})
    if path == 'emails':
        return collection({'@id': '/emails/1', 'id': 1, 'email': 'teste@example.com'})
    return collection() if method == 'GET' else {'@id': f'/{path}/1', 'id': 1}


def is_down(api):
    try:
        urllib.request.urlopen(f'{api}/people', timeout=30)
        return False
    except urllib.error.HTTPError as error:
        return error.code >= 500
    except OSError:
        return True


def start(api, theme_api, theme_domain):
    health = Health()
    health.offline = is_down(api)
    request = urllib.request.Request(f'{theme_api}/themes-colors.css', headers={'App-Domain': theme_domain, 'User-Agent': 'emulator-screens'})
    for attempt in range(4):
        try:
            css = urllib.request.urlopen(request, timeout=30).read()
            break
        except OSError:
            if attempt == 3:
                raise
            time.sleep(10)
    colors = dict(re.findall(r'--([\w-]+):\s*([^;]+);', css.decode()))

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def answer(self, status, body, content_type='application/ld+json'):
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def forward(self):
            raw = self.rfile.read(int(self.headers.get('Content-Length') or 0)) or None
            path = self.path.split('?')[0].strip('/')
            if path == 'themes-colors.css':
                return self.answer(200, css, 'text/css')
            if path.startswith('health_'):
                result = health.handle(self.command, path, json.loads(raw) if raw else None,
                                       parse_qs(urlsplit(self.path).query))
                return self.answer(200 if result is not None else 404, json.dumps(result or {}).encode())
            if health.offline:
                answer = account_answer(self.command, path)
                repaint(answer, colors)
                return self.answer(200, json.dumps(answer).encode())
            headers = {key: value for key, value in self.headers.items() if key.lower() not in SKIP}
            upstream = urllib.request.Request(api + self.path, data=raw, headers=headers, method=self.command)
            try:
                response = urllib.request.urlopen(upstream, timeout=60)
            except urllib.error.HTTPError as error:
                response = error
            except OSError:
                return self.answer(502, b'{}')
            body, kind = response.read(), response.headers.get('Content-Type', '')
            if 'json' in kind:
                try:
                    data = json.loads(body)
                    repaint(data, colors)
                    body = json.dumps(data).encode()
                except ValueError:
                    pass
            return self.answer(response.status, body, kind)

        do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = do_OPTIONS = forward

    server = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return health
