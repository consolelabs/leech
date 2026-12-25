// Tools that run in this tab, without asking. Add yours to the list.
//
// run(input, past) returns the answer as text, or a promise of it. Throw to report an error to the model.
// - input has already been checked against input_schema's "required" and top-level types.
// - past is every earlier answered call in this chat: { name, input, answer: { text, is_error } }.
//
// If the tab is refreshed before the answer is saved, run is called again, so it must be safe to repeat.
// To use fetch, allow the address in POLICY in pkg/hand/hand.blood.

// The chat's own files are whatever its earlier write_file calls say they are.
function files(past) {
  return new Map(past.filter(c => c.name === 'write_file' && !c.answer.is_error).map(c => [c.input.path, c.input.text]))
}

const path = { type: 'string' }

export default [
  {
    name: 'read_file',
    description: "Read one of this chat's own files. They are private to the chat and are not on the user's computer.",
    input_schema: { type: 'object', properties: { path }, required: ['path'] },
    run(input, past) {
      const all = files(past)
      if (all.has(input.path)) return all.get(input.path)
      throw new Error(all.size ? 'No such file. This chat has:\n' + [...all.keys()].join('\n') : 'No such file. This chat has no files yet.')
    },
  },
  {
    name: 'write_file',
    description: "Create or replace one of this chat's own files. Use these for notes and drafts. They are not on the user's computer.",
    input_schema: { type: 'object', properties: { path, text: { type: 'string' } }, required: ['path', 'text'] },
    run: input => 'Saved ' + input.path + '.',
  },
]
