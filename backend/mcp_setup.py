"""One-time, local enrollment for the Claude connector. Never mount this app on the public server."""
import argparse
import base64
import io
import os
import secrets
import time

from flask import Flask, abort, render_template_string, request
import pyotp
import qrcode
from werkzeug.serving import make_server

from ai_provider import ProviderError
from mcp_auth import enroll

ADDRESS = '127.0.0.1:5187'
PAGE = """<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Training Plēnum · Zwei-Faktor-Anmeldung</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f3ef;color:#21211f;font:16px/1.5 system-ui,sans-serif}
main{width:min(94%,690px);margin:4vh auto;background:white;border:1px solid #dedbd4;border-radius:20px;padding:clamp(18px,4vw,36px)}
header{font-weight:700;color:#963a11}h1{font-size:clamp(22px,4vw,28px);line-height:1.2;margin:.6em 0}
p{margin:8px 0 16px;color:#494943}section{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
section div{flex:1;min-width:190px}img{width:205px;max-width:100%;image-rendering:pixelated}
label,summary{display:block;font-weight:600;margin:12px 0 5px}input:not([type=checkbox]){width:100%;padding:11px;border:1px solid #a6a49b;border-radius:8px;font:inherit}
input[type=checkbox]{width:17px;height:17px;vertical-align:middle}button{font:inherit;font-weight:600;background:#a53c0a;color:white;border:0;border-radius:9px;padding:13px;width:100%;margin-top:16px;cursor:pointer}
summary,a{cursor:pointer;color:#963a11}code{overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}small{color:#626159}p[role=alert]{color:#a32217}
@media(max-width:600px){section{flex-direction:column-reverse;align-items:start}img{width:135px}main{margin:12px auto}}
</style></head>
<body><main><header>Training Plēnum · Claude</header>
{% if done %}<h1>Zwei-Faktor-Anmeldung ist aktiv</h1>
<p>Verbinde jetzt Training Plēnum in Claude mit deinem neuen Passwort und dem <strong>nächsten</strong> Code aus der App.</p>
{% if url %}<code>{{ url }}</code>{% endif %}
<p>Wähle bei OAuth „Automatisch registrieren“. Dieses Fenster kannst du schließen.</p>
{% else %}
<h1>Zwei-Faktor-Anmeldung einrichten</h1>
{% if error %}<p role="alert">{{ error }}</p>{% endif %}
<section><img alt="QR-Code für die Authenticator-App" src="data:image/png;base64,{{ qr }}">
<div><strong>1. Training Plēnum hinzufügen</strong>
<p><a href="{{ uri }}">In Authenticator öffnen</a> oder den QR-Code mit einem zweiten Gerät scannen. Exo bleibt unverändert.</p>
<details><summary>Schlüssel von Hand eingeben</summary>
<p>Halte den Schlüssel gedrückt und kopiere ihn. Wähle in deiner Authenticator-App „+“ und dann „Einrichtungsschlüssel eingeben“.</p>
<code>{{ secret }}</code><br><small>Training Plēnum · Zeitbasiert · 6 Ziffern · 30 Sekunden</small></details>
</div></section>
<form method="post" action="/">
<input type="hidden" name="nonce" value="{{ nonce }}">
<label for="password">2. Eigenes Passwort festlegen</label>
<input id="password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" placeholder="Mindestens 12 Zeichen" required>
<label for="repeat">Passwort wiederholen</label>
<input id="repeat" name="repeat" type="password" autocomplete="new-password" minlength="12" maxlength="256" required>
<label for="code">3. Code aus der Authenticator-App</label>
<input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="000000" required>
{% if not enabled %}<label><input type="checkbox" name="enable" value="yes" required> AI-Features in Training Plēnum einschalten</label>
<small>Der gemeinsame Schalter aktiviert Claude, AI Coach, Check-ins und Vorschläge auf allen Geräten.</small>{% endif %}
<p><small>Bewahre Passwort und Einrichtungsschlüssel getrennt auf. Die Aktivierung trennt bisherige Plēnum-Verbindungen.</small></p>
<button>Zwei-Faktor-Anmeldung aktivieren</button></form>
{% endif %}</main></body></html>"""


