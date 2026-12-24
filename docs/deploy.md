# Put it on the web

The page is a folder of plain files, so any web host can serve it. Chats stay in each visitor's browser, and
the host never sees them, unless you add the free model.

```sh
./build.sh
```

This makes `dist/site`. Publish only that folder: the rest of `dist` is programs for your own computer.

| Host | Page | Free model |
| --- | --- | --- |
| [Cloudflare](#cloudflare) | Yes | Yes |
| [Vercel](#vercel) | Yes | From a Cloudflare one |
| [Netlify](#netlify) | Yes | From a Cloudflare one |
| [Any other](#any-other-host) | Yes, over HTTPS | From a Cloudflare one |

None of these has been deployed for real yet. The Cloudflare setup is tested with Cloudflare's own local server and a
stand-in for OpenAI (`node test/free.mjs`).

## Cloudflare

You need a Cloudflare account. The free plan is enough.

```sh
cd deploy
npx wrangler@4 deploy
```

It asks you to sign in, then prints the address. Visitors bring their own key until you add a free model.

### Add a free model

Visitors can then chat without a key, on `gpt-6-luna`. **You pay for it.** OpenAI charges $0.10 for a million tokens
in and $0.50 for a million out (December 2026).

1. In the [OpenAI dashboard](https://platform.openai.com), make a project just for this. Under **Settings**, **Limits**, set
   a monthly spend limit and turn on **Enforce a hard limit**. Without that, OpenAI only sends you an email.
2. Make an API key in that project.
3. In `deploy`, run this and paste the key when it asks:

   ```sh
   npx wrangler@4 secret put OPENAI_API_KEY
   ```

Reload the site. **Free model** is now the first choice.

The limits are in [`deploy/wrangler.jsonc`](../deploy/wrangler.jsonc). Deploy again after changing them.

| Setting | At first | What it does |
| --- | --- | --- |
| `DOLLARS_A_DAY` | `1` | The most everyone together can use in a day |
| `DOLLARS_EACH` | `0.10` | The most one person (one IP address) can use in a day |
| `ORIGINS` | none | Other sites whose pages may use it |

- **How it counts:** a request is counted at the most it could cost, and corrected once OpenAI says what it used. The
  prices are in [`deploy/worker.js`](../deploy/worker.js), so update them if you change the model. Your OpenAI
  limit is the one that can't be wrong.
- **What it lets through:** words and tool calls, up to 200 KB. No pictures, no web search, no other model.
- **Who can use it:** anyone. Other websites are refused, but a program can pretend to be your page. The limits are
  what protects you.
- **What it sees:** chats on the free model pass through your site on their way to OpenAI. The code doesn't save or
  log them. It counts usage under a scrambled form of each IP address, sends that to OpenAI too so they can block one person
  instead of you, and deletes the counts when the next day's first message comes in.

To turn it off, run `npx wrangler@4 secret delete OPENAI_API_KEY`.

### Use it in the terminal and on other sites

Put your site's address in `FREE` in [`core/providers.blood`](../core/providers.blood), such as
`https://leech.example.workers.dev`, and run `./build.sh`. The terminal version then starts on the free model if you have
no key, and so does a page served by a hand.

For a page on another host, do two more things:

- Add that page's address to `ORIGINS`, and deploy the Worker again.
- Add your `FREE` address after `connect-src 'self'` in `page/_headers` and `page/vercel.json`, then build and publish the
  page again. Browsers block the free model otherwise.

## Vercel

```sh
npx vercel deploy dist/site --prod
```

`vercel.json` in that folder sets the security headers. Build on your computer, as above: Vercel's build machines don't
have `blood`.

## Netlify

```sh
npx netlify-cli deploy --dir dist/site --prod --no-build
```

`_headers` in that folder sets the security headers.

## Any other host

Copy `dist/site` there, and check three things:

- It uses **HTTPS**. Browsers turn off parts the page needs without it.
- `leech.wasm` is sent as `application/wasm`. The page doesn't open otherwise.
- The headers from `page/_headers` are sent. They stop anything else from loading into a page that holds API keys. GitHub
  Pages can't send them, so use another host.

## Connect your computer to the site

Start a hand with the site's address, then click **Add hand** and paste the link it prints:

```sh
./dist/leech-hand --origin https://leech.example.workers.dev ~/some/folder
```

- Chrome asks whether the site may reach this computer. If the page says there's no answer from the hand, allow it in the
  site's settings, to the left of the address. Only Chrome has been tried.
- Whoever controls the site controls the page that asks before running commands. Only connect a hand to a site you
  trust, ideally your own.

## What works where

| | Page on the web | Page from a hand | Terminal |
| --- | --- | --- | --- |
| A key for Claude, OpenAI, DeepSeek, OpenRouter or GLM | Yes | Yes | Yes |
| ChatGPT plan | No | Yes | Yes |
| OpenCode Zen and Go | With a hand on `--relay` | With `--relay` | Yes |
| Ollama | If you allow the site, see below | Yes | Yes |
| Free model | On your Cloudflare site | With `FREE` | With `FREE` |

Ollama refuses websites it doesn't know. To allow yours, start it with
`OLLAMA_ORIGINS=https://leech.example.workers.dev`.
