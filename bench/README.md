# Benchmark

How small leech is, how much memory many agents take, how fast a saved chat opens, and what saving costs.

The chat is workload W of [nanocode's durability benchmark](https://github.com/nanocodexyz/nanocode-durability-bench):
each turn is a 200-byte prompt, one tool call that returns 1,200 bytes, and a 300-byte answer. Claude is
a function inside the program, so no network or model time is counted. After every speed run of
leech, the last request is compared with what the workload should have produced, byte for byte.

## Size and memory

**The programs**, for an Apple silicon Mac, in MB:

| | leech | fx 0.0.21 | nanocode 0.7.0 |
| --- | ---: | ---: | ---: |
| Terminal program | 1.5 | 7.9 | 41.3 |
| The same, gzipped | 0.75 | 5.5 | 18.1 |
| Its memory, opened and waiting | 1.5 | 6.8 | 6.3 |
| WebAssembly | 0.45 | 2.2 | 19.8 |
| The same, compressed | 0.15 | 0.94 | 5.5 |

fx and nanocode do much more than leech, so this isn't the same thing made smaller. leech also uses the Mac's own `curl`
to reach the model, which isn't counted. nanocode's WebAssembly sizes are the ones
[it publishes](https://nanocode.xyz/experiments/the-harness-for-swarms), compressed with Brotli; the others were gzipped here.
fx's is `fx-core.wasm`, the one without a terminal.

**Many agents in one program**, all open and waiting. Memory for each, in KiB, with 1,000 agents (100 for 50 turns):

| Turns each has had | leech | fx | nanocode, SQLite | pi-durable, SQLite |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 2.8 | | 15 | 49 |
| 1 | 12 | 84 | 94 | 129 |
| 10 | 117 | 116 | 279 | 166 |
| 50 | 498 | 571 | 728 | 1,217 |

With nothing saved:

| Turns each has had | leech | leech.wasm in Node | fx | nanocode | pi-durable |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 5.2 | 27 | | 15 | 53 |
| 1 | 14 | 33 | 85 | 99 | 165 |
| 10 | 119 | 111 | 319 | 238 | 457 |
| 50 | 506 | | 2,608 | 704 | 2,715 |

- **leech is smallest while chats are short.** 10,000 agents with one turn each took 119 MB, and nanocode's took 909 MB.
- **From 10 turns on, leech and fx are about even** when chats are saved. leech keeps each whole chat in memory, at 10 to 12 KiB
  a turn, though the text itself is under 2 KB. That is where it has the most to gain.
- **The 50-turn row is rougher.** With only 100 agents, whatever Node itself holds on to weighs more on each, which counts against
  fx and pi-durable.
- **This counts what each agent adds.** The program around them takes 1 to 4 MB for leech and nanocode, about 30 MB for
  leech.wasm in Node, and 35 to 65 MB for fx and pi-durable, which also run in Node.
- **leech has no program that runs a swarm yet.** Its terminal version runs one chat. The benchmark holds many with
  the same library, which is what you would build one on.
- **Saving many chats at once is slow for leech.** Each has its own file, and every step waits for the drive: 1,000 agents took
  40 seconds for a turn each. nanocode took 6 and fx 16, though fx doesn't wait for the drive. pi-durable took 78.
- **One leech.wasm holds up to 1,023 chats**, because Blood's table for them has a fixed size. Closing one makes room. For more at once, start another.
- **Each saved chat keeps two files open**, so a system that allows 1,024 a program, as many Linux ones do, stops at about 500.
- Memory is macOS's physical footprint, read from outside each program. The rows for 0 and 1 turns are the middle of 3 runs.
  The rest were run once. fx only starts an agent at its first turn, so it has no row for 0. Every run is in [swarm.json](swarm.json).
- nanocode here is version 8e5adef, as in the speed results. The program above is its 0.7.0 release.

The idea, and the way of counting, are from nanocode's
[harness for swarms](https://nanocode.xyz/experiments/the-harness-for-swarms). They report 17 to 19 KiB for an empty nanocode
session on Linux, close to the 15 here.

## Speed

Apple M1 Pro, 16 GB, macOS 27. Middle of 3 runs. The laptop was in use and busy (load average 10 to 54), so
small differences mean little.

**Opening a saved chat**, up to having the next request ready to send, in ms:

| Turns | leech | leech in Chrome | nanocode | fx | pi-durable, SQLite | pi-durable, JSONL |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 8.3 | 10 | 2.8 | 40 | 40 | 63 |
| 10 | 4.1 | 14 | 3.0 | 54 | 38 | 59 |
| 100 | 9.8 | 15 | 8.5 | 166 | 42 | 64 |
| 250 | 7.5 | 30 | 21 | 397 | 43 | 80 |
| 1,000 | 20 | 62 | | | | |
| 6,400 | 110 | 413 | | | | |

- **Up to about 1,000 turns, leech's time is nearly all flushing the drive**, which is why it doesn't grow
  with the chat. Opening flushes the file and its folder, and the new message is flushed too. How long that
  takes varies: a second set of runs gave 12 to 14 ms for 1 to 250 turns.
- **nanocode is quicker on short chats** because it doesn't wait for a flush here. By 250 turns, reading the
  chat back costs it more than leech's flushes do.
- Time to start the program isn't counted for anyone. In Chrome, loading the page's WebAssembly takes
  another 15 to 40 ms.

Rebuilding the chat from its rows, without reading the file or flushing (middle of 9, separate runs):

| Turns | 1 | 10 | 100 | 250 | 1,000 | 6,400 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| leech, ms | 0.04 | 0.09 | 0.6 | 1.3 | 5.8 | 74 |

**One turn** in a 250-turn chat:

| | leech | leech in Chrome | nanocode | fx | pi-durable, SQLite | pi-durable, JSONL |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Time, ms | 16 | 3.9 | 6.2 | 189 | 72 | 156 |
| Time with nothing saved, ms | 0.03 | 0.76 | 0.77 | 5.9 | 2.4 | 2.4 |
| Stored, bytes | 2,213 | | 199 | 187,781 | 6,193 | 5,791 |
| Peak memory of the run, MB | 8 | | 14 | 361 | 195 | 158 |

- **leech is slower per turn than nanocode** because it saves four times a turn, once for each step, and
  nanocode saves once. Nearly all of the 16 ms is the drive flushing. If the program dies mid-turn, leech
  still has every finished step.
- **It stores 11 times more than nanocode**, which compresses. leech stores plain text.
- **fx was measured later**, on the same Mac. It shortened its 250-turn chat twice, which is part of its time, so it wasn't doing quite the same
  work. The fairer row is 100 turns, where it hadn't yet: 166 ms to open, and 52 ms a turn. fx also doesn't wait for the drive when it saves, by the notes in nanocode's benchmark.
- **Chrome's saves aren't the same promise.** They take under 1 ms each, too fast for a full drive flush,
  so a power cut may lose the last ones. Don't read that column as faster than the others.

- **Long chats get slower in Chrome.** With nothing saved, a turn takes 0.4 ms at 10 turns and 16 ms at 6,400.
  Most of that is `state`, which hands the page the whole chat again: 25 ms a call at 6,400 turns. The real
  page calls it after every step.

## Where the comparison stops

leech couldn't shorten a chat when these were measured. It can now, but it goes by the token counts Claude reports,
and the stand-in here reports none, so it still doesn't in this benchmark. By the workload's rule (4 bytes to a token)
the chat passes 200,000 tokens at turn 394, so 1,000 and 6,400 turns were run with no limit. The others shorten their chats there, so they were left out.
A 6,400-turn chat would be 3.3 million tokens, more than any Claude model takes.

Also different from nanocode's own results:

- They used a Linux server, where flushing is much faster. Don't compare those numbers with these.
- Chats were opened by a new process, but the files were still in the system's cache.
- On macOS, SQLite doesn't fully flush the drive unless told to. It was told to here, for both rivals, so
  every column but Chrome's and fx's makes the same promise.
- nanocode is version 8e5adef, the one in their results. fx is `libfx` 0.0.21 in Node. pi-durable is 1.8.0.

## Run it

Needs macOS, `blood`, `wasm-ld`, Node and Chrome. The full run takes about half an hour.

```sh
node bench/run.mjs --turns 1,10,100 --long 1000
```

To include nanocode, fx and pi-durable, build them once (needs cargo):

```sh
bench/rivals.sh ~/rivals
node bench/run.mjs --rivals ~/rivals
```

For many agents at once (also needs `python3`). With the others this takes over an hour, most of it saving 10 turns for each agent:

```sh
node bench/swarm.mjs --agents 1000 --turns 1,10 --rivals ~/rivals
```

It prints the full tables and writes every run to [results.json](results.json).

## License

`w.js`, the same text in `bench.blood`, and the files `rivals.patch` changes come from
[nanocode's benchmark](https://github.com/nanocodexyz/nanocode-durability-bench), changed to fit this one. They are under the
[Apache License 2.0](LICENSE-APACHE). Everything else here is [MIT](../LICENSE).
