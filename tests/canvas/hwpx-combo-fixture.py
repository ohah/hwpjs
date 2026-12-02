"""Build a deterministic synthetic combo using the tracked chart packages."""
import copy
import io
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

NS = "http://schemas.openxmlformats.org/drawingml/2006/chart"
PART = "Chart/hwpjs-created-0.xml"
FIXTURES = Path(__file__).resolve().parents[2] / "fixtures/newcharts"
ET.register_namespace("c", NS)


def tag(name):
    return f"{{{NS}}}{name}"


with ZipFile(FIXTURES / "chart-create-barChart.hwpx") as bar_zip:
    with ZipFile(FIXTURES / "chart-create-lineChart.hwpx") as line_zip:
        bar_root = ET.fromstring(bar_zip.read(PART))
        line_root = ET.fromstring(line_zip.read(PART))
        line = next(line_root.iter(tag("lineChart")))

    area = next(bar_root.iter(tag("plotArea")))
    bar = area.find(tag("barChart"))
    for name, value in [("barDir", "col"), ("grouping", "clustered"), ("overlap", "0")]:
        bar.find(tag(name)).set("val", value)
    line.find(tag("grouping")).set("val", "standard")
    line_series = line.find(tag("ser"))
    for name in ("idx", "order"):
        line_series.find(tag(name)).set("val", "1")
    line_series.find(f"{tag('tx')}/{tag('v')}").text = "Trend"
    line_values = list(line_series.find(tag("val")).iter(tag("v")))
    if len(line_values) != 3:
        raise ValueError("Expected three source line values")
    for point, value in zip(line_values, ("10", "40", "5")):
        point.text = value
    # Reverse physical axis definitions and line reference order independently of slot direction.
    refs = line.findall(tag("axId"))
    for ref in reversed(refs):
        line.remove(ref)
        line.append(ref)
    cat = area.find(tag("catAx"))
    val = area.find(tag("valAx"))
    cat.find(tag("axPos")).set("val", "b")
    val.find(tag("axPos")).set("val", "l")
    area.remove(cat)
    area.append(cat)
    area.insert(list(area).index(bar) + 1, line)

    variant = sys.argv[1]
    if variant == "reversed":
        cat.find(f"{tag('scaling')}/{tag('orientation')}").set("val", "maxMin")
    elif variant == "midCat":
        val.find(tag("crossBetween")).set("val", "midCat")
    elif variant == "mismatch":
        next(line_series.find(tag("cat")).iter(tag("v"))).text = "Different"
    elif variant == "other-axis":
        refs[0].set("val", "3")
        secondary = copy.deepcopy(val)
        secondary.find(tag("axId")).set("val", "3")
        secondary.find(tag("axPos")).set("val", "r")
        area.append(secondary)
    elif variant == "crossAt":
        val.remove(val.find(tag("crosses")))
        val.insert(list(val).index(val.find(tag("crossBetween"))),
                   ET.Element(tag("crossesAt"), {"val": "1"}))
    elif variant == "bounded":
        ET.SubElement(val.find(tag("scaling")), tag("max"), {"val": "50"})
    elif variant != "same":
        raise ValueError(variant)

    output = io.BytesIO()
    with ZipFile(output, "w") as out:
        for entry in bar_zip.infolist():
            data = (
                ET.tostring(bar_root, encoding="utf-8", xml_declaration=True)
                if entry.filename == PART else bar_zip.read(entry)
            )
            out.writestr(entry, data)
    sys.stdout.buffer.write(output.getvalue())
