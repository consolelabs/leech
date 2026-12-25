# Tools and hands

A tool is something the model can ask for. A hand is a small program that runs tools on a computer.

## The tools it comes with

| Tool | Where it runs | Asks first | What it does |
| --- | --- | --- | --- |
| `read_file`, `write_file` | The browser tab | No | The chat's own notes. They aren't files on your computer. |
| `shell` | A hand, or the terminal | Yes | Runs a command |
| `read_file` | A hand, or the terminal | Yes | Reads a real file, up to 28,000 bytes at a time |
| `edit_file` | A hand, or the terminal | Yes | Replaces one piece of text in a real file, or creates a file |

`edit_file` changes nothing unless the old text is in the file exactly once, so what you approve is what happens. The file is
replaced in one step and keeps its permissions. Both file tools take UTF-8 text files of up to 10 MB, and can reach files outside
the folder by their full path. A link that leads out of the folder is refused, since you approve the path you see.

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

A hand on another machine should work the same way through an SSH tunnel, though this hasn't been tried yet.
Build `leech-hand` for that machine and use the same port on both ends:

```sh
ssh -L 8379:127.0.0.1:8379 server ./leech-hand --name server --port 8379 /srv
```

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

A state is `"Unknown"`, `"Running"`, `"Lost"` or `{"Done": {"output": "text", "is_error": false}}`.

- A name is made of `a-z`, `0-9` and `-`. Every `input_schema` needs `"type": "object"`.
- Never run the same ID twice. Answer with the state it already has.
- Remember IDs on disk if a call changes anything. `"Unknown"` means it was never started, and the page
  then offers to run it.
- Answer `"Lost"` when a call was started and you can't tell how it ended.
- Print a link, `http://127.0.0.1:PORT/#TOKEN`, and require `Authorization: Bearer TOKEN`.
- Allow only the page's address in CORS, and refuse any other `Host` or `Origin`.

The user approves every call to a hand. A hand can't turn that off.
