// Signing in with ChatGPT, so OpenAI answers on that plan instead of an API key. OpenAI sends people
// back only to an address on this computer, so it works only on a page that a hand serves.
// The tokens are kept for this tab only, and the hand never sees them.

const AUTH = 'https://auth.openai.com/api/accounts', API = 'https://api.openai.com/v1', PLAN = 'chatgpt.tokens.use.direct'
const back = () => location.origin + '/auth/callback'
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)))

export const possible = location.hostname === '127.0.0.1'
export const signedIn = () => !!sessionStorage.chatgpt
export const signOut = () => { delete sessionStorage.chatgpt }

export async function signIn() {
  const verifier = random(), state = random()
  sessionStorage.signing = JSON.stringify({ verifier, state })
  localStorage.device ??= crypto.randomUUID()
  location.assign(AUTH + '/authorize?' + new URLSearchParams({
    client_id: 'dynamic_agent_client', agent_name_hint: 'leech', ext_agent_host_id: 'urn:uuid:' + localStorage.device,
    response_type: 'code', redirect_uri: back(), resource: API, state, nonce: random(),
    scope: 'openid profile email offline_access resource.invoke ' + PLAN,
    code_challenge: base64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), code_challenge_method: 'S256',
  }))
}

// Call this when the page opens. It does something only on the way back from ChatGPT.
export async function finish() {
  const got = new URLSearchParams(location.search), signing = JSON.parse(sessionStorage.signing ?? 'null')
  if (!got.has('state')) return
  history.replaceState(null, '', location.pathname)
  delete sessionStorage.signing
  if (!signing || got.get('state') !== signing.state) throw new Error("That sign-in wasn't started in this tab. Try again.")
  if (!got.get('code') || !got.get('client_id')) throw new Error('ChatGPT sign-in failed: ' + (got.get('error_description') ?? got.get('error') ?? 'no code came back') + '.')
  await exchange(got.get('client_id'), { grant_type: 'authorization_code', code: got.get('code'), code_verifier: signing.verifier, redirect_uri: back() })
}

async function exchange(client, fields) {
  const r = await fetch(AUTH + '/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id: client, resource: API, ...fields }) })
  const t = await r.json().catch(() => ({}))
  if (!r.ok) {
    if (r.status < 500) signOut()
    throw Object.assign(new Error('ChatGPT sign-in failed: ' + (t.error_description ?? t.error?.message ?? t.error ?? r.status) + '.'), { status: r.status })
  }
  if (!t.access_token || !t.refresh_token || !String(t.scope).split(' ').includes(PLAN)) throw new Error("This ChatGPT account can't be used here. Use an API key instead.")
  sessionStorage.chatgpt = JSON.stringify({ client, access: t.access_token, refresh: t.refresh_token, until: Date.now() + t.expires_in * 1000 - 180000 })
}

export async function token() {
  const t = JSON.parse(sessionStorage.chatgpt)
  if (Date.now() < t.until) return t.access
  await exchange(t.client, { grant_type: 'refresh_token', refresh_token: t.refresh })
  return JSON.parse(sessionStorage.chatgpt).access
}

// The models this plan has.
export async function models() {
  const r = await fetch(API + '/models', { headers: { Authorization: 'Bearer ' + await token() } })
  return r.ok ? ((await r.json()).models ?? []).filter(m => m.visibility === 'list').map(m => m.slug) : []
}
