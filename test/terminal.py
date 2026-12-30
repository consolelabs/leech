# Drives the real terminal version in a real terminal, against stand-ins for OpenAI and GLM.
# Run ./build.sh first, then: python3 test/terminal.py
import base64, fcntl, hashlib, os, pty, re, select, shutil, signal, struct, sys, termios, time
from companies import *

# ---- a terminal that remembers what it shows

class Terminal:
    last = None
    def __init__(self, *args, env={}, cols=100, rows=36):
        self.raw, self.pending, self.code, self.copied = b'', '', None, ''
        self.main, self.alt, self.full = [''], [], False
        full = {**ENV, 'TERM': 'xterm-256color', **env}
        self.pid, self.fd = pty.fork(); Terminal.last = self
        if self.pid == 0:
            os.chdir(WORK); os.execve(HERE + '/../dist/leech', ['leech', *args], full)
        self.resize(cols, rows)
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
                osc = re.match(r'\x1b\]52;c;([^\x07]*)\x07', self.pending)
                if osc: self.copied = base64.b64decode(osc[1]).decode(); self.pending = self.pending[osc.end():]; continue
                m = re.match(r'\x1b\[([0-9;?<=]*)([@-~])', self.pending)
                if not m:
                    if len(self.pending) < 60 or self.pending.startswith('\x1b]52'): return
                    raise Exception('odd escape ' + repr(self.pending[:20]))
                if m[0] == '\x1b[?1049h': self.full, self.alt, self.row, self.col = True, [' ' * self.cols for _ in range(self.rows)], 0, 0
                elif m[0] == '\x1b[?1049l': self.full = False
                elif m[2] == 'H':
                    self.row, self.col = (int(n) - 1 for n in m[1].split(';'))
                    assert self.row < 1000 and self.col < 1000
                else: assert m[2] in 'mhlJ', m[0]
                self.pending = self.pending[m.end():]; continue
            self.pending = self.pending[1:]
            if self.full:
                assert c not in '\r\n\t', 'the window scrolled'
                while len(self.alt) <= self.row: self.alt.append('')
                line = self.alt[self.row].ljust(self.col)
                self.alt[self.row] = line[:self.col] + c + line[self.col + 1:]
                self.col += 1
            elif c == '\n': self.main.append('')
            elif c != '\r': self.main[-1] += c
    def resize(self, cols, rows):
        self.cols, self.rows = cols, rows
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
        self.alt = [l[:cols].ljust(cols) for l in self.alt[:rows]]
    def text(self): return '\n'.join(l.rstrip() for l in (self.alt[:self.rows] if self.full else self.main))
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
        return self
    def idle(self): return self.gone('esc stop')
    def type(self, keys): os.write(self.fd, keys.encode()); return self
    # A click, or a drag with the button held, at the first place that says `words`.
    def mouse(self, words, to=None):
        at = lambda w: next((i, l.index(w)) for i, l in enumerate(self.alt) if w in l)
        (y, x), end = at(words), at(to) if to else None
        self.type('\x1b[<0;%d;%dM' % (x + 1, y + 1))
        if end: y, x = end[0], end[1] + len(to) - 1; self.type('\x1b[<32;%d;%dM' % (x + 1, y + 1))
        return self.type('\x1b[<0;%d;%dm' % (x + 1, y + 1))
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
# Reads on while it waits: on a Mac, leech stops when nobody reads what it draws.
def until(what, check):
    end = time.time() + 10
    while not check():
        assert time.time() < end, what
        Terminal.last.read() if Terminal.last else time.sleep(0.05)

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')

