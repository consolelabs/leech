# Drives the real terminal version in a real terminal, against stand-ins for OpenAI and GLM.
# Run ./build.sh first, then: python3 test/terminal.py
import base64, hashlib, http.server, json, os, pty, re, select, shutil, signal, socket, socketserver, ssl, struct, subprocess, sys, tempfile, termios, threading, time, fcntl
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

# ---- a terminal that remembers what it shows

class Terminal:
    def __init__(self, *args, env={}, cols=80, rows=30):
        self.lines, self.row, self.col, self.raw, self.cols = [''], 0, 0, b'', cols
        full = {'PATH': BIN + ':' + os.environ['PATH'], 'HOME': HOME, 'TERM': 'xterm-256color', 'https_proxy': 'http://127.0.0.1:%d' % proxy.server_address[1], 'CURL_CA_BUNDLE': DIR + '/c', **env}
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(WORK); os.execve(HERE + '/../dist/leech', ['leech', *args], full)
        self.resize(cols, rows)
        self.pending = ''
        self.code, self.wrapped = None, False
    def read(self, wait=0.05):
        if not select.select([self.fd], [], [], wait)[0]: return
        try: data = os.read(self.fd, 65536)
        except OSError: data = b''
        if not data:
            if self.code is None: self.code = os.waitstatus_to_exitcode(os.waitpid(self.pid, 0)[1])
            time.sleep(wait); return
        self.raw += data
        self.draw(data)
    def draw(self, data):
        self.pending += data.decode('utf8', 'ignore')
        while self.pending:
            c = self.pending[0]
            if c == '\x1b':
                m = re.match(r'\x1b\[([0-9;?<=]*)([@-~])', self.pending)
                if not m:
                    if len(self.pending) < 12: return
                    raise Exception('odd escape ' + repr(self.pending[:20]))
                n = int(m[1]) if m[1].isdigit() else 1
                if m[2] == 'A': self.row -= n; assert self.row >= 0, 'went above the top'
                elif m[2] == 'C': self.col += n
                elif m[2] == 'J': self.lines = self.lines[:self.row + 1]; self.lines[self.row] = self.lines[self.row][:self.col]
                else: assert m[2] in 'mhl', m[0]
                self.pending = self.pending[m.end():]; continue
            self.pending = self.pending[1:]
            if c == '\r': self.col = 0
            elif c == '\n':
                self.wrapped = False
                self.row += 1
                if self.row == len(self.lines): self.lines.append('')
            else:
                line = self.lines[self.row].ljust(self.col)
                self.lines[self.row] = line[:self.col] + c + line[self.col + 1:]
                self.col += 1
                # Only an address may be longer than a line, so that it can still be clicked.
                assert self.col < self.cols or line.startswith('https://') or self.wrapped, 'a line reached the edge: ' + line
                if self.col == self.cols: self.row += 1; self.col = 0; self.lines.append(''); self.wrapped = True
    def resize(self, cols, rows): self.cols = cols; fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
    def text(self): return '\n'.join(l.rstrip() for l in self.lines)
    def shows(self, words, seconds=15):
        end = time.time() + seconds
        while words not in self.text():
            assert time.time() < end, 'never showed: ' + words + '\n' + self.text()
            self.read()
        return self
    def gone(self, words):
        end = time.time() + 10
        while words in self.text():
            assert time.time() < end, 'still shows: ' + words + '\n' + self.text()
            self.read()
    def idle(self): self.gone('esc stop'); return self
    def type(self, keys): os.write(self.fd, keys.encode()); return self
    def ends(self):
        end = time.time() + 10
        while self.code is None:
            assert time.time() < end, 'still running\n' + self.text()
            self.read()
        return self.code

def files(root):
    out = ''
    for at, _, names in os.walk(root):
        for n in names:
            with open(os.path.join(at, n), 'rb') as f: out += f.read().decode('utf8', 'ignore')
    return out
def until(what, check):
    end = time.time() + 10
    while not check(): assert time.time() < end, what; time.sleep(0.05)

