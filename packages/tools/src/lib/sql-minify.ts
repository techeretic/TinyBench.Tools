// SQL on one line, without comments. What is inside quotes stays as it is.

/** Dialects where \ escapes a quote, and where # starts a comment. Elsewhere both mean something else. */
const BACKSLASH = new Set(['mysql', 'mariadb', 'bigquery', 'spark', 'snowflake']);
const HASH = new Set(['mysql', 'mariadb', 'bigquery']);
const BRACKETS = new Set(['transactsql', 'sqlite']);
/** MySQL and MariaDB read "--" as a comment only when white space follows: 5--3 is 5 + 3. */
const DASH_SPACE = new Set(['mysql', 'mariadb']);
/** Snowflake also starts a comment with //. */
const SLASHES = new Set(['snowflake']);

export function minifySql(sql: string, dialect = 'sql'): string {
  let out = '';
  let i = 0;
  let space = false;
  while (i < sql.length) {
    const c = sql[i];
    const dash = c === '-' && sql[i + 1] === '-' && (!DASH_SPACE.has(dialect) || i + 2 >= sql.length || /[\s\x00-\x1f]/.test(sql[i + 2]));
    if (dash || (c === '/' && sql[i + 1] === '/' && SLASHES.has(dialect)) || (c === '#' && HASH.has(dialect))) { while (i < sql.length && sql[i] !== '\n') i++; space = true; continue; }
    // A comment, but not a hint: the database reads those ("/*+ INDEX(t) */", and "/*!40101 … */" in MySQL).
    if (c === '/' && sql[i + 1] === '*' && !/[+!]/.test(sql[i + 2] ?? '')) { const end = sql.indexOf('*/', i + 2); i = end < 0 ? sql.length : end + 2; space = true; continue; }
    if (/\s/.test(c)) { space = true; i++; continue; }
    if (space && out && !/[(,;]$/.test(out) && !/[),;]/.test(c)) out += ' ';
    space = false;
    const end = quoted(sql, i, dialect);
    out += sql.slice(i, end);
    i = end;
  }
  return out.trim();
}

/** Where the text in quotes (or the hint) that starts at i ends; the next character if there is none. */
function quoted(sql: string, i: number, dialect: string): number {
  const c = sql[i];
  const until = (end: string, from: number) => { const at = sql.indexOf(end, from); return at < 0 ? sql.length : at + end.length; };
  if (c === '/' && sql[i + 1] === '*') return until('*/', i + 2);
  if (c === '[' && BRACKETS.has(dialect)) return until(']', i + 1);
  // $$ … $$ and $body$ … $body$ in PostgreSQL and its relatives
  const dollar = c === '$' && !/[\w$]/.test(sql[i - 1] ?? '') ? /^\$(?:[A-Za-z_]\w*)?\$/.exec(sql.slice(i, i + 70))?.[0] : undefined;
  if (dollar && sql.includes(dollar, i + dollar.length)) return until(dollar, i + dollar.length);
  if (c !== "'" && c !== '"' && c !== '`') return i + 1;
  const escapes = c !== '`' && (BACKSLASH.has(dialect) || (c === "'" && /(^|\W)[eE]$/.test(sql.slice(Math.max(0, i - 2), i)))); // E'…' in PostgreSQL
  for (let j = i + 1; j < sql.length; j++) {
    if (escapes && sql[j] === '\\') j++;
    else if (sql[j] === c) { if (sql[j + 1] === c) j++; else return j + 1; }
  }
  return sql.length;
}
