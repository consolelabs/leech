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
    home = DIR + '/other-home'; os.makedirs(home); ask_first(home)
    script[:] = [calls('echo hi > hi.txt'), says('Said hi.')]
    out = drive(['click 457 564', 'click 200 380', 'click 476 564', 'keys ' + KEY, 'click 476 564', 'folder ' + WORK, 'click 476 564', 'click 464 564', 'state',
        'keys a b', 'state', 'cmd a', 'tap back', 'keys Say', 'tap space', 'keys hi', 'state', 'tap back', 'keys i.', 'tap enter', 'wait waits', 'click 898 661', 'wait idle', 'click 298 128', 'say',
        'cmd k', 'keys model', 'tap enter', 'tap down', 'tap enter', 'state', 'cmd ,', 'tap escape', 'cmd ,', 'cmd k', 'tap escape', 'cmd b', 'cmd b', 'click 100 285', 'state', 'say'], {'HOME': home})
    assert 'draft=a b always' in out and 'draft=Say hi always' in out, out # The space bar comes as a key of its own, not as text.
    assert '▾ Thinking' in out and out.count('Said hi.') == 2 and 'glm-5.3' in out, out
    assert out.strip().endswith('Said hi.') and open(WORK + '/hi.txt').read() == 'hi\n', out
    os.remove(WORK + '/hi.txt'); shutil.rmtree(WORK + '/.leech')

def more():
    # What goes along with a message, a command of one's own, the effort, the right side, and models on and off.
    env = {'ZAI_API_KEY': KEY}
    for d in ('.claude/skills/tidy', '.claude/commands', 'src'): os.makedirs(WORK + '/' + d, exist_ok=True)
    with open(WORK + '/src/app.ts', 'w') as f: f.write('export const app = 1\n')
    with open(WORK + '/.claude/skills/tidy/SKILL.md', 'w') as f: f.write('---\nname: tidy\ndescription: Tidies a folder\n---\nPut things away.\n')
    with open(WORK + '/.claude/commands/explain.md', 'w') as f: f.write('---\ndescription: Explains something\n---\nExplain $ARGUMENTS in one line.\n')
    import base64
    with open(WORK + '/dot.png', 'wb') as f: f.write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
    full = says('Seen it all.'); full['events'][-1]['usage'] = {'prompt_tokens': 12000, 'completion_tokens': 400, 'total_tokens': 12400}
    script[:] = [full, uses('edit_file', path='src/app.ts', old_text='app = 1', new_text='app = 2'), says('Explained.')]
    out = drive(['use glm glm-5.4', 'new', 'effort high', 'focus', 'type /', shot('commands'), 'type exp', 'key tab', 'state', 'type the ring with $ti', 'key enter', 'type and @app', shot('hints'), 'key enter', 'attach ' + WORK + '/dot.png', 'state', 'send', 'wait Seen it all', 'wait idle', 'say', 'state', shot('usage'),
        'type !echo mine; echo mine >> own.txt', shot('own'), 'send', 'wait You ran this', 'wait idle', 'effort max', 'type Go on', 'send', 'wait waits', 'yes', 'wait Explained', 'wait idle', 'changes', shot('changes'), 'state', 'details', shot('no-details'), 'details'], env)
    first, second = seen[-3]['json'], seen[-2]['json']
    assert first['reasoning_effort'] == 'high' and second['reasoning_effort'] == 'max', out
    text = json.dumps(first['messages'][-1])
    assert 'Explain the ring with $tidy and @src/app.ts @dot.png in one line.' in text and 'Put things away.' in text and 'export const app = 1' in text and 'data:image/png;base64,' in text, text
    assert 'mine' in json.dumps(second['messages']) and open(WORK + '/own.txt').read() == 'mine\n'
    assert '▣ dot.png' in out and 'used=12.4k (1%)' in out and 'changes=1' in out, out
    # Another model of the same company goes on with the same chat. This one can't look at pictures, so it's told there was one.
    script[:] = [says('I took over.')]
    out = drive(['focus', 'open Explain the ring', 'wait Explained', 'use glm glm-5.3', 'state', 'type who are you?', 'send', 'wait I took over', 'wait idle', 'say', 'state'], env)
    switched = seen[-1]['json']
    assert switched['model'] == 'glm-5.3' and 'image_url' not in json.dumps(switched) and 'this one was left out' in json.dumps(switched) and 'Explained.' in json.dumps(switched), out
    assert 'From here on, glm-5.3 answers.' in out and switched['tools'] == first['tools'], out
    # One that can't look at pictures says so, and nothing is lost.
    count = len(seen)
    out = drive(['new', 'use glm glm-5.3', 'attach ' + WORK + '/dot.png', 'send', 'state'], env)
    assert "can't look at pictures" in out and 'draft=@dot.png' in out and len(seen) == count, out
    # The effort isn't carried to a model that doesn't have it. The key can be one the terminal saved.
    with open(HOME + '/.leech/keys.json', 'w') as f: json.dump([{'provider': 'glm', 'key': 'glm-saved-by-the-terminal'}, {'provider': 'openai', 'key': 'openai-saved'}], f)
    with open(BIN + '/osascript', 'w') as f: f.write('#!/bin/sh\nif [ "$1" = - ]; then cp "%s/dot.png" "$2"; else echo false; fi\n' % WORK)
    os.chmod(BIN + '/osascript', 0o755)
    done = {'type': 'response.completed', 'response': {'usage': {'input_tokens': 1, 'output_tokens': 1}}}
    script[:] = [says('With a saved key.'), {'events': [{'type': 'response.output_item.done', 'output_index': 0, 'item': {'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': 'No effort.'}]}}, done]}]
    out = drive(['use glm glm-5.4', 'new', 'effort max', 'focus', 'cmd v', 'state', 'type what is this', 'send', 'wait With a saved key', 'wait idle', 'use openai gpt-plan', 'state', 'type Hi', 'send', 'wait No effort', 'wait idle', 'say'])
    first, second = seen[-2], seen[-1]
    assert first['headers']['Authorization'] == 'Bearer glm-saved-by-the-terminal' and first['json']['reasoning_effort'] == 'max', first
    assert '-picture-' in out and 'data:image/png;base64,' in json.dumps(first['json']['messages'][-1]), out
    assert second['headers']['Authorization'] == 'Bearer openai-saved' and second['json']['model'] == 'gpt-plan' and second['json']['reasoning'].get('effort') != 'max', second
    # It's the same chat, which goes to the other company. Nothing is known about this model, so it isn't sent pictures.
    assert 'From here on, gpt-plan answers.' in out and 'With a saved key.' in second['body'], out
    assert 'this one was left out' in second['body'] and 'data:image/png;base64,' not in second['body'], second['body']
    os.remove(HOME + '/.leech/keys.json'); os.remove(BIN + '/osascript')
    # A model that's turned off isn't offered, here or in the terminal.
    drive(['offer', shot('offer'), 'query glm-5.3', 'go', 'escape', 'models', shot('models-off')], env)
    assert json.load(open(HOME + '/.leech/models.json'))['off'] == ['glm/glm-5.3']
    os.remove(HOME + '/.leech/models.json')
    for f in ('dot.png', 'own.txt'): os.remove(WORK + '/' + f)
    shutil.rmtree(WORK + '/.claude'); shutil.rmtree(WORK + '/src')

