export default {
  input: 'IPv4 address with prefix or netmask',
  badAddress: '“{address}” is not a valid IPv4 address.',
  badInput: 'Enter an address like {prefixed} or {masked}.',
  badPrefix: 'The prefix must be between 0 and 32.',
  badMask: '{mask} is not a valid netmask (its 1 bits must be contiguous).',
  // The answer
  network: 'Network',
  netmask: 'Netmask',
  wildcard: 'Wildcard',
  broadcast: 'Broadcast',
  noBroadcast: '— (none for /31 and /32)',
  usableHosts: 'Usable hosts',
  hostCount: 'Host count',
  usableOf: '{usable} usable of {total}',
  type: 'Type',
  addressBits: 'Address in binary',
  maskBits: 'Mask in binary',
  // Kinds of addresses
  private: 'Private (RFC 1918)',
  loopback: 'Loopback',
  linkLocal: 'Link-local',
  carrier: 'Carrier-grade NAT (RFC 6598)',
  documentation: 'Documentation (RFC 5737)',
  benchmarking: 'Benchmarking (RFC 2544)',
  multicast: 'Multicast',
  reserved: 'Reserved',
  /** What the standard calls addresses that start with 0. */
  thisNetwork: '“This network”',
  public: 'Public',
  // Smaller subnets
  splitInto: 'Split into',
  prefix: 'Subnet prefix',
  /** {n} is how many addresses each subnet has. There are always two subnets or more. */
  subnets: { one: '{subnets} subnets of {n} address', other: '{subnets} subnets of {n} addresses' },
  firstShown: '(first {n} shown)',
  hasYours: 'contains your address',
} as const;
