// Fastest Nested JSON Flattener to Dotted CSV — make.fun bounty entry.
//
// Strategy: JSON.parse does the decoding (V8's parser beats a hand scanner),
// then one walk over the rows flattens nested objects into dotted columns.
// A cache of path nodes means a dotted column name is only ever built the
// first time that path is seen; later rows resolve a leaf by short-key
// lookups in small null-prototype objects. A global name registry keeps a
// dotted key ({"a.b": 1}) and the same nested path ({"a": {"b": 2}}) in
// one shared column. Cells are formatted during the walk (numbers and
// booleans can never need CSV quoting, so only strings and arrays are
// checked; an array of 2+ items always contains a comma, so it is quoted
// without a scan), stored per row as index/cell pairs, and each output line
// is built once the column order is known — sparse rows by gap-joining
// prebuilt comma runs, dense rows by filling a reused array.

import { readdirSync, readFileSync, mkdirSync, openSync, writevSync, closeSync } from 'node:fs';
import { join } from 'node:path';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let inputName = '';
for (const name of readdirSync(inputDir)) {
  if (name.endsWith('.in')) { inputName = name; break; }
}
const rows = JSON.parse(readFileSync(join(inputDir, inputName), 'utf8'));

const NEEDS_QUOTES = /[",\n\r]/;

// Column registry: dotted name -> discovery index.
const registry = Object.create(null);
const colNames = [];

// A path node stands for one dotted prefix. `cols` maps a leaf key under
// this prefix to its column index; `kids` maps a key holding a nested
// object to the child node for prefix + key. One key can be both (an
// object in one row, a leaf in another), so both maps live side by side.
function makeNode(prefix) {
  return { prefix, cols: Object.create(null), kids: Object.create(null) };
}
const root = makeNode('');

// CSV-quote a cell only when it holds a comma, quote, LF or CR.
function quoteCell(text) {
  return NEEDS_QUOTES.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

// Flatten one object into `cells` as flat [columnIndex, cellText, ...] pairs.
function flatten(obj, node, cells) {
  const cols = node.cols;
  for (const key in obj) {
    const value = obj[key];
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      let kid = node.kids[key];
      if (kid === undefined) {
        kid = makeNode(node.prefix === '' ? key : node.prefix + '.' + key);
        node.kids[key] = kid;
      }
      flatten(value, kid, cells);
      continue;
    }
    let idx = cols[key];
    if (idx === undefined) {
      const name = node.prefix === '' ? key : node.prefix + '.' + key;
      idx = registry[name];
      if (idx === undefined) {
        idx = colNames.length;
        registry[name] = idx;
        colNames.push(name);
      }
      cols[key] = idx;
    }
    if (value === null) {
      cells.push(idx, '');
    } else if (typeof value === 'string') {
      cells.push(idx, quoteCell(value));
    } else if (typeof value === 'object') {
      // Array: JSON.stringify form, kept whole. With 2+ items it always
      // holds a comma, so quote it without scanning for one.
      const text = JSON.stringify(value);
      cells.push(idx, value.length >= 2
        ? '"' + text.replace(/"/g, '""') + '"'
        : quoteCell(text));
    } else {
      // Number or boolean: String() matches JSON.stringify's form, and
      // neither can contain a character that would force quoting.
      cells.push(idx, String(value));
    }
  }
}

const rowCells = new Array(rows.length);
for (let i = 0; i < rows.length; i++) {
  const cells = [];
  flatten(rows[i], root, cells);
  rowCells[i] = cells;
}

// Header order is JavaScript's default string sort (UTF-16 code units).
const sortedNames = colNames.slice().sort();
const ncols = sortedNames.length;
// order[sortedPosition] = discovery index; rank[discoveryIndex] = sortedPosition.
const rank = new Array(ncols);
for (let j = 0; j < ncols; j++) rank[registry[sortedNames[j]]] = j;

const pieces = new Array(rows.length + 1);
const header = new Array(ncols);
for (let j = 0; j < ncols; j++) header[j] = quoteCell(sortedNames[j]);
pieces[0] = header.join(',');

// Prebuilt comma runs for gap-joining sparse rows.
const COMMAS = [','];
for (let i = 1; i < 1024; i++) COMMAS.push(COMMAS[i - 1] + ',');
function commas(n) { return n <= 1024 ? COMMAS[n - 1] : ','.repeat(n); }

const line = new Array(ncols);
for (let i = 0; i < rows.length; i++) {
  const cells = rowCells[i];
  if (cells.length * 3 < ncols * 2) {
    // Sparse row: sort its pairs by rank (insertion sort; few cells) and
    // join with comma runs instead of filling a full-width array.
    const m = cells.length / 2;
    const rp = new Array(m);
    for (let k = 0; k < m; k++) rp[k] = rank[cells[k * 2]];
    for (let a = 1; a < m; a++) {
      const r = rp[a];
      const cell = cells[a * 2 + 1];
      let b = a - 1;
      while (b >= 0 && rp[b] > r) {
        rp[b + 1] = rp[b];
        cells[(b + 1) * 2 + 1] = cells[b * 2 + 1];
        b--;
      }
      rp[b + 1] = r;
      cells[(b + 1) * 2 + 1] = cell;
    }
    let s = '';
    let pos = 0;
    let emitted = 0;
    for (let k = 0; k < m; k++) {
      const r = rp[k];
      if (k + 1 < m && rp[k + 1] === r) continue; // same column twice: last wins
      const gap = r - pos + (emitted > 0 ? 1 : 0);
      if (gap > 0) s += commas(gap);
      s += cells[k * 2 + 1];
      emitted++;
      pos = r + 1;
    }
    if (emitted === 0) s = ncols > 0 ? commas(ncols - 1) : '';
    else if (pos < ncols) s += commas(ncols - pos);
    pieces[i + 1] = s;
  } else {
    line.fill('');
    for (let k = 0; k < cells.length; k += 2) {
      line[rank[cells[k]]] = cells[k + 1];
    }
    pieces[i + 1] = line.join(',');
  }
}

mkdirSync(outputDir, { recursive: true });
// Write the pieces as separate buffers: encoding row by row and handing
// them to writev avoids flattening one huge rope string first. Chunked to
// stay under the OS limit on writev buffer counts.
const NEWLINE = Buffer.from('\n');
const fd = openSync(join(outputDir, inputName.slice(0, -3) + '.out'), 'w');
let buffers = [];
for (let i = 0; i < pieces.length; i++) {
  buffers.push(Buffer.from(pieces[i]), NEWLINE);
  if (buffers.length >= 512) {
    writevSync(fd, buffers);
    buffers = [];
  }
}
if (buffers.length > 0) writevSync(fd, buffers);
closeSync(fd);
