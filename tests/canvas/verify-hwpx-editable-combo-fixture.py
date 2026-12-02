"""Check the fixture with stdlib ZIP/XML and the independent Python CFB reader."""

import hashlib
import io
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/testing/portable_five"))
from cfb_read import CFB

CHART = "Chart/hwpjs-created-0.xml"
OLE = "BinData/hwpjs-created-chart-0.ole"
STREAM = "/OOXMLChartContents"
NS = {"c": "http://schemas.openxmlformats.org/drawingml/2006/chart"}


def require(condition, label):
    if not condition:
        raise ValueError(label)


def streams(package):
    envelope = package.read(OLE)
    require(struct.unpack_from("<I", envelope)[0] == len(envelope) - 4, "OLE envelope length")
    return CFB(envelope[4:]).paths


def verify(path):
    preview = subprocess.check_output(
        [sys.executable, str(Path(__file__).with_name("hwpx-combo-fixture.py")), "dual"]
    )
    with ZipFile(path) as package, ZipFile(io.BytesIO(preview)) as base:
        require(package.testzip() is None, "ZIP CRC")
        names = package.namelist()
        require(names == base.namelist() and len(names) == len(set(names)), "ZIP members")
        require(
            {name for name in names if package.read(name) != base.read(name)} == {CHART, OLE},
            "Changed ZIP members",
        )
        section = ET.fromstring(package.read("Contents/section0.xml"))
        references = [node.get("chartIDRef") for node in section.iter() if "chartIDRef" in node.attrib]
        require(references == [CHART], "Section chart binding")
        embedded = streams(package)
        original = streams(base)
        require(embedded.keys() == original.keys(), "CFB stream inventory")
        require(
            {name for name in embedded if embedded[name] != original[name]} == {STREAM},
            "Changed CFB streams",
        )
        chart = package.read(CHART)
        require(original[STREAM] != base.read(CHART), "Preview mismatch control")
        require(chart == embedded[STREAM], "Chart XML and OOXMLChartContents differ")

    plot = ET.fromstring(chart).find("c:chart/c:plotArea", NS)
    families = [node for node in plot if node.tag.endswith("Chart")]
    expected = [
        ("barChart", ["1", "2"], ["1.50", "2e1", "0"]),
        ("lineChart", ["3", "1"], ["1000", "1500", "1300"]),
    ]
    require(len(families) == len(expected), "Plot count")
    for family, (kind, axis_ids, values) in zip(families, expected):
        require(family.tag == f"{{{NS['c']}}}{kind}", "Plot family")
        require([node.get("val") for node in family.findall("c:axId", NS)] == axis_ids, "Axis refs")
        series, = family.findall("c:ser", NS)
        require(
            [node.text for node in series.findall("c:val/c:numLit/c:pt/c:v", NS)] == values,
            f"{kind} values",
        )
        require(
            [node.text for node in series.findall("c:cat/c:strLit/c:pt/c:v", NS)]
            == ["한<&", "😀", "_x005F_x0041_"],
            f"{kind} categories",
        )
    print(f"PASS: exact Chart XML/OOXMLChartContents SHA-256 {hashlib.sha256(chart).hexdigest()}")
    print("PASS: columns [1.50, 2e1, 0], line [1000, 1500, 1300], shared categories")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 verify-hwpx-editable-combo-fixture.py FIXTURE")
    verify(sys.argv[1])
