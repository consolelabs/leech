# Architecture

The agent decides what happens next, and everything around it only moves bytes.

```mermaid
flowchart LR
  subgraph tab["Browser tab"]
    page["page<br/>JavaScript"] <--> core["leech + clot<br/>WebAssembly"]
    page <--> db[("IndexedDB")]
  end
  page <-->|HTTPS| claude["Claude API"]
  page <-->|calls you approved| hand["hand<br/>on your computer"]
  hand --> folder[("Your folder")]
```

| Folder | What it is |
| --- | --- |
| [`core`](../core) | The agent. It does no I/O: it says what to do next and the host does it. |
| [`web`](../web) | `core` as WebAssembly. |
| [`page`](../page) | The chat page. Moves bytes between `core`, IndexedDB, Claude and the hands. |
| [`hand`](../hand) | Runs commands and serves the page. |
| [`bench`](../bench) | The benchmark. |

## One turn

```mermaid
sequenceDiagram
  actor You
  participant P as page
  participant A as agent
  participant D as IndexedDB
  participant C as Claude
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

## Phases

| Phase | What the host does |
| --- | --- |
| `Idle` | Waits for a message |
| `Model` | Sends `request()` to Claude and feeds the bytes to a `Stream` |
| `Tools` | Goes through `calls()` |

In `Tools`, each open call says what it needs:

| Need | Meaning |
| --- | --- |
| `Here` | Run it in the host. It's safe to repeat. |
| `Approval` | Ask the person first. |
| `Result` | It's running on a hand. Wait for it. |
| `Check` | It was running when the page closed. Ask the hand what became of it. |

## Rules it keeps

- **A chat keeps the tools it started with.** Claude rejects a chat whose tools or earlier messages change halfway,
  so the list is saved in the first row.
- **A reply is used whole or not at all.** If it's cut off or broken, the same request is sent again.
- **Hands remember call IDs on disk.** The same call sent twice runs once.

## Put it somewhere else

Write a host for `core`:

1. Load every stored row with `load`.
2. Look at `phase` and do what the table above says.
3. Pass what came back to `reply`, `approve` or `finish`. Store the row you get, then call `saved`.

[bench/bench.blood](../bench/bench.blood) is a small one that stores rows in a folder with `clot.file`.
