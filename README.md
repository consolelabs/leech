<p align="center">
  <img src=".github/assets/banner.png" alt="leech: a small AI agent that lives in a browser tab. Refresh it and it carries on." width="100%">
</p>

<p align="center">
  <a href="https://github.com/consolelabs/leech/tags"><img src="https://img.shields.io/github/v/tag/consolelabs/leech?style=flat-square&amp;labelColor=0a0a0a&amp;color=dc1f3a&amp;label=version" alt="Latest version"></a>
  <a href="https://blood-lang.org"><img src="https://img.shields.io/badge/Blood-0.0.19-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="Built with Blood 0.0.19"></a>
  <a href="docs/architecture.md"><img src="https://img.shields.io/badge/wasm-446%20KB-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="The WebAssembly is 446 KB"></a>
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
hand, and only after you approve each one. There's a terminal version and a Mac app too.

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
`leech ~/some/folder`, and type `/help` to see what it can do.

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

To go on with the last chat in that folder, add `-c`. The terminal and the Mac app share their chats; the browser keeps its own. If leech ever
crashes and your terminal stops showing what you type, run `stty sane`.

**As a Mac app:** `./build.sh` also makes `dist/Leech.app`, for macOS 15 or newer. Move it to Applications, or open it from
there.

```sh
open dist/Leech.app
```

<img src=".github/assets/opening.jpg" alt="The opening: a leech with its mouth full of teeth, over the whole screen">

The first time, a leech comes out of the screen and then asks for a model, a key and a folder. To see it again, press ⌘K
and pick "Play the opening again". If your Mac is set to reduce motion, it goes straight to the questions.

<img src=".github/assets/desktop.png" alt="The Mac app, with an edit waiting for a yes">

| Keys | What they do |
| --- | --- |
| ⌘N, ⌘O | New chat, open a folder |
| ⌘K | Search chats and actions |
| ⌘/ | Pick a model |
| ⌘, | Settings and keys |
| ⌘↩ | Say yes to what it asks |
| Esc | Stop, or close what's open |
| ⌘B, ⌘1 to ⌘9 | Show or hide the chats, go to a chat |
| @ | Mention a file |

The app is only signed for the Mac that built it. To give it to others, it would have to be signed and notarized with an
Apple developer account, which isn't set up.

**On the web:** put the page on Cloudflare, Vercel or another host with the [deploy guide](docs/deploy.md).

## Models

| Company | What you need | Notes |
| --- | --- | --- |
| Claude | API key | Anthropic doesn't let other apps use a Claude plan |
| OpenAI | API key or ChatGPT plan | The plan works in the terminal, in the Mac app and on a page from a hand |
| DeepSeek, OpenRouter, GLM | API key | |
| OpenCode Zen and Go | API key | In the browser, start the hand with `--relay` |
| Ollama | Nothing | Runs on your computer. Pick a model that can use tools |
| Free model | Nothing | GLM-4.7 Flash or eight others, on [a site you deploy to Cloudflare](docs/deploy.md#the-free-models) |

You can type any model name, not only the suggested ones. A chat keeps the model it started with. To add a company that
speaks one of the same formats, add an entry to [`pkg/core/providers.blood`](pkg/core/providers.blood).

The terminal and the Mac app also read keys from the environment: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`,
`OPENROUTER_API_KEY`, `ZAI_API_KEY` and `OPENCODE_API_KEY`.

## Features

- [x] Survives a refresh at any point, including while a command runs
- [x] Runs commands, and reads and edits real files
- [x] Asks before every one of those, and never does one twice on its own
- [x] Shows an edit as before and after when it asks
- [x] Keeps chats in your browser, with no server of its own
- [x] Add tools with a JSON file, or in the page with a little JavaScript
- [x] Several hands in one chat, each in its own folder
- [x] Write a hand in any language: it's four HTTP requests
- [x] Shortens long chats: the model works from a summary, and you still see everything
- [x] Claude, OpenAI, DeepSeek, OpenRouter, GLM, OpenCode and Ollama
- [x] Your ChatGPT plan instead of an API key
- [x] A terminal version, with chats that survive being killed
- [x] A Mac app, with several chats working at once
- [x] A site of your own, with free models for visitors
- [x] Two looks for the same chat: an app and a command line

### Not yet

- [ ] Hands on other machines without a tunnel. With an SSH tunnel should work, but hasn't been tried
- [ ] Moving a chat between the browser and the terminal
- [ ] Switching models inside a chat

## When it's interrupted

| Interrupted while | Afterwards |
| --- | --- |
| The model is writing | The same request is sent again. You pay for both. |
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

- An approved command can do anything you can. The folder is where it starts, not a sandbox. The file tools can reach
  files outside it too, but only by a path that says so: a link that leads out of the folder is refused.
- What a tool reads or prints goes to the company whose model you use.
- In the browser, your key stays in the tab's session storage and goes only to the company it's for. The hand never gets
  it, except for OpenCode with `--relay`: then it passes the key on and doesn't save it.
- In the terminal, a key you type is kept in memory until you close it. A ChatGPT sign-in is saved in `~/.leech`, readable
  only by you.
- **Always** in the terminal stops it from asking until you close it.
- The hand listens only on this computer. It needs the token in its link, and refuses other websites.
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

Pushing a tag such as `v0.2.0` makes GitHub build and test `leech` and `leech-hand` for macOS and Linux, and publish them for
[`page/install`](page/install) to download. See [`release.yml`](.github/workflows/release.yml).

## Tests

```sh
./build.sh
blood test
node test/browser.mjs    # the page in headless Chrome, with a stand-in for Claude
node test/providers.mjs  # the same, with stand-ins for the other companies
node test/free.mjs       # the site and its free models, in Cloudflare's local server
node test/wasm.mjs       # many chats opened and closed in leech.wasm
python3 test/terminal.py # the terminal version, in a real terminal
python3 test/desktop.py  # the Mac app without a screen, with real clicks and keys
```

## License

Built by [Console Labs](https://console.so). [MIT](LICENSE). The fonts in [`page/fonts`](page/fonts) are under the SIL Open Font License. Parts of the benchmark come from nanocode and are under the
[Apache License 2.0](bench/LICENSE-APACHE): see [its README](bench/README.md#license).