def around():
    # The menu of a chat, the tabs on the right with a real shell in one, going ahead unasked, and automations.
    env = {'ZAI_API_KEY': KEY}; home = DIR + '/third-home'; os.makedirs(home + '/.leech'); env['HOME'] = home
    work = DIR + '/third'; os.makedirs(work + '/src'); open(work + '/src/app.ts', 'w').write('export const app = 1\n'); open(work + '/.env', 'w').write('SECRET=1\n')
    with open(home + '/.leech/desktop.json', 'w') as f: json.dump({'folders': [work], 'welcomed': True, 'keys': [], 'side': True}, f)
    title = lambda: [open(work + '/.leech/.chats/' + n).read() for n in os.listdir(work + '/.leech/.chats') if n.endswith('.title')]
    script[:] = [calls('echo free > free.txt'), uses('read_file', path='.env'), says('Left it.')]
    out = drive(['use glm glm-5.4', 'type First', 'send', 'wait waits', 'state', shot('secret'), 'no', 'wait idle', 'say',
        'right 100 285', 'state', shot('menu'), 'click 150 306', 'cmd a', 'keys Two', 'tap space', 'keys words', shot('rename'), 'tap enter', 'state',
        'right 100 285', 'click 150 336', 'state', shot('pinned'), 'right 100 285', 'tap escape', 'state', 'active', shot('activity'), 'active'], env)
    assert open(work + '/free.txt').read() == 'free\n' and 'Mood.Waits' in out and 'SECRET' not in seen[-1]['body'], out
    assert out.count('menu=true') == 1 and title() == ['Two words'], (out, title())
    out = drive(['right 100 285', 'click 150 474', shot('delete'), 'tap escape', 'right 100 285', 'click 150 444', 'state', 'settings', 'part archive', shot('archive'), 'escape', 'state'], env)
    assert 'chats=0' in out and title() == ['Two words'], out
    for part in ('general', 'look', 'companies', 'models', 'keys'): drive(['settings', 'part ' + part, shot('settings-' + part)], env)

    out = drive(['terminal', 'watch 1500', 'click 900 300', 'keys touch', 'tap space', 'keys typed.txt', 'tap enter', 'watch 1000', shot('terminal'), 'files', shot('tree'), 'changes', 'browser', shot('browser'), 'state', 'click 1256 23', 'state', shot('right-hidden')], env)
    # The keys for the tabs, also while the terminal has the cursor. None of them does what ⌘ alone does.
    out = drive(['combo 9 r', 'state', 'combo 9 b', 'state', 'combo 9 p', 'state', 'combo 12 t', 'watch 800', 'click 900 300', 'combo 9 r', 'state', 'click 900 300', 'combo 5 w', 'state', shot('combo')], env)
    assert re.findall(r'tabs=(\d)', out) == ['1', '2', '3', '4', '3'], out
    assert json.load(open(home + '/.leech/desktop.json'))['side'] is True
    # What was typed for a chat is still there after a look at the automations.
    assert 'draft=half a thought' in drive(['type half a thought', 'plans', 'type something else', 'plans', 'state'], env)
    # The edge of the right side can be dragged.
    drive(['files', 'drag 736 400 640', shot('wider'), 'settings', 'part look', 'click 614 162', 'escape', shot('larger')], env)
    kept = json.load(open(home + '/.leech/desktop.json')); assert kept['wide'] > 600 and kept['size'] == 1150, kept
    assert os.path.exists(work + '/typed.txt') and 'tabs=4' in out, out

    now = int(time.time()); plan = lambda id, prompt, next: {'id': id, 'folder': work, 'prompt': prompt, 'often': 'Daily', 'minute': 540, 'day': 1, 'on': True, 'next': next, 'last': 0, 'chat': '', 'note': ''}
    with open(home + '/.leech/automations.json', 'w') as f: json.dump([plan('a', 'Tidy up', now - 5), plan('b', 'Too late', now - 7200), plan('c', 'Not yet', now + 7200)], f)
    script[:] = [says('Planned and done.')]; count = len(seen)
    out = drive(['watch 2500', 'plans', shot('automations'), 'plans', 'open Tidy', 'wait Planned and done', 'wait idle', 'say'], env)
    a, b, c = json.load(open(home + '/.leech/automations.json'))
    assert len(seen) == count + 1 and a['chat'] and a['last'] >= now and a['next'] > now, (a, out)
    assert 'missed' in b['note'] and not b['chat'] and b['next'] > now and c['next'] == now + 7200 and not c['chat'], (b, c)
    drive(['watch 1500'], env); assert len(seen) == count + 1, 'an automation runs once'

