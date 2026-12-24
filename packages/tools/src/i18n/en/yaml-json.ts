export default {
  valid: '{format} <ok>· valid</ok>',
  /** Only on pages that aren't in English, above the parser's own message. */
  badYaml: 'This YAML isn’t valid. The parser says (in English):',
  note: 'Switching direction carries the current output over as the new input. Multi-document YAML (separated by <code>---</code>) becomes a JSON array.',
} as const;
