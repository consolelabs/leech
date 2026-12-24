# Design system

The page is one HTML file with no framework and no web fonts. The styles are at the top of
[page/index.html](../page/index.html), and this describes them.

## Principles

- **The chat is the page.** One column, few borders, no decoration.
- **Red means leech, something went wrong, or text an edit takes out.** Nothing else is red.
- **Show the exact command.** What you approve is what runs, in full.
- **Follow the system.** Light or dark, and its own fonts.

## Color

Each token has a light and a dark value, set with `light-dark()`. Contrast is measured against the background.

| Token | Light | Dark | Contrast | Used for |
| --- | --- | --- | --- | --- |
| Background | `#ffffff` | `#171514` | | The page |
| Text | `#1d1a18` | `#ece8e4` | 17.3 / 14.9 | Messages, buttons |
| `--soft` | `#6d6762` | `#a39c96` | 5.6 / 6.7 | Status, thinking, hands |
| `--blood` | `#a3182a` | `#f0707f` | 7.7 / 6.4 | The name, errors, focus ring |
| Added text | `#1a6b35` | `#8fce9f` | 6.6 / 10.0 | What an edit puts in |
| `--line` | `#d9d6d2` | `#3a3735` | 1.4 / 1.5 | Borders |

All text passes WCAG AA (4.5). `--line` is faint on purpose, but it's also the only edge a button or text box has,
and that falls short of the 3 to 1 WCAG asks for.

## Type

| Use | Font | Size |
| --- | --- | --- |
| Messages | `system-ui` | 16 px, line height 1.5 |
| Status, tools, hands | `system-ui` | 14 px |
| Commands and output | `ui-monospace` | 13 px, line height 1.45 |

Your own messages are bold (600). That is all that sets them apart.

## Space and shape

- The column is at most 46 rem wide, with 1 rem around it.
- 1 rem between messages, and 0.5 rem between controls.
- Corners are 6 px. Borders are 1 px.

## Components

| Component | How it looks | States |
| --- | --- | --- |
| Message | Plain text. Yours is bold. | |
| Tool card | Bordered box: name and place, input, then output | Waiting, running, done |
| Edit | The path, then the old text after `-` in red and the new text after `+` in green. Tabs show as `⇥` | In a tool card |
| Button | Bordered, no fill | Disabled at 50% opacity, 2 px red focus ring |
| Note | Soft text in the chat, such as why a reply stopped or that the chat was shortened | |
| Status line | Soft text under the chat, read out by screen readers | |
| Error | Red text, with **Try again** if the chat is stuck | |

<picture><source media="(prefers-color-scheme: dark)" srcset="../.github/assets/asks-dark.png"><img src="../.github/assets/asks-light.png" alt="A message, a finished tool card, and a tool card with Run and Don’t run buttons" width="560"></picture>

## Terminal

The terminal version follows [OpenCode](https://opencode.ai)'s small mode: finished messages scroll away like any other
output, and only the prompt at the bottom is redrawn. It uses the terminal's own background and text color.

| Part | How it looks |
| --- | --- |
| Your message | Bold, after `›` |
| Thinking | Dim italic |
| Command | After `$`, in full. Its output is dim, and cut to 10 lines on screen |
| Edit | The path after `✎`, the old text after `-` in red, the new text after `+` in green |
| Prompt | Red bar `┃`. Yellow while **Always** is on |
| Question | Yellow `△`, with the choice in reverse colors |
| Status line | Dim: what's going on, the model, the company, the folder |

`NO_COLOR` turns off all styles. Control codes in a reply or in a command's output are removed, and characters that hide or
reorder text are shown by their code, so what you approve is what you see.

## Words

- Buttons say what happens: **Run**, **Don't run**, **Stop**, **Give up on it**.
- Say what is known. A command that was cut off "may have run".
- Short sentences, no jargon, and no blame.

## Brand

The banners share a look with the other Blood projects, and the page doesn't use it.

| | |
| --- | --- |
| Red | `#dc1f3a` |
| Black | `#0a0a0a` |
| Label | `#f2ede7` |
| Name | Impact, capitals, with rough edges |
| Tagline | Menlo, with key words on a red strip |
| Hatching | Something unfinished |

In charts leech is red and everyone else is gray, with every bar labeled.
