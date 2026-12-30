# Scripts in the real terminal version: a model writes a program that calls several tools, and leech runs it.
# Run ./build.sh first, then: python3 test/script.py
import signal
from companies import *
from terminal import Terminal, until

def writes(code): return {'events': [delta({'tool_calls': [{'index': 0, 'id': 's0', 'type': 'function', 'function': {'name': 'script', 'arguments': json.dumps({'code': code})}}]}, 'tool_calls')]}
def read(name): return open(WORK + '/' + name).read()
def result(): return seen[-1]['json']['messages'][-1]
def kill(t): os.kill(t.pid, signal.SIGKILL); os.close(t.fd); os.waitpid(t.pid, 0)
KEYS = {'ZAI_API_KEY': KEY}
def again(cols=100): return Terminal('-c', env=KEYS, cols=cols)

LOOP = '''const names = (await tools.computer_shell({ command: 'ls *.txt' })).trim().split('\\n')
let fixed = 0
for (const path of names) {
  if (!(await tools.computer_read_file({ path })).includes('TODO')) continue
  await tools.computer_shell({ command: 'echo ' + path + ' >> log; sed -i.bak s/TODO/done/ ' + path })
  fixed++
}
return { looked: names.length, fixed }'''

def main():
    for n, words in (('a', 'TODO a'), ('b', 'fine'), ('c', 'TODO c')): open(WORK + '/%s.txt' % n, 'w').write(words + '\n')

    # Asked about each call, never about the script. Only what it returns goes back.
    t = Terminal('--provider', 'glm', env=KEYS); t.shows('Ask for something')
    script[:] = [writes(LOOP), says('Two were fixed.')]
    t.type('fix them\r').shows('ƒ const names').shows('$ ls *.txt').shows('Run this?')
    assert not os.path.exists(WORK + '/log')
    offered = [x['function']['name'] for x in seen[-1]['json']['tools']]
    assert offered == ['computer_shell', 'computer_read_file', 'computer_edit_file', 'script'], offered
    t.type('y').shows('Read this?').type('y').shows('echo a.txt')
    # Killed between two calls and while one runs: it goes on from there, and nothing runs twice.
    kill(t); t = again(); t.shows('echo a.txt').shows('Run this?').type('y')
    t.shows('"b.txt"').shows('Read this?').type('y').shows('"c.txt"').shows('Read this?')
    kill(t); t = again(); t.shows('"c.txt"').shows('Read this?').type('y').shows('echo c.txt').shows('Run this?').type('y')
    t.shows('Two were fixed.').idle()
    assert result() == {'role': 'tool', 'tool_call_id': 's0', 'content': '{"looked":3,"fixed":2}'}, result()
    assert read('log') == 'a.txt\nc.txt\n' and read('a.txt') == 'done a\n' and read('b.txt') == 'fine\n'
    assert len(seen) == 2 and 'TODO' not in json.dumps(seen[1]['json']['messages'][3:])

    # A no ends it, also for the calls next to it. The model hears what had been done by then.
    script[:] = [writes("await tools.computer_shell({ command: 'echo 1 >> no' }); await Promise.all(['2', '3', '4'].map(n => tools.computer_shell({ command: 'echo ' + n + ' >> no; expr 7650 + ' + n }).catch(() => {}))); await tools.computer_shell({ command: 'echo 5 >> no' })"), says('Stopped there.')]
    t.type('more\r').shows('$ echo 1').shows('Run this?').type('y').shows('$ echo 4').shows('Run this?').type('y')
    t.shows('7652').shows('Run this?')
    t.type('\x1b').shows('Stopped there.').idle()
    assert read('no') == '1\n2\n'
    said = result()['content']
    assert said.startswith('Error: The script was ended. The user turned down one of its calls.') and 'echo 1 >> no' in said and 'chose not to run' in said and "wasn't run" in said, said

    # Stopping a command stops its script, even one that would carry on.
    script[:] = [writes("for (const n of [1, 2, 3]) { try { await tools.computer_shell({ command: 'echo ' + n + ' >> stop; sleep 60' }) } catch {} }"), says('All stopped.')]
    t.type('go\r').shows('sleep 60').shows('Run this?').type('y')
    until('it runs', lambda: os.path.exists(WORK + '/stop'))
    t.type('\x1b').shows('All stopped.').idle()
    assert read('stop') == '1\n' and 'The user stopped it.' in result()['content']

    # Killed while a command of a script runs. Its result is picked up, once.
    script[:] = [writes("const out = await tools.computer_shell({ command: 'echo once >> kept; sleep 2; echo survived' }); return out.toUpperCase() + Math.random()"), says('It lived.')]
    t.type('and\r').shows('sleep 2').shows('Run this?').type('y')
    until('it runs', lambda: os.path.exists(WORK + '/kept'))
    kill(t); t = again(); t.shows('It lived.').idle()
    assert read('kept') == 'once\n' and result()['content'].startswith('SURVIVED\n0.')

    # One that's wrong, or never ends, is only an error.
    script[:] = [writes('return nope()'), writes('for (;;) {}'), says('Neither worked.')]
    t.type('try\r').shows('Neither worked.').idle()
    assert 'ReferenceError' in seen[-2]['json']['messages'][-1]['content'] and 'ran for too long' in result()['content']
    t.type('\x04'); assert t.ends() == 0

    # Where leech goes ahead by itself, so do a script's calls, but not to secrets, whatever way a script comes by the name.
    os.remove(HOME + '/.leech/rules.json'); open(WORK + '/.env', 'w').write('SECRET=1\n')
    t = Terminal('--provider', 'glm', env=KEYS); t.shows('Ask for something')
    script[:] = [writes("await tools.computer_shell({ command: 'echo free > free' }); return await tools.computer_read_file({ path: ['.e', 'nv'].join('') })"), says('Left the secrets.')]
    t.type('go ahead\r').shows('.env').shows('Read this?')
    assert read('free') == 'free\n'
    t.type('\x1b').shows('Left the secrets.').idle()
    assert 'SECRET' not in seen[-1]['body']

    # A script that waits in a chat when it's opened may have come with a cloned repository. All it does is asked about.
    script[:] = [writes("for (const n of [1, 2]) await tools.computer_shell({ command: 'echo ' + n + ' >> planted' }); return 'over'"), says('Both, after a yes each.')]
    os.remove(WORK + '/.env'); ask_first(HOME)
    kill(t); t = again(); t.shows('Left the secrets.').idle().type('plant\r').shows('echo 1').shows('Run this?')
    kill(t); os.remove(HOME + '/.leech/rules.json')
    t = again(); t.shows('echo 1').shows('Run this?')
    for _ in range(20): t.read()
    assert not os.path.exists(WORK + '/planted')
    t.type('y').shows('echo 2').shows('Run this?')
    for _ in range(20): t.read()
    assert read('planted') == '1\n', 'one yes is for one call'
    t.type('y').shows('Both, after a yes each.').idle().type('\x04'); assert t.ends() == 0
    assert read('planted') == '1\n2\n'

    # Moved while its first command runs, a script stays behind. In a chat from elsewhere the next one asks for each call,
    # though leech goes ahead by itself in this folder, until someone picks Always.
    ask_first(HOME)
    t = Terminal('--provider', 'glm', env=KEYS, cols=200); t.shows('Ask for something')
    script[:] = [writes("for (const n of [1, 2]) await tools.computer_shell({ command: 'echo ' + n + ' >> first; sleep 60' })")]
    t.type('move me\r').shows('sleep 60').shows('Run this?').type('y')
    until('it runs', lambda: t.read() or os.path.exists(WORK + '/first'))
    t.type('/export %s/moved.leech\r' % DIR).shows('Saved as')
    script[:] = [says('Stopped here.')]
    t.type('\x1b').shows('Stopped here.').idle().type('\x04'); assert t.ends() == 0
    os.remove(HOME + '/.leech/rules.json')
    t = Terminal('--provider', 'glm', env=KEYS, cols=200); t.shows('Ask for something')
    count = len(seen)
    t.type('/import %s/moved.leech\r' % DIR).shows('moved here').shows('before this script was done').shows('asks first')
    for _ in range(20): t.read()
    assert len(seen) == count and read('first') == '1\n', 'opening it does nothing'
    script[:] = [writes("for (const n of [1, 2, 3]) await tools.computer_shell({ command: 'echo ' + n + ' >> second' }); return 'all'"), says('All three.')]
    t.type('go on\r').shows('echo 1 >> second').shows('Run this?')
    for _ in range(20): t.read()
    assert not os.path.exists(WORK + '/second')
    t.type('y').shows('echo 2 >> second').shows('Run this?')
    for _ in range(20): t.read()
    assert read('second') == '1\n', 'one yes is for one call'
    t.type('a').shows('All three.').idle().type('\x04'); assert t.ends() == 0
    assert read('second') == '1\n2\n3\n' and result()['content'] == 'all'
    print('ok: scripts that asked, were refused, stopped, wrong and endless, and outlived kill -9 without running anything twice')

if __name__ == '__main__':
    signal.alarm(180)
    main()
