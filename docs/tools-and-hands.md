# Tools and hands

A tool is something the model can ask for. A hand is a small program that runs tools on a computer.

## The tools it comes with

| Tool | Where it runs | Asks first | What it does |
| --- | --- | --- | --- |
| `read_file`, `write_file` | The browser tab | No | The chat's own notes. They aren't files on your computer. |
| `shell` | A hand, the terminal or the Mac app | On the page | Runs a command |
| `read_file` | A hand, the terminal or the Mac app | On the page | Reads a real file, up to 28,000 bytes at a time |
| `edit_file` | A hand, the terminal or the Mac app | On the page | Replaces one piece of text in a real file, or creates a file |

| `script` | Where leech runs | Each of its calls does | Runs a short JavaScript program that calls the tools above |

The terminal and the Mac app ask as much as you want, the same for every model:

| Setting | It asks before |
| --- | --- |
| **Goes ahead**, which is how it starts | `.env` files |
| **Before changes**, or `/ask` | The same, commands, edits, and files outside the folder |
| **Every time** | Everything |

Calls that were waiting in a chat when it was opened always ask, and nothing goes ahead until you've said something or said yes,
since a chat can come with a cloned repository.

In a folder on another computer, **Goes ahead** means **Before changes** until you pick Always there. A yes to going ahead on your
own computer isn't one for a server. Always is for that one folder, and `/ask` there takes it back.

It's kept in `~/.leech/rules.json`, for the terminal and the Mac app together. If that file can't be read, it asks every time. The rules are in
[`rules.blood`](../pkg/host/rules.blood).

`edit_file` changes nothing unless the old text is in the file exactly once, so what you approve is what happens. The file is
replaced in one step and keeps its permissions. Both file tools take UTF-8 text files of up to 10 MB, and can reach files outside
the folder by their full path. A link that leads out of the folder is refused, since you approve the path you see.

## Scripts

For work with many steps, the model can write a program that calls the other tools, instead of calling them one at a time:

```js
const names = (await tools.laptop_shell({ command: 'ls *.md' })).trim().split('\n')
const texts = await Promise.all(names.map(path => tools.laptop_read_file({ path })))
return names.filter((_, i) => texts[i].includes('TODO'))
```

Only what the program returns, or prints with `console.log`, goes back to the model.

- **You approve its calls, not the program.** Each call asks, or doesn't, by the same rules as one the model makes itself. What a
  program will do can't be told from reading it, since it works out its commands as it runs.
- **One no ends it.** So does stopping one of its commands. The model is told what had been done by then.
- **It can reach nothing but the tools.** It has no files, network, modules or timers of its own.
- **It survives a refresh or a crash.** leech starts it again with the answers it already has, and never runs one of its commands
  twice.
- **It stays behind** if the chat is moved to another app before it's done. The model is told what it had done. In a chat from a
  file, a script's calls ask like all others, whatever the folder's rules say.
- **It's ended** if it computes for too long, uses more than 64 MB, or makes more than 200 calls.

It's in new chats that can reach a computer. Ollama's models and the free ones aren't offered it: small models often get such
programs wrong.

## Add a tool

A chat keeps the tools it started with, because Claude rejects a chat whose tools change halfway. New
tools show up in new chats.

**In the tab.** Add an entry to [`page/tools.js`](../page/tools.js) and run `./build.sh`. It runs without asking, so keep it
harmless. The chat's own files (`read_file` and `write_file`) are made this way.

```js
{
  name: 'roll',
  description: 'Roll a die.',
  input_schema: { type: 'object', properties: { sides: { type: 'integer' } }, required: ['sides'] },
  run: ({ sides }) => 1 + Math.floor(Math.random() * sides),
}
```

**On your computer.** Put a JSON file in a folder, and start the hand with `--tools that/folder`. The
file's name is the tool's name, and can't be `shell`, `read_file` or `edit_file`. The command gets the input as JSON on stdin, and what it prints is the
answer. This is `tools/issues.json`:

```json
{
  "description": "List open GitHub issues for a repository, such as cli/cli.",
  "input_schema": { "type": "object", "properties": { "repo": { "type": "string" } }, "required": ["repo"] },
  "command": "gh issue list --repo \"$(jq -r .repo)\""
}
```

The terminal version takes the same folder: `./dist/leech --tools that/folder`.

## A folder on another computer, in the terminal and the Mac app

Install leech on both computers, the same version. Then name the folder as `scp` does:

```sh
leech you@server:some/folder
```

In the Mac app, press ⌘K, pick **Open a folder on another computer** and type the same name.

The folder is looked for in your home folder there, unless it starts with `/`. Anything `ssh` can reach works, with your keys and
`~/.ssh/config`, so also a computer on your tailnet. If `ssh` has to ask for a password, the terminal version lets it
do so before leech opens. The Mac app can't: open the folder in the terminal version first, and the app uses that connection. A
folder of yours with a colon in its name is still found first in the terminal.

Commands and file changes happen there. So do `!` commands, `@` files, skills and `AGENTS.md`. Chats, keys and requests to
the model's company stay on this computer. A picture you drop or paste comes from here.

In the Mac app, the terminal at the side opens there too, and Files shows the files there. Some things don't work there yet:
`--tools` in the terminal version, and in the Mac app automations and opening a file in Finder or another app. Review shows only
what leech changed in the chat, not what you or a command did.

