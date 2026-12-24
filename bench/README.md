# Benchmark

How fast a saved chat opens, and what saving costs, as the chat gets longer.

The chat is workload W of [nanocode's durability benchmark](https://github.com/nanocodexyz/nanocode-durability-bench):
each turn is a 200-byte prompt, one tool call that returns 1,200 bytes, and a 300-byte answer. Claude is
a function inside the program, so no network or model time is counted. After every run, the last request
is compared with what the workload should have produced, byte for byte.

## Results

Apple M1 Pro, 16 GB, macOS 27. Middle of 3 runs. The laptop was in use and busy (load average 10 to 54), so
small differences mean little.

**Opening a saved chat**, up to having the next request ready to send, in ms:

| Turns | leech | leech in Chrome | nanocode | pi-durable, SQLite | pi-durable, JSONL |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 8.3 | 10 | 2.8 | 40 | 63 |
| 10 | 4.1 | 14 | 3.0 | 38 | 59 |
| 100 | 9.8 | 15 | 8.5 | 42 | 64 |
| 250 | 7.5 | 30 | 21 | 43 | 80 |
| 1,000 | 20 | 62 | | | |
| 6,400 | 110 | 413 | | | |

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

| | leech | leech in Chrome | nanocode | pi-durable, SQLite | pi-durable, JSONL |
| --- | ---: | ---: | ---: | ---: | ---: |
| Time, ms | 16 | 3.9 | 6.2 | 72 | 156 |
| Time with nothing saved, ms | 0.03 | 0.76 | 0.77 | 2.4 | 2.4 |
| Stored, bytes | 2,213 | | 199 | 6,193 | 5,791 |
| Peak memory of the run, MB | 8 | | 14 | 195 | 158 |

- **leech is slower per turn than nanocode** because it saves four times a turn, once for each step, and
  nanocode saves once. Nearly all of the 16 ms is the drive flushing. If the program dies mid-turn, leech
  still has every finished step.
- **It stores 11 times more than nanocode**, which compresses. leech stores plain text.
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
  every column but Chrome's makes the same promise.
- nanocode is version 8e5adef, the one in their results. pi-durable is 1.8.0.

## Run it

Needs macOS, `blood`, `wasm-ld`, Node and Chrome. The full run takes about half an hour.

```sh
node bench/run.mjs --turns 1,10,100 --long 1000
```

To include nanocode and pi-durable, build them once (needs cargo):

```sh
bench/rivals.sh ~/rivals
node bench/run.mjs --rivals ~/rivals
```

It prints the full tables and writes every run to [results.json](results.json).

## License

`w.js`, the same text in `bench.blood`, and the files `rivals.patch` changes come from
[nanocode's benchmark](https://github.com/nanocodexyz/nanocode-durability-bench), changed to fit this one. They are under the
[Apache License 2.0](LICENSE-APACHE). Everything else here is [MIT](../LICENSE).
