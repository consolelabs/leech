# Put it on the web

The page is a folder of plain files, so any web host can serve it. Chats stay in each visitor's browser, and
the host never sees them, except those on a free model.

```sh
./build.sh
```

If you know the address the site will have, build with it: `SITE=https://leech.example.com ./build.sh`. Links you share then
show a picture, and search engines know which address is the real one. Without it, those tags are left out.

This makes `dist/site`. Publish only that folder: the rest of `dist` is programs for your own computer.

| Address | What is there |
| --- | --- |
| `/` | The landing page |
| `/app` | The app |
| `/docs` | The docs |

Chats belong to the address they were made at. If you move the site to another domain, they stay behind at the old one.

| Host | Page | Free models |
| --- | --- | --- |
| [Cloudflare](#cloudflare) | Yes | Yes |
| [Vercel](#vercel) | Yes | From a Cloudflare one |
| [Netlify](#netlify) | Yes | From a Cloudflare one |
| [Any other](#any-other-host) | Yes, over HTTPS | From a Cloudflare one |

The landing page ends with a field for the mail list of Console Labs, the makers of leech. What people type there goes to
`letters.console.so`, the one address `form-action` in the security policy allows. On a site of your own, take the form out of
`page/index.html`.

On Cloudflare, the Worker also asks `https://go.console.so/said/leech.json` at most every 5 minutes to show recent posts in
the "People poke it" section of the landing page. Nothing about the visitor is sent, and the page stays unchanged when there
are no posts or the request fails. On a site of your own, set `SAID_URL` to `""` in `deploy/wrangler.jsonc` to turn it off.

Only the Cloudflare setup has been deployed for real. Its tests use Cloudflare's own local server and stand-ins for the
models (`node test/free.mjs`).

## Cloudflare

You need a Cloudflare account. The free plan is enough.

```sh
cd deploy
npx wrangler@4 deploy
```

It asks you to sign in, then prints the address. Visitors can chat right away on a free model, or bring their own key.

For a domain of your own that's in the same Cloudflare account, add `--domain`. Cloudflare makes the
DNS record and the certificate:

```sh
npx wrangler@4 deploy --domain leech.example.com
```

### The free models

Cloudflare runs these itself and gives every account [10,000 neurons a day](https://developers.cloudflare.com/workers-ai/platform/pricing/)
for nothing. A neuron is its unit for how much work a model does. The site stops at about that amount. On Workers Free,
Cloudflare stops there too, so there's no bill. On Workers Paid, you pay $0.011 for every 1,000 neurons above it. That can
happen if something else in your account uses neurons too, or by a little if a request takes more than expected.

On 2026-12-24 each of them wrote a file and read it back with `leech`'s tools, on the real page. That was one short task, so it
says nothing about which is best at long ones.

| Model | Neurons for a million tokens in | Out | Requests a day |
| --- | --- | --- | --- |
| `glm-4.7-flash` (the first choice) | 5,500 | 36,400 | 260 |
| `gemma-4-26b-a4b-it` | 9,091 | 27,273 | 186 |
| `gpt-oss-20b` | 18,182 | 27,273 | 100 |
| `gpt-oss-120b` | 31,818 | 68,182 | 55 |
| `qwen3.8-27b` | 40,909 | 290,909 | 34 |
| `mistral-small-3.1-24b-instruct` | 31,876 | 50,488 | 57 |
| `llama-4-scout-17b-16e-instruct` | 24,545 | 77,273 | 68 |
| `granite-4.0-h-micro` | 1,542 | 10,158 | 929 |
| `phonellm-mini-alpha-2` | 5,455 | 21,818 | 295 |

The last column is an estimate for everyone together, with 5,000 tokens in and 300 out. Each tool a model uses is one
more request, and long chats take more. These are all the models of December 2026 that need no paid plan, can use tools, hold
a chat of 100,000 tokens and have a listed price.

The limits are in [`deploy/wrangler.jsonc`](../deploy/wrangler.jsonc). Deploy again after changing them.

| Setting | At first | What it does |
| --- | --- | --- |
| `NEURONS_A_DAY` | `10000` | The most everyone together can use in a day. `0` turns these models off |
| `NEURONS_EACH` | `3000` | The most one person (one IP address) can use in a day |
| `DOLLARS_A_DAY` | `1` | The same as the first, for `gpt-6-luna` |
| `DOLLARS_EACH` | `0.10` | The same as the second, for `gpt-6-luna` |
| `ORIGINS` | none | Other sites whose pages may use them |

- **How it counts:** a request is counted at about the most it could use, and corrected once the model says what it did use.
  The prices are in [`deploy/worker.js`](../deploy/worker.js). Everything starts over at 00:00 UTC.
- **What it lets through:** words and tool calls, up to 200 KB. No pictures, no web search, no other models.
- **Who can use it:** anyone. Other websites are refused, but a program can pretend to be your page. The limits are
  what protects you.
- **What it sees:** these chats pass through your site on their way to the model. The code doesn't save or log them, and asks
  Cloudflare's gateway not to either. The gateway does by default, so after your first message, check in the dashboard that
  the logs of the gateway `default` are empty. The site counts usage under a scrambled form of each IP address, and deletes the counts when
  the next day's first message comes in.

### Add gpt-6-luna

This one costs money, and **you pay for it**. OpenAI charges $0.10 for a million tokens in and $0.50 for a million out
(December 2026).

1. In the [OpenAI dashboard](https://platform.openai.com), make a project just for this. Under **Settings**, **Limits**, set
   a monthly spend limit and turn on **Enforce a hard limit**. Without that, OpenAI only sends you an email.
2. Make an API key in that project.
3. In `deploy`, run this and paste the key when it asks:

   ```sh
   npx wrangler@4 secret put OPENAI_API_KEY
   ```

Reload the site, and `gpt-6-luna` is in the list of free models. OpenAI also gets the scrambled address, so it can block
one person instead of you. To remove the model, run `npx wrangler@4 secret delete OPENAI_API_KEY`.

### Use it in the terminal and on other sites

Put your site's address in `FREE` in [`pkg/core/providers.blood`](../pkg/core/providers.blood), such as
`https://leech.example.workers.dev`, and run `./build.sh`. The terminal version then starts on a free model if you have
no key, and so does a page served by a hand.

For a page on another host, do two more things:

- Add that page's address to `ORIGINS`, and deploy the Worker again.
- Add your `FREE` address after `connect-src 'self'` in `page/_headers` and `page/vercel.json`, then build and publish the
  page again. Browsers block the free models otherwise.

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

Copy `dist/site` there, and check four things:

- `/app` opens `app.html`, and `/docs` opens `docs.html`.
- It uses **HTTPS**. Browsers turn off parts the page needs without it.
- `leech.wasm` is sent as `application/wasm`. The page doesn't open otherwise.
- The headers from `page/_headers` are sent. They stop anything else from loading into a page that holds API keys. GitHub
  Pages can't send them, so use another host.

## Why the free models are on Cloudflare

Vercel and Netlify give something away too, but `leech` doesn't use it (December 2026):

- **[Vercel](https://vercel.com/docs/ai-gateway/pricing)** includes $5 a month for models on its AI Gateway, for some models
  only and with lower limits. That ends once you buy credits.
- **[Netlify](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/pricing-for-ai-features/)**
  takes 180 credits for each dollar of models. The free plan has 300 a month for everything, about $1.66 if models used all
  of it. **When they run out, all your Netlify sites go offline.**

## Connect your computer to the site

Start a hand with the site's address, then click **Add hand** and paste the link it prints:

```sh
./dist/leech-hand --origin https://leech.example.workers.dev ~/some/folder
```

- Chrome asks whether the site may reach this computer. If the page says there's no answer from the hand, allow it in the
  site's settings, to the left of the address.
- Safari doesn't let an HTTPS site reach a hand on your computer. Use Chrome, or let the hand serve the page itself and open
  the link it prints: `./dist/leech-hand ~/some/folder dist`. Chats and keys from the site aren't on that page.
- Other browsers haven't been tried.
- A hand on another computer works too: [over SSH or Tailscale](tools-and-hands.md#a-folder-on-another-computer).
- Whoever controls the site controls the page that asks before running commands. Only connect a hand to a site you
  trust, ideally your own.

## What works where

| | Page on the web | Page from a hand | Terminal |
| --- | --- | --- | --- |
| A key for Claude, OpenAI, DeepSeek, OpenRouter or GLM | Yes | Yes | Yes |
| ChatGPT plan | No | Yes | Yes |
| OpenCode Zen and Go | With a hand on `--relay` | With `--relay` | Yes |
| Ollama | If you allow the site, see below | Yes | Yes |
| Free models | On your Cloudflare site | With `FREE` | With `FREE` |

Ollama refuses websites it doesn't know. To allow yours, start it with
`OLLAMA_ORIGINS=https://leech.example.workers.dev`.
