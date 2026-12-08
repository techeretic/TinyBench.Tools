// Writes the tiny ONNX model the AI foundation tests use (TOOL-106): y = x + x, float32,
// any length. Padded with a 600 KB doc string so a download has many chunks (progress,
// cancel, resume). Hand-encoded protobuf: no ONNX tooling needed.
// Usage: node scripts/make-test-model.mjs <out.onnx>
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';

const varint = (n) => { const b = []; n = BigInt(n); do { let x = Number(n & 0x7fn); n >>= 7n; if (n) x |= 0x80; b.push(x); } while (n); return Buffer.from(b); };
const key = (field, wire) => varint((field << 3) | wire);
const int = (field, n) => Buffer.concat([key(field, 0), varint(n)]);
const bytes = (field, b) => { b = Buffer.isBuffer(b) ? b : Buffer.from(b); return Buffer.concat([key(field, 2), varint(b.length), b]); };
const msg = (field, ...parts) => bytes(field, Buffer.concat(parts));

// TypeProto.tensor_type: elem_type FLOAT (1), shape [n]
const floatVec = msg(2, msg(1, int(1, 1), msg(2, msg(1, bytes(2, 'n')))));
const graph = Buffer.concat([
  msg(1, bytes(1, 'x'), bytes(1, 'x'), bytes(2, 'y'), bytes(3, 'double'), bytes(4, 'Add')), // node
  bytes(2, 'test-double'),                                                              // name
  msg(11, bytes(1, 'x'), floatVec),                                                     // input
  msg(12, bytes(1, 'y'), floatVec),                                                     // output
]);
let pad = '';
for (let i = 0; pad.length < 600_000; i++) pad += `test padding line ${i}\n`;
const model = Buffer.concat([
  int(1, 8),                         // ir_version
  bytes(2, 'tools-test'),            // producer_name
  bytes(6, pad),                     // doc_string (padding)
  msg(7, graph),                     // graph
  msg(8, bytes(1, ''), int(2, 13)),  // opset_import: default domain, opset 13
]);
const out = process.argv[2];
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, model);
console.log(JSON.stringify({ path: out, bytes: model.length, sha256: createHash('sha256').update(model).digest('hex') }));
