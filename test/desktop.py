# Drives the real desktop app without a screen, against stand-ins for the companies.
# Build it first (see README.md), then: python3 test/desktop.py [folder for pictures]
import json, shutil, sys
from companies import *

PICTURES = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else DIR

def drive(steps, env={}, args=[]):
    with open(DIR + '/steps', 'w') as f: f.write('\n'.join(steps) + '\n')
    ran = subprocess.run([HERE + '/../dist/leech-desktop', '--drive', DIR + '/steps', *args], cwd=WORK, env={**ENV, 'LEECH_FONTS': HERE + '/../pkg/desktop/assets/fonts', **env}, capture_output=True, text=True, timeout=120)
    assert ran.returncode == 0, ran.stderr
    return ran.stderr
def shot(name): return 'shot %s/%s.png' % (PICTURES, name)

SAMPLE = '''Two things keep it slow:

1. **Every request** opens a new connection, in `pool.rs`.
2. The cache is never warm. See [the notes](https://example.com/notes).

```rust
fn connect(url: &str) -> Result<Conn> {
    // Reuse one if there is one.
    POOL.get(url).unwrap_or_else(|| Conn::open(url, 30))
}
```

| Step | Before | After |
| --- | --- | --- |
| Connect | 84 ms | 2 ms |
| Read | 12 ms | 12 ms |

> Measured on this Mac, not on the server.'''

def presses():
    # Real clicks and keys, from the first step to an answer, in a home of its own.
    home = DIR + '/other-home'; os.makedirs(home)
    script[:] = [calls('echo hi > hi.txt'), says('Said hi.')]
    out = drive(['click 457 564', 'click 200 380', 'click 476 564', 'keys ' + KEY, 'click 476 564', 'folder ' + WORK, 'click 476 564', 'click 464 564', 'state',
        'keys Say hi', 'tap back', 'keys i.', 'tap enter', 'wait waits', 'click 1071 661', 'wait idle', 'click 330 128', 'say',
        'cmd k', 'keys model', 'tap enter', 'tap down', 'tap enter', 'state', 'cmd ,', 'tap escape', 'cmd ,', 'cmd k', 'tap escape', 'cmd b', 'cmd b', 'click 100 191', 'state', 'say'], {'HOME': home})
    assert '▾ Thinking' in out and out.count('Said hi.') == 2 and 'glm-5.3' in out, out
    assert out.strip().endswith('Said hi.') and open(WORK + '/hi.txt').read() == 'hi\n', out
    os.remove(WORK + '/hi.txt'); shutil.rmtree(WORK + '/.leech')

def rest():
    # Two chats at once: one goes on while the other is answered.
    env = {'ZAI_API_KEY': KEY}
    script[:] = [{'events': [delta({'content': 'Still going'})], 'hang': True}, says('Quick one.')]
    out = drive(['new', 'type Slow', 'send', 'wait Still going', 'new', 'type Fast', 'send', 'wait Quick one', 'wait idle', 'state', 'open Slow', 'state', 'say', 'stop', 'wait idle', 'say'], env)
    assert 'Mood.Idle' in out and 'Mood.Busy' in out and 'You stopped this.' in out, out

    # A chat that's open elsewhere is left alone.
    script[:] = [{'events': [delta({'content': 'Mine'})], 'hang': True}]
    other = threading.Thread(target=lambda: drive(['open Fast', 'type More', 'send', 'wait Mine', 'watch 4000', 'stop', 'wait idle'], env)); other.start(); time.sleep(2)
    out = drive(['open Fast', 'state', 'say'], env); other.join()
    assert 'open in another leech' in out and 'Quick one.' not in out, out

    # Deleting one chat leaves the others, and their commands' records, whole.
    chats = WORK + '/.leech/.chats'; before = set(os.listdir(chats)); records = {n for n in os.listdir(WORK + '/.leech') if not n.startswith('.')}
    gone = [n[:-6] for n in before if n.endswith('.title') and open(chats + '/' + n).read().startswith('Count')]
    assert len(gone) == 1 and any(r.startswith(gone[0]) for r in records)
    out = drive(['delete Count', 'state', 'open Why', 'say'], env)
    after = set(os.listdir(chats)); left = {n for n in os.listdir(WORK + '/.leech') if not n.startswith('.')}
    assert before - after == {gone[0], gone[0] + '.title'}, before - after
    assert records - left == {r for r in records if r.startswith(gone[0] + '-')} and left and 'Two things keep it slow' in out, out

    # A ChatGPT plan, and a model of its own.
    done = {'type': 'response.completed', 'response': {'usage': {'input_tokens': 1, 'output_tokens': 1}}}
    script[:] = [{'events': [{'type': 'response.output_item.done', 'output_index': 0, 'item': {'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': 'On your plan.'}]}}, done]}]
    out = drive(['signin', 'visit', 'wait signed', 'state', 'use openai gpt-plan', 'type Hello plan', 'send', 'wait On your plan', 'wait idle', 'state'], env)
    assert 'Signed in' in out and seen[-1]['headers']['Authorization'] == 'Bearer access-1' and seen[-1]['json']['model'] == 'gpt-plan', out

    # With reduced motion the steps come at once.
    with open(BIN + '/osascript', 'w') as f: f.write('#!/bin/sh\necho true\n')
    os.chmod(BIN + '/osascript', 0o755)
    drive(['wait card'], {'HOME': DIR + '/calm-home'}, ['opening'])

