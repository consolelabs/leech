# Architecture

The agent decides what happens next, and everything around it only moves bytes.

```mermaid
flowchart LR
  subgraph tab["Browser tab"]
    page["page<br/>JavaScript"] <--> core["leech + clot<br/>WebAssembly"]
    page <--> db[("IndexedDB")]
  end
  page <-->|HTTPS| claude["the model's company"]
  page <-->|calls you approved| hand["hand<br/>on your computer"]
  hand --> folder[("Your folder")]
```

| Folder | What it is |
| --- | --- |
| [`pkg/core`](../pkg/core) | The agent. It does no I/O: it says what to do next and the host does it. |
| [`pkg/web`](../pkg/web) | `core` as WebAssembly. |
| [`pkg/script`](../pkg/script) | Runs a script the model wrote, in [QuickJS](https://github.com/quickjs-ng/quickjs). Built into the terminal version and the Mac app, and WebAssembly of its own for the page. |
| [`page`](../page) | The website. `app.html` and `app.js` are the app: they move bytes between `core`, IndexedDB, the model and the hands. `index.html` and `docs.html` are the landing page and the docs. |
| [`pkg/hand`](../pkg/hand) | Runs commands, reads and edits files, serves the page, and sends requests for companies that turn browsers away. |
| [`pkg/host`](../pkg/host) | What the terminal version and the desktop app share: `core` with rows in files, requests sent by `curl`, and the hand's code to run commands. |
| [`pkg/cli`](../pkg/cli) | The terminal version. |
| [`pkg/desktop`](../pkg/desktop) | The desktop app for macOS, drawn by Blood's own `ui` library. |
| [`deploy`](../deploy) | The Cloudflare site with the free models. |
| [`bench`](../bench) | The benchmark. |

## What the model is told

[`prompt.blood`](../pkg/core/prompt.blood) writes the instructions: who leech is, how to work, and what it must not claim. After
that come the folder, the system, the date, the skills it can use, and what `AGENTS.md` or `CLAUDE.md` says. All of that is saved in the
chat's first row, so it stays the same for the whole chat and companies can reuse what they already read.

What goes along with a message, such as a file, a picture, a skill or a command you ran yourself, is an `Extra`. It's saved in
the message's row as it was when you sent it. [`facts.blood`](../pkg/core/facts.blood) says what each model holds, whether it can
see pictures, and how hard it can be told to think. For a model that isn't listed, leech says less instead of guessing.

## One turn

```mermaid
sequenceDiagram
  actor You
  participant P as page
  participant A as agent
  participant D as IndexedDB
  participant C as model
  participant H as hand
  You->>P: a message
  P->>A: say
  A-->>D: save 1, the message
  P->>C: request
  C-->>P: reply asking for a command
  P->>A: reply
  A-->>D: save 2, the reply and its calls
  You->>P: Run
  P->>A: approve
  A-->>D: save 3, the call has started
  P->>H: run it
  H-->>P: output
  P->>A: finish
  A-->>D: save 4, the output
  P->>C: request, now with the output
  C-->>P: the answer
  A-->>D: save 5, the answer
```

Each save finishes before the next step starts. That is why a refresh loses nothing but an unfinished reply: the
page loads the rows, asks the agent where it was, and goes on from there. Tools that run in the tab need no yes, so
they skip save 3.

Stopping a reply is a save too. The host ends the request and passes `reply` an `Unusable` one with the reason "You stopped
this.", so the phase is `Idle` when the chat is opened again. While the chat is being shortened, the first one only gives up on
the summary, so the host repeats it until the phase isn't `Model`.

## Phases

| Phase | What the host does |
| --- | --- |
| `Idle` | Waits for a message |
| `Model` | Sends `request()` the `way()` it says and feeds the bytes to a `Stream`. This is sometimes a request to shorten the chat, which works the same way. |
| `Tools` | Goes through `calls()` |

In `Tools`, each open call says what it needs:

| Need | Meaning |
| --- | --- |
| `Here` | Run it in the host. It's safe to repeat. If it's a script, see below. |
| `Approval` | Ask the person first. |
| `Result` | It's running on a hand. Wait for it. |
| `Check` | It was running when the page closed. Ask the hand what became of it. |

## Scripts

A model can write a short program that calls several tools, and only gets back what that returns.
[`script.blood`](../pkg/core/script.blood) in the core keeps track of it:

1. `calls()` has the script as `Here`. The host takes `work(call)` and has `pkg/script` run it from the top.
2. The script stops at its first calls without an answer. `scripted` saves them, marked as the script's, in one row.
3. `calls()` now has those calls in the script's place. They're approved, sent and finished like any others.
4. Once all have an answer, `calls()` has the script again. It runs from the top once more, with the answers so far, and gets
   further. When it returns, `scripted` saves that as its result.

So nothing about a running script is ever kept but its calls and their answers, and a refresh is no different from any other step.
For that, a script has to take the same path each time: chance and the clock are fixed when it starts, and answers arrive in the
order the calls were made. If a call still differs from the saved one, the script ends with an error, and no answer is used for
something else.

A no, or stopping one of its calls, ends the whole script. The model is told which calls had been made by then. The model only sees
the script and its result, so a script counts as one call in what's sent to a company.

## Models from different companies

[`pkg/core/providers.blood`](../pkg/core/providers.blood) lists the companies as data: an address, headers, suggested models, and one
of four formats. The chat's first row saves which company, model and format it uses, so a later change to the list doesn't
change old chats.

Another model can take over. `say_to` saves that as a `Switched` entry, in the row of the message it's for,
with the start of the new model's requests. The first row, the tools and every saved reply stay as they are. Claude and OpenAI
leave out the thinking their models can't read by themselves. If the new model can't look at pictures, or the old one couldn't,
the messages are written again from the history. Only the history goes into them, because Claude rejects a chat whose earlier
messages change. A leech from before this can't open a chat with a `Switched` in it.

If the new model is from another company, `retell` also writes the messages again, in the new format:

- Its own earlier replies stay as they came. Those of others keep their words and calls, and lose their thinking.
- Calls that came from elsewhere get new IDs, because companies disagree on what an ID may look like.
- DeepSeek wants thinking with every earlier reply. It gets everything up to the last reply of others as one text instead.
- Once a summary by another company takes the place of the beginning, Claude's replies from before it lose their thinking too.
  Claude only accepts thinking after exactly the messages it came from.

If the chat is over the new model's `shorten_at`, the switch waits, and the old model writes a summary first. If it can't be
asked, for lack of a key, the new model is.

A script goes along as one call with its result, since only that came back to the model. The free models and Ollama aren't offered
scripts, also after a switch. A switch leaves a [moved](#moving-a-chat) chat's tools where they are. If a chat is moved while it
waits for that summary, the new model takes over without one.

| Format | Used by |
| --- | --- |
| `Claude` | Claude, with its own summaries and fallbacks |
| `Messages` | DeepSeek, OpenRouter, and Claude on OpenCode |
| `Responses` | OpenAI, a ChatGPT plan, and `gpt-6-luna` as a free model |
| `Chat` | GLM, Ollama, the other free models, and most others |

[`wire.blood`](../pkg/core/wire.blood) writes requests, and `stream.blood` and `stream_openai.blood` read replies. A reply goes
back to its company exactly as it came, thinking included.

## Moving a chat

[`file.blood`](../pkg/core/file.blood) turns a chat's rows into one file and back. It's clot's own stream of rows, with a
checksum for each. No row is ever rewritten, so what the model is sent stays the same up to the move. The host that opens a file
saves the rows as a new chat and adds one more, from `move_to`:

- **It answers every open call**, and a script that isn't done, with an error that says what's known, and the phase becomes `Idle`. A file can come from anyone,
  and this way nothing in one can start a command or a request.
- **It says where the tools work now.** A chat that began in the browser has a `laptop_shell`, one from the terminal a
  `computer_shell`. The model keeps those names for good; only the hand they're sent to changes. `places()` lists them. The
  terminal sends all of them to its folder. The page sends them nowhere until someone picks a hand, and a call made before that is
  answered right away.
- **It has a note for the model**, saved word for word, which goes along with the next message. The instructions in the first row
  still name the old app and folder.

The instructions in the first row aren't shown, and they may be someone else's. That's why `Talk.wary` makes the terminal and the
Mac app ask before everything in such a chat.

## Shortening a long chat

Every reply says how many tokens the chat takes up. Once that passes `shorten_at`, the next `request()` asks for a
summary instead of a reply. For Claude that is its
[compaction on demand](https://platform.claude.com/docs/en/build-with-claude/compaction-on-demand). Others are asked in
words.

```mermaid
flowchart LR
  subgraph before["Before"]
    a["older messages"] --> b["latest reply"] --> c["what came after"]
  end
  subgraph after["After"]
    s["summary"] --> b2["latest reply"] --> c2["what came after"]
  end
  before --> after
```

- **It covers exactly the messages the model last replied to.** They're known to fit, no call is left without its
  result, and Claude still accepts the thinking in the reply that follows.
- **The summary is a row of its own.** A refresh before it's saved asks again. After that it's never asked for twice.
- **No row is removed.** The page still shows the whole chat. It doesn't show the summary, which can repeat things
  the model was told to keep private.
- **No summary, no harm.** The chat goes on whole and asks again once it has grown by a third of `shorten_at`.
- **If the model refuses a turn that a summary covers**, the messages from before that turn come back in full.

## Rules it keeps

- **A chat keeps the tools it started with.** Claude rejects a chat whose tools or earlier messages change halfway,
  so the list is saved in the first row. Swapping older messages for Claude's own summary is the one change it allows.
- **A reply is used whole or not at all.** If it's cut off or broken, the same request is sent again.
- **Hands remember call IDs on disk.** The same call sent twice runs once.

## The terminal version

[`view.blood`](../pkg/cli/view.blood) draws the whole screen as rows of cells, and only rows that changed are sent to the
terminal. [`screen.blood`](../pkg/cli/screen.blood) remembers what each place does, for the mouse, and what was selected.
[`dialog.blood`](../pkg/cli/dialog.blood) has the lists that open on top. What `/`, `$` and `@` offer comes from
[`compose.blood`](../pkg/host/compose.blood) in `pkg/host`, so the Mac app offers the same. The page has its own copy in
[`compose.js`](../page/compose.js).

### Folders on other computers

[`far.blood`](../pkg/host/far.blood) in `pkg/host` runs `ssh` with `leech-hand --once` at the other end, once for each thing it
wants to know or do. [`once.blood`](../pkg/hand/once.blood) reads one request on stdin, answers in one line and ends. There's no
port, no token, and nothing that keeps running and can be left behind.

- **A call has the same id however often it's sent.** The other computer makes its record before it starts, so when an answer is
  lost, the call is sent again and only looked up.
- **Stopping a call that never arrived takes its id,** so it can't start later.
- **Once the other computer has said it knows a call, it's never sent again.** If its record is gone after that, the call counts as
  interrupted.
- **Where a path leads is asked there,** before a file is read or changed without asking. If there's no answer, you're asked.
- **Records are in the other computer's home folder,** not in the folder, so `git clean` can't make a call look new.
- **None of it makes the window wait,** except reading what you picked, when you send it.
- **Deleting a chat in the Mac app asks the other computer to stop and forget its calls,** once. If it can't be reached, a
  running command goes on and the records stay.

## The desktop app

[`app.blood`](../pkg/desktop/app.blood) holds everything on the screen, and changes it when something is pressed or typed.
What has to happen outside, such as sending a message or saving a key, it leaves as a wish.
[`engine.blood`](../pkg/desktop/engine.blood) carries the wishes out between two frames and copies what came of them back.
Several chats can work at once, since each one is a `Talk` from `pkg/host` that never makes the window wait.

[`page.blood`](../pkg/desktop/page.blood) lays a chat out as lines on a grid of columns, so all of it can be selected. An
entry that hasn't changed keeps its lines. The leech is triangles worked out for each frame in
[`art.blood`](../pkg/desktop/art.blood), with no pictures or video.

[`side.blood`](../pkg/desktop/side.blood) is the left side and the menus, [`panel.blood`](../pkg/desktop/panel.blood) the tabs on
the right, and [`term.blood`](../pkg/desktop/term.blood) the terminal in one of them, which uses Blood's `ui.terminal`. Blood's window
passes on no right-clicks and has no web page to show, so [`mac/leech_mac.m`](../pkg/desktop/mac/leech_mac.m) adds both: it
watches for right-clicks and puts a `WKWebView` over the window. That view covers everything drawn there, so it's hidden while a
menu or a list is open.

[`plans.blood`](../pkg/desktop/plans.blood) has the automations, kept in `~/.leech/automations.json`. The next time is saved before a
run starts, so a crash can skip a run but never do it twice.

Keys go into the Mac's Keychain. `~/.leech/desktop.json` only has the folders, how the window is set up, and which companies have
a key. The models you turned off are in `~/.leech/models.json`, which the terminal reads too.

Finder starts apps without the PATH and keys that a shell sets up, so [`launch.sh`](../pkg/desktop/launch.sh) asks your
shell for them first, and goes on without them after 5 seconds.

## Put it somewhere else

Write a host for `core`:

1. Load every stored row with `load`.
2. Look at `phase` and do what the table above says. `way()` has the address, and
   `headers_for(key, chat)` the headers.
3. Pass what came back to `reply`, `approve` or `finish`. Store the row you get, then call `saved`.

[bench/bench.blood](../bench/bench.blood) is a small one that stores rows in a folder with `clot.file`, and
[pkg/host/host.blood](../pkg/host/host.blood) is a whole one, which the terminal version and the desktop app both use.
