"""Independent ZIP and CFB verification for the authored HWPX chart fixture."""
from pathlib import Path
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as ET

from source_grid_cfb import Cfb, require, u32

MODERN = "Chart/hwpjs-created-0.xml"
FALLBACK = "BinData/hwpjs-created-chart-0.ole"
CONTENTS = "OOXMLChartContents"
NS = {"c": "http://schemas.openxmlformats.org/drawingml/2006/chart"}
ORIGINAL_VALUE = b'<c:pt idx="0"><c:v>1.50</c:v></c:pt>'
EDITED_VALUE = b'<c:pt idx="0"><c:v>-7.25</c:v></c:pt>'
ORIGINAL_LABEL = b'<c:pt idx="1"><c:v>B</c:v></c:pt>'
EDITED_LABEL = '<c:pt idx="1"><c:v>증가</c:v></c:pt>'.encode()


def extract(path):
    with ZipFile(path) as archive:
        require(len(archive.namelist()) == len(set(archive.namelist())), "duplicate ZIP entry")
        files = {name: archive.read(name) for name in archive.namelist()}
    raw = files[FALLBACK]
    require(u32(raw, 0) == len(raw) - 4, "fallback envelope length")
    nested = Cfb(raw[4:]).streams
    require(files[MODERN] == nested[CONTENTS], "modern and fallback XML differ")
    return files, nested


def validate_xml(xml, edited):
    plot = ET.fromstring(xml).find(".//c:barChart", NS)
    require(plot.find("c:barDir", NS).get("val") == "col", "wrong direction")
    require(plot.find("c:grouping", NS).get("val") == "clustered", "wrong grouping")
    [series] = plot.findall("c:ser", NS)
    values = [point.text for point in series.findall("./c:val//c:pt/c:v", NS)]
    labels = [point.text for point in series.findall("./c:cat//c:pt/c:v", NS)]
    require(values == (["-7.25", "2.25"] if edited else ["1.50", "2.25"]), "wrong chart values")
    require(labels == (["A", "증가"] if edited else ["A", "B"]), "wrong chart labels")


def verify(before_path, after_path=None):
    baseline, original_ole = extract(before_path)
    validate_xml(baseline[MODERN], edited=False)
    if after_path is None:
        return
    edited, edited_ole = extract(after_path)
    validate_xml(edited[MODERN], edited=True)
    require(edited.keys() == baseline.keys(), "ZIP entries changed")
    require(edited_ole.keys() == original_ole.keys(), "OLE streams changed")
    for name, data in baseline.items():
        if name not in {MODERN, FALLBACK}:
            require(edited[name] == data, f"unexpected ZIP change: {name}")
    for name, data in original_ole.items():
        if name != CONTENTS:
            require(edited_ole[name] == data, f"unexpected OLE change: {name}")
    expected = baseline[MODERN]
    require(expected.count(ORIGINAL_VALUE) == 1 and expected.count(ORIGINAL_LABEL) == 1,
            "source targets are not unique")
    expected = expected.replace(ORIGINAL_VALUE, EDITED_VALUE).replace(ORIGINAL_LABEL, EDITED_LABEL)
    require(edited[MODERN] == expected, "not an exact point edit")


def make_divergent(source_path, target_path):
    original, _ = extract(source_path)
    require(original[MODERN].count(ORIGINAL_VALUE) == 1, "unexpected original value")
    with ZipFile(source_path) as source, ZipFile(target_path, "x") as target:
        for member in source.infolist():
            value = original[member.filename]
            if member.filename == MODERN:
                value = value.replace(ORIGINAL_VALUE, EDITED_VALUE)
            target.writestr(member, value)


if __name__ == "__main__":
    paths = [Path(argument) for argument in sys.argv[1:]]
    if len(paths) == 3 and paths[0] == Path("--diverge"):
        make_divergent(*paths[1:])
    else:
        require(1 <= len(paths) <= 2, "expected original [edited]")
        verify(*paths)
