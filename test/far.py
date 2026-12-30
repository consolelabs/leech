# Drives the real terminal version in a folder on "another computer": a real sshd on this one, with a home folder of its
# own, reached through a proxy that can cut or freeze the connection.
# Run ./build.sh first, then: python3 test/far.py. It needs sshd.
import getpass, os, shutil, subprocess
# ssh takes no socket with a path over 104 bytes, and a Mac's own temporary folder is already half of that.
os.environ['TMPDIR'] = '/tmp'
from terminal import *

FAR = os.path.join(DIR, 'far')
os.makedirs(FAR + '/work'); os.makedirs(FAR + '/.leech/bin')
SSHD = shutil.which('sshd') or '/usr/sbin/sshd'

def free_port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]

class Wire(socketserver.StreamRequestHandler):
    mode, open_ones = 'on', set()
    def handle(self):
        if Wire.mode == 'cut': return
        to = socket.create_connection(('127.0.0.1', SSH_PORT)); Wire.open_ones.add(to); Wire.open_ones.add(self.connection)
        ends = {self.connection: to, to: self.connection}
        try:
            while True:
                for s in select.select(list(ends), [], [])[0]:
                    data = s.recv(65536)
                    if not data: return
                    # Mute: what's asked still arrives, and the answer doesn't.
                    if Wire.mode == 'mute' and s is to: continue
                    ends[s].sendall(data)
        except (OSError, ValueError): pass
        finally: to.close()
def cut():
    Wire.mode = 'cut'
    for s in list(Wire.open_ones):
        try: s.shutdown(socket.SHUT_RDWR)
        except OSError: pass
    Wire.open_ones.clear()

SSH_PORT = free_port()
wire = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Wire); wire.daemon_threads = True
threading.Thread(target=wire.serve_forever, daemon=True).start()
def write(path, text, mode=0o600):
    with open(path, 'w') as f: f.write(text)
    os.chmod(path, mode)
for name in ('host', 'mine'): subprocess.run(['ssh-keygen', '-q', '-t', 'ed25519', '-N', '', '-f', DIR + '/' + name], check=True)
shutil.copy(DIR + '/mine.pub', DIR + '/allowed')
# A login script that talks, as many do.
write(FAR + '/.bashrc', 'echo Welcome to box\n')
write(DIR + '/sshd', f'''Port {SSH_PORT}
ListenAddress 127.0.0.1
HostKey {DIR}/host
AuthorizedKeysFile {DIR}/allowed
StrictModes no
UsePAM no
PidFile none
SetEnv HOME={FAR}
''')
daemon = subprocess.Popen([SSHD, '-D', '-e', '-f', DIR + '/sshd'], stderr=open(DIR + '/sshd.log', 'w'))
host_key = open(DIR + '/host.pub').read()
write(DIR + '/known', f'box {host_key}')
write(DIR + '/ssh_config', f'''Host box
  HostKeyAlias box
Host stranger
  HostKeyAlias stranger
Host *
  HostName 127.0.0.1
  Port {wire.server_address[1]}
  User {getpass.getuser()}
  IdentityFile {DIR}/mine
  IdentitiesOnly yes
  UserKnownHostsFile {DIR}/known
  GlobalKnownHostsFile /dev/null
''')
# ssh looks for its settings in the real home folder, whatever HOME says.
write(BIN + '/ssh', f'#!/bin/sh\nexec {shutil.which("ssh")} -F {DIR}/ssh_config "$@"\n', 0o755)
# The answer can be held back, to break the connection after a request arrived.
def install():
    shutil.copy(HERE + '/../dist/leech-hand', FAR + '/hand')
    write(FAR + '/.leech/bin/leech-hand', f'#!/bin/sh\nsaid=$({FAR}/hand "$@")\n[ -e {DIR}/slow ] && sleep 2\nprintf "%s\\n" "$said"\n', 0o755)
install()

ENV['ZAI_API_KEY'] = KEY
def far(name): return FAR + '/work/' + name
def text(path):
    with open(path) as f: return f.read()
def kill(t): os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
def started(name): until(name + ' is there', lambda: os.path.exists(far(name)))
def hang_up(host): subprocess.run([BIN + '/ssh', '-S', HOME + '/.leech/ssh/' + hashlib.sha256(host.encode()).hexdigest()[:12], '-O', 'exit', host], capture_output=True)
def result(): return seen[-1]['json']['messages'][-1]['content']

