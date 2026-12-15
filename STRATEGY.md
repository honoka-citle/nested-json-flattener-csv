# Strategy — Fastest Nested JSON Flattener to Dotted CSV

The kit's own timings settle the big choice: hand-written scanners (over
decoded text or raw bytes) lose to `JSON.parse` plus a walk, because V8's
parser is faster than anything I can write in JS and the walk then works
on already-decoded values. So the entry is parse, flatten, format, write —
and the tuning is in making each of those steps do as little as possible.

**Flattening.** Building a dotted name string for every leaf of every row
is the obvious cost, and rows mostly repeat the same paths. A cache of
path nodes keyed by short key names means each dotted column name is built
exactly once, when its path is first seen; afterwards a leaf resolves
through small null-prototype object lookups. A global name-to-index
registry sits behind the cache so that a dotted key (`{"a.b": 1}`) and the
same nested path (`{"a": {"b": 2}}`) land in one shared column, and
`__proto__` / `constructor` keys are ordinary entries, never prototype
lookups. A key that is an object in one row and a leaf in another keeps
both a child node and a column index side by side.

**Formatting during the walk.** Cells are turned into their final CSV text
as they are found, so no second pass touches values. Numbers and booleans
skip the quoting check entirely (they cannot contain a comma, quote, LF or
CR, and `String()` matches `JSON.stringify`'s form for them). Strings get
one regex scan. Arrays are `JSON.stringify` text kept whole; with two or
more items they always contain a comma, so they are quoted without
scanning for one. Null becomes an empty cell that still names its column;
an empty object names nothing.

**Line assembly.** Columns sort with JavaScript's default string order
(UTF-16 code units), as the brief pins down. Each row's cells are stored
as flat index/cell pairs during the walk. Dense rows fill a reused
full-width array and join; sparse rows — the wide-table and practice
shapes, where most columns are empty — insertion-sort their few pairs by
rank and gap-join with prebuilt comma runs, which measured clearly faster
than filling hundreds of empty slots per row.

**Writing.** Output pieces are encoded row by row into buffers and handed
to `writev` in chunks, avoiding the flatten-and-encode of one giant rope
string; that alone was about 2x cheaper than writing the joined string on
the practice case.

**Verification.** All five kit examples match byte-for-byte, including the
0.8 MB practice case. A naive reference written straight from the brief
(Map per row, no shared code with the entry) agrees on hand-built trap
cases — dotted keys sharing columns, `__proto__`, emoji vs U+E000 sort
order, exponent-form numbers, lone quotes and commas, CRLF inside strings,
32-level nesting — and on 300 fuzzed inputs mixing those shapes.
Synthetic cases shaped like each of the ten hidden tests (log, wide
sparse, arrays, deep nesting, key order, long values, mixed shapes,
numbers, API users, text-heavy) were used to race variants; the shipped
design totals roughly half the in-process time of the reference-style
Map-per-row version across them (about 139 ms vs 311 ms summed best-of-30
on this machine, practice case included), with `JSON.parse` itself about
a third of what remains on the practice case. That parse floor is also
why no scanner variant was pursued further: the kit's own numbers put
scanners behind parse-and-walk before any of the tuning above.
