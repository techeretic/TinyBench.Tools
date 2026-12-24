export default {
  preview: 'Gradient preview',
  /** One color of the gradient, on the bar. {pos} is where it is, from 0 to 100. */
  stopAt: 'Stop at {pos}%',
  // Kinds of gradient
  linear: 'Linear',
  radial: 'Radial',
  conic: 'Conic',
  angle: 'Angle',
  // Shapes of a radial gradient
  circle: 'Circle',
  ellipse: 'Ellipse',
  stopColor: 'Stop color',
  position: 'Position',
  add: '+ Add stop',
  remove: 'Remove stop',
  reverse: '⇄ Reverse',
} as const;