def scripts():
    # A script's calls each wait for a yes, and only what it returns goes back. Closed halfway, it goes on from there.
    code = "const a = await tools.computer_shell({ command: 'echo 1 >> made; echo first' })\nconst b = await tools.computer_shell({ command: 'echo 2 >> made; echo second' })\nreturn a.length + b.length"
    use = {'events': [delta({'tool_calls': [{'index': 0, 'id': 'c0', 'type': 'function', 'function': {'name': 'script', 'arguments': json.dumps({'code': code})}}]}, 'tool_calls')]}
    script[:] = [use, says('Thirteen in all.')]
    env = {'ZAI_API_KEY': KEY}; ask_first(HOME)
    drive(['use glm glm-5.4', 'new', 'type count', 'send', 'wait waits', shot('script'), 'yes', 'wait echo second', 'wait waits'], env)
    assert open(WORK + '/made').read() == '1\n'
    out = drive(['open count', 'wait waits', 'yes', 'wait Thirteen', 'wait idle', 'say', shot('script-done')], env)
    assert open(WORK + '/made').read() == '1\n2\n' and seen[-1]['json']['messages'][-1]['content'] == '13', out
    os.remove(WORK + '/made')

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
    assert '▸ Changed real.txt  +1 −1' in out and 'Copy' in out and '84 ms  │ 2 ms' in out, out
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
    assert 'not run' in out and 'Fine, I left it.' in out and not os.path.exists(WORK + '/no.txt'), out
    script[:] = [{'events': [delta({'content': 'I will go on and on'})], 'hang': True}, {'status': 400, 'error': 'That model is on holiday, and so are its many friends, who all went to the seaside together and will not be back before Monday'}, says('Back now.')]
    out = drive(['new', 'type Go on', 'send', 'wait on and on', shot('streaming'), 'stop', 'wait idle', 'say', 'type Again', 'send', 'wait trouble', shot('trouble'), 'again', 'wait idle', 'say', 'state'], env)
    assert 'You stopped this.' in out and 'Back now.' in out, out
    script[:] = [calls('seq 1 40', 'echo two >> ran.txt'), says('Both done.')]
    out = drive(['new', 'type Count', 'send', 'wait waits', 'always', 'wait idle', shot('always'), 'say', 'unfold 3', 'say', 'state'], env)
    assert open(WORK + '/ran.txt').read() == 'one\ntwo\n' and out.count('▸ Ran seq 1 40') == 1 and out.count('\n39\n') == 1 and 'Show less' in out and 'always=true' in out, out
    ask_first(HOME)
    scripts()
    rest()
    more()
    around()

try: main(); print('ok: real clicks and keys, the opening, a key, approvals, edits, Markdown, lists, stopping and retrying')
finally: shutil.rmtree(DIR, ignore_errors=True)
