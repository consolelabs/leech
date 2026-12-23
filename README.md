<p align="center">
  <img src=".github/assets/banner.png" alt="leech: a small AI agent that lives in a browser tab. Refresh it and it carries on." width="100%">
</p>

<p align="center">
  <a href="https://github.com/phucledien/leech/tags"><img src="https://img.shields.io/github/v/tag/phucledien/leech?style=flat-square&amp;labelColor=0a0a0a&amp;color=dc1f3a&amp;label=version" alt="Latest version"></a>
  <a href="https://blood-lang.org"><img src="https://img.shields.io/badge/Blood-0.0.19-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="Built with Blood 0.0.19"></a>
  <a href="docs/architecture.md"><img src="https://img.shields.io/badge/wasm-294%20KB-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="The WebAssembly is 294 KB"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-dc1f3a?style=flat-square&amp;labelColor=0a0a0a" alt="License: MIT"></a>
  <a href="#not-yet"><img src="https://img.shields.io/badge/status-early-6b6b6b?style=flat-square&amp;labelColor=0a0a0a" alt="Status: early"></a>
  <a href="https://github.com/phucledien/leech/commits/main"><img src="https://img.shields.io/github/last-commit/phucledien/leech?style=flat-square&amp;labelColor=0a0a0a&amp;color=dc1f3a" alt="Last commit"></a>
</p>

<p align="center">
  <a href="#try-it">Try it</a> ·
  <a href="#features">Features</a> ·
  <a href="#speed">Speed</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/tools-and-hands.md">Add tools</a> ·
  <a href="docs/design-system.md">Design system</a>
</p>

Refresh the page while `leech` is working and it picks up where it left off. It's written in
[Blood](https://blood-lang.org) on top of [clot](https://github.com/phucledien/clot).

The agent's logic runs in the tab as WebAssembly. Commands run on your computer through a small program called the
hand, and only after you approve each one.

| 1. It asks first | 2. Refreshed while the command runs | 3. It picks up the result |
| --- | --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/asks-dark.png"><img src=".github/assets/asks-light.png" alt="A command waiting, with Run and Don’t run buttons"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/refreshed-dark.png"><img src=".github/assets/refreshed-light.png" alt="After a refresh, the same command still shows as running"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/done-dark.png"><img src=".github/assets/done-light.png" alt="The command’s output, and the reply that follows it"></picture> |

<sub>From the browser test, where a script stands in for Claude.</sub>

> [!NOTE]
> Early. So far it has only been tested against that stand-in, not the real Claude API.

## Try it

You need `blood`, `wasm-ld` (set `BLOOD_WASM_LD` to its path if it isn't found) and an Anthropic API key from the
[Claude Console](https://platform.claude.com).

```sh
git clone https://github.com/phucledien/leech && cd leech
./build.sh
./dist/leech-hand ~/some/folder dist
```

Open the link it prints and paste your key into the page.

## Features

- [x] Survives a refresh at any point, including while a command runs
- [x] Asks before every command, and never runs one twice on its own
- [x] Keeps chats in your browser, with no server of its own
- [x] Add tools with a JSON file, or in the page with a little JavaScript
- [x] Several hands in one chat, each in its own folder
- [x] Write a hand in any language: it's four HTTP requests
- [x] Your API key stays in the tab, and the hand never gets it
- [x] The agent does no I/O, so it can run somewhere other than a browser
- [x] Light and dark

### Not yet

- [ ] Shortening long chats. One chat can get too long for Claude to accept
- [ ] Hands on other machines without a tunnel. With an SSH tunnel should work, but hasn't been tried
- [ ] Models from other companies

## When it's interrupted

| Interrupted while | Afterwards |
| --- | --- |
| Claude is writing | The same request is sent again. You pay for both. |
| A command waits for your yes | It still waits. |
| A command runs | It keeps running, and the page picks up the result. |
| The hand restarts during a command | The same, once you open the new link it prints. |
| The hand never comes back | You can give up on the command. Claude is told that it may have run. |
| The computer restarts during a command | Claude is told that it may have run, fully or in part. |

A command never runs twice on its own. If the hand has no record of a command you approved, the page asks you
again.

## Speed

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/bench-dark.png"><img src=".github/assets/bench-light.png" alt="Opening a saved 250-turn chat: leech 7.5 ms, nanocode 21, pi-durable 43 with SQLite and 80 with JSONL. One turn with saving: leech 16 ms, nanocode 6.2, pi-durable 72 and 156." width="100%"></picture>

`leech` opens a 250-turn chat faster than nanocode and pi-durable, though its own time varies: a second set of runs
gave 12 to 14 ms. nanocode is faster per turn, because it saves once where `leech` saves four times, and it opens
short chats faster too. These are the native numbers. In Chrome, opening takes about 30 ms once the page has loaded.

[The benchmark](bench) has every number, what makes the comparison uneven, and how to run it yourself.

## Safety

- An approved command can do anything you can. The folder is where it starts, not a sandbox.
- Your key stays in the tab's session storage and goes only to `api.anthropic.com`. The hand never gets it.
- The hand listens only on this computer. It needs the token in its link, and refuses other websites.
- A hand's tool descriptions are read by Claude, so only add hands you trust.
- Chats are stored unencrypted in the browser. Commands and their output are in `.leech` in your folder.

## Documentation

| | |
| --- | --- |
| [Architecture](docs/architecture.md) | How the parts fit, and how to run the agent somewhere else |
| [Tools and hands](docs/tools-and-hands.md) | Add a tool, add a hand, or write your own |
| [Design system](docs/design-system.md) | Colors, type, components and wording |
| [Benchmark](bench/README.md) | Method and results |
| [clot](https://github.com/phucledien/clot) | The history underneath |

## Settings

The defaults are in `Setup` in `core/tools.blood`. The model is `claude-opus-5-6`, which needs 30-day data
retention; without that, use `claude-opus-5-5`. If Claude's safety filters decline a request, Anthropic
retries it on another model (`fallbacks`). If that declines too, your last message is dropped from what
Claude sees, because it would go on declining otherwise.

## Tests

```sh
./build.sh
blood test
node test/browser.mjs
```

The last one drives the built page in headless Chrome against a scripted stand-in for Claude.

## License

[MIT](LICENSE). Parts of the benchmark come from nanocode and are under the
[Apache License 2.0](bench/LICENSE-APACHE): see [its README](bench/README.md#license).
