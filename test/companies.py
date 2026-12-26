# Stand-ins for OpenAI and GLM that real programs reach over real curl, through a proxy. The tests of the
# terminal version and of the desktop app both start here.
import http.server, json, os, re, select, socket, socketserver, ssl, subprocess, tempfile, threading, time
from urllib.parse import parse_qsl, quote, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.realpath(tempfile.mkdtemp(prefix='leech-'))
WORK, HOME, BIN = (os.path.join(DIR, n) for n in ('work', 'home', 'bin'))
for d in (WORK, HOME, BIN): os.mkdir(d)
KEY = 'glm-test-not-a-real-key'

# ---- the companies, reached by curl through a proxy

seen, script, logins = [], [], []
def delta(d, stop=None): return {'choices': [{'index': 0, 'delta': d, 'finish_reason': stop}]}
def calls(*commands):
    return {'events': [delta({'reasoning_content': 'Better look.'}), delta({'content': 'Looking.'}),
        delta({'tool_calls': [{'index': i, 'id': 'c%d' % i, 'type': 'function', 'function': {'name': 'computer_shell', 'arguments': json.dumps({'command': c})}} for i, c in enumerate(commands)]}, 'tool_calls')]}
def uses(name, **given): return {'events': [delta({'tool_calls': [{'index': 0, 'id': 'c0', 'type': 'function', 'function': {'name': 'computer_' + name, 'arguments': json.dumps(given)}}]}, 'tool_calls')]}
def says(text): return {'events': [delta({'content': part}) for part in re.findall('.{1,9}', text, re.S)] + [delta({}, 'stop')]}

class Company(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def answer(self, status, value, headers={}):
        body = json.dumps(value).encode()
        self.send_response(status)
        for k, v in {'Content-Type': 'application/json', 'Content-Length': str(len(body)), **headers}.items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        url = urlsplit(self.path); q = dict(parse_qsl(url.query))
        if url.path == '/api/accounts/authorize':
            logins.append(q)
            self.send_response(302); self.send_header('Content-Length', '0')
            self.send_header('Location', q['redirect_uri'] + '?code=a%2Fb&client_id=issued-1&state=' + quote(q['state'])); self.end_headers()
        else: self.answer(200, {'models': [{'slug': 'gpt-plan', 'visibility': 'list'}]})
    def do_POST(self):
        body = self.rfile.read(int(self.headers['Content-Length'])).decode()
        if self.path == '/api/accounts/oauth/token':
            logins.append(dict(parse_qsl(body)))
            return self.answer(200, {'access_token': 'access-1', 'refresh_token': 'refresh-1', 'expires_in': 3600, 'scope': 'openid chatgpt.tokens.use.direct'})
        seen.append({'path': self.path, 'headers': dict(self.headers), 'body': body, 'json': json.loads(body)})
        turn = script.pop(0) if script else {'status': 400, 'error': 'off script'}
        if 'status' in turn: return self.answer(turn['status'], {'error': {'message': turn['error']}}, turn.get('headers', {}))
        self.send_response(200); self.send_header('Content-Type', 'text/event-stream'); self.end_headers()
        try:
            for e in turn['events']: self.wfile.write(b'data: ' + json.dumps(e).encode() + b'\n\n'); self.wfile.flush(); time.sleep(turn.get('slow', 0.01))
            if turn.get('hang'): time.sleep(30)
        except OSError: pass

subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=api.z.ai', '-addext', 'subjectAltName=DNS:api.z.ai,DNS:api.openai.com,DNS:auth.openai.com', '-keyout', DIR + '/k', '-out', DIR + '/c'], check=True, capture_output=True)
company = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Company); company.daemon_threads = True
tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(DIR + '/c', DIR + '/k')
company.socket = tls.wrap_socket(company.socket, server_side=True)
threading.Thread(target=company.serve_forever, daemon=True).start()

class Proxy(socketserver.StreamRequestHandler):
    def handle(self):
        while self.rfile.readline().strip(): pass
        to = socket.create_connection(company.server_address)
        self.wfile.write(b'HTTP/1.1 200 Connection established\r\n\r\n'); self.wfile.flush()
        ends = {self.connection: to, to: self.connection}
        try:
            while True:
                for s in select.select(list(ends), [], [])[0]:
                    data = s.recv(65536)
                    if not data: return
                    ends[s].sendall(data)
        except OSError: pass
        finally: to.close()
proxy = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Proxy); proxy.daemon_threads = True
threading.Thread(target=proxy.serve_forever, daemon=True).start()

# A browser that follows links and nothing else.
with open(BIN + '/open', 'w') as f: f.write('#!/bin/sh\nexec curl -sL "$1"\n')
os.chmod(BIN + '/open', 0o755)

# Most of the tests are about being asked. Without this file leech goes ahead by itself.
RULES = json.dumps({'asks': 'Each', 'free': []})
def ask_first(home, rules=RULES):
    os.makedirs(home + '/.leech', exist_ok=True)
    with open(home + '/.leech/rules.json', 'w') as f: f.write(rules)
ask_first(HOME)

# What a program needs to see to end up here.
ENV = {'PATH': BIN + ':' + os.environ['PATH'], 'HOME': HOME, 'https_proxy': 'http://127.0.0.1:%d' % proxy.server_address[1], 'CURL_CA_BUNDLE': DIR + '/c'}