def main():
    until('sshd answers', lambda: subprocess.run([BIN + '/ssh', 'box', 'true'], capture_output=True).returncode == 0)
    os.remove(HOME + '/.leech/rules.json')  # it goes ahead by itself here, and still asks there
    write(far('AGENTS.md'), 'Be careful on box.\n'); write(far('plan.md'), 'one\ntwo\n'); write(far('.env'), 'SECRET=1\n')
    os.symlink('.env', far('settings')); os.makedirs(far('.claude/skills/tidy'))
    write(far('.claude/skills/tidy/SKILL.md'), '---\nname: tidy\ndescription: Tidies a folder\n---\nSweep it.\n')

    # The chat is about the folder there: its files, skills and AGENTS.md. A picture can come from here.
    t = Terminal('box:work'); t.shows('Ask for something').shows('box:~/work').shows('asks first')
    open(DIR + '/dot.png', 'wb').write(PNG)
    script[:] = [uses('read_file', path='plan.md'), uses('read_file', path='settings'), says('Left it.')]
    t.type('see @pla').shows('plan.md').type('\t').type("'" + DIR + "/dot.png'").shows('dot.png').type('$ti').shows('Tidies a folder').type('\r').type('\r')
    t.shows('Read this on box?')
    said, system = seen[0]['json']['messages'][-1]['content'], seen[0]['json']['messages'][0]['content']
    assert FAR + '/work' in system and 'Be careful on box.' in system and 'on box, reached with ssh' in system
    assert any('<file name="plan.md">\none\ntwo\n' in p.get('text', '') for p in said) and any('Sweep it.' in p.get('text', '') for p in said)
    assert any(p['type'] == 'image_url' and base64.b64encode(PNG).decode() in p['image_url']['url'] for p in said)
    assert result() == 'one\ntwo\n', 'a file in the folder is read without asking'
    t.type('n').shows('Left it.').idle()
    assert 'SECRET' not in seen[-1]['body'], 'a link to .env asks'
    # Another model goes on in the same folder there.
    script[:] = [uses('read_file', path='plan.md'), says('Same folder.')]
    t.type('/models glm-5.3\r').shows('glm-5.3 · GLM').type('who are you?\r').shows('From here on, glm-5.3 answers.').shows('Same folder.').idle()
    assert result() == 'one\ntwo\n' and seen[-1]['json']['model'] == 'glm-5.3' and seen[-1]['json']['tools'] == seen[0]['json']['tools'] and 'Be careful on box.' in seen[-1]['body']
    t.type('/models glm-5.4\r').shows('glm-5.4 · GLM')

    # A command asks, although it wouldn't here. The connection breaks while it runs, and the result still arrives.
    script[:] = [calls('echo a >> ran.txt; sleep 2; echo survived'), says('It did.')]
    t.type('go\r').shows('sleep 2').shows('Run this on box?')
    assert not os.path.exists(far('ran.txt')), 'nothing runs unasked'
    t.type('y'); started('ran.txt'); cut(); t.shows('Trying again'); time.sleep(2); Wire.mode = 'on'
    t.shows('It did.').idle(); assert result() == 'survived\n' and text(far('ran.txt')) == 'a\n'

    # Approved with no connection: it runs once there is one.
    script[:] = [calls('echo b >> ran.txt; echo late'), says('Better late.')]
    t.type('again\r').shows('echo late').shows('Run this on box?'); cut(); t.type('y').shows('Trying again')
    assert text(far('ran.txt')) == 'a\n'
    Wire.mode = 'on'; t.shows('Better late.').idle(); assert result() == 'late\n' and text(far('ran.txt')) == 'a\nb\n'

    # It arrives there and the answer doesn't, so it's sent again. It still runs once.
    script[:] = [calls('echo c >> ran.txt; echo heard'), says('Once only.')]
    write(DIR + '/slow', '')
    t.type('lost\r').shows('echo heard').shows('Run this on box?').type('y'); until('it ran', lambda: text(far('ran.txt')) == 'a\nb\nc\n')
    cut(); os.remove(DIR + '/slow'); t.shows('Trying again'); Wire.mode = 'on'
    t.shows('Once only.').idle(); assert result() == 'heard\n' and text(far('ran.txt')) == 'a\nb\nc\n'

    # The connection goes quiet without closing, as when a laptop changes networks. That takes ssh 15 seconds to notice.
    script[:] = [calls('echo q >> quiet.txt; sleep 1; echo back'), says('Back again.')]
    t.type('quiet\r').shows('echo back').shows('Run this on box?').type('y'); started('quiet.txt'); Wire.mode = 'mute'
    t.shows('Trying again', 40); Wire.mode = 'on'; t.shows('Back again.').idle(); assert result() == 'back\n' and text(far('quiet.txt')) == 'q\n'

    # Stopped there. And stopped before it could get there, so it never starts.
    script[:] = [calls('echo d >> ran.txt; sleep 60; echo e >> ran.txt'), says('Stopped.')]
    t.type('stop\r').shows('sleep 60').shows('Run this on box?').type('y'); until('it runs', lambda: 'd' in text(far('ran.txt')))
    t.type('\x1b').shows('Stopped.').idle(); assert 'stopped by the user' in result()
    script[:] = [calls('echo never >> never.txt'), says('Not run.')]
    t.type('early\r').shows('never.txt').shows('Run this on box?'); cut(); t.type('y').shows('Trying again').type('\x1b').shows('Stopping it on box'); Wire.mode = 'on'
    t.shows('Not run.').idle(); assert 'before it started' in result()
    # With no connection at all, stopping twice gives up on it.
    script[:] = [calls('echo never >> never.txt'), says('Gave up.')]
    t.type('twice\r').shows('Run this on box?'); cut(); t.type('y').shows('Trying again').type('\x1b').shows('Stopping it on box').type('\x1b')
    t.shows('Gave up.').idle(); assert 'stopped waiting for box' in result(); Wire.mode = 'on'
    time.sleep(1); assert not os.path.exists(far('never.txt'))

    # Killed while a command runs. The next leech picks up the result, without running it again.
    script[:] = [calls('echo f >> f.txt; sleep 2; echo alive'), says('It lived.')]
    t.type('kill\r').shows('sleep 2').shows('Run this on box?').type('y'); started('f.txt'); kill(t)
    t = Terminal('-c', 'box:work'); t.shows('It lived.').idle(); assert result() == 'alive\n' and text(far('f.txt')) == 'f\n'
    # Killed before it got there: it's asked about again.
    script[:] = [calls('echo g >> g.txt'), says('Left out.')]
    t.type('gone\r').shows('g.txt').shows('Run this on box?'); cut(); t.type('y').shows('Trying again'); kill(t); Wire.mode = 'on'
    t = Terminal('-c', 'box:work'); t.shows('no record of it there').shows('Run this on box?').type('n').shows('Left out.').idle()
    assert not os.path.exists(far('g.txt'))

    # A command of one's own runs there too.
    t.type('!echo h >> h.txt; sleep 1; pwd\r'); started('h.txt'); cut(); t.shows('Trying again'); Wire.mode = 'on'
    t.shows('    ' + FAR + '/work').idle(); assert text(far('h.txt')) == 'h\n'

    # A leech there that's gone for a moment: nothing is lost, and enter tries again.
    os.rename(FAR + '/.leech/bin', FAR + '/.leech/away'); t.type('!echo k > k.txt; echo there\r').shows("leech isn't on box yet").shows('enter try again')
    os.rename(FAR + '/.leech/away', FAR + '/.leech/bin'); t.type('\r').shows('    there').idle(); assert text(far('k.txt')) == 'k\n'

    # Always is for this folder there, never for secrets, and /ask takes back only that.
    script[:] = [calls('echo i > i.txt'), calls('echo j > j.txt'), calls('cat .env'), says('No secrets.')]
    t.type('always\r').shows('i.txt').shows('Run this on box?').type('a').shows('cat .env').shows('Run this on box?')
    assert text(far('j.txt')) == 'j\n' and 'Always' not in t.text().split('Run this on box?')[1]
    t.type('n').shows('No secrets.').idle()
    assert json.load(open(HOME + '/.leech/rules.json')) == {'asks': 'Secrets', 'free': ['box:' + FAR + '/work']}

    # A chat that's moved is a file here, not there. It asks again, even though Always was picked for the folder.
    os.mkdir(HOME + '/Downloads'); assert 'asks first' not in t.text()
    t.type('/export\r').shows('Saved as').type('/export saved\r').shows('saved.leech')
    os.rename(HOME + '/Downloads/' + os.listdir(HOME + '/Downloads')[0], HOME + '/Downloads/moved.leech')
    assert os.path.exists(HOME + '/saved.leech') and not [p for _, _, names in os.walk(FAR) for p in names if p.endswith('.leech')]
    code = "for (const n of ['m', 'o']) await tools.computer_shell({ command: 'echo ' + n + ' > ' + n + '.txt' })"
    by_script = {'events': [delta({'tool_calls': [{'index': 0, 'id': 's0', 'type': 'function', 'function': {'name': 'script', 'arguments': json.dumps({'code': code})}}]}, 'tool_calls')]}
    script[:] = [calls('echo l > l.txt'), by_script, says('Moved in.')]
    t.type('/import\r').shows('moved.leech').type('\r').shows('moved here').shows('asks first').type('go on\r').shows('l.txt').shows('Run this on box?')
    for _ in range(20): t.read()
    assert not os.path.exists(far('l.txt')), 'nothing runs unasked'
    note = seen[-1]['json']['messages'][-1]['content']
    assert 'on box, reached with ssh' in note and 'in the folder ' + FAR + '/work' in note, note
    # So do the calls of a script.
    t.type('y').shows('echo m > m.txt').shows('Run this on box?')
    for _ in range(20): t.read()
    assert text(far('l.txt')) == 'l\n' and not os.path.exists(far('m.txt'))
    t.type('a').shows('Moved in.').idle(); assert text(far('m.txt')) == 'm\n' and text(far('o.txt')) == 'o\n' and 'asks first' not in t.text()
    # One from there that's opened in a folder here works here.
    h = Terminal(); script[:] = [calls('echo n > n.txt'), says('Here now.')]
    h.shows('Ask for something').type('/import ~/saved.leech\r').shows('moved here').shows('asks first').type('go on\r').shows('n.txt').shows('Run this?').type('y').shows('Here now.').idle()
    assert text(WORK + '/n.txt') == 'n\n' and not os.path.exists(far('n.txt')) and 'reached with ssh' not in seen[-1]['json']['messages'][-3]['content']
    h.type('\x04'); assert h.ends() == 0

    t.type('/ask\r').shows('It asks before commands and changes.').shows('asks first').type('\x04'); assert t.ends() == 0
    assert json.load(open(HOME + '/.leech/rules.json')) == {'asks': 'Secrets', 'free': []}
    assert t.text().strip().endswith('leech -c box:work')

    # Nothing of leech's is left in the folder, chats are only here, and other people can't read them.
    assert not os.path.exists(far('.leech')) and 'Better late' not in files(FAR) and KEY not in files(FAR)
    chats = HOME + '/.leech/far'
    assert os.stat(chats).st_mode & 0o77 == 0 and not [n for d in os.listdir(chats) for n in os.listdir(chats + '/' + d) if n.startswith('.asks')]

    # What goes wrong is said in words.
    def fails(*args):
        t = Terminal(*args, cols=300); assert t.ends() == 1, t.text(); return t.text()
    assert "There's no folder nowhere there." in fails('box:nowhere')
    assert "isn't a computer" in fails('a;b:work')
    write(FAR + '/.leech/bin/leech-hand', '#!/bin/sh\necho usage >&2; exit 2\n', 0o755); assert 'too old' in fails('box:work')
    os.remove(FAR + '/.leech/bin/leech-hand'); assert "leech isn't on box yet" in fails('box:work')
    install()
    # A computer that isn't known yet: ssh asks, and the answer reaches it.
    hang_up('box')
    t = Terminal('stranger:work', cols=200); t.shows('continue connecting').type('yes\r').shows('Ask for something').type('\x04'); assert t.ends() == 0
    print('ok: a folder on another computer, over ssh that broke, froze and came back')

if __name__ == '__main__':
    signal.alarm(240)
    try: main()
    finally:
        hang_up('stranger')
        daemon.terminate()
