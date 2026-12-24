// Fake Data Generator (TOOL-132): rows of made-up data from a shape (tables of fields), seeded so
// the same seed always gives the same output, as JSON, NDJSON, CSV or SQL INSERTs.
// Pure code (no DOM): runs in fake-data.worker.ts and in tests.

/* ---------------- Seeded random numbers ---------------- */

/** sfc32, seeded from a string with cyrb128: fast, and the same seed gives the same sequence. */
export function rng(seed: string) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  let a = (h1 ^ h2 ^ h3 ^ h4) >>> 0, b = (h2 ^ h1) >>> 0, c = (h3 ^ h1) >>> 0, d = (h4 ^ h1) >>> 0;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}
export type Rand = () => number;
const int = (r: Rand, min: number, max: number) => min + Math.floor(r() * (max - min + 1));
const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.floor(r() * a.length)];

/* ---------------- Locales ---------------- */

export interface Locale {
  id: string; label: string; country: string;
  first: string[]; last: string[]; cities: string[]; streets: string[];
  /**
   * # = digit, A = capital letter, _ = nothing (it uses up a random number, so that other columns stay
   * the same for a seed). Phone numbers are from the range a country keeps for examples and films, if it has one.
   */
  postcode: string; phone: string;
  /** Builds an address line from a number and a street. */
  address: (n: number, street: string) => string;
  domains: string[];
}

