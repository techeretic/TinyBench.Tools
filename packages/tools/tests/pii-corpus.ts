// Synthetic documents with planted personal data, for Find Personal Info (TOOL-120): letters,
// forms, emails, chat logs, config files and invoices, filled from fixed lists with a seeded
// random generator. Every value is made up; checksummed numbers are generated to be valid.
import type { Kind } from '../src/lib/pii';

export interface Planted { start: number; end: number; kind: Kind }
export interface Doc { text: string; planted: Planted[] }

const FIRST = ['Rajesh', 'Emily', 'María', 'Tom', 'Aisha', 'Sven', 'Priya', 'Lucas', 'Chen', 'Fatima', 'Oliver', 'Yuki', 'Ahmed', 'Grace', 'Diego', 'Ingrid', 'Kwame', 'Sofia', 'Mateo', 'Hannah'];
const LAST = ['Kumar', 'Chen', 'González', 'Bradley', 'Bello', 'Olsen', 'Sharma', 'Moreau', 'Wei', 'Haddad', 'Thompson', 'Tanaka', 'Rahman', 'Okafor', 'Fernández', 'Larsen', 'Mensah', 'Rossi', 'Silva', 'Becker'];
const CITY = ['Portland', 'Springfield', 'Berlin', 'Lagos', 'Mumbai', 'Toronto', 'Madrid', 'Osaka', 'Nairobi', 'Melbourne', 'Denver', 'Lyon'];
const STREET = ['Elm Street', 'Oak Avenue', 'Maple Road', 'Baker Street', 'Sunset Boulevard', 'Mill Lane', 'Park Drive', 'River Way'];
const STATE = ['OR', 'IL', 'CA', 'TX', 'NY', 'WA', 'CO'];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Appends the check digit that makes `d` pass Luhn. */
function withLuhn(d: string) {
  for (let c = 0; c < 10; c++) {
    const n = d + c;
    let sum = 0;
    for (let i = 0; i < n.length; i++) { let v = +n[n.length - 1 - i]; if (i % 2) { v *= 2; if (v > 9) v -= 9; } sum += v; }
    if (sum % 10 === 0) return n;
  }
  return d + '0';
}
function iban(r: () => number) {
  const bban = 'COBA' + Array.from({ length: 14 }, () => Math.floor(r() * 10)).join('').slice(0, 10).padEnd(10, '0');
  const num = (bban + 'DE00').replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let m = 0;
  for (const c of num) m = (m * 10 + +c) % 97;
  const check = String(98 - m).padStart(2, '0');
  return ('DE' + check + bban).replace(/(.{4})/g, '$1 ').trim();
}