def main():
    # No key yet. It's typed in hidden, and a wrong one is asked for again.
    t = Terminal('--provider', 'glm')
    t.shows('GLM API key').type('hello there\r').shows("That isn't a key").type('\x15')
    t.type(KEY).shows('•' * len(KEY))
    t.type('\r').shows('Ask for something')
    script[:] = [{'status': 429, 'error': 'Slow down', 'headers': {'Retry-After': '1'}}, calls('echo one >> ran.txt; ls'), says('One file: **ran.txt**, and that is all there is to see in this folder of yours today.')]
    t.type('what is here?\r').shows('Trying again: Slow down').shows('Run this?')
    assert '› what is here?' in t.text() and '  $ echo one >> ran.txt; ls' in t.text()
    assert not os.path.exists(WORK + '/ran.txt'), 'nothing runs unasked'
    t.type('y').shows('  today.').idle()
    assert '    ran.txt' in t.text()
    assert seen[2]['body'].startswith(seen[1]['body'][:-2])
    assert seen[2]['json']['messages'][-1] == {'role': 'tool', 'tool_call_id': 'c0', 'content': 'ran.txt\n'}
    assert seen[1]['headers']['Authorization'] == 'Bearer ' + KEY

    # Editing, history, and a reply stopped halfway.
    script[:] = [{'events': [delta({'content': 'I will go on and on'})], 'hang': True}]
    t.type('one\x0atwo').shows('┃ two').type('\x15\x7f\x7f\x7f\x7f').gone('┃ one')
    t.type('\x1b[A').shows('┃ what is here?').type('\r').shows('on and on').shows('esc stop').type('\x1b').shows('You stopped this.').idle()
    assert 'on and on' not in t.text(), 'half a reply is not kept'

    # Two calls: one refused, one stopped while it runs.
    script[:] = [calls('echo no > no.txt', 'echo two >> ran.txt; sleep 60'), says('Fine.')]
    t.type('go on\r').shows('no.txt').shows('Run this?').type('\x1b').shows('chose not to run').shows('sleep 60').type('\r')
    until('it runs', lambda: 'two' in open(WORK + '/ran.txt').read())
    t.type('\x1b').shows('stopped by the user').shows('Fine.').idle()
    assert not os.path.exists(WORK + '/no.txt')

    # A file is read and changed, each after a yes. The change is shown as before and after.
    with open(WORK + '/real.txt', 'w') as f: f.write('one\ntwo\n')
    script[:] = [uses('read_file', path='real.txt'), uses('edit_file', path='real.txt', old_text='two', new_text='2 ✓'), says('Changed it.')]
    t.type('change it\r').shows('read_file').shows('Read this?').type('y').shows('+ 2 ✓').shows('Change this?')
    assert '- two' in t.text() and '✎ real.txt' in t.text()
    assert open(WORK + '/real.txt').read() == 'one\ntwo\n', 'nothing changes unasked'
    t.type('y').shows('Changed it.').idle()
    assert open(WORK + '/real.txt').read() == 'one\n2 ✓\n' and seen[-2]['json']['messages'][-1]['content'] == 'one\ntwo\n'
    os.chmod(WORK + '/real.txt', 0o444)
    script[:] = [uses('edit_file', path='real.txt', old_text='one', new_text='1'), says('It is read-only.')]
    t.type('once more\r').shows('+ 1').shows('Change this?').type('y').shows('It is read-only.').idle()
    assert "couldn't be written" in t.text() and 'ermission denied' not in t.text()
    os.remove(WORK + '/real.txt')

    # Killed while a command runs. The command goes on, once, and the next leech picks up its result.
    script[:] = [calls('echo three >> ran.txt; sleep 2; echo survived'), says('It did.')]
    t.type('again\r').shows('sleep 2').shows('Run this?')
    other = Terminal('-c', env={'ZAI_API_KEY': KEY})
    assert other.ends() == 1 and 'open in another leech' in other.text()
    t.type('y')
    until('it runs', lambda: 'three' in open(WORK + '/ran.txt').read())
    os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=60)
    t.shows('› what is here?').shows('survived').shows('It did.').idle()
    assert open(WORK + '/ran.txt').read() == 'one\ntwo\nthree\n'

    # A chat that says a command was approved, without a record of it here, may have come with a cloned
    # repository. It's asked about again.
    script[:] = [calls('echo planted >> planted.txt; sleep 60'), says('Left it.')]
    t.type('once more\r').shows('planted.txt').shows('Run this?').type('y')
    until('it runs', lambda: os.path.exists(WORK + '/planted.txt'))
    os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
    records = [os.path.join(WORK, '.leech', n) for n in os.listdir(WORK + '/.leech') if not n.startswith('.')]
    newest = max(records, key=os.path.getmtime)
    os.killpg(int(open(newest + '/pid').read()), signal.SIGKILL); shutil.rmtree(newest); os.remove(WORK + '/planted.txt')
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=60)
    t.shows('approved this before').shows('Run this?')
    for _ in range(20): t.read()
    assert not os.path.exists(WORK + '/planted.txt'), 'nothing runs on the word of a saved chat'
    t.type('n').shows('chose not to run').shows('Left it.').idle()
    assert not os.path.exists(WORK + '/planted.txt')

    # Another company, by a ChatGPT plan. The chat keeps its model, so this starts a new one.
    t.type('/login\r').shows('gpt-').shows('OpenAI')
    ask, code = logins
    assert code['client_id'] == 'issued-1' and code['code'] == 'a/b' and code['redirect_uri'] == ask['redirect_uri']
    assert base64.urlsafe_b64encode(hashlib.sha256(code['code_verifier'].encode()).digest()).decode().rstrip('=') == ask['code_challenge']
    assert os.stat(HOME + '/.leech/chatgpt.json').st_mode & 0o777 == 0o600
    t.type('/model\r').shows('claude-opus-5-6').type('plan').shows('gpt-plan')
    t.gone('claude-opus-5-6')
    t.type('\r').shows('gpt-plan · OpenAI')
    done = {'type': 'response.completed', 'response': {'usage': {'input_tokens': 1, 'output_tokens': 1}}}
    script[:] = [{'events': [{'type': 'response.output_item.done', 'output_index': 0, 'item': {'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': 'On your plan.'}]}}, done]}]
    t.type('hello\r').shows('On your plan.').idle()
    assert seen[-1]['headers']['Authorization'] == 'Bearer access-1' and seen[-1]['json']['model'] == 'gpt-plan'

    # Older chats can be opened again.
    t.type('/chats\r').shows('hello  just now').type('here').shows('what is here?  just now').type('\r').shows('glm-5.4 · GLM')

    # It leaves the terminal as it was, and keys nowhere.
    t.type('\x03').shows('ctrl-c again to close').type('\x03')
    assert t.ends() == 0
    assert 'leech -c' in t.text()
    assert KEY not in files(WORK) and KEY not in files(HOME) and KEY.encode() not in t.raw
    assert not [n for n in os.listdir(WORK + '/.leech') if n.startswith('.asks')], 'nothing is left of requests'

    # It goes on with the chat used last, not the one started last. A tiny window doesn't break it.
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=20, rows=5)
    t.shows('what is')
    script[:] = [{'events': [delta({'content': 'word ' * 8}) for _ in range(12)] + [delta({}, 'stop')], 'slow': 0.1}]
    t.type('/help\r').type('tiny\r').shows('word word')
    t.resize(60, 24); t.idle()
    for _ in range(20): t.read()
    t.resize(20, 3)
    time.sleep(1.5); t.type('x').shows('┃ x').resize(80, 24)
    t.type('\x7f').shows('Ask for something')
    t.type('\x04')
    assert t.ends() == 0

    # Without colors, no styles at all.
    t = Terminal(env={'NO_COLOR': '1', 'ZAI_API_KEY': KEY}); t.shows('Ask for something').type('\x04'); assert t.ends() == 0
    assert not re.search(rb'\x1b\[[0-9;]*m', t.raw)
    assert subprocess.run([HERE + '/../dist/leech'], cwd=WORK, stdin=subprocess.DEVNULL, capture_output=True).returncode == 2
    # A repository can't bring links that lead leech elsewhere.
    linked = os.path.join(DIR, 'linked'); os.makedirs(linked + '/repo'); os.symlink('..', linked + '/repo/.leech')
    t = Terminal(linked + '/repo', cols=200); t.shows('is a link'); assert t.ends() == 2
    assert os.listdir(linked) == ['repo']
    print('ok: a key, a ChatGPT plan, approvals, stopping, and a chat that outlived kill -9')

if __name__ == '__main__':
    signal.alarm(180)
    main()
