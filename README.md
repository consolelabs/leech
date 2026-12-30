<p align="center">
  <img src=".github/assets/banner.png" alt="leech: a small AI agent that lives in a browser tab. Refresh it and it carries on." width="100%">
</p>

<p align="center">
  <a href="https://github.com/consolelabs/leech/tags"><img src="https://img.shields.io/github/v/tag/consolelabs/leech?style=flat-square&amp;labelColor=0a0a0a&amp;color=dc1f3a&amp;label=version" alt="Latest version"></a>
  <a href="https://blood-lang.org"><img src="https://img.shields.io/badge/Blood-0.0.19-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="Built with Blood 0.0.19"></a>
  <a href="docs/architecture.md"><img src="https://img.shields.io/badge/wasm-702%20KB-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="The WebAssembly is 702 KB"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="License: MIT"></a>
  <a href="#not-yet"><img src="https://img.shields.io/badge/status-early-6b6b6b?style=flat-square&amp;labelColor=0a0a0a" alt="Status: early"></a>
  <a href="https://github.com/consolelabs/leech/commits/main"><img src="https://img.shields.io/github/last-commit/consolelabs/leech?style=flat-square&amp;labelColor=0a0a0a&amp;color=dc1f3a" alt="Last commit"></a>
</p>

<p align="center">
  <a href="https://leech.console.so">Website</a> ·
  <a href="https://leech.console.so/app">Open the app</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#features">Features</a> ·
  <a href="#speed">Speed</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/tools-and-hands.md">Add tools</a> ·
  <a href="docs/deploy.md">Deploy</a> ·
  <a href="docs/design-system.md">Design system</a>
</p>