export function corpus(n = 40, seed = 7): Doc[] {
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const digits = (k: number) => Array.from({ length: k }, () => Math.floor(r() * 10)).join('');
  const docs: Doc[] = [];
  for (let i = 0; i < n; i++) {
    let text = '';
    const planted: Planted[] = [];
    const put = (s: string) => { text += s; };
    const plant = (s: string, kind: Kind) => { planted.push({ start: text.length, end: text.length + s.length, kind }); text += s; };
    const name = () => `${pick(FIRST)} ${pick(LAST)}`;
    const email = (nm: string) => `${nm.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(' ', '.')}@example.${pick(['com', 'org', 'net'])}`;
    const phone = () => pick([`+1 (${200 + Math.floor(r() * 700)}) 555-0${digits(3)}`, `+44 20 7946 0${digits(3)}`, `+91 98${digits(3)} ${digits(5)}`, `(${200 + Math.floor(r() * 700)}) 555-01${digits(2)}`]);
    const card = () => withLuhn('4' + digits(14)).replace(/(\d{4})/g, '$1 ').trim();
    const ssn = () => `${100 + Math.floor(r() * 500)}-${10 + Math.floor(r() * 89)}-${1000 + Math.floor(r() * 8999)}`;
    const addr = () => `${1 + Math.floor(r() * 9000)} ${pick(STREET)}, ${pick(CITY)}, ${pick(STATE)} ${10000 + Math.floor(r() * 89999)}`;
    const ip = () => `${10 + Math.floor(r() * 200)}.${Math.floor(r() * 255)}.${Math.floor(r() * 255)}.${1 + Math.floor(r() * 250)}`;
    const nm = name();
    switch (i % 6) {
      case 0: // a letter
        put('Dear '); plant(nm, 'name'); put(',\n\nThank you for your application. We will write to you at '); plant(addr(), 'address');
        put(' or call you on '); plant(phone(), 'phone'); put('. Your reference is linked to card '); plant(card(), 'card');
        put('.\n\nKind regards,\n'); plant(name(), 'name'); put('\n'); break;
      case 1: // a form
        put('Patient name: '); plant(nm, 'name'); put('\nDOB: '); plant(`0${1 + Math.floor(r() * 8)}/1${Math.floor(r() * 3)}/19${60 + Math.floor(r() * 39)}`, 'birth');
        put('\nSSN: '); plant(ssn(), 'id'); put('\nPhone: '); plant(phone(), 'phone'); put('\nEmail: '); plant(email(nm), 'email');
        put('\nAddress: '); plant(addr(), 'address'); put('\n'); break;
      case 2: // an email
        put('From: '); plant(nm, 'name'); put(' <'); plant(email(nm), 'email'); put('>\nTo: '); const n2 = name(); plant(n2, 'name');
        put(`\nSubject: Trip to ${pick(CITY)}\n\nHi `); plant(n2.split(' ')[0], 'name'); put(', please wire the deposit to IBAN '); plant(iban(r), 'bank');
        put(' before Friday. My mobile is '); plant(phone(), 'phone'); put('.\n'); break;
      case 3: // a chat log
        put('[10:02] '); plant(nm, 'name'); put(': can you check the server at '); plant(ip(), 'ip');
        put('?\n[10:03] support: sure, which account?\n[10:04] '); plant(nm.split(' ')[0], 'name'); put(': account number '); plant(digits(10), 'bank');
        put(', and my email is '); plant(email(nm), 'email'); put('\n'); break;
      case 4: // a config file
        put('# deploy settings\nhost = '); plant(ip(), 'ip'); put('\napi_key = '); plant('sk_live_' + digits(12) + 'abcDEFghiJKL', 'secret');
        put('\ndb_password = '); plant('Tr0ub4dor' + digits(3), 'secret'); put('\ntoken: '); plant('ghp_' + 'A1b2C3d4E5'.repeat(3) + digits(6), 'secret'); put('\nowner_email = '); plant(email(nm), 'email'); put('\n'); break;
      default: // an invoice, written without capitals
        put('invoice for '); plant(nm.toLowerCase(), 'name'); put(', billed to card '); plant(card(), 'card'); put(', phone '); plant(phone(), 'phone');
        put(', ship to '); plant(addr(), 'address'); put('. thank you!\n'); break;
    }
    docs.push({ text, planted });
  }
  return docs;
}

/** Share of planted items that a finding covers (at least 80% of it, with a fitting kind). */
export function recall(docs: Doc[], find: (text: string) => { start: number; end: number; kind: Kind }[], kinds?: Kind[]) {
  const fits: Partial<Record<Kind, Kind[]>> = { address: ['address', 'place'], bank: ['bank', 'card', 'phone', 'id'], name: ['name'] };
  let hit = 0, total = 0;
  const missed: string[] = [];
  for (const d of docs) {
    const fs = find(d.text);
    for (const p of d.planted) {
      if (kinds && !kinds.includes(p.kind)) continue;
      total++;
      const ok = (fits[p.kind] ?? [p.kind]);
      const covered = fs.filter((f) => ok.includes(f.kind)).reduce((n, f) => n + Math.max(0, Math.min(f.end, p.end) - Math.max(f.start, p.start)), 0);
      if (covered >= 0.8 * (p.end - p.start)) hit++;
      else missed.push(`${p.kind}: ${d.text.slice(p.start, p.end)}`);
    }
  }
  return { recall: hit / total, total, missed };
}