def main():
    # No key yet. It's typed in hidden, and it's only kept if someone says so.
    t = Terminal('--provider', 'glm')
    t.shows('GLM API key').shows('It goes only to GLM').type('hello there\r').shows("That isn't a key").type('\x15')
    t.type(KEY).shows('•' * len(KEY)).type('\r').shows('Keep this key?').type('\x1b[B\r').shows('Connected.').shows('Ask for something').shows('glm-5.4 · GLM')
    assert '███████' in t.text() and 'Tip' in t.text(), 'the start screen'
    script[:] = [{'status': 429, 'error': 'Slow down', 'headers': {'Retry-After': '1'}}, calls('echo one >> ran.txt; ls'), says('One file: **ran.txt**, and that is all there is to see here. It ends here.')]
    t.type('what is here?\r').shows('Trying again: Slow down').shows('Run this?')
    assert '┃  what is here?' in t.text() and '  $ echo one >> ran.txt; ls' in t.text() and '███████' not in t.text()
    assert not os.path.exists(WORK + '/ran.txt'), 'nothing runs unasked'
    t.type('y').shows('It ends here.').idle()
    assert '    ran.txt' in t.text()
    assert seen[2]['body'].startswith(seen[1]['body'][:-2])
    assert seen[2]['json']['messages'][-1] == {'role': 'tool', 'tool_call_id': 'c0', 'content': 'ran.txt\n'}
    assert seen[1]['headers']['Authorization'] == 'Bearer ' + KEY
    system = seen[1]['json']['messages'][0]['content']
    assert system.startswith('You are leech') and WORK in system and 'terminal' in system
    assert 'reasoning_effort' not in seen[1]['json']

    # Editing, history, and a reply stopped halfway.
    script[:] = [{'events': [delta({'content': 'I will go on and on'})], 'hang': True}]
    t.type('one\x0atwo').shows('┃  two').type('\x15\x7f\x7f\x7f\x7f').gone('┃  one')
    t.type('\x1b[A').shows('┃  what is here?').type('\r').shows('on and on').shows('esc stop').type('\x1b').shows('You stopped this.').idle()
    assert 'on and on' not in t.text(), 'half a reply is not kept'

    # Two calls: one refused, one stopped while it runs.
    script[:] = [calls('echo no > no.txt', 'echo two >> ran.txt; sleep 60'), says('Fine.')]
    t.type('go on\r').shows('no.txt').shows('Run this?').type('\x1b').shows('chose not to run').shows('sleep 60').type('\r')
    until('it runs', lambda: 'two' in open(WORK + '/ran.txt').read())
    t.type('\x1b').shows('stopped by the user').shows('Fine.').idle()
    assert not os.path.exists(WORK + '/no.txt')

    # Hints: a command by part of its name, then how hard to think, which the next request says.
    t.type('/eff').shows('Set how hard it thinks').type('\r').shows('How hard should it think?').type('hi\r').shows('· high')
    script[:] = [says('Harder.')]
    t.type('think\r').shows('Harder.').idle()
    assert seen[-1]['json']['reasoning_effort'] == 'high'
    t.type('\x14').shows('· max')
    script[:] = [says('Hardest.')]
    t.type('more\r').shows('Hardest.').idle()
    assert seen[-1]['json']['reasoning_effort'] == 'max'

    # A file and a picture go along once they're picked. Something that only looks like one doesn't.
    os.makedirs(WORK + '/notes'); open(WORK + '/notes/plan.md', 'w').write('first\nsecond\nthird\n')
    open(WORK + '/dot.png', 'wb').write(PNG)
    os.makedirs(WORK + '/.claude/skills/tidy'); open(WORK + '/.claude/skills/tidy/SKILL.md', 'w').write('---\nname: tidy\ndescription: Tidies a folder\n---\nSweep it.\n')
    script[:] = [says('Got them.')]
    t.type('see @pla').shows('notes/plan.md').type('\t').shows('see @notes/plan.md').type("'" + WORK + "/dot.png'")
    t.shows('@dot.png').type('\x1b[200~' + WORK + '/dot.png\x1b[201~').shows('@dot.png @dot.png').type('and @nobody ')
    t.type('$ti').shows('Tidies a folder').type('\r').type('\r').shows('Got them.').idle()
    said = seen[-1]['json']['messages'][-1]['content']
    assert said[0] == {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + base64.b64encode(PNG).decode()}}, said[0]
    assert said[1]['text'] == '<file name="notes/plan.md">\nfirst\nsecond\nthird\n\n</file>'
    assert said[2]['text'].startswith('<skill name="tidy">') and 'Sweep it.' in said[2]['text'] and '.claude/skills/tidy' in said[2]['text']
    assert said[-1]['text'].startswith('see @notes/plan.md') and '@nobody' in said[-1]['text'] and len(said) == 4
    assert 'file notes/plan.md' in t.text() and 'skill tidy' in t.text()

    # Another model of the same company takes over from the next message. It can't look at pictures, so it's told there was one.
    count = len(seen)
    t.type('/models glm-5.3\r').shows('glm-5.3 answers from your next message.').shows('glm-5.3 · GLM')
    assert len(seen) == count
    script[:] = [says('I took over.')]
    t.type('who are you?\r').shows('From here on, glm-5.3 answers.').shows('I took over.').idle()
    assert seen[-1]['json']['model'] == 'glm-5.3' and 'image_url' not in seen[-1]['body'] and 'this one was left out' in seen[-1]['body']
    assert seen[-1]['json']['tools'] == seen[count - 1]['json']['tools']
    script[:] = [says('And back.')]
    t.type('/models glm-5.4\r').shows('glm-5.4 · GLM').type('and now?\r').shows('And back.').idle()
    assert seen[-1]['json']['model'] == 'glm-5.4' and said in [m['content'] for m in seen[-1]['json']['messages']], 'the picture is back'

    # A command of one's own: it runs unasked, and the model sees it with the next message.
    count = len(seen)
    t.type('!').shows('Run a command yourself').type('echo mine; echo more >> own.txt\r').shows('    mine').idle()
    assert len(seen) == count and open(WORK + '/own.txt').read() == 'more\n'
    script[:] = [says('I see it.')]
    t.type('see?\r').shows('I see it.').idle()
    assert seen[-1]['json']['messages'][-1]['content'] == '<ran_by_user command="echo mine; echo more >> own.txt">\nmine\n\n</ran_by_user>\n\nsee?'

    # A command someone wrote in a file, with words after it.
    os.makedirs(WORK + '/.claude/commands'); open(WORK + '/.claude/commands/greet.md', 'w').write('---\ndescription: Says hello\n---\nSay hello to $ARGUMENTS.\n')
    t.type('/skills\r').shows('/greet').type('\x1b').gone('/greet')
    script[:] = [says('Hello, Ada.')]
    t.type('/gre').shows('Says hello').type('\tAda\r').shows('Hello, Ada.').idle()
    assert seen[-1]['json']['messages'][-1]['content'] == 'Say hello to Ada.'

    # How much the chat holds, scrolling, and copying with the mouse.
    script[:] = [{'events': [delta({'content': '\n\n'.join('line %d' % i for i in range(60))}), delta({}, 'stop'), {'choices': [], 'usage': {'prompt_tokens': 12000, 'completion_tokens': 400}}]}]
    t.type('count\r').shows('line 59').shows('12.4k (1%)').idle()
    assert 'line 1\n' not in t.text()
    for _ in range(12): t.type('\x1b[<64;10;10M')
    t.shows('more lines, end goes there').type('\x1b[F').shows('line 59')
    t.mouse('line 58', 'line 59').shows('Copied.')
    assert t.copied == 'line 58\n\nline 59', repr(t.copied)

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

    # Without being told to ask, it goes ahead, except with secrets. /ask and Always last beyond the chat.
    os.remove(HOME + '/.leech/rules.json')
    open(WORK + '/.env', 'w').write('SECRET=1\n')
    free = Terminal(env={'ZAI_API_KEY': KEY}); free.shows('Ask for something')
    assert 'asks first' not in free.text()
    script[:] = [calls('echo free > free.txt'), uses('read_file', path='.env'), says('Left the secrets.')]
    free.type('go ahead\r').shows('Read this?').shows('.env')
    assert 'Always' not in free.text(), 'there is no always for secrets'
    assert open(WORK + '/free.txt').read() == 'free\n'
    free.type('\x1b[C\r').shows('Left the secrets.').idle()
    assert 'SECRET' not in seen[-1]['body']
    free.type('/ask\r').shows('It asks before commands and changes.').shows('asks first').type('\x04'); assert free.ends() == 0
    assert json.load(open(HOME + '/.leech/rules.json'))['asks'] == 'Changes'
    os.remove(WORK + '/free.txt'); os.remove(WORK + '/.env'); ask_first(HOME)

    # Killed while a command runs. The command goes on, once, and the next leech picks up its result.
    script[:] = [calls('echo three >> ran.txt; sleep 2; echo survived'), says('It did.')]
    t.type('again\r').shows('sleep 2').shows('Run this?')
    other = Terminal('-c', env={'ZAI_API_KEY': KEY})
    assert other.ends() == 1 and 'open in another leech' in other.text()
    t.type('y')
    until('it runs', lambda: 'three' in open(WORK + '/ran.txt').read())
    os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=60)
    t.shows('┃  again').shows('survived').shows('It did.').idle()
    assert open(WORK + '/ran.txt').read() == 'one\ntwo\nthree\n'

    # The same for a command of one's own: it isn't run again, and its output still arrives.
    t.type('!echo four >> ran.txt; sleep 2; echo still here\r')
    until('it runs', lambda: 'four' in open(WORK + '/ran.txt').read())
    os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=60)
    t.shows('    still here').idle()
    assert open(WORK + '/ran.txt').read() == 'one\ntwo\nthree\nfour\n'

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
    t.shows('approved this').shows('Run this?')
    for _ in range(20): t.read()
    assert not os.path.exists(WORK + '/planted.txt'), 'nothing runs on the word of a saved chat'
    t.type('n').shows('chose not to run').shows('Left it.').idle()
    assert not os.path.exists(WORK + '/planted.txt')

    # The same where leech goes ahead by itself: opening a chat runs nothing that was waiting in it, one yes is
    # for one call, and a chat that stopped halfway doesn't go on to run things either.
    script[:] = [calls('echo a >> planted.txt', 'echo b >> planted.txt'), says('Left those too.')]
    t.type('and more\r').shows('echo a').shows('Run this?')
    def again(t):
        os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
        os.remove(HOME + '/.leech/rules.json')
        t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=60); t.shows('Run this?')
        for _ in range(20): t.read()
        assert not os.path.exists(WORK + '/planted.txt'), 'nothing runs because a chat was opened'
        return t
    t = again(t); t.type('y').shows('echo b')
    until('it runs', lambda: os.path.exists(WORK + '/planted.txt'))
    t.shows('Run this?')
    for _ in range(20): t.read()
    assert open(WORK + '/planted.txt').read() == 'a\n', 'one yes is for one call'
    t.type('n').shows('Left those too.').idle(); os.remove(WORK + '/planted.txt'); ask_first(HOME)
    script[:] = [{'events': [delta({'content': 'Hmm'})], 'hang': True}, calls('echo c >> planted.txt'), says('Not that one.')]
    t.type('halfway\r').shows('Hmm')
    t = again(t); t.type('n').shows('Not that one.').idle(); ask_first(HOME)
    script[:] = [calls('echo d >> planted.txt'), says('Went ahead.')]
    os.remove(HOME + '/.leech/rules.json')
    t.type('\x04'); assert t.ends() == 0
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=60); t.shows('Not that one.').type('go\r').shows('Went ahead.').idle()
    assert open(WORK + '/planted.txt').read() == 'd\n'; os.remove(WORK + '/planted.txt'); ask_first(HOME)

    # Models are offered by company, once it's connected, and can be turned off.
    t.type('/models\r').shows('Pick a model').shows('glm-5.3-flash')
    assert 'claude-opus' not in t.text(), 'only connected companies'
    t.type('\x0f').shows('Models that are offered').shows('● glm-5.3-flash').type('flash').gone('● glm-5.4').type('\r').shows('○ glm-5.3-flash')
    t.type('\x1b').gone('Models that are offered').type('/models\r').shows('Pick a model').shows('glm-5.3')
    assert 'glm-5.3-flash' not in t.text()
    t.type('\x18').shows('Connect a company').shows('ZAI_API_KEY in your shell').shows('○ Claude').type('\x1b').gone('Connect a company')

    # Another company, by a ChatGPT plan, goes on with this chat, and gets all of it but what the other one thought.
    t.type('/login\r').shows('gpt-').shows('OpenAI')
    ask, code = logins
    assert code['client_id'] == 'issued-1' and code['code'] == 'a/b' and code['redirect_uri'] == ask['redirect_uri']
    assert base64.urlsafe_b64encode(hashlib.sha256(code['code_verifier'].encode()).digest()).decode().rstrip('=') == ask['code_challenge']
    assert os.stat(HOME + '/.leech/chatgpt.json').st_mode & 0o777 == 0o600
    t.type('/model\r').shows('Pick a model').shows('glm-5.4').type('plan').shows('gpt-plan')
    t.gone('glm-5.4')
    t.type('\r').shows('gpt-plan · OpenAI')
    done = {'type': 'response.completed', 'response': {'usage': {'input_tokens': 1, 'output_tokens': 1}}}
    script[:] = [{'events': [{'type': 'response.output_item.done', 'output_index': 0, 'item': {'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': 'On your plan.'}]}}, done]}]
    t.type('over to you\r').shows('From here on, gpt-plan answers.').shows('On your plan.').idle()
    assert seen[-1]['headers']['Authorization'] == 'Bearer access-1' and seen[-1]['json']['model'] == 'gpt-plan'
    told = seen[-1]['json']['input']
    ran = [i['call_id'] for i in told if i['type'] == 'function_call']; came = [i['call_id'] for i in told if i['type'] == 'function_call_output']
    assert ran and ran == came and len(set(ran)) == len(ran) and 'Went ahead.' in seen[-1]['body'] and 'Better look.' not in seen[-1]['body']
    # Back with the first, its own thinking is there again. A chat that's opened again asks for the same.
    script[:] = [says('Back with GLM.')]
    t.type('/models glm/glm-5.4\r').shows('sends this whole chat to GLM.').type('and back\r').shows('Back with GLM.').idle()
    assert seen[-1]['json']['model'] == 'glm-5.4' and 'Better look.' in seen[-1]['body'] and 'On your plan.' in seen[-1]['body']
    # A new chat starts with whoever was picked last.
    script[:] = [{'events': [{'type': 'response.output_item.done', 'output_index': 0, 'item': {'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': 'On your plan.'}]}}, done]}]
    t.type('/models openai/gpt-plan\r').shows('sends this whole chat to OpenAI.').type('/new\r').gone('and back').shows('gpt-plan · OpenAI').type('hello\r').shows('On your plan.').idle()
    assert len(seen[-1]['json']['input']) < len(told)

    # Older chats can be opened again, from the list or from the top.
    t.type('/chats\r').shows('Chats in this folder').type('here').gone('● hello').type('\r').shows('glm-5.4 · GLM')
    t.mouse(' hello').shows('gpt-plan · OpenAI').mouse('what is here').shows('glm-5.4 · GLM')

    # It leaves the terminal as it was, and keys nowhere.
    t.type('\x03').shows('ctrl-c again to close').type('\x03')
    assert t.ends() == 0
    assert not t.full and t.text().strip() == 'Go on with this chat: leech -c'
    assert KEY not in files(WORK) and KEY not in files(HOME) and KEY.encode() not in t.raw
    assert not [n for n in os.listdir(WORK + '/.leech') if n.startswith('.asks')], 'nothing is left of requests'

    # Kept, a key is in a file only this user can read. Disconnecting takes it out again.
    t = Terminal('--provider', 'deepseek')
    t.shows('DeepSeek API key').type(KEY + '\r').shows('Keep this key?').type('\r').shows('Connected.')
    assert KEY in open(HOME + '/.leech/keys.json').read() and os.stat(HOME + '/.leech/keys.json').st_mode & 0o777 == 0o600
    t.type('\x10').shows('Commands').type('connect').shows('/connect').type('\r').shows('● DeepSeek').type('deepseek\r').shows('Disconnect').type('disc\r').shows('is disconnected')
    assert KEY not in files(HOME)
    t.type('\x03\x03'); assert t.ends() == 0

    # It goes on with the chat used last, not the one started last. A tiny window doesn't break it.
    t = Terminal('-c', env={'ZAI_API_KEY': KEY}, cols=20, rows=5)
    t.shows('Back with GLM.')
    script[:] = [{'events': [delta({'content': 'word ' * 8}) for _ in range(12)] + [delta({}, 'stop')], 'slow': 0.1}]
    t.type('tiny\r').shows('word word')
    t.resize(60, 24); t.idle()
    for _ in range(20): t.read()
    t.resize(20, 3)
    time.sleep(1.5); t.type('x').shows('┃  x'); t.resize(80, 24)
    t.type('\x7f').shows('Say something')
    t.type('\x04')
    assert t.ends() == 0

    # Without colors, no styles at all.
    t = Terminal(env={'NO_COLOR': '1', 'ZAI_API_KEY': KEY}); t.shows('Ask for something').type('\x04'); assert t.ends() == 0
    assert not re.search(rb'\x1b\[[0-9;]+m', t.raw.replace(b'\x1b[0m', b''))
    assert subprocess.run([HERE + '/../dist/leech'], cwd=WORK, stdin=subprocess.DEVNULL, capture_output=True).returncode == 2
    # A repository can't bring links that lead leech elsewhere, and its AGENTS.md can't be one.
    linked = os.path.join(DIR, 'linked'); os.makedirs(linked + '/repo'); os.symlink('..', linked + '/repo/.leech')
    t = Terminal(linked + '/repo', cols=200); t.shows('is a link'); assert t.ends() == 2
    assert os.listdir(linked) == ['repo']
    os.makedirs(linked + '/other'); open(DIR + '/secret', 'w').write('do not send'); os.symlink('../../secret', linked + '/other/AGENTS.md')
    script[:] = [says('Hi.')]
    t = Terminal('--provider', 'glm', linked + '/other', env={'ZAI_API_KEY': KEY}); t.shows('Ask for something').type('hi\r').shows('Hi.').idle().type('\x04'); assert t.ends() == 0
    assert 'do not send' not in seen[-1]['body']
    print('ok: a key, a ChatGPT plan, approvals, hints, files, pictures, models, and a chat that outlived kill -9')

if __name__ == '__main__':
    signal.alarm(180)
    main()
