export default {
  rootName: 'Root type name',
  nullOptional: 'Treat null as optional',
  makeSchema: 'Make a JSON Schema',
  note: 'Fields missing from some array items become optional; fields with different types become unions. Identical shapes share one type.',
} as const;