**If the connection breaks,** a command that was running goes on there. leech keeps trying, and picks up the result. The same
goes for closing leech and opening it again with `leech -c you@server:some/folder`. A command never runs twice. If you press
Esc while there's no connection, it's stopped as soon as there is one. A second Esc stops waiting and leaves it as it is.

leech keeps the SSH connection open for an hour after its last use, so it doesn't sign in for every step. There's a file for
each computer in `~/.leech/ssh`, and `ssh -S ~/.leech/ssh/FILE -O exit you@server` closes it sooner. What was run is recorded in
`~/.leech/calls` there, output included, and nothing is added to the folder itself. Deleting a chat in the Mac app stops
what it was running there and deletes its records, if that computer can be reached. If it can't, both are left there.

This has been tested with a real OpenSSH server on Linux and on a Mac, but one on the same computer: not over a real network, and
not with a password.

## Add a hand

A second folder needs its own name and port:

```sh
./dist/leech-hand --name notes --port 8378 ~/notes
```

If the page isn't on port 8377, also pass its address with `--origin`. For a page on the web, see
[Connect your computer to the site](deploy.md#connect-your-computer-to-the-site).

Click **Add hand** in the page and paste the link it prints. The model sees each hand's tools with its name
in front, such as `laptop_shell` and `notes_shell`.

A hand's `edit_file` is shown as before and after if its input is exactly `path`, `old_text` and `new_text`.

### A folder on another computer

Install leech there first. **Add hand** in the page has these commands ready to copy, with a name and port filled in.

**Over SSH.** Run this on your own computer. SSH carries everything, so nothing else has to be opened. Use the same port on both
ends:

```sh
ssh -t -L 8379:127.0.0.1:8379 you@server .leech/bin/leech-hand --name server --port 8379 some/folder
```

The folder is looked for in your home folder on the server, unless it starts with `/`. Your user there has to be able to write in
it, because the hand keeps its records in `.leech` inside.

Closing SSH, or pressing Ctrl-C, stops the hand. A command that was already running goes on. Run the same command again and
add the new link: the page picks up the result.

If your computer changes networks or loses the connection without closing it, the server may not notice, and the old hand keeps
the port. The new one then says the port is taken. Stop the old one, along with your other hands on that server, and try again:

```sh
ssh you@server pkill -x leech-hand
```

**Over Tailscale.** Run this on the other computer. It prints a second link, which starts with `https://` and ends in your tailnet's
name. Only devices on your tailnet can reach it, and sharing stops when the hand does:

```sh
leech-hand --share tailscale --name server --port 8379 /srv
```

HTTPS has to be turned on for your tailnet. If the page is on the web, add its address with `--origin`, as always.

**Over the internet.** `--share cloudflared` opens a public address with Cloudflare's `cloudflared`. Anyone who has the whole link
can approve commands on that computer, so prefer the other two. The page has to be told about the address when it's served by
another hand: start that one with `--hands https://….trycloudflare.com`.

If a hand serves the page too, its shared link opens leech itself, so you can use it from a phone or tablet.

The SSH command has been tested with a real OpenSSH server, but one on the same Linux machine, in a network of its own: not over a
real network, and not from a Mac. From the page in headless Chrome, with and without `--origin`, that covered the hand's tools,
running and stopping commands, and closing SSH and opening it again. The page for `--origin` was served by a stand-in for the site,
so Chrome's question about reaching this computer hasn't been tested over SSH. Both kinds of sharing have only been tested with
stand-ins for the two programs, not with Tailscale or Cloudflare.

### Reach companies that turn browsers away

OpenCode only answers programs, not web pages. Started with `--relay`, a hand sends the page's requests there with `curl`.
The key passes through the hand, but isn't saved and doesn't show up in the list of running programs. It goes nowhere else:
a hand only relays to companies marked `relay` in `pkg/core/providers.blood`.

### Write your own

A hand is a small HTTP server on `127.0.0.1`, in any language.
[examples/clock-hand.mjs](../examples/clock-hand.mjs) is a whole one in about 60 lines.

| Request | Answer |
| --- | --- |
| `GET /hello` | `{"name", "folder", "tools": [{"name", "description", "input_schema"}]}` |
| `POST /calls/ID` with `{"tool", "input"}` | Starts the call and answers with its state, or 400 if it can't run that |
| `GET /calls/ID` | Its state |
| `POST /calls/ID/stop` | Stops it and answers with its state |

Two more are optional. Without them, the page just doesn't offer what they're for:

| Request | Answer |
| --- | --- |
| `GET /around` | What the page can point at: files, skills, and what `AGENTS.md` says |
| `POST /pick` | The contents of a file or skill that the person picked |

A state is `"Unknown"`, `"Running"`, `"Lost"` or `{"Done": {"output": "text", "is_error": false}}`.

- A name is made of `a-z`, `0-9` and `-`. Every `input_schema` needs `"type": "object"`.
- Never run the same ID twice. Answer with the state it already has.
- Remember IDs on disk if a call changes anything. `"Unknown"` means it was never started, and the page
  then offers to run it.
- Answer `"Lost"` when a call was started and you can't tell how it ended.
- Print a link, `http://127.0.0.1:PORT/#TOKEN`, and require `Authorization: Bearer TOKEN`.
- Allow only the page's address in CORS, and refuse any other `Host` or `Origin`.

On the page, the user approves every call to a hand. A hand can't turn that off.
