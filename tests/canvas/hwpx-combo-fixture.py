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


def set_series(series, index, name, values):
    for field in ("idx", "order"):
        series.find(tag(field)).set("val", str(index))
    series.find(f"{tag('tx')}/{tag('v')}").text = name
    points = list(series.find(tag("val")).iter(tag("v")))
    if len(points) != len(values):
        raise ValueError("Unexpected source series length")
    for point, value in zip(points, values):
        point.text = str(value)


def append_series(plot, sample, index, name, values):
    series = copy.deepcopy(sample)
    set_series(series, index, name, values)
    plot.insert(list(plot).index(sample) + 1, series)
    return series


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
    set_series(line_series, 1, "Trend", (10, 40, 5))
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
    elif variant in ("dual", "dual-bad-cross", "dual-clipped", "dual-reversed", "dual-own"):
        refs[1].set("val", "3")
        right = copy.deepcopy(val)
        right.find(tag("axId")).set("val", "3")
        right.find(tag("axPos")).set("val", "r")
        right.find(tag("crosses")).set("val", "max")
        scaling = right.find(tag("scaling"))
        ET.SubElement(scaling, tag("max"), {"val": "1700"})
        ET.SubElement(scaling, tag("min"), {"val": "1100" if variant == "dual-clipped" else "900"})
        right.insert(list(right).index(right.find(tag("tickLblPos"))),
                     ET.Element(tag("majorTickMark"), {"val": "out"}))
        area.insert(list(area).index(val), right)
        set_series(line_series, 1, "Trend", (1000, 1500, 1300))
        if variant == "dual-bad-cross":
            right.find(tag("crosses")).set("val", "autoZero")
        if variant == "dual-own":
            # Office programs save a hidden category axis for the second value axis.
            own = copy.deepcopy(cat)
            own.find(tag("axId")).set("val", "4")
            own.find(tag("crossAx")).set("val", "3")
            hidden = own.find(tag("delete"))
            if hidden is None:
                hidden = ET.Element(tag("delete"))
                own.insert(list(own).index(own.find(tag("crossAx"))) + 1, hidden)
            hidden.set("val", "1")
            area.append(own)
            right.find(tag("crossAx")).set("val", "4")
            refs[0].set("val", "4")
        if variant == "dual-reversed":
            cat.find(f"{tag('scaling')}/{tag('orientation')}").set("val", "maxMin")
            right.find(tag("crosses")).set("val", "min")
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
    elif variant in ("signed", "negative", "multi", "multi-reversed", "multi-missing",
                     "signed-clipped", "positive-bounds", "negative-bounds", "multi-stacked"):
        cat.insert(list(cat).index(cat.find(tag("tickLblPos"))),
                   ET.Element(tag("majorTickMark"), {"val": "cross"}))
        bar_series = bar.find(tag("ser"))
        if variant == "negative":
            set_series(bar_series, 0, "Bar A", (-8, -20, -3))
            set_series(line_series, 1, "Line A", (-30, -6, -2))
        else:
            set_series(bar_series, 0, "Bar A", (-8, 20, 0))
            set_series(line_series, 1, "Line A", (-30, 40, 5))
        if variant.startswith("multi"):
            set_series(line_series, 2, "Line A", (-30, 40, 5))
            extra = append_series(bar, bar_series, 1, "Bar B", (12, -10, 5))
            append_series(line, line_series, 3, "Line B", (50, 5, -50))
            bar.find(tag("overlap")).set("val", "-20")
            if variant == "multi-missing":
                cache = next(extra.find(tag("val")).iter(tag("numLit")))
                cache.remove(cache.findall(tag("pt"))[-1])
                cache.find(tag("ptCount")).set("val", "2")
            if variant == "multi-stacked":
                bar.find(tag("grouping")).set("val", "stacked")
                bar.find(tag("overlap")).set("val", "100")
        if variant == "multi-reversed":
            cat.find(f"{tag('scaling')}/{tag('orientation')}").set("val", "maxMin")
        if variant == "signed-clipped":
            ET.SubElement(val.find(tag("scaling")), tag("min"), {"val": "-20"})
            ET.SubElement(val.find(tag("scaling")), tag("max"), {"val": "10"})
        if variant in ("positive-bounds", "negative-bounds"):
            low, high = (5, 10) if variant == "positive-bounds" else (-20, -5)
            scaling = val.find(tag("scaling"))
            ET.SubElement(scaling, tag("min"), {"val": str(low)})
            ET.SubElement(scaling, tag("max"), {"val": str(high)})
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
