/** What a photo's metadata says (src/lib/metadata.ts): the names of its fields and blocks. */
export default {
  unsupported: 'Only JPEG, PNG and WebP are supported.',
  // Fields
  gps: 'GPS location',
  altitude: 'Altitude',
  make: 'Camera make',
  model: 'Camera model',
  software: 'Software',
  modified: 'Modified',
  artist: 'Artist',
  copyright: 'Copyright',
  taken: 'Taken',
  lens: 'Lens',
  aperture: 'Aperture',
  exposure: 'Exposure',
  iso: 'ISO',
  focal: 'Focal length',
  serial: 'Camera serial number',
  owner: 'Owner name',
  description: 'Description',
  timeZone: 'Time zone offset',
  // Blocks, and a comment is a field too
  comment: 'Comment',
  text: 'Text',
  timestamp: 'Timestamp',
} as const;
