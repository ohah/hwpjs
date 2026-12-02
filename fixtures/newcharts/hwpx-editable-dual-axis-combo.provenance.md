# Editable HWPX dual-axis combination

This repository-authored sample uses the `dual` variant of
`tests/canvas/hwpx-combo-fixture.py` at
`1fca242e83300b654b145583d4e3ad9a8a45a551`. Its two inputs are
`chart-create-barChart.hwpx` (SHA-256 `99fe14cdef403cb8d6a0c45e40ce44213ca4c50ce786a886746436269c1101ef`)
and `chart-create-lineChart.hwpx` (SHA-256 `d11f648efc906d6b057e059132f8d569cecdd7f9bc304f4ab326726711f82812`).
The Python generator SHA-256 is `e73aad611ab341ae45e9f6f0dcd41c553db404d2a1261b9dd4398a55c5bc3276`.

The generator follows the matched-pair construction in Banach's candidate
patch (SHA-256 `820e6e6d29d11d3c3b791f29c6a08f4de27a651924fb10f92cfca78bfa3af318`).
It inserts the explicit hidden data-label setting and uses the existing WASM
CFB writer to replace the root `OOXMLChartContents` stream with the identical
XML bytes. The writer WASM SHA-256 is
`f9b921aa0e80a81807893a4729470eb89657d40d219c22f85113ecbc7219b9b4`.

From the repository root, using that WASM:

```sh
sample=tools/pages-demo/fixtures/hwpx-editable-dual-axis-combo.hwpx
node tests/canvas/hwpx-editable-combo-fixture.mjs apps/docs/docs/public/editor/hwpjs/hwpjs.wasm | cmp - "$sample"
python3 -B -O tests/canvas/verify-hwpx-editable-combo-fixture.py "$sample"
```

The sample SHA-256 is `4e0618ff7402777334b8a1b04ae2962aaa4b9c88efa2d0e59bd79c7ee547e05b`.
The standalone XML and OLE stream both hash to
`9aaff1edcddcf623ec48fe5bcc9ebefe6ec9055c5c27ac17a6ca3408029dbb35`.
The left column values are 1.50, 20 and 0. The right line values are
1000, 1500 and 1300, with bounds 900–1700. Both plots share category axis 1.
The standalone oracle also checks that all other ZIP payloads and CFB streams
match the generated preview input.

A source SDK/WASM run changed 1.50 to 7.25 and 1000 to 1200.25 in one batch,
saved and reopened the result. An independent CFB/ZIP check of that save
confirmed both chart copies remained byte-identical and only the two requested
XML value lexemes changed. The edited save is verification output.
