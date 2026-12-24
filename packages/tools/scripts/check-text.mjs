// Fails when a tool or shared part has English text that isn't in a message file, so a tool that is
// ready for other languages stays that way (docs/i18n.md, #67).
//
//   npm run check:text                  the check
//   npm run check:text -- --update      drops finished files from text-todo.json
//   npm run check:text -- <file>        what one file still has, on the list or not
//
// text-todo.json lists the files that aren't converted yet. A file that isn't on it is checked, so
// new tools are too. A finished file must come off the list, which is how the list shrinks.
//
// Seen: text between tags, label, title, placeholder, alt, aria-label and other attributes people
// read, `label: '…'` and the like in options, and messages of errors. Text that is the same in every
// language (a format's name, a unit) goes in SAME, or the line gets the comment `text-ok: <why>`.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve(import.meta.dirname, '..');
const TODO = join(ROOT, 'scripts/text-todo.json');
const DIRS = ['src/components', 'src/tools', 'src/flows', 'src/lib'];
const SKIP = /(^src\/lib\/(ai-catalog|icons)\.|registry\.|loaders\.ts$|\.d\.ts$)/;

const ATTRIBUTES = new Set(['label', 'title', 'placeholder', 'alt', 'hint', 'action', 'note', 'what', 'sends', 'keyPlaceholder', 'valuePlaceholder', 'aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription']);
const PROPERTIES = new Set(['label', 'title', 'placeholder', 'hint', 'note', 'description', 'message', 'reason', 'help', 'text']);
/** The same in every language: formats, standards, units and code styles. */
const SAME = /\b(PDF|JPE?G|JPG|PNG|WebP|AVIF|HEIC|RAW|GIF|SVG|ICO|ZIP|TXT|txt|JSON|JSONL|CSV|csv|md|TSV|XML|YAML|HTML|CSS|URL|URI|UTF-8|ASCII|Base64|SHA-\d+|MD5|RSA|Ed25519|ECDSA|HMAC|AES|WPA\d?|WEP|MP3|MP4|MOV|MKV|WAV|WebM|VP[89]|FLAC|OGG|H\.26\d|RGB|HSL|HEX|OKLCH|CMYK|DPI|px|pt|em|rem|mm|cm|in|ms|fps|kbps|KB|MB|GB|dB|SSIM|PSNR|PEM|DER|JWT|UUID|ULID|HTTP|GET|POST|PUT|PATCH|DELETE|kebab-case|snake_case|dot\.case|camelCase|PascalCase|CONSTANT_CASE)\b/g;

/** Does a person have to be able to read it? Two letters in a row that aren't a name. */
export const readable = (s) => /\p{L}{2}/u.test(s.replace(/&\w+;/g, ' ').replace(SAME, ' '));

/** Plain text in one file: [{ line, text }]. */
export function plainText(name, source) {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = source.split('\n');
  const found = [];
  const add = (node, text) => {
    if (!readable(text)) return;
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    if (!lines[line].includes('text-ok')) found.push({ line: line + 1, text: text.trim().replace(/\s+/g, ' ').slice(0, 90) });
  };
  /** The strings an expression can become: through ?:, &&, ||, ??, + and templates, not through calls. */
  const strings = (e) => {
    if (!e) return;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) add(e, e.text);
    else if (ts.isTemplateExpression(e)) { add(e, [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(' ')); e.templateSpans.forEach((s) => strings(s.expression)); }
    else if (ts.isConditionalExpression(e)) { strings(e.whenTrue); strings(e.whenFalse); }
    else if (ts.isBinaryExpression(e) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(e.operatorToken.kind)) {
      if (e.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) strings(e.left);
      strings(e.right);
    } else if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) strings(e.expression);
  };
  const visit = (n) => {
    if (ts.isJsxText(n)) add(n.getStart() === n.end ? n.parent : n, n.text);
    else if (ts.isJsxExpression(n) && !ts.isJsxAttribute(n.parent)) strings(n.expression);
    else if (ts.isJsxAttribute(n) && n.initializer && ATTRIBUTES.has(n.name.getText())) strings(ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer);
    else if (ts.isPropertyAssignment(n) && PROPERTIES.has(n.name.getText().replace(/['"]/g, ''))) strings(n.initializer);
    else if (ts.isNewExpression(n) && /(^|\.)\w*Error$/.test(n.expression.getText()) && n.expression.getText() !== 'CodedError') strings(n.arguments?.[0]);
    else if (ts.isCallExpression(n) && /^set(Error|Err|Busy|Status|Progress|Note|Message|Info)$/.test(n.expression.getText())) strings(n.arguments[0]);
    ts.forEachChild(n, visit);
  };
  visit(file);
  return found;
}

const files = () => DIRS.flatMap((d) => readdirSync(join(ROOT, d), { recursive: true }).map((f) => `${d}/${f}`))
  .filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f)).sort();

if (process.argv[1] === import.meta.filename) {
  const scan = (f) => plainText(f, readFileSync(join(ROOT, f), 'utf8'));
  const [arg] = process.argv.slice(2);
  if (arg && arg !== '--update') {
    const f = relative(ROOT, resolve(arg));
    for (const p of scan(f)) console.log(`${f}:${p.line}  ${p.text}`);
    process.exit(0);
  }
  const todo = new Set(JSON.parse(readFileSync(TODO, 'utf8')));
  const all = files();
  const found = new Map(all.map((f) => [f, scan(f)]));
  if (arg === '--update') {
    const left = [...todo].filter((f) => found.get(f)?.length);
    writeFileSync(TODO, JSON.stringify(left, null, 1) + '\n');
    for (const f of left) todo.delete(f);
    console.log(`text-todo.json: ${left.length} files to convert${todo.size ? `, ${todo.size} taken off` : ''}.`);
    process.exit(0);
  }
  const problems = all.filter((f) => !todo.has(f)).flatMap((f) => found.get(f).map((p) => `${f}:${p.line}  "${p.text}"`));
  const done = [...todo].filter((f) => !found.get(f)?.length);
  if (problems.length) console.error(`English text outside a message file (${problems.length}). Move it to src/i18n/en/<tool>.ts, see docs/i18n.md:\n  ${problems.join('\n  ')}`);
  if (done.length) console.error(`Finished or gone; run "npm run check:text -- --update" to take them off scripts/text-todo.json:\n  ${done.join('\n  ')}`);
  if (problems.length || done.length) process.exit(1);
  console.log(`Text check passed: ${all.length - todo.size} files ready for other languages, ${todo.size} to convert.`);
}
