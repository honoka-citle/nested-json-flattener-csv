[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/honoka-citle/nested-json-flattener-csv/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/honoka-citle/nested-json-flattener-csv/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

# Nested JSON Flattener to Dotted CSV

Entry for the make.fun bounty
[Fastest Nested JSON Flattener to Dotted CSV](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce):
flatten a JSON array of objects into one CSV table, nested objects becoming
dotted column names (`user.name`, `a.b.c`), columns sorted in JavaScript's
default string order, cells quoted only where a comma, quote, LF or CR
forces it.

## How it works

`JSON.parse` decodes the input, then one walk flattens each row. A cache of
path nodes means each dotted column name is built only the first time its
path appears; later rows resolve leaves by short-key lookups. Cells are
formatted during the walk (numbers and booleans never need quoting; arrays
stay whole as compact JSON), sparse rows are gap-joined with prebuilt comma
runs instead of filling a full-width array, and the output is written with
chunked `writev` over per-row buffers. See `STRATEGY.md` for the full
reasoning and measurements.

## Run

Node.js 22+, standard library only:

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

It reads the single `<id>.in` file in the input directory (default
`/input`) and writes `<id>.out` in the output directory (default
`/output`).
