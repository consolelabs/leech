// The words of workload W, from nanocode's durability benchmark (pi-driver/w.mjs, commit 1c27258).
const WORDS = ['ledger', 'settlement', 'payout', 'invoice', 'batch', 'transfer', 'account', 'routing', 'currency', 'balance', 'receipt', 'merchant', 'network', 'fee', 'window', 'report']
function filler(seed, bytes) {
  let text = seed, at = seed.length % 16
  while (text.length < bytes) { text += ' ' + WORDS[at]; at = (at * 31 + 7) % 16 }
  return text.slice(0, bytes)
}
export const prompt = turn => filler('Turn ' + turn + ': please read the settlement notes for batch ' + turn + ' and summarize', 200)
export const TOOL_OUTPUT = filler('Settlement notes v1.', 1200)
export const ANSWER = filler('Summary: the batch settled on time.', 300)
