/** Names of ready-made gradients and shadows (src/lib/design-presets.ts). */
export default {
  // Gradients, named for their colors
  Dusk: 'Dusk',
  Lagoon: 'Lagoon',
  Ember: 'Ember',
  /** All colors, in a circle. */
  Prism: 'Prism',
  Mist: 'Mist',
  // Shadows, from light to strong
  Subtle: 'Subtle',
  Card: 'Card',
  'Soft lift': 'Soft lift',
  Floating: 'Floating',
  /** A hard edge, without blur. */
  Sharp: 'Sharp',
  /** Inside the box. */
  Inset: 'Inset',
  Glow: 'Glow',
} as const;