Refresh the page while `leech` is working and it picks up where it left off. It's written in
[Blood](https://blood-lang.org) on top of [clot](https://github.com/consolelabs/clot).

The agent's logic runs in the tab as WebAssembly. Commands run on your computer through a small program called the
hand, and only after you approve each one. There's a terminal version and a Mac app too, which go ahead by themselves
unless you tell them to ask.

| 1. It asks first | 2. Refreshed while the command runs | 3. It picks up the result |
| --- | --- | --- |
| <img src=".github/assets/asks.png" alt="A command waiting, with Run and Don’t buttons"> | <img src=".github/assets/refreshed.png" alt="After a refresh, the same command still shows as running"> | <img src=".github/assets/done.png" alt="The command’s output, and the reply that follows it"> |

<sub>From the browser test, where a script stands in for Claude.</sub>

> [!NOTE]
> Early. It has been tested against stand-ins for each company, and for real with a small model in Ollama and
> the free ones on Cloudflare.

## Try it

**Right now:** [open the app](https://leech.console.so/app). Free models, no key and no account.

**In the terminal:** install it on macOS 15 or newer with Apple silicon, or on Linux. Then open a new terminal, run
`leech ~/some/folder`, and type `/` to see what it can do.

```sh
curl -fsSL https://leech.console.so/install | sh
```

This puts `leech` and `leech-hand` in `~/.leech/bin` and adds that folder to your PATH. Run it again to update.

### Build it yourself

You need `blood`, `wasm-ld` (set `BLOOD_WASM_LD` to its path if it isn't found), `curl`, and one of the
[models below](#models).

```sh
git clone https://github.com/consolelabs/leech && cd leech
./build.sh
```

**In the browser:** run this, open the link it prints, and pick a model.

```sh
./dist/leech-hand ~/some/folder dist
```

**In the terminal:** run this.

```sh
./dist/leech ~/some/folder
```

To go on with the last chat in that folder, add `-c`. The terminal and the Mac app share their chats; the browser
keeps its own, but [you can move them](#move-a-chat). If leech ever
crashes and your terminal looks wrong, run `reset`.

It runs commands and changes files without asking, with every model, and asks only before it touches a `.env` file. To be asked
each time, type `/ask`.

**In a folder on another computer:** install leech there too, and name the folder as `scp` does. It asks before commands and
changes there, until you pick Always. [More about this](docs/tools-and-hands.md#a-folder-on-another-computer-in-the-terminal-and-the-mac-app).

```sh
./dist/leech you@server:some/folder
```

In the Mac app, press ⌘K and pick "Open a folder on another computer".

**As a Mac app:** `./build.sh` also makes `dist/Leech.app`, for macOS 15 or newer. Move it to Applications, or open it from
there.

```sh
open dist/Leech.app
```

<img src=".github/assets/opening.jpg" alt="The opening: a leech with its mouth full of teeth, over the whole screen">

The first time, a leech comes out of the screen and then asks for a model, a key and a folder. To see it again, press ⌘K
and pick "Play the opening again". If your Mac is set to reduce motion, it goes straight to the questions.

<img src=".github/assets/desktop.png" alt="The Mac app: chats on the left, an edit waiting for a yes, and what changed on the right">

| Keys | What they do |
| --- | --- |
| ⌘N, ⌘O | New chat, open a folder |
| ⌘K | Search chats and actions |
| ⌘/ | Pick a model |
| ⌘, | Settings and keys |
| ⌘↩ | Say yes to what it asks |
| Esc | Stop, or close what's open |
| ⌘B, ⌘I | Show or hide the left side, the right side |
| ⌘1 to ⌘9 | Go to a chat |
| ⌘E | Set how hard it thinks |
| ⌘U | Send a file or picture along. ⌘V does the same for a picture you copied |
| ⌃⌘R, ⌃⌘B, ⌃⌥T, ⌃⌘P | On the right: review what changed, a browser, a terminal, a file |
| ⌥⌘W | Close the tab on the right |

Right-click a chat to rename, pin, copy, save, archive or delete it. Settings has the rest: when it asks, text size, companies,
models and the archive.

**Automations** are things it does again and again, each time in a new chat. They run only while the app is open. One that's
missed by more than an hour is left out, and the list says so. They work by the same rules as a chat: unless you change when it
asks, they run commands and change files while you're away.

To pack the app as a disk image, for dragging it to Applications:

```sh
sh pkg/desktop/dmg/make.sh dist/Leech.app dist/Leech.dmg
```

Or download it from the [latest release](https://github.com/consolelabs/leech/releases/latest). That one is signed and checked by
Apple, so it opens without a warning. One you build yourself is only signed for your own Mac.

**On the web:** put the page on Cloudflare, Vercel or another host with the [deploy guide](docs/deploy.md).

## What you can type

These work the same in the browser, the terminal and the Mac app.

| Type | What happens |
| --- | --- |
| `/` at the start | A list of what leech can do, and your own commands |
| `$` | Pick a skill. Its text goes along with your message |
| `@` | Pick a file. What it says, or shows if it's a picture, goes along |
| `!` at the start | Runs a command yourself, right away. The model sees it with your next message |

Skills and commands are the ones you may already have for other agents: `SKILL.md` folders and Markdown files in
`.agents`, `.claude` or `.opencode` in your folder, and in `~/.agents`, `~/.claude`, `~/.config/opencode` or `~/.leech`. `AGENTS.md` or `CLAUDE.md` in the folder is read when a chat starts.

## Models

| Company | What you need | Notes |
| --- | --- | --- |
| Claude | API key | Anthropic doesn't let other apps use a Claude plan |
| OpenAI | API key or ChatGPT plan | The plan works in the terminal, in the Mac app and on a page from a hand |
| DeepSeek, OpenRouter, GLM | API key | |
| GLM Coding Plan | The plan's API key | Counts against the plan instead of your balance |
| OpenCode Zen and Go | API key | In the browser, start the hand with `--relay` |
| Ollama | Nothing | Runs on your computer. Pick a model that can use tools |
| Free model | Nothing | GLM-4.7 Flash or eight others, on [a site you deploy to Cloudflare](docs/deploy.md#the-free-models) |

Models are grouped by company, and each can be turned off so it isn't offered. You can type any model name, not only the
suggested ones. In a chat that has begun, any other model you pick answers from your next message on. If it's from another
company, the whole chat goes to that company, with what your commands and files put in it, but without the earlier models'
thinking. The first reply after a switch costs more, since the new model reads the whole chat afresh. A model that can't look at
pictures is told where there was one, and if the chat is too long for the new model, the old one writes a summary first. How
hard it thinks can be changed at any time, for models that allow it. To add a company that speaks one of the same formats, add
an entry to [`pkg/core/providers.blood`](pkg/core/providers.blood).

The terminal and the Mac app also read keys from the environment: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`,
`OPENROUTER_API_KEY`, `ZAI_API_KEY`, `ZAI_CODING_API_KEY` and `OPENCODE_API_KEY`.

## Features

- [x] Survives a refresh at any point, including while a command runs
- [x] Runs commands, and reads and edits real files
- [x] The page asks before every one of those. The terminal and the Mac app ask as much as you want them to
- [x] Never does one twice on its own
- [x] Shows an edit as before and after when it asks
- [x] Files, pictures, skills and your own commands, with help while you type
- [x] Shows how full the chat is, and the tokens it used
- [x] Sets how hard the model thinks
- [x] Switches to another model inside a chat, also one from another company
- [x] Keeps chats in your browser, with no server of its own
- [x] Add tools with a JSON file, or in the page with a little JavaScript
- [x] Lets the model write a short program that calls several tools, and still asks for each call
- [x] Several hands in one chat, each in its own folder
- [x] Hands on other computers, over SSH or Tailscale
- [x] Folders on other computers in the terminal and the Mac app, over SSH
- [x] Write a hand in any language: it's four HTTP requests
- [x] Shortens long chats: the model works from a summary, and you still see everything
- [x] Claude, OpenAI, DeepSeek, OpenRouter, GLM, OpenCode and Ollama
- [x] Your ChatGPT plan instead of an API key
- [x] A terminal version, with chats that survive being killed
- [x] A Mac app, with several chats working at once
- [x] In the Mac app: a review of what changed, a browser, a terminal and your files, side by side with the chat
- [x] In the Mac app: automations, which run at a time you pick
- [x] Moves a chat between the browser and the terminal, as a file
- [x] A site of your own, with free models for visitors
- [x] Two looks for the same chat: an app and a command line

### Not yet

- [ ] Signing in to OpenCode without a key. OpenCode has no documented way for apps like leech to offer that yet

## Move a chat

To go on in the terminal with a chat from the browser, or the other way around:

1. Type `/export` in the chat. It's saved as a `.leech` file in your Downloads. In the terminal, `/export some/path` puts it
   somewhere else.
2. Type `/import` where you want to go on, and pick the file. You can also drop it on the page or the terminal.

The chat stays where it was too, and from then on the two have nothing to do with each other. The Mac app has no command for
this yet, but it shows the chats you open in the terminal, in the same folder.

- **Everything said in the chat is in the file**, with what commands printed and files said. It isn't encrypted, so mind who you
  give it to. Your keys and the links of your hands are not in it.
- **Opening one never runs anything.** What was still going on ends, and the model is told.
- **In the browser, you pick the hand** that the chat works on from then on. In the terminal, that's the folder leech is open in,
  also if it's [on another computer](docs/tools-and-hands.md#a-folder-on-another-computer-in-the-terminal-and-the-mac-app). The file itself is
  always on this one, and a path you type starts at your home folder then.
- **The terminal asks before every command in it**, even where it otherwise goes ahead, since someone else may have written the
  chat. **Always** ends that until you open the chat again.
- It keeps its model, so you need that company's key there too, or pick another model. The website's free models only work in
  the browser, so in the terminal such a chat goes on with another one.

## How to stop it

| Where | How |
| --- | --- |
| Browser | **Stop**, where **Send** was |
| Terminal | Esc, or Ctrl+C |
| Mac app | **Stop**, or Esc |

This ends the reply, also while it waits to try again. What it had written of that reply is dropped, and the chat says "You
stopped this." It stays stopped when you open the chat again, and you can send another message right away.

A command that's running is stopped the same way, but in the browser it has its own **Stop**, next to it. If the model
ran it, the model is told that you stopped it and goes on from there. To end that too, stop once more.

Closing the tab doesn't stop a command: it keeps running on your computer, and you see the result when you open the chat again.
Closing the terminal version or the Mac app doesn't stop one either.

## When it's interrupted

| Interrupted while | Afterwards |
| --- | --- |
| The model is writing | The same request is sent again. You pay for both. If you [stopped it](#how-to-stop-it) first, nothing is sent. |
| The model is shortening the chat | The same. Once the summary is saved, it isn't paid for again. |
| A command waits for your yes | It still waits. |
| A command runs | It keeps running, and the page picks up the result. |
| The hand restarts during a command | The same, once you open the new link it prints. |
| The hand never comes back | You can give up on the command. The model is told that it may have run. |
| The computer restarts during a command | The model is told that it may have run, fully or in part. |

A command never runs twice on its own. If the hand has no record of a command you approved, the page asks you
again.

## Size

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/size-dark.png"><img src=".github/assets/size-light.png" alt="The terminal program: leech 1.5 MB, fx 7.9, nanocode 41.3. Memory for each of 1,000 open agents after one turn: leech 12 KiB, fx 84, nanocode 94, pi-durable 129." width="100%"></picture>

This was measured before the terminal version filled the whole window. Its program is 1.8 MB now.

Agents this small can be kept open by the thousand: 10,000 of them, one turn each, took 119 MB. The big lead is for
short chats: by 10 turns `leech` and fx both take about 117 KiB. fx and nanocode also do much more than `leech` does, and
`leech` doesn't come with a program that runs a swarm yet.

## Speed

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/bench-dark.png"><img src=".github/assets/bench-light.png" alt="Opening a saved 250-turn chat: leech 7.5 ms, nanocode 21, pi-durable 43 with SQLite and 80 with JSONL, fx 397. One turn with saving: leech 16 ms, nanocode 6.2, pi-durable 72 and 156, fx 189." width="100%"></picture>

`leech` opens a 250-turn chat faster than nanocode, fx and pi-durable, though its own time varies: a second set of runs
gave 12 to 14 ms. nanocode is faster per turn, because it saves once where `leech` saves four times, and it opens
short chats faster too. These are the native numbers. In Chrome, opening takes about 30 ms once the page has loaded.

[The benchmark](bench) has every number, what makes the comparison uneven, and how to run it yourself.

## Safety

- The terminal and the Mac app don't ask before commands and changes unless you tell them to, with `/ask` or in Settings. They
  do ask before a `.env` file, also when a command names one. A command that gets to it in a roundabout way isn't noticed.
- Opening a saved chat never runs anything by itself, since a chat can come with a repository. What was waiting in it asks.
- A chat [from a file](#move-a-chat) can hold instructions for the model that you don't see, so it asks before every command.
- A command can do anything you can. The folder is where it starts, not a sandbox. The file tools can reach
  files outside it too, but only by a path that says so: a link that leads out of the folder is refused.
- What a tool reads or prints goes to the company whose model you use. Once you switch a chat to another company, that one gets
  all of it, from the beginning.
- In the browser, your key stays in the tab's session storage and goes only to the company it's for. The hand never gets
  it, except for OpenCode with `--relay`: then it passes the key on and doesn't save it.
- In the terminal, a key you type is kept in memory until you close it, unless you choose to save it. Then it's in
  `~/.leech/keys.json`, unencrypted and readable only by you. A ChatGPT sign-in is saved in `~/.leech` the same way.
- The Mac app keeps keys in your Mac's Keychain. It can also use the ones the terminal saved.
- `!` runs what you typed without asking, since you typed it.
- **Always** stops it from asking in that folder, also after you close it. `/ask` turns it back, and makes it ask in
  other folders too. This is kept in
  `~/.leech/rules.json`, never in the folder, so a repository can't bring its own.
- The browser in the Mac app opens only web pages, and gives them no camera or microphone. The model can't see or use it.
- The hand listens only on this computer. It needs the token in its link, and refuses other websites. `--share tailscale`
  lets your own devices reach it. `--share cloudflared` puts it on the internet, where only the token protects it.
- A hand's tool descriptions are read by the model, so only add hands you trust.
- Chats are stored unencrypted, in the browser or in `.leech` in your folder. Commands and their output are in `.leech` too.
- Chats on a free model pass through the site that offers it.

## Documentation

| | |
| --- | --- |
| [Architecture](docs/architecture.md) | How the parts fit, and how to run the agent somewhere else |
| [Tools and hands](docs/tools-and-hands.md) | Add a tool, add a hand, or write your own |
| [Deploy](docs/deploy.md) | Cloudflare, Vercel, Netlify, and the free models |
| [Design system](docs/design-system.md) | Colors, type, components and wording |
| [Benchmark](bench/README.md) | Method and results |
| [clot](https://github.com/consolelabs/clot) | The history underneath |

## Settings

The defaults are in `Setup` in `pkg/core/tools.blood`. Claude's first suggestion is `claude-opus-5-6`, which needs 30-day data
retention; without that, use `claude-opus-5-5`. If Claude's safety filters decline a request, Anthropic
retries it on another model (`fallbacks`). If that declines too, your last message is dropped from what
Claude sees, because it would go on declining otherwise.

When a chat passes 150,000 tokens (`shorten_at`), or 24,000 on a free model, the model is asked for a summary before
its next reply. That is one more request to pay for. The summary replaces everything up to the model's latest reply, which
stays word for word along with what came after it. If the model can't write one, the chat goes on whole and asks again
once it has grown by another third.

## Releases

Set `VERSION` in [`pkg/cli/view.blood`](pkg/cli/view.blood) first, since the terminal version shows it. Then pushing a tag such as `v0.2.0` makes GitHub build and test `leech` and `leech-hand` for macOS and Linux, and publish them for
[`page/install`](page/install) to download. See [`release.yml`](.github/workflows/release.yml).

The Mac app isn't built there, since signing needs an Apple developer account. On a Mac that has one in Xcode:

```sh
VERSION=0.2.0 sh pkg/desktop/bundle.sh
sh pkg/desktop/notarize.sh TEAM_ID
sh pkg/desktop/dmg/make.sh dist/Leech.app dist/Leech.dmg
gh release upload v0.2.0 dist/Leech.dmg
```

## Tests

```sh
./build.sh
blood test
node test/browser.mjs    # the page in headless Chrome, with a stand-in for Claude
node test/page.mjs       # what you can type, the sides, models, and sharing a hand
node test/providers.mjs  # the same, with stand-ins for the other companies
node test/free.mjs       # the site and its free models, in Cloudflare's local server
node test/said.mjs       # what people say on the landing page, in Cloudflare's local server
node test/wasm.mjs       # many chats opened and closed in leech.wasm
node test/script.mjs     # programs a model writes, in script.wasm
python3 test/script.py   # the same in the terminal, with refusals and a crash halfway
python3 test/terminal.py # the terminal version, in a real terminal
python3 test/far.py      # the same in a folder on another computer. Needs sshd
python3 test/desktop.py  # the Mac app without a screen, with real clicks and keys
python3 test/desktop_far.py # the same in a folder on another computer. Needs sshd
```

## License

Built by [Console Labs](https://console.so). [MIT](LICENSE). The fonts in [`page/fonts`](page/fonts) are under the SIL Open Font License. [QuickJS](pkg/script/quickjs), which runs the scripts models write, is under [the MIT license](pkg/script/quickjs/LICENSE). Parts of the benchmark come from nanocode and are under the
[Apache License 2.0](bench/LICENSE-APACHE): see [its README](bench/README.md#license).
