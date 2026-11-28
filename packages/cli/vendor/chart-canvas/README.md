# Portable HWP5 chart renderer assets

`chart-canvas.cjs` and `chart-canvas.wasm` are unmodified runtime files from
`canvaskit-wasm@0.42.0` (`bin/canvaskit.js` and `bin/canvaskit.wasm`).
The rename gives the Node loader an explicit CommonJS extension. The build
copies the exact files and the runtime verifies their SHA-256 values against
`packages/cli/src/hwp5-chart-portable-pins.ts`. CanvasKit resolves its WASM
through the adjacent local file path. The font is inflated only when creating
an HWP5 chart. The adjacent notices include the CanvasKit npm license and the
font's Adobe copyright and upstream OFL.

- [CanvasKit upstream npm package](https://www.npmjs.com/package/canvaskit-wasm/v/0.42.0)
- [Noto Sans CJK KR Regular 2.004](https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/OTF/Korean/NotoSansCJKkr-Regular.otf)
- [Upstream font license](https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/LICENSE)

The original OTF SHA-256 is
`6bcb2a0703aa137e874fc2dffa85f6c21ba9a67fa329e81b8c801663af7e992a`.
The renamed subset's uncompressed SHA-256 is
`fc079caa12e48c40dff85905158eda5cc581a3bcf8bdd1673ddd837977fcec69`.
It includes all modern Hangul syllables, available Hangul jamo, ASCII and
chart symbols. The full CJK and emoji repertoires are outside this subset.

To regenerate the font from that original with fontTools 4.60.2:

```sh
pyftsubset original.otf --output-file=subset.otf \
  '--unicodes=U+0020-007E,U+00A0-00FF,U+1100-11FF,U+2000-206F,U+20A0-20CF,U+2212,U+3000-303F,U+3130-318F,U+A960-A97F,U+AC00-D7FF,U+FF00-FFEF' \
  '--name-IDs=*' --no-hinting
```

```python
from fontTools.ttLib import TTFont

font = TTFont("subset.otf", recalcTimestamp=False)
family = "Hwpjs Chart Sans KR"
postscript = "HwpjsChartSansKR-Regular"
names = {
    1: family, 2: "Regular", 3: postscript + ";Subset-2.004",
    4: family + " Regular", 6: postscript, 16: family, 17: "Regular",
}
for record in font["name"].names:
    if record.nameID in names:
        record.string = names[record.nameID].encode(record.getEncoding())
cff = font["CFF "].cff
cff.fontNames[0] = postscript
top = cff.topDictIndex[0]
top.FamilyName = family
top.FullName = family + " Regular"
font["head"].modified = 3878735378
font.save("chart-sans-kr.otf", reorderTables=True)
```

Compress with `gzip -n -9 -c chart-sans-kr.otf > chart-sans-kr.otf.gz`.
