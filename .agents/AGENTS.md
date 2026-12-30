leech is a small coding agent written in [Blood](https://github.com/anomalyco/blood). It runs in a browser tab, a terminal
and a Mac app. The default branch is `main`: branch from it, target pull requests at it, and run commands from the repository root.

## Layout

- `pkg/core` is the agent. It does no I/O: it says what to do next, and whatever runs it does it.
- `pkg/web` is `core` as WebAssembly, and `page` is the website that uses it, in plain JavaScript with no dependencies.
- `pkg/script` runs programs the model writes, in QuickJS. `pkg/script/quickjs` is as QuickJS released it, so never edit it.
- `pkg/hand` runs approved commands on a computer and can serve the page.
- `pkg/cli` is the terminal version, and `pkg/desktop` the Mac app, drawn with Blood's own `ui` library.
- `pkg/host` is what those two share: chats in files, requests, keys and running approved commands.
- `deploy` is the Cloudflare site, `bench` the benchmark, and `dist` is built, so never edit it.
- Read [the architecture](../docs/architecture.md) before changing how the parts talk to each other, and nearby code before
  changing anything.

### The Mac app

In `pkg/desktop`:

| File | What it does |
| --- | --- |
| `main.blood` | Starts the app and opens its windows |
| `app.blood` | What the windows show, and what pressing things changes. It touches no files or network: it leaves wishes |
| `engine.blood` | Carries out the wishes: opens chats, talks to companies, runs what was approved, keeps keys |
| `view.blood`, `look.blood` | Draws the windows, and their colors, type and shapes |
| `side.blood`, `panel.blood`, `prefs.blood` | The left side and menus, the tabs on the right, and Settings |
| `plans.blood`, `term.blood` | Automations, and the terminal |
| `mac.blood`, `mac/` | Right-clicks and web pages, which Blood's window doesn't have. Objective-C |
| `page.blood` | Lays a chat out as lines, so all of it can be selected |
| `scene.blood`, `art.blood` | The opening, and the leech in it |
| `drive.blood` | Runs the app without a screen, for `test/desktop.py` and `test/desktop_far.py` |
| `bundle.sh`, `launch.c`, `launch.sh` | Builds `dist/Leech.app`, and what starts first inside it |
| `notarize.sh` | Signs the app for other Macs and sends it to Apple. Only when asked |
| `assets/` | The fonts, and the icon: change `Leech.icon`, then run `icon.sh` |
| `dmg/` | Packs the app into a disk image, and its picture |

If both apps need it, it goes in `pkg/host`, not here.

## Branch Names

At most three words, separated by hyphens. No slashes, and no prefixes such as `feat/` or `fix/`.

Examples: `desktop-app`, `safari-hand`, `fix-stop`.

## Commits and PR Titles

`type(scope): summary`, where the type is `feat`, `fix`, `docs`, `chore`, `refactor` or `test`. The scope is optional and is one
part: `core`, `web`, `page`, `hand`, `host`, `cli`, `desktop`, `deploy` or `bench`. If a change covers several, leave it out.

Examples: `fix(page): say why Safari can't reach a hand`, `docs: explain the free models`.

- Commit, push, merge, tag or deploy only when asked. A `v*` tag publishes a release.
- Never commit keys, hand links (they contain a token) or `.dev.vars`.

## Pull Requests

- One logical change each. Keep moved code apart from changed code where you can.
- Say what changed for the person using it, then how you checked it, and what you didn't check.
- Add a picture when something looks different.
- A pull request to `main` starts the `check` workflow: the build and every check below on Linux, except `test/desktop.py`
  and `test/desktop_far.py`, which need the Mac app. Run those two yourself. The `release` workflow can be started by hand on a branch to build and test
  Linux and macOS. It publishes nothing that way.

## Style

- Keep things in one function unless they're reused or the name makes the caller clearer.
- Return early instead of nesting, and leave out a variable that's used once if the line stays readable.
- Check unknown input once, where it comes in, and pass typed values on.
- Comment on what isn't obvious: a constraint, a surprise, a reason. Not on what the code already says.
- Don't add a dependency, or code for an unlikely case, without asking first.
- Blood has no formatter yet, so match the file you're in. Look up the language with `blood guide` and `blood guide std`
  instead of guessing.
- Words people read follow [the design system](../docs/design-system.md): short sentences, no jargon, no blame. Buttons
  say what happens. Update the docs in the same change.

## Rules That Are Easy to Break

- On the page, a tool that touches the computer asks first. In the terminal and the Mac app, `pkg/host/rules.blood` decides, the
  same for every model. An approved command never runs twice on its own.
- A new file the app loads also goes in `PAGE` in `pkg/hand/hand.blood`, or a page served by a hand won't have it.
- A new model company also goes in the security policy in `page/_headers` and `page/vercel.json`, unless it needs `--relay`.
  `test/free.mjs` checks that they agree.

## Checks

While working, run `blood check` and `blood test -k "part of a test's name"`. Before a pull request, run `./build.sh`,
`blood test` and what covers the change:

| Changed | Run |
| --- | --- |
| `pkg/core` or `pkg/web` | Everything below |
| `page` or `pkg/hand` | `node test/browser.mjs`, `node test/page.mjs`, `node test/providers.mjs` |
| `deploy` or the security policy | `node test/free.mjs` |
| `page/chat.js` | `node test/wasm.mjs` |
| `pkg/script` or `page/script.js` | `node test/script.mjs`, `python3 test/script.py` |
| `pkg/cli`, `pkg/host` or `pkg/hand` | `python3 test/terminal.py` |
| `pkg/host/far.blood` or `pkg/hand` | `python3 test/far.py` (needs `sshd`) |
| `pkg/core/file.blood` or `pkg/host/move.blood` | `python3 test/move.py` |
| `pkg/desktop`, `pkg/host` or `pkg/hand` | `python3 test/desktop.py` (macOS), and `python3 test/desktop_far.py` for folders on other computers |
| Only docs | Nothing, but try the commands you wrote |

- These use `dist`, so build first. The build needs `wasm-ld`; set `BLOOD_WASM_LD` to its path if it isn't found.
- The browser tests need Chrome (`CHROME` sets its path). `browser.mjs` and `providers.mjs` also need port 8377, which a
  running hand uses. Don't stop a hand you didn't start: ask.
- On Linux, the build needs clang 19 or newer (`BLOOD_CC` sets it), and `free.mjs` needs `WRANGLER` set to an installed
  `wrangler`, because one started by `npx` doesn't stop when told. `.github/workflows/check.yml` does both.
- The tests use stand-ins for the model companies. Don't use real keys or paid models without asking.
- When a test breaks, find out why before changing it. Say which checks you couldn't run.
