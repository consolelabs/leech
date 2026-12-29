# Design system

Bloody, a little scary, and easy to read. It takes after [blood-lang.org](https://blood-lang.org). There's no framework.

| File | What's in it |
| --- | --- |
| [`page/style.css`](../page/style.css) | Colors, type, buttons, and the app in both looks |
| [`page/site.css`](../page/site.css) | The landing page and the docs |
| [`pkg/cli/ink.blood`](../pkg/cli/ink.blood) | The terminal version's colors |

## Principles

- **Dark only.** Red on near-black is the look.
- **Rough edges are for the name and buttons.** What you have to read stays clean.
- **Show the exact command.** What you approve is what runs, in full.
- **One chat, two looks.** Chat and CLI are the same page with other styles, so switching interrupts nothing.

## Color

Contrast is measured against the background, or against what's named.

| Token | Value | Contrast | Used for |
| --- | --- | --- | --- |
| `--bg` | `#0a0a0a` | | The page |
| `--ink` | `#f4f1ee` | 17.6 | Text |
| `--soft` | `#a19a97` | 7.2 | Status, thinking, output |
| `--hot` | `#ff4a5f` | 6.0, 5.5 on `#2a0d13` | Links, errors, focus ring, text an edit takes out |
| `--red` | `#dc1f3a` | 4.1 | The name, borders of what waits for you |
| `--fill` | `#ee3049` | 4.9 for its black text | Buttons and strips |
| `--add` | `#cfe0b6` | 12.3 on `#171d10` | Text an edit puts in |
| `--warn` | `#ffb35c` | 11.2 | The question in the CLI look |
| `--edge` | `#7a6a6a` | 3.9 | Borders of boxes you type in |
| `--line` | `#2b2626` | 1.3 | Borders that only decorate |

Text passes WCAG AA (4.5), and so do the edges of text boxes (3).

## Type

| Font | Used for |
| --- | --- |
| Anton | The name and big headings, in capitals. The name has rough edges from an SVG filter |
| IBM Plex Mono | Everything else, 15.5 px at a line height of 1.65 |

Both are free under the SIL Open Font License and come from [`page/fonts`](../page/fonts), since the app loads nothing from
other sites.

## Components

| Component | Chat | CLI |
| --- | --- | --- |
| Your message | Dark red bubble on the right | Bold, after `›` |
| Reply | Text, with bold, lists and code from Markdown | The same |
| Thinking | Folded, opens on click | The same |
| Tool card | Box: name and place, input, output. Red border while it waits for you | No box |
| Command | After `$` | After `$` |
| Edit | The path, then the old text in red and the new text in green. Tabs show as `⇥` | The path after `✎` |
| Question | Two buttons | `△` and two choices, or the keys `y`, `n`, the arrows and Enter |
| Message box | Boxed. **+**, the model, the effort and **Send** are under the text. While the model works, **Stop** takes the place of **Send** | A red bar on the left. No **Send**, but **Stop** shows here too |
| Hints | A list over the message box after `/`, `$` or `@` | The same |
| Chats and hands | On the left. On a phone, under **Menu** | Under **Menu** |
| Details | On the right: this chat, what it changed, the files. Under **Details** when there's no room | Under **Details** |
| How full the chat is | A ring at the top, red as it fills | The same |
| Models | A switch for each, grouped by company | The same |

| Chat | CLI |
| --- | --- |
| <img src="../.github/assets/asks.png" alt="A message, a finished tool card, and a tool card with Run and Don’t buttons"> | <img src="../.github/assets/cli.png" alt="The same kind of chat as a command line, asking Read this? and Change this?"> |

Things move only if the visitor's system allows motion.

## Terminal

The terminal version fills the window and is laid out like [OpenCode](https://opencode.ai): the chat scrolls, and the message box
stays at the bottom. There are no sides. The colors are leech's.

| Part | How it looks |
| --- | --- |
| New chat | The name in big red letters, with the message box in the middle |
| Your message | A raised box with a red bar on its left |
| Thinking | Dim italic |
| Command | After `$`, in full. Its output is dim, and cut to 10 lines on screen |
| Edit | The path after `✎`, the old text after `-` in red, the new text after `+` in green |
| Message box | A raised box with a red bar. The model, company and effort are inside it. It says "asks first" when it does. The bar is yellow while you type a command after `!` |
| Question | Yellow `△`, with the choice in black on red |
| Lists | A box over a darkened chat, with a search line, grouped under red headings |
| Bottom line | The folder on the left. How full the chat is, and the keys, on the right |

`NO_COLOR` turns off all styles. Control codes in a reply or in a command's output are removed, and characters that hide or
reorder text are shown by their code, so what you approve is what you see.

## Desktop

The Mac app has the colors and type of the chat look. Its values are in [`look.blood`](../pkg/desktop/look.blood).

| Part | How it looks |
| --- | --- |
| Opening | The leech over the whole screen, with your desktop darkened behind it and a red glow. It rises, looks at you, opens its mouth and lunges until you're inside. Then the steps appear on a card. A click skips it |
| Steps | One question each, with a title in Anton: *It found you*, *Who does it drink from?*, *Open a vein*, *Where does it live?*, *It's hungry* |
| The leech | Drawn from triangles, never from a picture. Small in the steps and in an empty chat, where its mouth follows the pointer |
| Chat | Plex Mono on a grid of columns, so everything can be selected, tables included |
| Left side | New chat, Search, Automations, then the chats by folder or by activity, and Settings. Right-clicking a chat opens its menu |
| Right side | Tabs. The first is about the chat: how full it is, its tokens and skills. **+** adds Review, Browser, Terminal or Open file. It can be made wider, and gives way in a small window |
| Icons | Apple's own symbols, in gray, lighter under the pointer. Each has a name for screen readers |
| Thinking and tool calls | One line each, folded: `▸ Ran` and the command, `▸ Changed` and the file. A click opens it. What waits for you is always open |
| Menus | A small box where you clicked. What can't be undone is last, and red |
| Terminal | Plex Mono, with leech's reds, greens and yellow for the 16 colors |
| App icon | The leech from the logo in bone on red, with a big round mouth and six teeth. No lines or shine: macOS adds the light, and its dark, clear and tinted looks. Made in Icon Composer from [`Leech.icon`](../pkg/desktop/assets/Leech.icon), then [`icon.sh`](../pkg/desktop/assets/icon.sh) |
| Disk image | The leech from the icon, filling the window. The app sits on its body and Applications in its mouth, so installing feeds it. It moves a little: the teeth chew and the body sways. Flat bone, red and dark red, and no words besides the names. Made by [`dmg/make.sh`](../pkg/desktop/dmg/make.sh), drawn by [`dmg/draw.py`](../pkg/desktop/dmg/draw.py) |
| Lists | Models are grouped by company under red headings, with **on** or **off** at the end where they can be switched |
| Question | A red bar over the message box, with the thing it's about outlined in red |

The opening is the one place where the joke comes first. The steps still say plainly what happens: where a key goes, and
what leech does by itself. With reduced motion there's no opening and the leech holds still.

## Words

- Buttons say what happens: **Run**, **Change it**, **Read it**, **Don't**, **Stop**, **Give up on it**.
- Say what is known. A command that was cut off "may have run".
- Short sentences, no jargon, and no blame. Jokes are for the landing page and empty chats, never for a question.

In charts leech is red and everyone else is gray, with every bar labeled.