def create_setup(training, db, user_model, user_id, *, replace=False, url='', tailnet_host=None, owner=None):
    if tailnet_host is not None and (not tailnet_host or not owner or not owner.strip() or replace):
        raise ValueError('Private Einrichtung nur für ein bestimmtes Konto und nur zur Erstanmeldung.')
    host = tailnet_host or ADDRESS
    origin = ('https://' if tailnet_host else 'http://') + host
    wizard = Flask('plenum_setup')
    wizard.config['MAX_CONTENT_LENGTH'] = 4096
    wizard.config['FINISHED'] = False
    pending = {}

    @wizard.after_request
    def headers(response):
        response.headers.update({'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
                                 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
                                 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; "
                                                            "form-action 'self'; base-uri 'none'; frame-ancestors 'none'"})
        return response

    @wizard.route('/', methods=['GET', 'POST'])
    def setup():
        if request.host != host:
            abort(403)
        # Only trust identity headers on loopback behind the private Serve proxy.
        if tailnet_host and (request.remote_addr != '127.0.0.1' or 'Tailscale-Funnel-Request' in request.headers
                             or request.headers.get('Tailscale-User-Login') != owner):
            abort(403)
        if request.method == 'POST' and (request.headers.get('Origin') != origin
                                         or request.headers.get('Sec-Fetch-Site') == 'cross-site'):
            abort(403)
        if request.method == 'HEAD':
            return ''
        with training.app_context():
            current = db.session.get(training.extensions['mcp_authenticator'], user_id)
            if wizard.config['FINISHED'] or (current and not replace):
                return render_template_string(PAGE, done=True, url=url)
            user = db.session.get(user_model, user_id)
            error = None
            if request.method == 'POST':
                fields = request.form
                if not pending or pending['until'] <= time.monotonic() or fields.get('nonce') != pending['nonce']:
                    return 'Einrichtung abgelaufen. Bitte die Seite neu öffnen und den neuen Schlüssel übernehmen.', 403
                if fields.get('password') != fields.get('repeat'):
                    error = 'Die Passwörter stimmen nicht überein.'
                elif not user.ai_enabled and fields.get('enable') != 'yes':
                    error = 'Für Claude bitte die AI-Features aktivieren.'
                else:
                    try:
                        user.ai_enabled = True
                        enroll(training, db, user_id, pending['secret'], fields.get('password', ''), fields.get('code', ''), replace=replace)
                    except (ValueError, ProviderError) as exc:
                        db.session.rollback()
                        error = str(exc)
                    else:
                        pending.clear()
                        wizard.config['FINISHED'] = True
                        return render_template_string(PAGE, done=True, url=url)
            elif not pending or pending['until'] <= time.monotonic():
                pending.update(secret=pyotp.random_base32(), nonce=secrets.token_urlsafe(32), until=time.monotonic() + 900)
            uri = pyotp.TOTP(pending['secret']).provisioning_uri(name='Claude', issuer_name='Training Plēnum')
            png = io.BytesIO()
            qrcode.make(uri).save(png, format='PNG')
            return render_template_string(PAGE, uri=uri, qr=base64.b64encode(png.getvalue()).decode(), error=error,
                                          enabled=user.ai_enabled, **pending), 400 if error else 200

    return wizard


if __name__ == '__main__':
    from app import app, db, User, DEMO_USER_ID
    parser = argparse.ArgumentParser()
    parser.add_argument('--replace', action='store_true', help='Vorhandene Anmeldung nach lokaler Bestätigung ersetzen')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--docker', action='store_true', help='Nur mit Docker-Portbindung an 127.0.0.1 verwenden')
    modes.add_argument('--tailnet-host', help='Privater HTTPS-Host mit Port hinter Tailscale Serve')
    parser.add_argument('--url', default='')
    args = parser.parse_args()
    wizard = create_setup(app, db, User, DEMO_USER_ID, replace=args.replace, url=args.url,
                          tailnet_host=args.tailnet_host, owner=os.environ.get('PLENUM_OWNER'))
    with make_server('0.0.0.0' if args.docker else '127.0.0.1', 5187, wizard) as server:
        server.timeout = 5
        print('https://' + args.tailnet_host if args.tailnet_host else 'http://' + ADDRESS, flush=True)
        while not wizard.config['FINISHED']:
            server.handle_request()
