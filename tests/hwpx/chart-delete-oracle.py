"""Independent ZIP/XML oracle for the repository-authored chart deletion fixture."""
import re
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile

SECTION = 'Contents/section0.xml'
NS = {'hp': 'http://www.hancom.co.kr/hwpml/2011/paragraph'}
SWITCH = re.compile(rb'<hp:switch\b[^>]*>.*?</hp:switch>', re.S)
CACHE = (
    b'<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="2000" '
    b'textheight="1600" baseline="1200" spacing="400" horzpos="0" '
    b'horzsize="24000" flags="0"/></hp:linesegarray>'
)


def fixture(seed, output, kind):
    with ZipFile(seed) as source, ZipFile(output, 'w') as target:
        section = source.read(SECTION)
        match, = SWITCH.findall(section)
        if kind == 'alias':
            clone = match.replace(b'<hp:chart id="2"', b'<hp:chart id="22"')
            clone = clone.replace(b'<hp:ole id="4" instid="5"', b'<hp:ole id="24" instid="25"')
            assert clone != match
            section = section.replace(match, match + b'<hp:t>keep between</hp:t>' + clone)
        elif kind == 'cached':
            assert section.count(b'</hp:p>') == 1
            section = section.replace(b'</hp:p>', CACHE + b'</hp:p>')
        elif kind == 'locked':
            section = section.replace(match, match.replace(b'lock="0"', b'lock="1"', 1))
        elif kind == 'ambiguous':
            case, = re.findall(rb'<hp:case\b[^>]*>.*?</hp:case>', match, re.S)
            section = section.replace(match, match.replace(case, case + case))
        elif kind != 'signed':
            raise ValueError(kind)
        for entry in source.infolist():
            target.writestr(entry, section if entry.filename == SECTION else source.read(entry))
        if kind == 'signed':
            target.writestr('META-INF/signatures.xml', '<signature/>')


def verify(before, after, expected_count, deleted_index):
    with ZipFile(before) as original, ZipFile(after) as saved:
        assert original.namelist() == saved.namelist()
        for name in original.namelist():
            if name != SECTION:
                assert original.read(name) == saved.read(name), name
        source, edited = original.read(SECTION), saved.read(SECTION)
        switches = list(SWITCH.finditer(source))
        item = switches[deleted_index]
        expected = source[:item.start()] + source[item.end():]
        if CACHE in source:
            assert expected.count(CACHE) == 1
            expected = expected.replace(CACHE, b'')
        assert edited == expected
        for content, count in [(source, expected_count + 1), (edited, expected_count)]:
            tree = ET.fromstring(content)
            assert len(tree.findall('.//hp:switch', NS)) == count
            assert len(tree.findall('.//hp:chart', NS)) == count
            assert len(tree.findall('.//hp:ole', NS)) == count


mode, *args = sys.argv[1:]
if mode == 'fixture':
    fixture(*args)
elif mode == 'verify':
    verify(args[0], args[1], int(args[2]), int(args[3]))
else:
    raise ValueError(mode)
