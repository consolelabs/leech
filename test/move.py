# Moves chats from the terminal version to the page and back, as files, against stand-ins for GLM.
# Run ./build.sh first, then: python3 test/move.py
import signal
from terminal import *

def main():
    env = {'ZAI_API_KEY': KEY}
    os.mkdir(HOME + '/Downloads')
    # Wide, since a Mac's temporary folder has a long path.
    t = Terminal('--provider', 'glm', env=env, cols=200); t.shows('Ask for something')
    t.type('/export\r').shows("There's nothing to save yet.")
    script[:] = [calls('echo begun; touch slow.txt; sleep 60')]
    t.type("What's here?\r").shows('Run this?').type('y')
    # Reads on while it waits: on a Mac, leech stops when nobody reads what it draws.
    until('it runs', lambda: t.read() or os.path.exists(WORK + '/slow.txt'))
    t.type('/export\r').shows('what-s-here.leech')
    first = HOME + '/Downloads/what-s-here.leech'
    assert os.stat(first).st_mode & 0o777 == 0o600
    assert KEY.encode() not in open(first, 'rb').read()
    # It never replaces a file.
    t.type('/export\r').shows('what-s-here-2.leech').type('/export %s\r' % first).shows("There's already a file")
    t.type('\x1b').shows('off script').type('\x1b').gone('off script').idle()
    t.type('\x04'); assert t.ends() == 0
    os.remove(HOME + '/Downloads/what-s-here-2.leech')

    # The page goes on with that one, and saves another that began there.
    second = HOME + '/Downloads/from-page.leech'
    subprocess.run(['node', HERE + '/move.mjs', first, second, KEY], check=True, timeout=150)

    # Here leech goes ahead by itself. A chat from elsewhere asks all the same, since someone else may have written it.
    os.remove(HOME + '/.leech/rules.json')
    open(HOME + '/Downloads/broken.leech', 'wb').write(open(second, 'rb').read()[:-3])
    t = Terminal('--provider', 'glm', env=env); t.shows('Ask for something')
    assert 'asks first' not in t.text()
    count = len(seen)
    t.type('/import\r').shows('Open a chat from a file').shows('what-s-here.leech').type('broken\r').shows("isn't a saved chat, or it's damaged")
    t.type("'" + second + "'").shows('/import ').type('\r').shows('Plan & go!').shows('moved here').shows('before this ran').shows('asks first')
    for _ in range(20): t.read()
    assert len(seen) == count and not os.path.exists(WORK + '/waiting.txt'), 'opening a chat does nothing'
    def named(name, **given): return {'tool_calls': [{'index': 0, 'id': 'z' + name, 'type': 'function', 'function': {'name': name, 'arguments': json.dumps(given)}}]}
    def one(name, **given): return {'events': [delta(named(name, **given)), delta({}, 'tool_calls')]}
    script[:] = [one('read_file', path='plan.md'), one('laptop_shell', command='echo one >> ran.txt'), one('laptop_shell', command='echo two >> ran.txt'), one('laptop_shell', command='echo three >> ran.txt'), says('All three.')]
    t.type('go on\r').shows('$ echo one').shows('Run this?').shows('Always')
    for _ in range(20): t.read()
    assert not os.path.exists(WORK + '/ran.txt'), 'nothing runs unasked'
    assert seen[-1]['json']['messages'][-1]['content'] == 'step one', "the chat's own files came along"
    note = seen[count]['json']['messages'][-1]['content']
    assert 'laptop_ now work on the computer called computer, in the folder ' + WORK in note and note.endswith('go on')
    t.type('y').shows('$ echo two').shows('Run this?')
    assert open(WORK + '/ran.txt').read() == 'one\n'
    t.type('a').shows('All three.').idle()
    assert open(WORK + '/ran.txt').read() == 'one\ntwo\nthree\n'
    assert 'asks first' not in t.text()
    t.type('\x04'); assert t.ends() == 0
    # Opened again later, it asks again.
    t = Terminal('-c', env=env); t.shows('All three.').shows('asks first').type('\x04'); assert t.ends() == 0
    print('ok: a chat from the terminal to the page and one the other way, without a key, and nothing runs by itself')

if __name__ == '__main__':
    signal.alarm(240)
    main()