export const LOCALES: Locale[] = [
  { id: 'en-US', label: 'English (US)', country: 'United States',
    first: ['James', 'Mary', 'Robert', 'Patricia', 'John', 'Jennifer', 'Michael', 'Linda', 'David', 'Elizabeth', 'William', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica', 'Thomas', 'Sarah', 'Carlos', 'Karen', 'Daniel', 'Lisa', 'Matthew', 'Nancy', 'Anthony', 'Betty', 'Mark', 'Sandra', 'Andre', 'Ashley', 'Kevin', 'Emily', 'Brian', 'Michelle', 'Jamal', 'Amanda', 'Ryan', 'Melissa', 'Wei', 'Stephanie'],
    last: ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson', 'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Nguyen', 'Hill', 'Flores', 'Green'],
    cities: ['Springfield', 'Riverside', 'Franklin', 'Greenville', 'Bristol', 'Clinton', 'Fairview', 'Salem', 'Madison', 'Georgetown', 'Arlington', 'Ashland', 'Dover', 'Oxford', 'Jackson', 'Burlington', 'Manchester', 'Milton', 'Newport', 'Auburn'],
    streets: ['Main St', 'Oak Ave', 'Maple Dr', 'Cedar Ln', 'Pine St', 'Elm St', 'Washington Ave', 'Lake Rd', 'Hill St', 'Park Ave', 'Sunset Blvd', 'River Rd', 'Church St', 'Highland Ave', 'Mill Rd'],
    postcode: '#####', phone: '(###) 555-__01##', address: (n, s) => `${n} ${s}`, domains: ['example.com', 'example.org', 'example.net'] },
  { id: 'en-GB', label: 'English (UK)', country: 'United Kingdom',
    first: ['Oliver', 'Amelia', 'George', 'Isla', 'Harry', 'Ava', 'Jack', 'Mia', 'Noah', 'Ivy', 'Leo', 'Lily', 'Arthur', 'Grace', 'Muhammad', 'Freya', 'Oscar', 'Emily', 'Charlie', 'Florence', 'Thomas', 'Sophie', 'Alfie', 'Evie', 'Henry', 'Poppy', 'Archie', 'Rosie', 'Theo', 'Ella'],
    last: ['Smith', 'Jones', 'Taylor', 'Brown', 'Williams', 'Wilson', 'Johnson', 'Davies', 'Patel', 'Robinson', 'Wright', 'Thompson', 'Evans', 'Walker', 'White', 'Roberts', 'Green', 'Hall', 'Wood', 'Jackson', 'Clarke', 'Khan', 'Hughes', 'Edwards', 'Turner', 'Hill', 'Moore', 'Cooper', 'Ward', 'Morris'],
    cities: ['Ashford', 'Bradford', 'Chester', 'Derby', 'Exeter', 'Harrogate', 'Ipswich', 'Kendal', 'Lincoln', 'Norwich', 'Preston', 'Reading', 'Salisbury', 'Truro', 'Wakefield', 'York', 'Bath', 'Durham', 'Carlisle', 'Hereford'],
    streets: ['High Street', 'Station Road', 'Church Lane', 'Victoria Road', 'Green Lane', 'Manor Road', 'Park Road', 'Queens Road', 'The Crescent', 'Mill Lane', 'Kings Road', 'New Road', 'School Lane', 'The Avenue', 'London Road'],
    postcode: 'AA# #AA', phone: '07700 900###', address: (n, s) => `${n} ${s}`, domains: ['example.co.uk', 'example.com', 'example.org'] },
  { id: 'en-IN', label: 'English (India)', country: 'India',
    first: ['Aarav', 'Ananya', 'Vivaan', 'Diya', 'Aditya', 'Saanvi', 'Arjun', 'Aadhya', 'Reyansh', 'Isha', 'Sai', 'Kavya', 'Krishna', 'Meera', 'Ishaan', 'Priya', 'Rohan', 'Neha', 'Kabir', 'Pooja', 'Rahul', 'Sneha', 'Vikram', 'Anjali', 'Arnav', 'Riya', 'Siddharth', 'Tara', 'Dev', 'Nisha'],
    last: ['Sharma', 'Verma', 'Patel', 'Gupta', 'Singh', 'Kumar', 'Reddy', 'Iyer', 'Nair', 'Shetty', 'Joshi', 'Desai', 'Mehta', 'Rao', 'Pillai', 'Menon', 'Chopra', 'Banerjee', 'Das', 'Kulkarni', 'Bose', 'Malhotra', 'Shah', 'Agarwal', 'Mishra', 'Pandey', 'Chatterjee', 'Naidu', 'Kapoor', 'Fernandes'],
    cities: ['Pune', 'Nagpur', 'Indore', 'Jaipur', 'Lucknow', 'Kochi', 'Mysuru', 'Surat', 'Bhopal', 'Coimbatore', 'Vadodara', 'Nashik', 'Mangaluru', 'Chandigarh', 'Dehradun', 'Goa', 'Ranchi', 'Patna', 'Agra', 'Udaipur'],
    streets: ['MG Road', 'Station Road', 'Nehru Nagar', 'Gandhi Marg', 'Lake View Road', 'Temple Street', 'Park Street', 'Hill Road', 'Ring Road', 'Market Road', 'Church Street', 'College Road', 'Main Road', 'Link Road', 'Palace Road'],
    postcode: '4#####', phone: '+91 98### #####', address: (n, s) => `${n}, ${s}`, domains: ['example.in', 'example.com', 'example.org'] },
  { id: 'de-DE', label: 'Deutsch', country: 'Deutschland',
    first: ['Lukas', 'Mia', 'Leon', 'Emma', 'Finn', 'Hannah', 'Jonas', 'Sophia', 'Paul', 'Lea', 'Felix', 'Marie', 'Elias', 'Lena', 'Noah', 'Anna', 'Ben', 'Laura', 'Max', 'Lina', 'Moritz', 'Clara', 'Tim', 'Johanna', 'Jan', 'Sarah', 'Emil', 'Ida', 'Anton', 'Greta'],
    last: ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Schwarz', 'Zimmermann', 'Braun', 'Krüger', 'Hofmann', 'Hartmann', 'Lange', 'Schmitt', 'Werner', 'Krause', 'Meier', 'Lehmann'],
    cities: ['Lindenberg', 'Neustadt', 'Bergheim', 'Waldkirch', 'Rosenheim', 'Bad Homburg', 'Freiberg', 'Weiden', 'Landshut', 'Herford', 'Göttingen', 'Bamberg', 'Konstanz', 'Lüneburg', 'Marburg', 'Passau', 'Ulm', 'Fulda', 'Jena', 'Celle'],
    streets: ['Hauptstraße', 'Schulstraße', 'Gartenstraße', 'Bahnhofstraße', 'Dorfstraße', 'Bergstraße', 'Lindenstraße', 'Kirchstraße', 'Waldstraße', 'Ringstraße', 'Mühlenweg', 'Am Markt', 'Rosenweg', 'Birkenweg', 'Feldstraße'],
    postcode: '#####', phone: '+49 30 23125____###', address: (n, s) => `${s} ${n}`, domains: ['example.de', 'example.com', 'example.org'] },
  { id: 'fr-FR', label: 'Français', country: 'France',
    first: ['Gabriel', 'Louise', 'Raphaël', 'Ambre', 'Léo', 'Jade', 'Louis', 'Alice', 'Arthur', 'Emma', 'Jules', 'Rose', 'Adam', 'Anna', 'Maël', 'Mia', 'Lucas', 'Léna', 'Hugo', 'Chloé', 'Noé', 'Inès', 'Paul', 'Juliette', 'Nathan', 'Manon', 'Tom', 'Camille', 'Théo', 'Zoé'],
    last: ['Martin', 'Bernard', 'Thomas', 'Petit', 'Robert', 'Richard', 'Durand', 'Dubois', 'Moreau', 'Laurent', 'Simon', 'Michel', 'Lefebvre', 'Leroy', 'Roux', 'David', 'Bertrand', 'Morel', 'Fournier', 'Girard', 'Bonnet', 'Dupont', 'Lambert', 'Fontaine', 'Rousseau', 'Vincent', 'Muller', 'Lefèvre', 'Faure', 'André'],
    cities: ['Saint-Martin', 'Villeneuve', 'Montreuil', 'Beaumont', 'Annecy', 'Colmar', 'Dijon', 'Nîmes', 'Rennes', 'Tours', 'Angers', 'Brest', 'Limoges', 'Nancy', 'Pau', 'Poitiers', 'Reims', 'Vannes', 'Arles', 'Chartres'],
    streets: ['rue de la Paix', 'rue Victor Hugo', 'avenue Jean Jaurès', 'rue du Moulin', 'place de l’Église', 'rue de la Gare', 'chemin des Vignes', 'rue Pasteur', 'boulevard Gambetta', 'rue des Écoles', 'allée des Tilleuls', 'rue du Château', 'rue de Paris', 'impasse des Lilas', 'rue Nationale'],
    postcode: '#####', phone: '+33 1 99 00 ____## ##', address: (n, s) => `${n} ${s}`, domains: ['example.fr', 'example.com', 'example.org'] },
  { id: 'es-ES', label: 'Español', country: 'España',
    first: ['Hugo', 'Lucía', 'Martín', 'Sofía', 'Mateo', 'Martina', 'Leo', 'María', 'Pablo', 'Julia', 'Daniel', 'Paula', 'Alejandro', 'Valeria', 'Manuel', 'Emma', 'Álvaro', 'Daniela', 'Adrián', 'Carla', 'Diego', 'Alba', 'Mario', 'Noa', 'Javier', 'Sara', 'Lucas', 'Carmen', 'Marcos', 'Elena'],
    last: ['García', 'Rodríguez', 'González', 'Fernández', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Martín', 'Jiménez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Alonso', 'Gutiérrez', 'Navarro', 'Torres', 'Domínguez', 'Vázquez', 'Ramos', 'Gil', 'Ramírez', 'Serrano', 'Blanco', 'Molina'],
    cities: ['Villanueva', 'San Martín', 'Santa Cruz', 'Alcalá', 'Toledo', 'Segovia', 'Cáceres', 'Logroño', 'Huesca', 'Cuenca', 'Teruel', 'Soria', 'Zamora', 'Lugo', 'Ourense', 'Jaén', 'Almería', 'Burgos', 'León', 'Ávila'],
    streets: ['Calle Mayor', 'Calle Real', 'Avenida de la Constitución', 'Calle del Sol', 'Plaza de España', 'Calle de la Iglesia', 'Calle Nueva', 'Paseo del Prado', 'Calle Ancha', 'Calle del Carmen', 'Avenida de América', 'Calle San Juan', 'Calle Luna', 'Ronda Norte', 'Calle Alta'],
    postcode: '28###', phone: '+34 91 ### ## ##', address: (n, s) => `${s}, ${n}`, domains: ['example.es', 'example.com', 'example.org'] },
];
export const localeById = (id: string) => LOCALES.find((l) => l.id === id) ?? LOCALES[0];

const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
const COMPANY_A = ['Northwind', 'Bluefield', 'Acme', 'Brightline', 'Silverleaf', 'Redwood', 'Summit', 'Harbor', 'Pioneer', 'Evergreen', 'Lumen', 'Granite', 'Cobalt', 'Juniper', 'Orbit'];
const COMPANY_B = ['Labs', 'Systems', 'Works', 'Group', 'Studio', 'Trading', 'Logistics', 'Analytics', 'Partners', 'Foods', 'Health', 'Energy', 'Software', 'Media', 'Supply'];
const PRODUCTS = ['Chair', 'Lamp', 'Notebook', 'Backpack', 'Headphones', 'Mug', 'Keyboard', 'Bottle', 'Jacket', 'Desk', 'Monitor', 'Speaker', 'Wallet', 'Watch', 'Blender'];
const ADJ = ['Classic', 'Compact', 'Deluxe', 'Ergonomic', 'Rustic', 'Sleek', 'Smart', 'Vintage', 'Wireless', 'Portable'];

/* ---------------- Fields ---------------- */

export type Kind =
  | 'id' | 'uuid' | 'firstName' | 'lastName' | 'fullName' | 'email' | 'username' | 'phone'
  | 'address' | 'city' | 'postcode' | 'country' | 'company' | 'product' | 'url' | 'ipv4' | 'color'
  | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime' | 'enum' | 'words' | 'sentence' | 'paragraph'
  | 'constant' | 'ref';

export interface Field {
  name: string;
  kind: Kind;
  /** integer/decimal: range; words: count range. */
  min?: number; max?: number;
  /** decimal places. */
  decimals?: number;
  /** date/datetime range (ISO dates). */
  from?: string; to?: string;
  /** enum values (comma-separated in the UI); constant value. */
  values?: string[];
  value?: string;
  /** boolean: chance of true (0–1). */
  chance?: number;
  /** Share of rows (0–1) that get null instead. */
  nulls?: number;
  /** ref: "table.field" of another table. */
  ref?: string;
}

export interface Table { name: string; rows: number; fields: Field[] }
export interface Shape { tables: Table[]; seed: string; locale: string }

export const KINDS: { id: Kind; label: string }[] = [
  { id: 'id', label: 'ID (1, 2, 3…)' }, { id: 'uuid', label: 'UUID' }, { id: 'firstName', label: 'First name' }, { id: 'lastName', label: 'Last name' },
  { id: 'fullName', label: 'Full name' }, { id: 'email', label: 'Email' }, { id: 'username', label: 'Username' }, { id: 'phone', label: 'Phone' },
  { id: 'address', label: 'Street address' }, { id: 'city', label: 'City' }, { id: 'postcode', label: 'Postcode' }, { id: 'country', label: 'Country' },
  { id: 'company', label: 'Company' }, { id: 'product', label: 'Product' }, { id: 'url', label: 'URL' }, { id: 'ipv4', label: 'IPv4 address' }, { id: 'color', label: 'Color (hex)' },
  { id: 'integer', label: 'Whole number' }, { id: 'decimal', label: 'Decimal number' }, { id: 'boolean', label: 'True/false' },
  { id: 'date', label: 'Date' }, { id: 'datetime', label: 'Date and time' }, { id: 'enum', label: 'One of a list' },
  { id: 'words', label: 'Words (lorem)' }, { id: 'sentence', label: 'Sentence (lorem)' }, { id: 'paragraph', label: 'Paragraph (lorem)' },
  { id: 'constant', label: 'Fixed value' }, { id: 'ref', label: 'Reference to another table' },
];

const pattern = (r: Rand, p: string) => p.replace(/[#A_]/g, (c) => (c === '_' ? (r(), '') : c === '#' ? String(int(r, 0, 9)) : String.fromCharCode(65 + int(r, 0, 25))));
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const sentence = (r: Rand, n: number) => { const w = Array.from({ length: n }, () => pick(r, LOREM)).join(' '); return w[0].toUpperCase() + w.slice(1) + '.'; };
const dayMs = 86_400_000;
const toTime = (s: string | undefined, fallback: number) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : fallback; };

export type Value = string | number | boolean | null;

/** One row's person, so name and email fields in a row agree. */
interface Person { first: string; last: string }

/** A generator for one field, given the row number and the row's person. */
function fieldGen(f: Field, loc: Locale, refs: Map<string, Value[]>): (r: Rand, i: number, p: () => Person) => Value {
  // With one end given, the other stays on its side: from 5,000 is 5,000 to 6,000.
  const lo = f.min ?? ((f.max ?? 0) < 0 ? f.max! - 1000 : 0), hi = f.max ?? (lo >= 1000 ? lo + 1000 : 1000);
  switch (f.kind) {
    case 'id': return (_r, i) => (f.min ?? 1) + i;
    case 'uuid': return (r) => {
      const h = Array.from({ length: 32 }, () => int(r, 0, 15).toString(16));
      h[12] = '4'; h[16] = (8 + int(r, 0, 3)).toString(16);
      const s = h.join('');
      return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
    };
    case 'firstName': return (_r, _i, p) => p().first;
    case 'lastName': return (_r, _i, p) => p().last;
    case 'fullName': return (_r, _i, p) => `${p().first} ${p().last}`;
    case 'email': return (r, i, p) => `${slug(p().first)}.${slug(p().last)}${i % 7 === 0 ? int(r, 1, 99) : ''}@${pick(r, loc.domains)}`;
    case 'username': return (r, _i, p) => `${slug(p().first)}${slug(p().last).slice(0, 1)}${int(r, 1, 999)}`;
    case 'phone': return (r) => pattern(r, loc.phone);
    case 'address': return (r) => loc.address(int(r, 1, 250), pick(r, loc.streets));
    case 'city': return (r) => pick(r, loc.cities);
    case 'postcode': return (r) => pattern(r, loc.postcode);
    case 'country': return () => loc.country;
    case 'company': return (r) => `${pick(r, COMPANY_A)} ${pick(r, COMPANY_B)}`;
    case 'product': return (r) => `${pick(r, ADJ)} ${pick(r, PRODUCTS)}`;
    case 'url': return (r) => `https://${pick(r, loc.domains)}/${pick(r, LOREM)}/${int(r, 1, 9999)}`;
    case 'ipv4': return (r) => `${int(r, 1, 223)}.${int(r, 0, 255)}.${int(r, 0, 255)}.${int(r, 1, 254)}`;
    case 'color': return (r) => `#${int(r, 0, 0xffffff).toString(16).padStart(6, '0')}`;
    case 'integer': return (r) => int(r, Math.ceil(Math.min(lo, hi)), Math.floor(Math.max(lo, hi)));
    case 'decimal': { const d = f.decimals ?? 2, k = 10 ** d; return (r) => Math.round((lo + r() * (hi - lo)) * k) / k; }
    case 'boolean': return (r) => r() < (f.chance ?? 0.5);
    case 'date': case 'datetime': {
      const now = Date.UTC(2026, 0, 1);
      const a = toTime(f.from, now - 3 * 365 * dayMs), b = toTime(f.to, now);
      return (r) => {
        const t = new Date(Math.min(a, b) + r() * Math.abs(b - a));
        if (f.kind === 'date') return t.toISOString().slice(0, 10);
        t.setUTCMilliseconds(0);
        return t.toISOString().replace('.000Z', 'Z');
      };
    }
    case 'enum': { const vs = (f.values ?? []).filter((v) => v !== ''); return (r) => (vs.length ? pick(r, vs) : null); }
    case 'words': { const a = f.min ?? Math.min(2, f.max ?? 2), b = f.max ?? Math.max(5, a); return (r) => Array.from({ length: Math.max(0, int(r, Math.min(a, b), Math.max(a, b))) }, () => pick(r, LOREM)).join(' '); }
    case 'sentence': return (r) => sentence(r, int(r, 6, 14));
    case 'paragraph': return (r) => Array.from({ length: int(r, 3, 6) }, () => sentence(r, int(r, 6, 14))).join(' ');
    case 'constant': return () => f.value ?? '';
    case 'ref': { const pool = refs.get(f.ref ?? '') ?? []; return (r) => (pool.length ? pool[Math.floor(r() * pool.length)] : null); }
  }
}

/** The table and the field a reference points at. Names can have dots in them. */
export function target(ref: string | undefined, tables: Table[]): { table: Table; field: Field } | undefined {
  for (const table of tables) for (const field of table.fields) if (`${table.name}.${field.name}` === ref) return { table, field };
}

/** Tables in an order where every referenced table comes before the tables that refer to it. */
export function order(tables: Table[]): Table[] {
  const out: Table[] = [], seen = new Set<string>(), busy = new Set<string>();
  const visit = (t: Table) => {
    if (seen.has(t.name)) return;
    if (busy.has(t.name)) throw new Error(`Tables refer to each other in a loop (${t.name}). One of them must come first.`);
    busy.add(t.name);
    for (const f of t.fields) if (f.kind === 'ref') { const dep = target(f.ref, tables)?.table; if (dep && dep !== t) visit(dep); }
    busy.delete(t.name); seen.add(t.name); out.push(t);
  };
  tables.forEach(visit);
  return out;
}

export const MAX_ROWS = 100_000;

/**
 * Generates every table. Each table has its own random stream (seed + table name), so changing one
 * table doesn't change the others.
 */
export function generateRows(shape: Shape): Map<string, Value[][]> {
  const loc = localeById(shape.locale);
  const refs = new Map<string, Value[]>();
  const out = new Map<string, Value[][]>();
  for (const t of order(shape.tables)) {
    const r = rng(`${shape.seed}\u0000${t.name}`);
    const gens = t.fields.map((f) => ({ f, g: fieldGen(f, loc, refs) }));
    const n = Math.max(0, Math.min(MAX_ROWS, Math.floor(t.rows)));
    const rows: Value[][] = new Array(n);
    for (let i = 0; i < n; i++) {
      let person: Person | null = null;
      const p = () => (person ??= { first: pick(r, loc.first), last: pick(r, loc.last) });
      const row: Value[] = new Array(gens.length);
      for (let k = 0; k < gens.length; k++) {
        const { f, g } = gens[k];
        const v = g(r, i, p);
        row[k] = f.nulls && f.kind !== 'id' && r() < f.nulls ? null : v;
      }
      rows[i] = row;
    }
    out.set(t.name, rows);
    t.fields.forEach((f, k) => refs.set(`${t.name}.${f.name}`, rows.map((row) => row[k])));
  }
  return out;
}

/* ---------------- Output ---------------- */

export type Format = 'json' | 'ndjson' | 'csv' | 'sql';

const csvCell = (v: Value) => {
  if (v === null) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const sqlIdent = (s: string) => `"${s.replace(/"/g, '""')}"`;
const sqlValue = (v: Value) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : `'${v.replace(/'/g, "''")}'`);
const sqlType = (f: Field) => (f.kind === 'id' ? 'INTEGER PRIMARY KEY' : f.kind === 'integer' ? 'INTEGER' : f.kind === 'decimal' ? 'NUMERIC' : f.kind === 'boolean' ? 'BOOLEAN' : f.kind === 'date' ? 'DATE' : f.kind === 'datetime' ? 'TIMESTAMP' : 'TEXT');

/** One table in one format. JSON is an array of objects. */
export function render(t: Table, rows: Value[][], format: Format, opts: { createTable?: boolean; tables?: Table[] } = {}): string {
  const names = t.fields.map((f) => f.name);
  switch (format) {
    case 'json': case 'ndjson': {
      const lines = rows.map((row) => { const o: Record<string, Value> = {}; names.forEach((n, k) => { o[n] = row[k]; }); return JSON.stringify(o); });
      return format === 'ndjson' ? lines.join('\n') + (lines.length ? '\n' : '') : lines.length ? `[\n  ${lines.join(',\n  ')}\n]\n` : '[]\n';
    }
    case 'csv': return [names.map((n) => csvCell(n)).join(','), ...rows.map((row) => row.map(csvCell).join(','))].join('\r\n') + '\r\n';
    case 'sql': {
      const parts: string[] = [];
      if (opts.createTable) {
        const to = (f: Field) => (f.kind === 'ref' ? target(f.ref, opts.tables ?? []) : undefined);
        const typeOf = (f: Field) => { if (f.kind !== 'ref') return sqlType(f); const g = to(f); return g ? sqlType(g.field).replace(' PRIMARY KEY', '') : 'TEXT'; };
        const cols = t.fields.map((f) => { const g = to(f); return `  ${sqlIdent(f.name)} ${typeOf(f)}${g ? ` REFERENCES ${sqlIdent(g.table.name)}(${sqlIdent(g.field.name)})` : ''}`; });
        parts.push(`CREATE TABLE ${sqlIdent(t.name)} (\n${cols.join(',\n')}\n);\n`);
      }
      const head = `INSERT INTO ${sqlIdent(t.name)} (${names.map(sqlIdent).join(', ')}) VALUES\n`;
      for (let i = 0; i < rows.length; i += 500) {
        parts.push(head + rows.slice(i, i + 500).map((row) => `  (${row.map(sqlValue).join(', ')})`).join(',\n') + ';\n');
      }
      return parts.join('\n');
    }
  }
}

export const EXT: Record<Format, string> = { json: 'json', ndjson: 'ndjson', csv: 'csv', sql: 'sql' };
export const MIME: Record<Format, string> = { json: 'application/json', ndjson: 'application/x-ndjson', csv: 'text/csv', sql: 'application/sql' };

/* ---------------- Shapes from a JSON Schema or a TypeScript interface ---------------- */

/** A guess at the kind of a text field from its name. */
export function kindFromName(name: string): Kind | null {
  const n = name.toLowerCase().replace(/[_\s-]/g, '');
  if (n === 'id') return 'id';
  if (/uuid|guid/.test(n)) return 'uuid';
  if (/^(first|given)name$|^firstname/.test(n)) return 'firstName';
  if (/^(last|family|sur)name$/.test(n)) return 'lastName';
  if (/^(full)?name$|displayname|customername|username$/.test(n)) return n.includes('user') ? 'username' : 'fullName';
  if (/email|mail$/.test(n)) return 'email';
  if (/phone|mobile|tel$/.test(n)) return 'phone';
  if (/street|address/.test(n)) return 'address';
  if (/city|town/.test(n)) return 'city';
  if (/zip|postcode|postalcode/.test(n)) return 'postcode';
  if (/country/.test(n)) return 'country';
  if (/company|organi[sz]ation|employer/.test(n)) return 'company';
  if (/product|item$/.test(n)) return 'product';
  if (/url|website|link|homepage/.test(n)) return 'url';
  if (/^ip(v4)?(address)?$/.test(n)) return 'ipv4';
  if (/colou?r/.test(n)) return 'color';
  if (/description|bio|about|body|content|notes?$|comment/.test(n)) return 'paragraph';
  if (/title|summary|subject/.test(n)) return 'sentence';
  if (/(created|updated|deleted|modified)(at|on)?$|timestamp|datetime/.test(n)) return 'datetime';
  if (/date|birthday|dob|day$/.test(n)) return 'date';
  return null;
}

function fieldFromSchema(name: string, s: Record<string, unknown>): Field {
  const type = Array.isArray(s.type) ? (s.type as string[]).find((t) => t !== 'null') : (s.type as string | undefined);
  const nulls = Array.isArray(s.type) && (s.type as string[]).includes('null') ? 0.1 : undefined;
  const base = { name, ...(nulls ? { nulls } : {}) };
  if (Array.isArray(s.enum)) return { ...base, kind: 'enum', values: (s.enum as unknown[]).filter((v) => v !== null).map(String) };
  if ('const' in s) return { ...base, kind: 'constant', value: String(s.const) };
  if (type === 'integer') return { ...base, kind: /^id$/i.test(name) ? 'id' : 'integer', min: (s.minimum as number) ?? 0, max: (s.maximum as number) ?? 1000 };
  if (type === 'number') return { ...base, kind: 'decimal', min: (s.minimum as number) ?? 0, max: (s.maximum as number) ?? 1000, decimals: 2 };
  if (type === 'boolean') return { ...base, kind: 'boolean', chance: 0.5 };
  const fmt = s.format as string | undefined;
  const byFormat: Record<string, Kind> = { email: 'email', uuid: 'uuid', date: 'date', 'date-time': 'datetime', uri: 'url', url: 'url', ipv4: 'ipv4', hostname: 'url' };
  if (fmt && byFormat[fmt]) return { ...base, kind: byFormat[fmt] };
  return { ...base, kind: kindFromName(name) ?? 'words', min: 2, max: 4 };
}

/** Fields from a JSON Schema for an object (or an array of objects). */
export function fromJsonSchema(text: string): { name: string; fields: Field[] } {
  let s = JSON.parse(text) as Record<string, unknown>;
  if (!s || typeof s !== 'object') s = {};
  if (s.type === 'array' && s.items && typeof s.items === 'object') s = s.items as Record<string, unknown>;
  const props = s.properties as Record<string, Record<string, unknown>> | undefined;
  if (!props || typeof props !== 'object') throw new Error('The schema has no "properties": it needs to describe an object.');
  const fields = Object.entries(props).map(([k, v]) => fieldFromSchema(k, v && typeof v === 'object' ? v : {}));
  const title = typeof s.title === 'string' ? s.title : 'rows';
  return { name: title.replace(/\W+/g, '_').toLowerCase() || 'rows', fields };
}

/** Fields from a TypeScript interface or type: `name: string;`, unions of literals become lists. */
export function fromTypeScript(text: string): { name: string; fields: Field[] } {
  const head = /(?:interface|type)\s+([A-Za-z_$][\w$]*)/.exec(text);
  const body = text.slice(text.indexOf('{') + 1, text.lastIndexOf('}'));
  if (!head || !body.trim()) throw new Error('Paste one interface or type, such as: interface User { id: number; name: string }');
  const fields: Field[] = [];
  let depth = 0, cur = '';
  const lines: string[] = [];
  for (const ch of body) {
    if (ch === '{' || ch === '<' || ch === '(') depth++;
    if (ch === '}' || ch === '>' || ch === ')') depth--;
    if ((ch === ';' || ch === '\n' || ch === ',') && depth === 0) { if (cur.trim()) lines.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) lines.push(cur.trim());
  for (const line of lines) {
    const m = /^(?:readonly\s+)?["']?([A-Za-z_$][\w$-]*)["']?(\?)?\s*:\s*(.+)$/.exec(line.replace(/\/\/.*$/, '').trim());
    if (!m) continue;
    const [, name, opt, typeText] = m;
    const parts = typeText.split('|').map((p) => p.trim()).filter(Boolean);
    const nullable = !!opt || parts.some((p) => p === 'null' || p === 'undefined');
    const real = parts.filter((p) => p !== 'null' && p !== 'undefined');
    const base = { name, ...(nullable ? { nulls: 0.1 } : {}) };
    const lits = real.map((p) => /^(['"`])(.*)\1$/.exec(p)?.[2]);
    if (real.length > 0 && lits.every((l) => l !== undefined)) { fields.push({ ...base, kind: 'enum', values: lits as string[] }); continue; }
    const t = real[0] ?? 'string';
    if (t === 'number' || t === 'bigint') fields.push({ ...base, kind: /^id$/i.test(name) ? 'id' : kindFromName(name) === 'id' ? 'id' : 'integer', min: 0, max: 1000 });
    else if (t === 'boolean') fields.push({ ...base, kind: 'boolean', chance: 0.5 });
    else if (t === 'Date') fields.push({ ...base, kind: kindFromName(name) === 'date' ? 'date' : 'datetime' });
    else fields.push({ ...base, kind: kindFromName(name) ?? 'words', min: 2, max: 4 });
  }
  if (!fields.length) throw new Error('No fields were found in that type.');
  return { name: head[1].replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase() + 's', fields };
}

export const DEFAULT_SHAPE: Shape = {
  seed: 'tinybench', locale: 'en-US',
  tables: [
    { name: 'customers', rows: 100, fields: [
      { name: 'id', kind: 'id' },
      { name: 'name', kind: 'fullName' },
      { name: 'email', kind: 'email' },
      { name: 'city', kind: 'city' },
      { name: 'signed_up', kind: 'date', from: '2023-01-01', to: '2025-12-31' },
      { name: 'plan', kind: 'enum', values: ['free', 'pro', 'team'] },
    ] },
    { name: 'orders', rows: 300, fields: [
      { name: 'id', kind: 'id' },
      { name: 'customer_id', kind: 'ref', ref: 'customers.id' },
      { name: 'product', kind: 'product' },
      { name: 'total', kind: 'decimal', min: 5, max: 500, decimals: 2 },
      { name: 'paid', kind: 'boolean', chance: 0.9 },
    ] },
  ],
};