def main():
    presses()
    # The steps before the first chat. A key typed there goes to the Keychain, which is a stand-in here.
    out = drive(['at 5000', shot('hello'), 'next', 'company glm', shot('company'), 'next', shot('key'), 'next', 'state', 'keytext ' + KEY, 'next', 'folder ' + WORK, shot('folder'), 'next', shot('done'), 'next', 'state', 'focus', shot('empty')])
    assert 'Paste a key first' in out and 'glm glm-5.4' in out and 'step=false' in out, out
    assert KEY not in open(HOME + '/.leech/desktop.json').read()

    env = {'ZAI_API_KEY': KEY}
    with open(HOME + '/.leech/desktop.json', 'w') as f: json.dump({'folders': [WORK], 'welcomed': True, 'keys': [], 'side': True}, f)
    with open(WORK + '/real.txt', 'w') as f: f.write('one\ntwo\n')
    script[:] = [{'status': 429, 'error': 'Slow down', 'headers': {'Retry-After': '1'}}, calls('echo one >> ran.txt; ls'), uses('edit_file', path='real.txt', old_text='two', new_text='2 ✓'), says(SAMPLE)]
    out = drive(['use glm', 'focus', 'type Why is it slow?', shot('typed'), 'send', 'wait waits', shot('asks'), 'yes', 'wait 2 ✓', 'wait waits', shot('edit'), 'yes', 'wait idle', shot('reply'), 'say', 'state'], env)
    assert 'Changed real.txt.' in out and 'Copy' in out and '84 ms  │ 2 ms' in out, out
    assert open(WORK + '/ran.txt').read() == 'one\n' and open(WORK + '/real.txt').read() == 'one\n2 ✓\n'
    assert seen[-1]['headers']['Authorization'] == 'Bearer ' + KEY

    script[:] = [says('It has two lines.')]
    # Lists, settings, a selection, a small window, and a file mentioned with @.
    drive(['focus', 'open Why', 'models', shot('models'), 'escape', 'actions', 'query new', shot('actions'), 'escape', 'settings', 'company claude', 'keytext sk-something', shot('settings'), 'escape', 'pick 9', shot('selected'), 'pick 0',
        'type Look at @re', 'wait real.txt', shot('files'), 'key enter', 'key enter', 'wait two lines', 'wait idle', shot('sent')], env)
    drive(['open Why', 'focus', 'type One line\\nand another, which is long enough to need a second row in a window this small', shot('small')], env, ['small'])

    # The opening again, left halfway, and a hidden sidebar that stays hidden.
    out = drive(['replay', 'skip', 'state', 'next', 'quit', 'state', 'fold', shot('no-side')], env)
    assert 'step=true' in out and 'step=false' in out, out
    drive(['open Why', shot('no-side'), 'fold'], env)
    assert json.load(open(HOME + '/.leech/desktop.json'))['side'] is True

    # No for an answer, a reply stopped halfway, a refusal, and a yes to everything from then on.
    script[:] = [calls('echo no > no.txt'), says('Fine, I left it.')]
    out = drive(['new', 'type Do it', 'send', 'wait waits', 'no', 'wait idle', 'say'], env)
    assert 'chose not to run' in out and 'Fine, I left it.' in out and not os.path.exists(WORK + '/no.txt'), out
    script[:] = [{'events': [delta({'content': 'I will go on and on'})], 'hang': True}, {'status': 400, 'error': 'That model is on holiday, and so are its many friends, who all went to the seaside together and will not be back before Monday'}, says('Back now.')]
    out = drive(['new', 'type Go on', 'send', 'wait on and on', shot('streaming'), 'stop', 'wait idle', 'say', 'type Again', 'send', 'wait trouble', shot('trouble'), 'again', 'wait idle', 'say', 'state'], env)
    assert 'You stopped this.' in out and 'Back now.' in out, out
    script[:] = [calls('seq 1 40', 'echo two >> ran.txt'), says('Both done.')]
    out = drive(['new', 'type Count', 'send', 'wait waits', 'always', 'wait idle', shot('always'), 'say', 'unfold 3', 'say', 'state'], env)
    assert open(WORK + '/ran.txt').read() == 'one\ntwo\n' and '30 more lines' in out and 'Show less' in out and 'always=true' in out, out
    rest()

try: main(); print('ok: real clicks and keys, the opening, a key, approvals, edits, Markdown, lists, stopping and retrying')
finally: shutil.rmtree(DIR, ignore_errors=True)
