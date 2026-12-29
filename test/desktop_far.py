# Drives the real desktop app, without a screen, in a folder on "another computer": the sshd and the breaking connection
# of test/far.py. It presses nothing by its place on the screen, so it runs on Linux too.
# Build it first (blood build leech.desktop.main --release -o dist/leech-desktop), then: python3 test/desktop_far.py
import sys
from far import *

PICTURES = sys.argv[1] if len(sys.argv) > 1 else None
def drive(steps, meanwhile=None):
    with open(DIR + '/steps', 'w') as f: f.write('\n'.join(steps) + '\n')
    app = subprocess.Popen([HERE + '/../dist/leech-desktop', '--drive', DIR + '/steps'], cwd=WORK, env={**ENV, 'LEECH_FONTS': HERE + '/../pkg/desktop/assets/fonts'}, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if meanwhile: meanwhile()
    said = '\n'.join(l for l in app.communicate(timeout=100)[1].split('\n') if not l.startswith('ui linux'))
    assert app.returncode == 0, said
    return said
def shot(name): return 'shot ' + PICTURES + '/' + name + '.png' if PICTURES else ''
def settings(): return json.load(open(HOME + '/.leech/desktop.json'))

def main():
    until('sshd answers', lambda: subprocess.run([BIN + '/ssh', 'box', 'true'], capture_output=True).returncode == 0)
    os.remove(HOME + '/.leech/rules.json')
    with open(HOME + '/.leech/desktop.json', 'w') as f: json.dump({'folders': [], 'welcomed': True, 'keys': [], 'side': True}, f)
    write(far('AGENTS.md'), 'Be careful on box.\n'); write(far('plan.md'), 'one\ntwo\n')
    # A Mac's login shell is zsh, which has its own name for this file.
    for f in ('.profile', '.zprofile'): write(FAR + '/' + f, 'pwd >> "$HOME/logins.txt"\n')
    name = 'box:' + FAR + '/work'
    # An sshd that isn't root's can't hand out a terminal, so here the shell gets none.
    if os.getuid(): write(BIN + '/ssh', text(BIN + '/ssh').replace('exec ', 'for a; do shift; [ "$a" = -t ] || set -- "$@" "$a"; done\nexec '), 0o755)

    # A folder that isn't there is said where it was typed. One that is opens, by its whole name.
    out = drive(['far', 'state', 'askyes', 'asktext work', 'askyes', 'state', 'asktext box:nowhere', 'askyes', 'watch 1500', 'state', shot('far-wrong'), 'asktext box:work', shot('far'), 'askyes', 'wait asked', 'state', shot('far-open')])
    assert 'Name the computer first' in out and "There's no folder nowhere there." in out and 'folder=' + name in out, out
    assert settings()['folders'] == [name]

    # It asks there, and a connection that breaks meanwhile takes nothing with it.
    def meanwhile(): started('ran.txt'); cut(); time.sleep(3); Wire.mode = 'on'
    script[:] = [uses('read_file', path='plan.md'), calls('echo a >> ran.txt; sleep 2; echo survived'), says('It did.')]
    out = drive(['use glm glm-5.4', 'wait read', 'watch 1000', 'type Go @plan.md', 'mention', 'send', 'wait waits', shot('far-asks'), 'state', 'yes', 'wait It did', 'wait idle', 'say', 'state'], meanwhile)
    assert text(far('ran.txt')) == 'a\n' and result() == 'survived\n', out
    system = seen[-1]['json']['messages'][0]['content']
    assert 'Be careful on box.' in system and FAR + '/work' in system and 'chats=1' in out and 'always=false' in out, out

    # Files there can be looked at, and a terminal opens there.
    out = drive(['wait read', 'watch 1000', 'file plan.md', 'watch 1500', 'sheet', shot('far-file'), 'terminal', 'watch 2000', shot('far-terminal'), 'reveal', 'state'])
    assert 'one' in out.split('sheet: ')[1] and text(FAR + '/logins.txt').strip().split('\n')[-1] == FAR + '/work', out

    # Always is for that folder. Going ahead with secrets isn't part of it.
    write(far('.env'), 'SECRET=1\n')
    script[:] = [calls('echo b > b.txt'), calls('echo c > c.txt'), uses('read_file', path='.env'), says('No secrets.')]
    out = drive(['wait read', 'watch 1000', 'new', 'type Always', 'send', 'wait waits', 'always', 'wait .env', 'wait waits', 'state', 'no', 'wait idle'])
    assert os.path.exists(far('b.txt')) and os.path.exists(far('c.txt')) and 'SECRET' not in seen[-1]['body'], out
    assert json.load(open(HOME + '/.leech/rules.json'))['free'] == [name]

    # With no connection the chats are still here, and nothing hangs. A deleted chat's records go there too.
    cut(); out = drive(['open Go', 'state', 'say', 'watch 1500', 'state']); Wire.mode = 'on'
    assert 'It did.' in out and "can't be reached" in out or 'was lost' in out, out
    records = os.listdir(FAR + '/.leech/calls'); assert records
    drive(['wait read', 'delete Always', 'watch 2000'])
    left = os.listdir(FAR + '/.leech/calls'); assert left and len(left) < len(records), (records, left)

    # Deleting a chat stops what it was running there.
    script[:] = [calls('echo k >> k.txt; sleep 5; echo l >> k.txt')]
    drive(['wait read', 'watch 1000', 'new', 'type Runs on', 'send', 'watch 3000', 'delete Runs on', 'watch 3000'], lambda: started('k.txt'))
    time.sleep(3); assert text(far('k.txt')) == 'k\n', 'it went on after its chat was deleted'
    assert sorted(os.listdir(FAR + '/.leech/calls')) == sorted(left)
    assert not os.path.exists(far('.leech'))
    print('ok: a folder on another computer in the desktop app, its files, a terminal there, and a connection that broke')

if __name__ == '__main__':
    signal.alarm(170)
    try: main()
    finally: hang_up('box'); daemon.terminate()
