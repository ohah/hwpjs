//! Round trips from synthetic HWPX packages. No user documents or external
//! binaries are required for the compatibility and rejection cases.
const std = @import("std");
const expect = std.testing.expect;
const eq = @import("hwp5_source.zig").eq;
const S = []const u8;
const A = std.mem.Allocator;
const zip = @import("../zip/archive.zig");
const store = @import("../zip/store_writer.zig");
const writer = @import("../cfb/writer.zig");
const chart_xml = "<c:chartSpace xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\"><c:chart/></c:chartSpace>";
const section_name = "Contents/section0.xml";

// All temporary package and round-trip bytes belong to the test arena.
fn build(a: A, body: S, manifest: S, extra: []const store.Source) !S {
    return buildWithColors(a, body, manifest, extra, null);
}
fn buildWithColors(a: A, body: S, manifest: S, extra: []const store.Source, version: ?S) !S {
    return buildWithXml(a, body, manifest, extra, .{ .version = version });
}
const XmlParts = struct { metadata: ?S = null, version: ?S = null, refs: ?S = null, after_refs: ?S = null, settings: ?S = null };
fn buildWithXml(a: A, body: S, manifest: S, extra: []const store.Source, xml: XmlParts) !S {
    const version = xml.version;
    const input = try @import("../new_document/root.zig").hwpx(a);
    const source = try zip.open(a, input, .{});
    var parts: std.ArrayList(store.Source) = .empty;
    for (source.entries) |part| {
        var data: S = try source.decode(part, 1 << 20);
        if (xml.settings != null and eq(part.name, "settings.xml")) {
            data = xml.settings.?;
        } else if ((xml.refs != null or xml.after_refs != null) and eq(part.name, "Contents/header.xml")) {
            if (xml.refs) |refs| {
                inline for (.{ "styles", "borderFills", "paraProperties", "charProperties", "fontfaces" }) |tag| {
                    const open = "<hh:" ++ tag ++ " ";
                    const close = "</hh:" ++ tag ++ ">";
                    if (has(refs, open)) {
                        const from = std.mem.indexOf(u8, data, open) orelse return error.MissingRefList;
                        const to = std.mem.indexOf(u8, data, close) orelse return error.MissingRefList;
                        data = try std.mem.concat(a, u8, &.{ data[0..from], data[to + close.len ..] });
                    }
                }
            }
            const mark = "</hh:refList>";
            const i = std.mem.indexOf(u8, data, mark) orelse return error.MissingRefList;
            data = try std.mem.concat(a, u8, &.{ data[0..i], xml.refs orelse "", mark, xml.after_refs orelse data[i + mark.len ..] });
            if (xml.after_refs != null) data = try std.mem.concat(a, u8, &.{ data, "</hh:head>" });
        } else if (version != null and eq(part.name, "version.xml")) {
            data = version.?;
        } else if (version != null and eq(part.name, "Contents/header.xml")) {
            data = "<hh:head" ++ @import("package.zig").name_spaces ++ " secCnt='1'><hh:refList>" ++
                "<hh:fontfaces><hh:fontface lang='HANGUL' fontCnt='1'><hh:font id='0' face='Example' type='HFT'><hh:substFont face='Alternate' type='TTF'/>" ++
                "<hh:typeInfo familyType='FCAT_GOTHIC' weight='6' xHeight='2'/></hh:font></hh:fontface></hh:fontfaces>" ++
                "<hh:charProperties itemCnt='1'><hh:charPr id='0' height='1000' textColor='#0000FF'/></hh:charProperties>" ++
                "<hh:borderFills itemCnt='2'><hh:borderFill id='1'><hc:fillBrush><hc:winBrush faceColor='#A5E7E7' hatchColor='#FFFFFFFF'/></hc:fillBrush></hh:borderFill>" ++
                "<hh:borderFill id='2'><hc:fillBrush><hc:gradation type='RADIAL' angle='45' centerX='34' centerY='59' step='42' stepCenter='53' alpha='11'>" ++
                "<hc:color value='#A5E7E7'/><hc:color value='#000000'/></hc:gradation></hc:fillBrush></hh:borderFill></hh:borderFills></hh:refList><hh:trackchageConfig flags='0'/></hh:head>";
        } else if (eq(part.name, section_name)) {
            data = try std.mem.concat(a, u8, &.{ "<hs:sec" ++ @import("package.zig").name_spaces ++ ">", body, "</hs:sec>" });
        } else if (eq(part.name, "Contents/content.hpf")) {
            if (xml.metadata) |meta| {
                const mi = std.mem.indexOf(u8, data, "</opf:metadata>") orelse return error.MissingMetadata;
                data = try std.mem.concat(a, u8, &.{ data[0..mi], meta, data[mi..] });
            }
            const i = std.mem.indexOf(u8, data, "</opf:manifest>") orelse return error.MissingManifest;
            data = try std.mem.concat(a, u8, &.{ data[0..i], manifest, data[i..] });
        }
        try parts.append(a, .{ .name = part.name, .bytes = data });
    }
    try parts.appendSlice(a, extra);
    return store.write(a, parts.items, .{});
}
fn round(a: A, input: S) !struct { losses: S, output: zip.Archive, section: S } {
    const snapshot = try a.dupe(u8, input);
    const hwp = try @import("hwp5.zig").convert(a, input);
    try expect(eq(snapshot, input));
    const result = try @import("root.zig").hwpx(a, hwp.bytes);
    const output = try zip.open(a, result.bytes, .{});
    return .{ .losses = hwp.losses, .output = output, .section = try output.decode(output.find(section_name).?, 1 << 20) };
}
fn has(bytes: S, token: S) bool {
    return std.mem.indexOf(u8, bytes, token) != null;
}
const start = "<hp:p><hp:run>";
const stop = "</hp:run></hp:p>";
const size = "<hp:sz width=\"7200\" height=\"4200\"/><hp:pos treatAsChar=\"1\"/>";
const begin = "<hp:ctrl><hp:fieldBegin id=\"7\" name=\"이름\" type=\"CLICK_HERE\" fieldid=\"627272811\" editable=\"1\" dirty=\"1\">" ++
    "<hp:parameters cnt=\"2\"><hp:integerParam name=\"Prop\">9</hp:integerParam><hp:stringParam name=\"Command\">입력;안내;</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>";
const end = "<hp:ctrl><hp:fieldEnd beginIDRef=\"7\" fieldid=\"627272811\"/></hp:ctrl>";
test "reverse HWPX requires matching binary text, command, header, and ordering for delete marks" {
    const proof = @import("proofreading.zig");
    const id = @import("../hwp5/body/control_rules.zig").id;
    const field = id("%unk");
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    var bytes = @import("hwp5_source.zig").Buffer{ .a = arena.allocator() };
    try bytes.long(0x8000);
    try bytes.put(u8, 0);
    try bytes.string("$RevisionDelete;");
    try bytes.long(173);
    try bytes.long(2);
    var payload: [47]u8 = undefined;
    @memcpy(&payload, bytes.bytes());
    var text = ([_]u8{ 3, 0, 'd', '*', '%', '%' } ++ @as([8]u8, @splat(0)) ++
        [_]u8{ 3, 0, 4, 0, 'd', '*', '%', 0, 0, 0, 0, 0, 2, 0, 0, 0, 4, 0 });
    try expect(proof.fromBinary(&text, field, &payload).?.order == 2);
    try expect(proof.fromBinary(&text, id("%clk"), &payload) == null);
    for (0..text.len) |i| {
        try expect(proof.fromBinary(text[0..i], field, &payload) == null);
        text[i] ^= 1;
        try expect(proof.fromBinary(&text, field, &payload) == null);
        text[i] ^= 1;
    }
    for (0..payload.len) |i| {
        try expect(proof.fromBinary(&text, field, payload[0..i]) == null);
        if (i >= 39 and i < 43) continue; // A different nonzero instance remains valid.
        payload[i] ^= 1;
        try expect(proof.fromBinary(&text, field, &payload) == null);
        payload[i] ^= 1;
    }
    @memset(payload[39..43], 0);
    try expect(proof.fromBinary(&text, field, &payload) == null);
}

test "reverse HWPX pairs the sign and delete aliases only for empty witnessed marks" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = "<hp:ctrl><hp:fieldBegin id='23' name='' editable='0' ";
    const sig = head ++ "type='PROOFREADING_MARKS_SIGN' fieldid='628320615' dirty='0' zorder='0'>";
    const del = head ++ "type='PROOFREADING_MARKS_DELETE' fieldid='623192676' dirty='1' zorder='3'>";
    const prop = "<hp:parameters cnt='2' name=''><hp:integerParam name='Prop'>0</hp:integerParam><hp:stringParam name='Command'>";
    const end_start = "</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>";
    const sig_end = "<hp:ctrl><hp:fieldEnd beginIDRef='23' fieldid='628320615'/></hp:ctrl>";
    const del_end = "<hp:ctrl><hp:fieldEnd beginIDRef='23' fieldid='623192676'/></hp:ctrl>";
    const sign = sig ++ prop ++ "$RevisionSign;1;" ++ end_start;
    const deletion = del ++ prop ++ "$RevisionDelete;" ++ end_start;
    for ([_]S{ sign ++ sig_end, deletion ++ del_end }, 0..) |mark, i| {
        const got = try round(a, try build(a, try std.mem.concat(a, u8, &.{ start, mark, "<hp:t>글</hp:t>", stop }), "", &.{}));
        try expect(!has(got.losses, "unknown_field"));
        try expect(has(got.section, if (i == 0) "type=\"PROOFREADING_MARKS_SIGN\"" else "type=\"PROOFREADING_MARKS_DELETE\""));
        try expect(has(got.section, if (i == 0) "dirty=\"0\" zorder=\"0\"" else "dirty=\"1\" zorder=\"3\""));
        try expect(std.mem.count(u8, got.section, if (i == 0) "fieldid=\"628320615\"" else "fieldid=\"623192676\"") == 2);
        try expect(has(got.section, if (i == 0) "$RevisionSign;1;" else "$RevisionDelete;"));
        try expect(has(got.section, "글"));
    }
    for ([_]S{
        deletion ++ sig_end,
        deletion ++ "<hp:t>범위</hp:t>" ++ del_end,
        sig ++ prop ++ "$RevisionDelete;" ++ end_start ++ sig_end,
        del ++ prop ++ "$RevisionDelete;extra" ++ end_start ++ del_end,
        try std.mem.replaceOwned(u8, a, deletion ++ del_end, "zorder='3'", "zorder='0'"),
        try std.mem.replaceOwned(u8, a, deletion ++ del_end, "dirty='1'", "dirty='0'"),
        try std.mem.replaceOwned(u8, a, sign ++ sig_end, "cnt='2'", "cnt='1'"),
        try std.mem.replaceOwned(u8, a, sign ++ sig_end, "zorder='0'", "zorder='1'"),
    }) |bad| {
        const got = try round(a, try build(a, try std.mem.concat(a, u8, &.{ start, bad, "<hp:t>글</hp:t>", stop }), "", &.{}));
        try expect(has(got.losses, "unknown_field") and !has(got.section, "fieldBegin") and has(got.section, "글"));
    }
}

test "reverse HWPX transports click tag text without interpreting arbitrary content" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    for ([_]S{ "{&quot;name&quot;:&quot;#본문 &amp; 문서&quot;}", "{&quot;name&quot;:&quot;#extra&quot;,&quot;key&quot;:5}", "<hp:t>nested</hp:t>" }, 0..) |tag, i| {
        const replacement = try std.mem.concat(a, u8, &.{ "<hp:metaTag>", tag, "</hp:metaTag></hp:fieldBegin>" });
        const field = try std.mem.replaceOwned(u8, a, begin, "</hp:fieldBegin>", replacement);
        const got = try round(a, try build(a, try std.mem.concat(a, u8, &.{ start, field, "<hp:t>내용</hp:t>", end, stop }), "", &.{}));
        try expect(has(got.losses, "formatting") and has(got.section, "name=\"이름\""));
        try expect(!has(got.section, " metaTag="));
        if (i == 0) try expect(has(got.section, tag)) else try expect(!has(got.section, "<hp:metaTag>"));
        const marked = try std.mem.replaceOwned(u8, a, field, " dirty=", " metaTag='' dirty=");
        const back = try round(a, try build(a, try std.mem.concat(a, u8, &.{ start, marked, end, stop }), "", &.{}));
        try expect(has(back.losses, "formatting"));
        try expect(has(back.section, " metaTag=\"\"") == (i == 0));
    }
}

test "reverse HWPX preserves a named cell and a multi-paragraph click field" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const input = try build(a, start ++ "<hp:tbl id=\"1\" rowCnt=\"1\" colCnt=\"1\">" ++ size ++
        "<hp:tr><hp:tc name=\"금액\"><hp:subList>" ++ start ++ begin ++ "<hp:t>첫</hp:t>" ++ stop ++
        start ++ "<hp:t>둘</hp:t>" ++ end ++ stop ++ "</hp:subList><hp:cellAddr colAddr=\"0\" rowAddr=\"0\"/>" ++
        "<hp:cellSz width=\"7200\" height=\"4200\"/></hp:tc></hp:tr></hp:tbl>" ++ stop, "", &.{});
    const got = try round(a, input);
    try std.testing.expectEqualStrings("[]", got.losses);
    try expect(has(got.section, "<hp:tc name=\"금액\""));
    try expect(has(got.section, "type=\"CLICK_HERE\" name=\"이름\" editable=\"1\" dirty=\"1\""));
    try expect(has(got.section, "입력;안내;") and has(got.section, "beginIDRef=\"7\""));
}
test "reverse HWPX preserves symbol formats in the section and the note marker" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const marker = "<hp:autoNumFormat type='USER_CHAR' userChar='*' prefixChar='' suffixChar='' supscript='0'/>";
    const xml = start ++ "<hp:secPr><hp:footNotePr>" ++ marker ++ "</hp:footNotePr>" ++
        "<hp:endNotePr><hp:autoNumFormat type='SYMBOL'/></hp:endNotePr></hp:secPr>" ++
        "<hp:ctrl><hp:footNote number='1' flag='385' userChar='42'><hp:subList>" ++ start ++
        "<hp:ctrl><hp:autoNum num='1' numType='FOOTNOTE'>" ++ marker ++ "</hp:autoNum></hp:ctrl>" ++
        "<hp:t>note</hp:t>" ++ stop ++ "</hp:subList></hp:footNote></hp:ctrl>" ++ stop;
    const back = try round(a, try build(a, xml, "", &.{}));
    try std.testing.expectEqualStrings("[]", back.losses);
    try expect(std.mem.count(u8, back.section, "type=\"USER_CHAR\" userChar=\"*\"") == 2);
    try expect(has(back.section, "<hp:autoNumFormat type=\"SYMBOL\""));
}

test "reverse HWPX preserves sign-extended cell margins and diagnoses narrowing" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const cell = start ++ "<hp:tbl id='1' rowCnt='1' colCnt='1'>" ++ size ++
        "<hp:tr><hp:tc hasMargin='1'><hp:subList>" ++ start ++ "<hp:t>x</hp:t>" ++ stop ++
        "</hp:subList><hp:cellAddr colAddr='0' rowAddr='0'/><hp:cellSz width='7200' height='4200'/>";
    const close = "</hp:tc></hp:tr></hp:tbl>" ++ stop;
    const good = try round(a, try build(a, cell ++ "<hp:cellMargin left='4294967295' right='4294934528' top='-2' bottom='32767'/>" ++ close, "", &.{}));
    try std.testing.expectEqualStrings("[]", good.losses);
    try expect(has(good.section, "<hp:cellMargin left=\"-1\" right=\"-32768\" top=\"-2\" bottom=\"32767\"/>"));
    const bad = try round(a, try build(a, cell ++ "<hp:cellMargin left='65535' right='4294934527' top='-32769' bottom='4294967296'/>" ++ close, "", &.{}));
    try expect(has(bad.losses, "\"kind\":\"formatting\",\"count\":4"));
    try expect(has(bad.section, "<hp:cellMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"/>"));
}

test "reverse HWPX declines unpaired and ambiguous fields without losing visible text" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    for ([_]S{ start ++ begin ++ "<hp:t>글</hp:t>" ++ stop, start ++ begin ++ "<hp:t>글</hp:t>" ++ end ++ end ++ stop, start ++ begin ++ begin ++ "<hp:t>글</hp:t>" ++ end ++ end ++ stop, start ++ begin ++ "<hp:t>글</hp:t><hp:ctrl><hp:fieldEnd beginIDRef=\"8\"/></hp:ctrl>" ++ stop }) |body| {
        const got = try round(a, try build(a, body, "", &.{}));
        try expect(has(got.losses, "unknown_field") and !has(got.section, "fieldBegin") and has(got.section, "글"));
    }
}
test "reverse HWPX round trips local field identifiers and cross-reference flags as auxiliary data" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const click_head = start ++ "<hp:ctrl><hp:fieldBegin id='10' name='소속' type='CLICK_HERE' fieldid='800000002'>" ++
        "<hp:parameters><hp:integerParam name='Prop'>9</hp:integerParam>" ++
        "<hp:stringParam name='Command'>Clickhere:set:46:Direction:wstring:4:소속관서 HelpState:wstring:0:  </hp:stringParam>" ++
        "<hp:stringParam name='Direction'>소속관서</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>본문</hp:t>";
    const ref_head = start ++ "<hp:ctrl><hp:fieldBegin id='10' type='CROSSREF'><hp:parameters>" ++
        "<hp:integerParam name='Prop'>0</hp:integerParam><hp:booleanParam name='Fiexde'>1</hp:booleanParam>" ++
        "<hp:stringParam name='Command'>?문서;6;0;0;0;</hp:stringParam><hp:stringParam name='RefPath'>";
    const ref_tail = "</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>본문</hp:t>" ++
        "<hp:ctrl><hp:fieldEnd beginIDRef='10'/></hp:ctrl>" ++ stop;
    const click_field = try round(a, try build(a, click_head ++ "<hp:ctrl><hp:fieldEnd beginIDRef='10' fieldid='800000002'/></hp:ctrl>" ++ stop, "", &.{}));
    try expect(has(click_field.losses, "formatting") and !has(click_field.losses, "unknown_field"));
    try expect(has(click_field.section, "name=\"소속\"") and has(click_field.section, "소속관서") and has(click_field.section, "fieldEnd"));
    try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, click_field.section, "fieldid=\"800000002\""));
    const reference = try round(a, try build(a, ref_head ++ "?문서;" ++ ref_tail, "", &.{}));
    try expect(has(reference.losses, "formatting") and !has(reference.losses, "unknown_field"));
    try expect(has(reference.section, "type=\"CROSSREF\"") and has(reference.section, "?문서;6;0;0;0;"));
    try expect(has(reference.losses, "\"fieldMetadataCount\":1"));
    try expect(has(reference.section, "name=\"Prop\">0</hp:integerParam><hp:booleanParam name=\"Fiexde\">1</hp:booleanParam>"));
    const early = try std.mem.replaceOwned(u8, a, ref_head ++ "?문서;" ++ ref_tail, "<hp:integerParam name='Prop'>0</hp:integerParam><hp:booleanParam name='Fiexde'>1</hp:booleanParam>", "<hp:booleanParam name='Fiexde'>0</hp:booleanParam><hp:integerParam name='Prop'>0</hp:integerParam>");
    const reordered = try round(a, try build(a, early, "", &.{}));
    try expect(has(reordered.losses, "formatting") and has(reordered.section, "name=\"Fiexde\">0</hp:booleanParam><hp:integerParam name=\"Prop\""));
    for ([_]S{ click_head ++ "<hp:ctrl><hp:fieldEnd beginIDRef='10' fieldid='800000003'/></hp:ctrl>" ++ stop, ref_head ++ "?다름;" ++ ref_tail }) |body| {
        const rejected = try round(a, try build(a, body, "", &.{}));
        try expect(has(rejected.losses, "unknown_field") and !has(rejected.section, "fieldBegin") and has(rejected.section, "본문"));
    }
}

test "reverse HWPX binds memo commands and lists by index" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const memo = "<hp:ctrl><hp:fieldBegin id=\"3\" type=\"MEMO\" zorder=\"4\" fieldid=\"623209829\" editable=\"1\" dirty=\"1\">" ++
        "<hp:parameters cnt=\"5\"><hp:integerParam name=\"Prop\">0</hp:integerParam><hp:stringParam name=\"Command\">MEMO/65535/4/1517431184/31247371/user/\\;;</hp:stringParam>" ++
        "<hp:integerParam name=\"Number\">4</hp:integerParam><hp:stringParam name=\"Author\">user</hp:stringParam>" ++
        "<hp:stringParam name=\"MemoShapeIDRef\">65535</hp:stringParam></hp:parameters>" ++
        "<hp:subList>" ++ start ++ "<hp:t>메모 내용</hp:t>" ++ stop ++ "</hp:subList></hp:fieldBegin></hp:ctrl>" ++
        "<hp:t>본문</hp:t><hp:ctrl><hp:fieldEnd beginIDRef=\"3\" fieldid=\"623209829\"/></hp:ctrl>";
    const got = try round(a, try build(a, start ++ memo ++ stop, "", &.{}));
    try std.testing.expectEqualStrings("[]", got.losses);
    try expect(has(got.section, "type=\"MEMO\"") and has(got.section, "MEMO/65535/4/"));
    try expect(has(got.section, "메모 내용") and has(got.section, "본문"));
    // The binary format also allows the marker/list in a different
    // section from its anchor. Move only the list, never its field.
    const next = "<hp:p pageBreak='1'><hp:run><hp:secPr/><hp:ctrl><hp:colPr/></hp:ctrl><hp:t>둘째</hp:t>" ++ stop;
    const source = try @import("hwp5.zig").convert(a, try build(a, start ++ memo ++ stop ++ next, "", &.{}));
    var file = try @import("../cfb/reader.zig").File.open(a, source.bytes, .{ .strict = true });
    const first = try file.readStream(a, "/BodyText/Section0");
    const last = try file.readStream(a, "/BodyText/Section1");
    var it = @import("../hwp5/record.zig").Iterator.init(first, .{});
    const at = while (try it.next()) |rec| {
        if (rec.tag == 93) break rec.offset;
    } else return error.MissingMemo;
    const joined = try std.mem.concat(a, u8, &.{ last, first[at..] });
    for (0..3) |mode| {
        const cfb = try writer.write(a, &.{
            .{ .name = "Root Entry", .kind = 5 },
            .{ .name = "FileHeader", .parent = 0, .content = try file.readStream(a, "/FileHeader") },
            .{ .name = "DocInfo", .parent = 0, .content = try file.readStream(a, "/DocInfo") },
            .{ .name = "BodyText", .parent = 0, .kind = 1 },
            .{ .name = "Section0", .parent = 3, .content = if (mode == 2) first else first[0..at] },
            .{ .name = "Section1", .parent = 3, .content = if (mode == 1) last else joined },
        }, .{});
        const converted = try @import("root.zig").hwpx(a, cfb);
        const zip_out = try zip.open(a, converted.bytes, .{});
        const xml = try zip_out.decode(zip_out.find(section_name).?, 32768);
        const other = try zip_out.decode(zip_out.find("Contents/section1.xml").?, 32768);
        try expect(has(xml, "본문") and has(other, "둘째") and !has(other, "메모 내용"));
        if (mode == 0) {
            try std.testing.expectEqualStrings("[]", converted.losses);
            try expect(has(xml, "메모 내용") and has(xml, "<hp:subList"));
        } else {
            try expect(has(converted.losses, "unknown_field") and has(xml, "MEMO/65535/4/") and !has(xml, "type=\"MEMO\""));
        }
    }
    const bad = try std.mem.replaceOwned(u8, a, start ++ memo ++ stop, "65535/4/", "65535/8/");
    const rejected = try round(a, try build(a, bad, "", &.{}));
    try expect(has(rejected.losses, "unknown_field") and !has(rejected.section, "type=\"MEMO\""));
}
test "reverse HWPX separates absent picture ordinals from external frames and reports both" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const input = try build(a, start ++ "<hp:pic id=\"1\">" ++ size ++ "<hc:img binaryItemIDRef=\"\" bright=\"16\" contrast=\"-23\"/></hp:pic>" ++
        "<hp:pic id=\"2\">" ++ size ++ "<hc:img binaryItemIDRef=\"external\"/></hp:pic>" ++ stop, "<opf:item id=\"external\" href=\"https://example.invalid/photo.png\" media-type=\"image/png\" isEmbeded=\"0\"/>", &.{});
    const got = try round(a, input);
    try expect(has(got.section, "binaryItemIDRef=\"\" bright=\"16\"") and has(got.section, "binaryItemIDRef=\"image1\""));
    try expect(has(got.section, "bright=\"16\" contrast=\"-23\""));
    try expect(has(got.losses, "linked_picture") and has(got.losses, "missing_binary"));
    try std.testing.expectEqual(2, std.mem.count(u8, got.section, "<hp:pic "));
    try std.testing.expectEqual(2, std.mem.count(u8, got.section, "width=\"7200\" height=\"4200\""));
    const png = try got.output.decode(got.output.find("BinData/image1.png").?, 512);
    try expect(std.mem.startsWith(u8, png, "\x89PNG") and got.output.find("BinData/image2.png") == null);
}
test "reverse HWPX keeps empty native slots separate from unresolved nonempty IDs" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:pic id='1'>" ++ size ++ "<hc:img binaryItemIDRef=''/></hp:pic>" ++
        "<hp:ole id='2' binaryItemIDRef='' objectType='EQUATION' hasMoniker='0' drawAspect='CONTENT' eqBaseLine='79'>" ++ size ++
        "<hc:extent x='50' y='150'/></hp:ole>" ++ stop;
    const got = try round(a, try build(a, body, "", &.{}));
    try expect(has(got.losses, "missing_binary") and has(got.section, "<hc:img binaryItemIDRef=\"\""));
    try expect(has(got.section, "objectType=\"EQUATION\" binaryItemIDRef=\"\"") and has(got.section, "eqBaseLine=\"79\""));
    try expect(has(got.section, "<hc:extent x=\"50\" y=\"150\"") and got.output.find("BinData/image1.png") == null);
    try expect(!has(got.losses, "preservedEmptyPicture"));
    try expect(!has(got.section, "image0") and !has(got.section, "ole0"));
    const bad = try round(a, try build(a, start ++ "<hp:pic id='3'>" ++ size ++ "<hc:img binaryItemIDRef='gone'/></hp:pic>" ++ stop, "", &.{}));
    try expect(has(bad.losses, "missing_binary") and has(bad.section, "binaryItemIDRef=\"image1\""));
    try expect(!has(bad.losses, "preservedEmptyPicture"));
}

test "reverse HWPX keeps the blank cell line without orphaning a nested section column" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const cell = start ++ "<hp:tbl id='1' rowCnt='1' colCnt='1'>" ++ size ++ "<hp:tr><hp:tc><hp:subList>" ++ start;
    const section_def = "<hp:secPr><hp:pagePr width='50000' height='76000'/></hp:secPr>";
    const col = "<hp:ctrl><hp:colPr id='' type='NEWSPAPER' layout='LEFT' colCount='1' sameSz='1' sameGap='0'/></hp:ctrl>";
    const run = "</hp:run><hp:run><hp:t/></hp:run>";
    const line = "<hp:linesegarray><hp:lineseg textpos='0' vertpos='2160' vertsize='1000' textheight='1000' baseline='850' spacing='600' horzpos='0' horzsize='46600' flags='393216'/></hp:linesegarray>";
    const tail = "</hp:p></hp:subList><hp:cellAddr colAddr='0' rowAddr='0'/><hp:cellSz width='7200' height='4200'/></hp:tc></hp:tr></hp:tbl><hp:t>after</hp:t>" ++ stop;
    const body = cell ++ section_def ++ col ++ run ++ line ++ tail;
    const got = try round(a, try build(a, body, "", &.{}));
    try expect(has(got.losses, "unknown_object") and has(got.section, "vertpos=\"2160\"") and has(got.section, "after"));
    try expect(std.mem.count(u8, got.section, "<hp:secPr ") == 1 and std.mem.count(u8, got.section, "<hp:colPr ") == 1);
    for ([_]S{
        cell ++ col ++ run ++ line ++ tail,
        try std.mem.replaceOwned(u8, a, body, "colCount='1'", "colCount='2'"),
        try std.mem.replaceOwned(u8, a, body, "<hp:t/>", "<hp:t>content</hp:t>"),
        try std.mem.replaceOwned(u8, a, body, "textpos='0'", "textpos='8'"),
        try std.mem.replaceOwned(u8, a, body, "sameGap='0'", "sameGap='300'"),
    }, 0..) |other, index| {
        const kept = try round(a, try build(a, other, "", &.{}));
        try expect(std.mem.count(u8, kept.section, "<hp:colPr ") == 2);
        if (index == 2) try expect(has(kept.section, "content"));
    }
}

test "reverse HWPX keeps a verified drive link without inventing an embedded image" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const manifest = "<opf:item id='image1' href='D:\\한글 &amp; 그림\\photo.GIF' media-type='image/gif' isEmbeded='0'/>";
    const raw = start ++ "<hp:pic id='1'>" ++ size ++ "<hc:img binaryItemIDRef='image1'/></hp:pic>" ++ stop;
    const sample = try round(a, try build(a, raw, manifest, &.{}));
    try expect(!has(sample.losses, "preservedPictureLink"));
    const pic = sample.section[std.mem.indexOf(u8, sample.section, "<hp:pic ").? .. std.mem.indexOf(u8, sample.section, "</hp:pic>").? + "</hp:pic>".len];
    const body = try std.mem.concat(a, u8, &.{ start, pic, stop });
    const input = try build(a, body, manifest, &.{});
    const native = try @import("hwp5.zig").convert(a, input);
    try expect(has(native.losses, "linked_picture") and has(native.losses, "\"preservedPictureLink\":true"));
    const again = try @import("root.zig").hwpx(a, native.bytes);
    try expect(has(again.losses, "linked_picture") and !has(again.losses, "preservedPictureLink"));
    const output = try zip.open(a, again.bytes, .{});
    const hpf = try output.decode(output.find("Contents/content.hpf").?, 1 << 20);
    try expect(has(hpf, "id=\"image1\" href=\"D:\\한글 &amp; 그림\\photo.GIF\" media-type=\"image/gif\" isEmbeded=\"0\""));
    for (output.entries) |entry| try expect(!std.mem.startsWith(u8, entry.name, "BinData/"));
    for ([_]S{
        try std.mem.replaceOwned(u8, a, manifest, "image/gif", "image/jpeg"),
        try std.mem.replaceOwned(u8, a, manifest, "photo.GIF", ""),
        try std.mem.replaceOwned(u8, a, manifest, "D:", "\\\\host"),
    }) |bad| {
        const result = try round(a, try build(a, body, bad, &.{}));
        try expect(has(result.losses, "linked_picture") and !has(result.losses, "preservedPictureLink"));
        try expect(result.output.find("BinData/image1.png") != null);
    }
    for ([_]S{ "http://example.invalid/a.gif", "file:///C:/a.gif", "\\\\?\\C:\\a.gif", "C:\\..\\a.gif", "C:\\%TEMP%\\a.gif", "C:\\NUL.gif", "D:\\COM1.gif", "c:\\dir\\x:ads.gif", "C:\\a.gif ", "C:\\dir\\x.exe", "C:a.gif", "a.gif" }) |path|
        try expect(@import("picture_links.zig").mediaType(path) == null);
    const duplicate = try round(a, try build(a, try std.mem.concat(a, u8, &.{ start, pic, pic, stop }), manifest, &.{}));
    try expect(has(duplicate.losses, "linked_picture") and !has(duplicate.losses, "preservedPictureLink"));
    const unused = try round(a, try build(a, body, manifest, &.{.{ .name = "BinData/unused.bin", .bytes = "lost" }}));
    try expect(!has(unused.losses, "preservedPictureLink"));
    const embedded = "<opf:item id='local' href='BinData/local.png' media-type='image/png' isEmbeded='1'/>";
    const mixed = try round(a, try build(a, body, manifest ++ embedded, &.{.{ .name = "BinData/local.png", .bytes = "png" }}));
    try expect(!has(mixed.losses, "preservedPictureLink") and has(mixed.section, "binaryItemIDRef=\"image2\""));
    try expect(mixed.output.find("BinData/image1.png") != null and mixed.output.find("BinData/image2.gif") == null);
}

test "reverse HWPX marks only preserved empty pictures with the same media inventory" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const sample = try round(a, try build(a, start ++ "<hp:pic id='1'>" ++ size ++ "<hc:img binaryItemIDRef=''/></hp:pic>" ++ stop, "", &.{}));
    try expect(!has(sample.losses, "preservedEmptyPicture"));
    const pic = sample.section[std.mem.indexOf(u8, sample.section, "<hp:pic ").? .. std.mem.indexOf(u8, sample.section, "</hp:pic>").? + "</hp:pic>".len];
    const body = try std.mem.concat(a, u8, &.{ start, pic, stop });
    const got = try round(a, try build(a, body, "", &.{}));
    try expect(has(got.losses, "missing_binary") and has(got.losses, "\"preservedEmptyPicture\":true"));
    const extra = try round(a, try build(a, body, "", &.{.{ .name = "BinData/unused.bin", .bytes = "lost" }}));
    try expect(!has(extra.losses, "preservedEmptyPicture"));
    const mixed = try std.mem.concat(a, u8, &.{ start, pic, "<hp:pic id='2'>" ++ size ++ "<hc:img binaryItemIDRef='gone'/></hp:pic>" ++ stop });
    const missing = try round(a, try build(a, mixed, "", &.{}));
    try expect(has(missing.losses, "missing_binary") and !has(missing.losses, "preservedEmptyPicture"));
}

test "reverse HWPX checks the entire empty equation including local ID and rotation" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const source = start ++ "<hp:ole id='1073741830' binaryItemIDRef='' objectType='EQUATION' hasMoniker='0' drawAspect='CONTENT' eqBaseLine='79'>" ++ size ++
        "<hp:rotationInfo angle='0' rotateimage='0'/><hc:extent x='50' y='150'/></hp:ole>" ++ stop;
    const first = try round(a, try build(a, source, "", &.{}));
    try expect(has(first.section, "instid=\"7\"") and has(first.section, "rotateimage=\"0\""));
    const ole = first.section[std.mem.indexOf(u8, first.section, "<hp:ole ").? .. std.mem.indexOf(u8, first.section, "</hp:ole>").? + "</hp:ole>".len];
    const body = try std.mem.concat(a, u8, &.{ start, ole, stop });
    const saved = try round(a, try build(a, body, "", &.{}));
    try expect(has(saved.losses, "missing_binary") and has(saved.losses, "\"preservedEmptyEquation\":true") and !has(saved.losses, "preservedEmptyPicture"));
    const altered = try std.mem.replaceOwned(u8, a, body, "instid=\"7\"", "instid=\"8\"");
    const mismatched = try round(a, try build(a, altered, "", &.{}));
    try expect(has(mismatched.losses, "missing_binary") and !has(mismatched.losses, "preservedEmptyEquation"));
}

test "reverse HWPX authored chart keeps its exact switch and storage paired through two conversions" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const host = try @import("../hwpx/chart_create_host.zig").physicalXml(a, .{ .width = 20000, .height = 12000 }, 2, 4, 5, "Chart/test.xml", "storage");
    const xml = try @import("../hwpx/chart_create_xml.zig").create(a, @import("../hwp5/chart/create_test_fixture.zig").data);
    const ole = try @import("../hwpx/chart_create_ole.zig").create(a, xml);
    const manifest = "<opf:item id=\"storage\" href=\"BinData/test.ole\" media-type=\"application/ole\" isEmbeded=\"1\"/>" ++
        "<opf:item id=\"c\" href=\"Chart/test.xml\" media-type=\"application/xml\" isEmbeded=\"1\"/>";
    const body = try std.mem.concat(a, u8, &.{ start, host, stop });
    const parts = [_]store.Source{
        .{ .name = "BinData/test.ole", .bytes = ole },
        .{ .name = "Chart/test.xml", .bytes = xml },
    };
    const input = try build(a, body, manifest, &parts);
    const hwp = try @import("hwp5.zig").convert(a, input);
    try std.testing.expectEqualStrings("[]", hwp.losses);
    var file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
    const converted = try file.readStream(a, "/BinData/BIN0001");
    try std.testing.expectEqualSlices(u8, try @import("../hwpx/chart_create_ole.zig").createWithClass(a, xml, @import("../hwp5/body/ole.zig").chart_clsid), converted);
    var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/BodyText/Section0"), .{});
    while (try it.next()) |record| {
        if (record.tag != 84) continue;
        const props = try @import("../hwp5/body/ole.zig").Properties.parseKnown(record.payload);
        try expect(props.layout == .observed26 and props.bin_data_id == 1);
        try expect(props.extent_x == 20000 and props.extent_y == 12000);
        break;
    } else return error.MissingChart;
    const again = try @import("root.zig").hwpx(a, hwp.bytes);
    const kept = try round(a, again.bytes);
    try std.testing.expectEqualStrings("[]", kept.losses);
    try std.testing.expectEqualStrings(xml, try kept.output.decode(kept.output.find("Chart/chart1.xml").?, 1 << 20));

    const altered = try std.mem.replaceOwned(u8, a, body, "orgSz width=\"20000\"", "orgSz width=\"19999\"");
    const bad = try round(a, try build(a, altered, manifest, &parts));
    try expect(has(bad.losses, "chart") and bad.output.find("Chart/chart1.xml") == null);
    var stale = parts;
    stale[1].bytes = try std.mem.concat(a, u8, &.{ xml, " " });
    const mismatch = try round(a, try build(a, body, manifest, &stale));
    try expect(has(mismatch.losses, "chart") and mismatch.output.find("Chart/chart1.xml") == null);
}

test "reverse HWPX verifies a package-local chart and rejects mismatched XML or foreign streams" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:switch><hp:case hp:required-namespace=\"http://www.hancom.co.kr/hwpml/2016/ooxmlchart\">" ++
        "<hp:chart id=\"5\" chartIDRef=\"Chart/chart1.xml\"/></hp:case><hp:default><hp:ole id=\"5\" binaryItemIDRef=\"o\" objectType=\"UNKNOWN\" drawAspect=\"CONTENT\" hasMoniker=\"0\">" ++
        size ++ "<hc:extent x=\"7200\" y=\"4200\"/><hp:caption><hp:subList>" ++ start ++ "<hp:t>설명</hp:t>" ++ stop ++
        "</hp:subList></hp:caption></hp:ole></hp:default></hp:switch>" ++ stop;
    const manifest = "<opf:item id=\"o\" href=\"BinData/test.OLE\" media-type=\"application/ole\" isEmbeded=\"0\"/>";
    for (0..4) |i| {
        const cfb = try writer.write(a, &.{
            .{ .name = "Root Entry", .kind = 5, .clsid = "\x37\xa1\x3d\x4c\x90\xdc\xb9\x47\x9b\xed\x59\xda\xe3\x52\xa2\x80".* },
            .{ .name = "OOXMLChartContents", .parent = 0, .content = chart_xml },
            .{ .name = "Contents", .parent = 0, .content = "backup" },
            .{ .name = if (i == 3) "foreign" else "\x02OlePres000", .parent = 0, .content = "cache" },
        }, .{});
        if (i == 1) {
            const fat = std.mem.readInt(u32, cfb[76..80], .little);
            const last = (fat + 2) * 512;
            @memset(cfb[last - 4 .. last], 0);
        }
        var length: [4]u8 = undefined;
        std.mem.writeInt(u32, &length, @intCast(cfb.len), .little);
        const data = try std.mem.concat(a, u8, &.{ &length, cfb });
        const parts = [_]store.Source{
            .{ .name = "BinData/test.OLE", .bytes = data },
            .{ .name = "Chart/chart1.xml", .bytes = if (i == 2) chart_xml ++ " " else chart_xml },
        };
        const input = try build(a, body, manifest, &parts);
        if (i == 0) {
            const zero = try std.mem.replaceOwned(u8, a, body, "id=\"5\"", "id=\"0\"");
            const saved = try round(a, try build(a, zero, manifest, &parts));
            try std.testing.expectEqualStrings("[]", saved.losses);
            try std.testing.expectEqualStrings(chart_xml, try saved.output.decode(saved.output.find("Chart/chart1.xml").?, 2048));
            for ([_]S{ "", "id=\"invalid\"", "id=\"4294967296\"" }) |invalid| {
                const both = try std.mem.replaceOwned(u8, a, body, "id=\"5\"", invalid);
                const refused = try round(a, try build(a, both, manifest, &parts));
                try expect(has(refused.losses, "unknown_object") and refused.output.find("Chart/chart1.xml") == null);
            }
            const unequal = try std.mem.replaceOwned(u8, a, zero, "ole id=\"0\"", "ole id=\"5\"");
            const refused = try round(a, try build(a, unequal, manifest, &parts));
            try expect(has(refused.losses, "unknown_object") and refused.output.find("Chart/chart1.xml") == null);
        }
        const got = try round(a, input);
        if (i < 2) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try expect(has(got.section, "설명"));
            const binary = try @import("hwp5.zig").convert(a, input);
            var file = try @import("../cfb/reader.zig").File.open(a, binary.bytes, .{ .strict = true });
            var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/BodyText/Section0"), .{});
            while (try it.next()) |rec| {
                if (rec.tag != 84) continue;
                try expect(rec.payload.len == 26 and std.mem.readInt(u32, rec.payload[0..4], .little) == 1);
                try expect(std.mem.readInt(i32, rec.payload[4..8], .little) == 7200);
                try expect(std.mem.readInt(i32, rec.payload[8..12], .little) == 4200);
                try expect(std.mem.readInt(u16, rec.payload[12..14], .little) == 1);
                break;
            } else return error.MissingChart;
            try std.testing.expectEqualStrings(chart_xml, try got.output.decode(got.output.find("Chart/chart1.xml").?, 2048));
        } else {
            try expect(has(got.losses, "chart") and !has(got.section, "<hp:ole "));
            try expect(got.output.find("BinData/ole1.ole") == null);
        }
    }
}

test "reverse HWPX carries the stored caret and only complete PrintInfo settings in both directions" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const prefix = "<ha:HWPApplicationSetting xmlns:ha='http://www.hancom.co.kr/hwpml/2011/app' xmlns:c='urn:oasis:names:tc:opendocument:xmlns:config:1.0'>" ++
        "<ha:CaretPosition listIDRef='3' paraIDRef='5' pos='24'/><c:config-item-set name='PrintInfo'>" ++
        "<c:config-item name='PrintMethod' type='short'>4</c:config-item>" ++
        "<c:config-item name='PrintAutoHeadNote' type='boolean'>false</c:config-item>" ++
        "<c:config-item name='PrintCropMark' type='short'>0</c:config-item>" ++
        "<c:config-item name='BinderHoleType' type='short'>0</c:config-item>" ++
        "<c:config-item name='ZoomY' type='short'>100</c:config-item>" ++
        "<c:config-item name='ZoomX' type='short'>100</c:config-item>" ++
        "<c:config-item name='PrintAutoFootNote' type='boolean'>false</c:config-item>";
    const suffix = "</c:config-item-set></ha:HWPApplicationSetting>";
    for ([_]S{ "1", "2" }, 0..) |mark, index| {
        const tag = try std.fmt.allocPrint(a, "name='PrintCropMark' type='short'>{s}<", .{mark});
        const xml = try std.mem.replaceOwned(u8, a, prefix ++ suffix, "name='PrintCropMark' type='short'>0<", tag);
        const result = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .settings = xml }));
        const decoded = try result.output.decode(result.output.find("settings.xml").?, 8192);
        if (index == 0) {
            try std.testing.expectEqualStrings("[]", result.losses);
            try expect(has(decoded, "name=\"PrintCropMark\" type=\"short\">1<"));
        } else try expect(has(result.losses, "formatting") and !has(decoded, "PrintInfo"));
    }
    inline for (.{ "", "<c:config-item name='OverlapSize' type='short'>0</c:config-item>", "<c:config-item name='ZoomY' type='short'>100</c:config-item>", "<c:config-item name='OverlapSize' type='short'>12</c:config-item>", "<c:config-item name='OverlapSize' type='boolean'>false</c:config-item>" }, 0..) |item, i| {
        const input = try buildWithXml(a, start ++ stop, "", &.{}, .{ .settings = prefix ++ item ++ suffix });
        const got = try round(a, input);
        const settings = try got.output.decode(got.output.find("settings.xml").?, 8192);
        try expect(has(settings, "listIDRef=\"3\" paraIDRef=\"5\" pos=\"24\""));
        if (i < 2) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try expect(has(settings, "name=\"PrintMethod\" type=\"short\">4<"));
            try expect(has(settings, "OverlapSize") == (i == 1));
        } else try expect(has(got.losses, "formatting") and !has(settings, "PrintInfo"));
    }
}

test "reverse HWPX rejects truncated, duplicate and inconsistent HWP print records" {
    const Print = @import("document_settings.zig").Print;
    var b: [80]u8 = undefined;
    _ = try std.fmt.hexToBytes(&b, "1c02010000000702008007020800000006400600040000000e400600000000000a4006000000000010400700000000001d400600000000001a400600000000001f400700640000002040070064000000");
    const ok = Print.fromHwp(&b).?;
    try expect(ok.overlap and ok.method == 4);
    for (0..b.len) |n| try expect(Print.fromHwp(b[0..n]) == null);
    for ([_]usize{ 0, 6, 8, 10, 12, 18, 21, 60, 68 }) |at| {
        var mutated = b;
        mutated[at] ^= 0x10;
        try expect(Print.fromHwp(&mutated) == null);
    }
    var marked = b;
    marked[60] = 1;
    try expect(Print.fromHwp(&marked) != null);
    marked[60] = 2;
    try expect(Print.fromHwp(&marked) == null);
    b[24] = b[32];
    try expect(Print.fromHwp(&b) == null);
}

test "reverse HWPX preserves memo styles, section references, first page visibility and line numbering" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const styles = "<hh:memoProperties itemCnt='2'>" ++
        "<hh:memoPr id='61' width='15591' lineWidth='3' lineType='SOLID' lineColor='#A9A9A9' fillColor='#CBFF99' activeColor='#FDBCDD' memoType='NOMAL'/>" ++
        "<hh:memoPr id='32' width='14900' lineWidth='5' lineType='DASH' lineColor='#012345' fillColor='#123456' activeColor='#ABCDEF' memoType='USER_INSERT'/>" ++
        "</hh:memoProperties>";
    const input = try buildWithXml(a, start ++ "<hp:secPr memoShapeIDRef='32' textDirection='VERTICAL' textVerticalWidthHead='1'>" ++
        "<hp:visibility border='HIDE_FIRST' fill='SHOW_FIRST' showLineNumber='1'/>" ++
        "<hp:lineNumberShape restartType='2' countBy='5' distance='450' startNumber='7'/></hp:secPr><hp:t>세로</hp:t>" ++ stop, "", &.{}, .{ .refs = styles });
    const got = try round(a, input);
    try std.testing.expectEqualStrings("[]", got.losses);
    const header = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
    try expect(has(header, "<hh:memoProperties itemCnt=\"2\">"));
    try expect(has(header, "<hh:memoPr id=\"1\" width=\"15591\" lineWidth=\"3\" lineType=\"SOLID\""));
    try expect(has(header, "<hh:memoPr id=\"2\" width=\"14900\" lineWidth=\"5\" lineType=\"DASH\" lineColor=\"#012345\" fillColor=\"#123456\" activeColor=\"#ABCDEF\" memoType=\"USER_INSERT\""));
    try expect(has(got.section, "memoShapeIDRef=\"2\" textVerticalWidthHead=\"1\""));
    try expect(has(got.section, "textDirection=\"VERTICAL\""));
    try expect(has(got.section, "border=\"HIDE_FIRST\" fill=\"SHOW_FIRST\""));
    try expect(has(got.section, "showLineNumber=\"1\""));
    try expect(has(got.section, "restartType=\"2\" countBy=\"5\" distance=\"450\" startNumber=\"7\""));
    for ([_]S{ "USER_DELETE", "USER_UPDATE", "UNKNOWN" }, 0..) |kind, index| {
        const refs = try std.mem.replaceOwned(u8, a, styles, "USER_INSERT", kind);
        const variant = try round(a, try buildWithXml(a, start ++ "<hp:secPr memoShapeIDRef='32'/><hp:t>본문</hp:t>" ++ stop, "", &.{}, .{ .refs = refs }));
        const xml = try variant.output.decode(variant.output.find("Contents/header.xml").?, 32768);
        if (index < 2) {
            try std.testing.expectEqualStrings("[]", variant.losses);
            try expect(has(xml, kind) and has(variant.section, "memoShapeIDRef=\"2\""));
        } else try expect(has(variant.losses, "formatting") and !has(xml, kind));
    }
    const invalid = try round(a, try buildWithXml(a, start ++ "<hp:secPr memoShapeIDRef='404'/><hp:t>본문</hp:t>" ++ stop, "", &.{}, .{ .refs = styles }));
    try expect(has(invalid.losses, "formatting") and has(invalid.section, "memoShapeIDRef=\"0\""));
}

test "reverse HWPX preserves the exact header-only boilerplate and refuses undeclared script members" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const header = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n"));
    const manifest = "<opf:item id=\"headersc\" href=\"Scripts/headerScripts.js\" media-type=\"application/x-javascript ;charset=utf-16\"/>";
    const files = [_]store.Source{
        .{ .name = "Scripts/headerScripts.js", .bytes = header },
        .{ .name = "Scripts/sourceScripts.js", .bytes = "unexpected" },
    };
    const body = start ++ "<hp:t>본문</hp:t>" ++ stop;
    const got = try round(a, try build(a, body, manifest, files[0..1]));
    try std.testing.expectEqualStrings("[]", got.losses);
    try expect(eq(header, try got.output.decode(got.output.find("Scripts/headerScripts.js").?, 512)));
    try expect(got.output.find("Scripts/sourceScripts.js") == null);
    const hpf = try got.output.decode(got.output.find("Contents/content.hpf").?, 1 << 20);
    try expect(has(hpf, "idref=\"headersc\"") and !has(hpf, "sourcesc"));
    const hidden = try round(a, try build(a, body, manifest, &files));
    try expect(has(hidden.losses, "script") and hidden.output.find("Scripts/headerScripts.js") == null);
    const modified = try round(a, try build(a, body, manifest, &.{.{ .name = "Scripts/headerScripts.js", .bytes = header[0 .. header.len - 2] }}));
    try expect(has(modified.losses, "script") and modified.output.find("Scripts/headerScripts.js") == null);
}

test "reverse HWPX round trips only the exact empty script pair" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const header = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n"));
    const source = "function OnDocument_New()\r\n{\r\n\t//todo : \r\n}\r\n";
    const manifest = "<opf:item id=\"headersc\" href=\"Scripts/headerScripts.js\" media-type=\"application/x-javascript ;charset=utf-16\"/>" ++
        "<opf:item id=\"sourcesc\" href=\"Scripts/sourceScripts.js\" media-type=\"application/x-javascript ;charset=utf-16\"/>";
    inline for (.{ source, source ++ "\r\n", source ++ "x", "function OnDocument_New()\r\n{\r\n\t//todo X \r\n}\r\n" }, 0..) |raw, i| {
        const body = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(raw));
        const input = try build(a, start ++ "<hp:t>본문</hp:t>" ++ stop, manifest, &.{
            .{ .name = "Scripts/headerScripts.js", .bytes = header },
            .{ .name = "Scripts/sourceScripts.js", .bytes = body },
        });
        const got = try round(a, input);
        if (i < 2) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try expect(eq(header, try got.output.decode(got.output.find("Scripts/headerScripts.js").?, 512)));
            try expect(eq(body, try got.output.decode(got.output.find("Scripts/sourceScripts.js").?, 512)));
        } else {
            try expect(has(got.losses, "script") and got.output.find("Scripts/headerScripts.js") == null and got.output.find("Scripts/sourceScripts.js") == null);
        }
    }
}

test "reverse HWPX retains only bound form list initializers with literal rows" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const declaration = "var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n" ++
        "var PushButton = Document.XHwpFormPushButtons.ItemFromName(\"PushButton\");\r\n" ++
        "var CheckBox = Document.XHwpFormCheckButtons.ItemFromName(\"CheckBox\");\r\n" ++
        "var ComboBox = Document.XHwpFormComboBoxs.ItemFromName(\"ComboBox\");\r\n" ++
        "var RadioButton = Document.XHwpFormRadioButtons.ItemFromName(\"RadioButton\");\r\n" ++
        "var Edit = Document.XHwpFormEdits.ItemFromName(\"Edit\");\r\n";
    const controls = "<hp:btn name='PushButton'>" ++ size ++ "</hp:btn><hp:checkBtn name='CheckBox' value='UNCHECKED'>" ++ size ++
        "</hp:checkBtn><hp:radioBtn name='RadioButton' value='UNCHECKED'>" ++ size ++ "</hp:radioBtn><hp:edit name='Edit'>" ++ size ++ "</hp:edit>";
    const combo = "<hp:comboBox name='ComboBox'>" ++ size ++ "</hp:comboBox>";
    const manifest = "<opf:item id='head' href='Scripts/headerScripts' media-type='application/x-javascript ;charset=utf-16'/>" ++
        "<opf:item id='source' href='Scripts/sourceScripts' media-type='application/x-javascript ;charset=utf-16'/>";
    const stub = "()\r\n{\r\n\t//todo : \r\n}\r\n";
    const list = "function OnDocument_New" ++ stub ++ "{\r\nComboBox.Enabled = 1;\r\nComboBox.ResetContent();\r\nComboBox.Text = \"선택\";\r\n";
    const rows = "ComboBox.InsertString(\"첫 값\",0);\r\nComboBox.InsertString(\"B\",1);\r\n}\r\n";
    const valid = list ++ rows ++ "function OnComboBox_Change" ++ stub;
    for ([_]S{ valid, "function OnDocument_Open" ++ stub ++ valid, valid, valid, valid, valid ++ "x", valid ++ "\x00", list ++ "ComboBox.InsertString(\"A\",1);\r\n}\r\n", list ++ "ComboBox.InsertString(\"A\"+x+\"\",0);\r\n}\r\n", list ++ "ComboBox.InsertString(\"a\u{2028}b\",0);\r\n}\r\n", valid ++ "function OnComboBox_Change" ++ stub, list ++ "}\r\n", valid ++ valid, list ++ "ComboBox.InsertString(\"a\\nb\",0);\r\n}\r\n" }, 0..) |s, i| {
        const doc = switch (i) {
            2 => controls,
            3 => controls ++ combo ++ combo,
            4 => controls ++ "<hp:btn name='ComboBox'>" ++ size ++ "</hp:btn>",
            else => controls ++ combo,
        };
        const raw = std.mem.sliceAsBytes(try std.unicode.utf8ToUtf16LeAlloc(a, s));
        const h = std.mem.sliceAsBytes(try std.unicode.utf8ToUtf16LeAlloc(a, declaration));
        const got = try round(a, try build(a, try std.mem.concat(a, u8, &.{ start, doc, stop }), manifest, &.{
            .{ .name = "Scripts/headerScripts", .bytes = h }, .{ .name = "Scripts/sourceScripts", .bytes = raw },
        }));
        if (i < 2) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try std.testing.expectEqualSlices(u8, raw, try got.output.decode(got.output.find("Scripts/sourceScripts.js").?, 4096));
            try std.testing.expectEqualSlices(u8, h, try got.output.decode(got.output.find("Scripts/headerScripts.js").?, 4096));
        } else try expect(has(got.losses, "script") and got.output.find("Scripts/headerScripts.js") == null);
    }
}

test "reverse HWPX preserves empty form events but rejects extra instructions, punctuation and mixed paths" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const header = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n"));
    const tail = "()\r\n{\r\n\t//todo : \r\n}\r\n";
    const first = "function OnDocument_New" ++ tail;
    const valid = first ++ "function OnBox1_Click" ++ tail ++ "\r\nfunction OnText2_DblClick" ++ tail ++ "\r\n";
    const manifest = "<opf:item id='headersc' href='Scripts/headerScripts' media-type='application/x-javascript ;charset=utf-16'/>" ++
        "<opf:item id='sourcesc' href='Scripts/sourceScripts' media-type='application/x-javascript ;charset=utf-16'/>";
    for ([_]S{ valid, valid ++ " ", first ++ "function OnX_Click(){}" ++ tail, first ++ "function OnX_Click()\r\n{\r\n\tRun()\r\n}\r\n", first ++ "function OnX_Open" ++ tail, first ++ "function OnX\u{2028}Y_Click" ++ tail, valid, valid }, 0..) |text, i| {
        const bytes = std.mem.sliceAsBytes(try std.unicode.utf8ToUtf16LeAlloc(a, text));
        const names = if (i == 7) try std.mem.replaceOwned(u8, a, manifest, "sourceScripts'", "sourceScripts.js'") else manifest;
        const input = try build(a, start ++ "<hp:t>form</hp:t>" ++ stop, names, &.{
            .{ .name = "Scripts/headerScripts", .bytes = header },
            .{ .name = if (i == 7) "Scripts/sourceScripts.js" else "Scripts/sourceScripts", .bytes = bytes[0 .. bytes.len - @as(usize, @intFromBool(i == 6))] },
        });
        const back = try round(a, input);
        if (i == 0) {
            try std.testing.expectEqualStrings("[]", back.losses);
            try std.testing.expectEqualSlices(u8, bytes, try back.output.decode(back.output.find("Scripts/sourceScripts.js").?, 4096));
        } else try expect(has(back.losses, "script") and back.output.find("Scripts/sourceScripts.js") == null);
    }
}

test "reverse HWPX preserves highlights on an empty paragraph and around an inline object" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const pen = "<hp:markpenBegin color='#347856'/>";
    const close = "<hp:markpenEnd/>";
    const before = start ++ "<hp:t>head</hp:t>" ++ stop;
    const empty = start ++ "<hp:t>" ++ pen ++ close ++ "</hp:t>" ++ stop;
    const box = start ++ pen ++ "<hp:rect id='5'>" ++ size ++ "</hp:rect><hp:t>" ++ close ++ "</hp:t>" ++ stop;
    const back = try round(a, try build(a, before ++ empty ++ box, "", &.{}));
    try std.testing.expectEqualStrings("[]", back.losses);
    try expect(has(back.section, "<hp:t><hp:markpenBegin color=\"#347856\"/><hp:markpenEnd/></hp:t>"));
    try expect(has(back.section, "<hp:markpenBegin color=\"#347856\"/><hp:rect "));
    try std.testing.expectEqual(@as(usize, 2), std.mem.count(u8, back.section, "<hp:markpenEnd/>"));
    const mixed = start ++ "<hp:t>" ++ pen ++ close ++ "A" ++ pen ++ "B" ++ close ++ "</hp:t>" ++ stop;
    const bad = try round(a, try build(a, before ++ mixed, "", &.{}));
    try expect(has(bad.losses, "formatting") and has(bad.section, "A<hp:markpenBegin") and has(bad.section, "B<hp:markpenEnd"));
}

test "reverse HWPX uses the source color profile in both directions" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const prefix = "<v:HCFVersion xmlns:v='http://www.hancom.co.kr/hwpml/2011/version' major='5' minor='1' micro='0' buildNumber='1' os='1' xmlVersion='1.2' tagetApplication='WORDPROCESSOR' application='Hancom Office Hangul' appVersion='";
    for ([_]S{ prefix ++ "10, 0, 0, 5060 WIN32LEWindows_8'/>", prefix ++ "12, 0, 0, 4426 WIN32LEWindows_10'/>" }, 0..) |version, index| {
        const input = try buildWithColors(a, start ++ "<hp:t>색</hp:t>" ++ stop, "", &.{}, version);
        const saved = try a.dupe(u8, input);
        const xml = try @import("hwp5.zig").convertWithXmlColors(a, input);
        try expect(eq(saved, input) and eq(xml.losses, "[]"));
        const back = try @import("root.zig").hwpx(a, xml.bytes);
        const literal = try zip.open(a, back.bytes, .{});
        const actual = try literal.decode(literal.find("Contents/header.xml").?, 1 << 20);
        try expect(has(actual, "faceColor=\"#A5E7E7\"") and has(actual, "textColor=\"#0000FF\"") and has(actual, "<hc:color value=\"#A5E7E7\""));
        const normal = try @import("hwp5.zig").convert(a, input);
        try expect(eq(xml.bytes, normal.bytes) == (index != 0));
        const got = try round(a, input);
        const header = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
        try expect(has(header, if (index == 0) "faceColor=\"#E7E7A5\"" else "faceColor=\"#A5E7E7\""));
        try expect(has(header, if (index == 0) "textColor=\"#FF0000\"" else "textColor=\"#0000FF\""));
        try expect(has(header, "hatchColor=\"none\""));
        try expect(has(header, "face=\"Example\" type=\"HFT\"") and has(header, "face=\"Alternate\" type=\"TTF\""));
        try expect(has(header, "familyType=\"FCAT_GOTHIC\" weight=\"6\"") and has(header, "xHeight=\"2\""));
        try expect(has(header, "<hh:trackchageConfig flags=\"0\"/>"));
        try expect(has(header, "type=\"RADIAL\" angle=\"45\" centerX=\"34\" centerY=\"59\" step=\"42\" colorNum=\"2\" stepCenter=\"53\" alpha=\"11\""));
        try expect(has(header, if (index == 0) "<hc:color value=\"#E7E7A5\"" else "<hc:color value=\"#A5E7E7\""));
    }
}

test "reverse HWPX reads the native connector ID only with matching flat bounds and arrows" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:unknownObj nativectrlid='610496364' id='12' href=''><hp:orgSz width='100' height='100'/><hp:curSz width='200' height='0'/>" ++
        "<hp:renderingInfo><hc:transMatrix/><hc:scaMatrix e1='2' e2='0' e3='0' e4='0' e5='0' e6='0'/><hc:rotMatrix/></hp:renderingInfo>" ++
        "<hp:lineShape headStyle='NORMAL' tailStyle='ARROW' width='33' style='SOLID'/>" ++
        "<hc:pt0 x='0' y='0'/><hc:pt1 x='400' y='0'/><hc:pt2 x='400' y='0'/><hc:pt3 x='0' y='0'/>" ++
        "<hp:sz width='200' height='0'/><hp:pos/></hp:unknownObj>" ++ stop;
    const got = try round(a, try build(a, body, "", &.{}));
    try std.testing.expectEqualStrings("[]", got.losses);
    try expect(has(got.section, "<hp:connectLine") and has(got.section, "STRAIGHT_ONEWAY") and has(got.section, "tailStyle=\"ARROW\""));
    try expect(has(got.section, "x=\"100\" y=\"100\""));
    for ([_]S{ "610496364", "x='400'", "e1='2'", "tailStyle='ARROW'" }) |token| {
        const bad = try std.mem.replaceOwned(u8, a, body, token, if (token[0] == '6') "610496365" else "");
        const rejected = try round(a, try build(a, bad, "", &.{}));
        try expect(has(rejected.losses, "unknown_object") and !has(rejected.section, "<hp:connectLine"));
    }
}

test "reverse HWPX keeps active style references and normalizes dangling paragraph options only on CHAR" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const refs = "<hh:styles itemCnt='1'><hh:style id='0' name='emphasis' type='CHAR' paraPrIDRef='9999999' charPrIDRef='0' nextStyleIDRef='0'/></hh:styles>";
    const got = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = refs }));
    try std.testing.expectEqualStrings("[]", got.losses);
    const header = try got.output.decode(got.output.find("Contents/header.xml").?, 32768);
    try expect(has(header, "name=\"emphasis\"") and has(header, "type=\"CHAR\"") and has(header, "paraPrIDRef=\"0\""));
    const dangling = try std.mem.replaceOwned(u8, a, refs, "nextStyleIDRef='0'", "nextStyleIDRef='117'");
    const optional = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = dangling }));
    try std.testing.expectEqualStrings("[]", optional.losses);
    const styles = try optional.output.decode(optional.output.find("Contents/header.xml").?, 32768);
    try expect(has(styles, "charPrIDRef=\"0\" nextStyleIDRef=\"0\""));
    const pair = "<hh:styles itemCnt='2'><hh:style id='0' type='CHAR' nextStyleIDRef='117'/><hh:style id='117' type='PARA'/></hh:styles>";
    const valid = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = pair }));
    const preserved = try valid.output.decode(valid.output.find("Contents/header.xml").?, 32768);
    try expect(has(preserved, "nextStyleIDRef=\"1\"") and eq(valid.losses, "[]"));
    const broken = try std.mem.replaceOwned(u8, a, refs, "charPrIDRef='0'", "charPrIDRef='7'");
    const missing_char = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = broken }));
    try expect(has(missing_char.losses, "formatting"));
    const invalid = try std.mem.replaceOwned(u8, a, refs, "CHAR", "PARA");
    const unresolved = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = invalid }));
    try expect(has(unresolved.losses, "formatting"));
}

test "reverse HWPX paged section definitions own distinct HWP streams and retain original warning positions" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const first = start ++ "<hp:secPr><hp:pagePr width='50000' height='76000'/></hp:secPr><hp:ctrl><hp:colPr/></hp:ctrl><hp:t>첫째</hp:t>" ++ stop;
    const next = "<hp:p pageBreak='1'><hp:run><hp:secPr><hp:pagePr width='67000' height='82000'/></hp:secPr><hp:ctrl><hp:colPr/></hp:ctrl><hp:t>둘째</hp:t>" ++ stop;
    const input = try build(a, first ++ next, "", &.{});
    const got = try round(a, input);
    try std.testing.expectEqualStrings("[]", got.losses);
    try expect(has(got.section, "첫째") and !has(got.section, "둘째") and has(got.section, "width=\"50000\""));
    const s1 = try got.output.decode(got.output.find("Contents/section1.xml").?, 32768);
    try expect(has(s1, "둘째") and !has(s1, "첫째") and has(s1, "width=\"67000\""));
    try expect(has(s1, "pageBreak=\"1\""));
    const hwp = try @import("hwp5.zig").convert(a, input);
    var file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
    var meta = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/DocInfo"), .{});
    try expect(std.mem.readInt(u16, (try meta.next()).?.payload[0..2], .little) == 2);
    for ([_]S{ "/BodyText/Section0", "/BodyText/Section1" }, [_]u8{ 3, 7 }) |path, flags| {
        var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, path), .{});
        const head = (try it.next()).?;
        try expect(head.tag == 66 and head.payload[11] == flags and head.payload[3] & 128 != 0);
    }
    const unknown = try round(a, try build(a, first ++ next ++ start ++ "<hp:unknownObj/>" ++ stop, "", &.{}));
    try expect(has(unknown.losses, "\"paragraph\":2") and has(unknown.losses, "\"section\":0"));
    const spanning = try round(a, try build(a, start ++ begin ++ stop ++ next ++ start ++ end ++ stop, "", &.{}));
    try expect(spanning.output.find("Contents/section1.xml") == null and has(spanning.losses, "unknown_object"));
    try expect(has(spanning.section, "fieldBegin") and has(spanning.section, "fieldEnd"));
}

test "reverse HWPX an empty paragraph keeps its run and implicit break without CR-only PARA_TEXT" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const input = try build(a, start ++ "<hp:t>앞</hp:t>" ++ stop ++ start ++ "<hp:t/>" ++ stop ++ start ++ "<hp:t>뒤</hp:t>" ++ stop, "", &.{});
    const hwp = try @import("hwp5.zig").convert(a, input);
    var file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
    var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/BodyText/Section0"), .{});
    var count: usize = 0;
    while (try it.next()) |r| {
        if (r.tag != 66) continue;
        const units = std.mem.readInt(u32, r.payload[0..4], .little) & 0x7fffffff;
        const mask = std.mem.readInt(u32, r.payload[4..8], .little);
        try expect(mask & (1 << 13) == 0);
        const next = (try it.next()).?;
        if (count == 1) {
            try expect(units == 1 and next.tag == 68 and next.level == 1 and next.payload.len == 8);
        } else {
            try expect(units > 1 and next.tag == 67 and next.payload.len == units * 2 and std.mem.endsWith(u8, next.payload, "\r\x00"));
        }
        count += 1;
    }
    try std.testing.expectEqual(@as(usize, 3), count);
}

test "reverse HWPX declares a caption and drawing text only on their owner" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const list = "<hp:subList>" ++ start ++ "<hp:t>내용</hp:t>" ++ stop ++ "</hp:subList>";
    const input = try build(a, start ++ "<hp:rect id='2'>" ++ size ++ "<hp:caption side='TOP'>" ++ list ++ "</hp:caption></hp:rect>" ++
        "<hp:rect id='3'>" ++ size ++ "<hp:drawText>" ++ list ++ "</hp:drawText></hp:rect>" ++ stop, "", &.{});
    const hwp = try @import("hwp5.zig").convert(a, input);
    var file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
    var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/BodyText/Section0"), .{});
    var captions: usize = 0;
    var components: usize = 0;
    var lists: usize = 0;
    while (try it.next()) |r| {
        if (r.tag == 71 and std.mem.startsWith(u8, r.payload, " osg")) {
            const flags = std.mem.readInt(u32, r.payload[4..8], .little);
            try expect((flags & (1 << 29) != 0) == (captions == 0));
            captions += 1;
        }
        if (r.tag == 76) {
            const flags = std.mem.readInt(u32, r.payload[36..40], .little);
            try expect((flags & (1 << 24) != 0) == (components == 1));
            components += 1;
        }
        if (r.tag == 72) {
            try expect(r.level == lists + 2);
            lists += 1;
        }
    }
    try expect(captions == 2 and components == 2 and lists == 2);
}

test "reverse HWPX retains combined gradient and image fill on a shape" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:rect id='9'>" ++ size ++ "<hc:fillBrush>" ++
        "<hc:gradation type='LINEAR' angle='90' colorNum='2' stepCenter='46' alpha='8'><hc:color value='#112233'/><hc:color value='#336699'/></hc:gradation>" ++
        "<hc:imgBrush mode='CENTER'><hc:img binaryItemIDRef='photo' bright='-8' contrast='17' effect='GRAY_SCALE' alpha='19'/></hc:imgBrush>" ++
        "</hc:fillBrush></hp:rect>" ++ stop;
    const input = try build(a, body, "<opf:item id='photo' href='BinData/a.png' media-type='image/png' isEmbeded='1'/>", &.{.{ .name = "BinData/a.png", .bytes = "\x89PNG\r\n\x1a\n" }});
    const got = try round(a, input);
    try expect(has(got.section, "type=\"LINEAR\" angle=\"90\""));
    try expect(has(got.section, "stepCenter=\"46\" alpha=\"8\"><hc:color value=\"#112233\"/><hc:color value=\"#336699\"/>"));
    try expect(has(got.section, "mode=\"CENTER\"><hc:img binaryItemIDRef=\"image1\" bright=\"-8\" contrast=\"17\" effect=\"GRAY_SCALE\" alpha=\"19\""));
    const bad = try std.mem.replaceOwned(u8, a, body, "colorNum='2'", "colorNum='9999999'");
    const rejected = try round(a, try build(a, bad, "", &.{}));
    try expect(has(rejected.losses, "formatting") and has(rejected.losses, "missing_binary"));
    try expect(!has(rejected.section, "imgBrush") and !has(rejected.section, "gradation"));
}

test "reverse HWPX reads all observed and standard tracking flags, and rejects ambiguous history" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const flags = "<hh:trackChangeConfig flags='60'/>";
    const cases = [_]struct { xml: S, saved: ?S = null }{
        .{ .xml = flags, .saved = "60" },
        .{ .xml = "<opt:trackChangeConfig xmlns:opt='http://www.hancom.co.kr/hwpml/2011/head' flags='60'/>", .saved = "60" },
        .{ .xml = "<hh:trackChangeConfig flags='0' extra='1'/>" },
        .{ .xml = "<hh:trackchangeConfig flags='0'/>", .saved = "0" },
        .{ .xml = "<hh:trackchageConfig flags='56'/>", .saved = "56" },
        .{ .xml = "<hh:trackChangeConfig flags='6_0'/>" },
        .{ .xml = "<hh:trackChangeConfig flags='4294967296'/>" },
        .{ .xml = "<hh:trackChangeConfig/>" },
        .{ .xml = "<hc:trackChangeConfig flags='56'/>" },
        .{ .xml = flags ++ "<hh:trackchageConfig flags='60'/>" },
        .{ .xml = flags ++ "<hh:trackchangeConfig flags='0'/>" },
    };
    for (cases) |c| {
        const got = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .after_refs = c.xml }));
        try expect(has(got.losses, "tracked_change") == (c.saved == null));
        const h = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
        if (c.saved) |saved| {
            const literal = try std.fmt.allocPrint(a, "<hh:trackchageConfig flags=\"{s}\"/>", .{saved});
            try expect(has(h, literal));
        } else try expect(!has(h, "trackchageConfig"));
    }
    for ([_]S{
        "<hh:trackChanges itemCnt='0'/>",
        "<hh:trackChanges itemCnt='1'/>",
        "<hh:trackChangeAuthors itemCnt='1'><hh:trackChangeAuthor name='Reviewer' mark='1' id='1'/></hh:trackChangeAuthors>",
        "<hh:trackChanges itemCnt='0'><hh:trackChange id='1'/></hh:trackChanges>",
    }, 0..) |refs, k| {
        const got = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = refs, .after_refs = flags }));
        try expect(has(got.losses, "tracked_change") == (k != 0));
    }
}

test {
    _ = @import("tracking_roundtrip_test.zig");
}

test "reverse HWPX keeps absent change options distinct from zero and reports unsupported content" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const input = try buildWithColors(a, start ++ stop, "", &.{}, "<v:HCFVersion xmlns:v='http://www.hancom.co.kr/hwpml/2011/version'/>");
    const source = try zip.open(a, input, .{});
    for ([_]S{ "", "<hh:trackchageConfig flags='56'/>", "<hh:trackchageConfig flags='bad'/>", "<hh:trackchageConfig flags='56'><hh:unknown/></hh:trackchageConfig>" }, 0..) |config, j| {
        var parts: std.ArrayList(store.Source) = .empty;
        for (source.entries) |part| {
            var data: S = try source.decode(part, 1 << 20);
            if (eq(part.name, "Contents/header.xml")) data = try std.mem.replaceOwned(u8, a, data, "<hh:trackchageConfig flags='0'/>", config);
            try parts.append(a, .{ .name = part.name, .bytes = data });
        }
        const got = try round(a, try store.write(a, parts.items, .{}));
        const header = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
        try expect(has(header, "trackchageConfig") == (j == 1));
        if (j == 1) try expect(has(header, "flags=\"56\""));
        try expect(has(got.losses, "tracked_change") == (j >= 2));
    }
}

test "reverse HWPX keeps layout flags alongside a descriptor alone and reports incomplete tracking data" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = "<hh:trackchageConfig xmlns:config='urn:oasis:names:tc:opendocument:xmlns:config:1.0' flags='56'><config:config-item-set name='TrackChangePasswordInfo'><config:config-item name='algorithm-name' type='string'>SHA1</config:config-item>";
    const tail = "</config:config-item-set></hh:trackchageConfig>";
    for ([_]S{ head ++ tail, head ++ "<config:config-item name='other' type='string'>extra</config:config-item>" ++ tail }, 0..) |xml, i| {
        const got = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .after_refs = xml }));
        try expect(has(got.losses, "tracked_change"));
        const h = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
        try expect(has(h, "trackchageConfig flags=\"56\"") == (i == 0));
        try expect(has(h, "<config:config-item-set name=\"TrackChangePasswordInfo\"><config:config-item name=\"algorithm-name\" type=\"string\">SHA1</config:config-item></config:config-item-set>") == (i == 0));
    }
}

test "reverse HWPX reconstructs hyperlink options, rejects contradictory links and retains text" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = start ++ "<hp:ctrl><hp:fieldBegin id='5' type='HYPERLINK' dirty='1'><hp:parameters><hp:integerParam name='Prop'>0</hp:integerParam><hp:stringParam name='Command'>";
    const tail = "</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>visible</hp:t><hp:ctrl><hp:fieldEnd beginIDRef='5'/></hp:ctrl>" ++ stop;
    const address = "https\\://example.org/\\#one;1;0;0;</hp:stringParam><hp:stringParam name='Path'>";
    const good = try round(a, try build(a, head ++ address ++ "https://example.org/#one" ++ tail, "", &.{}));
    try expect(eq(good.losses, "[]") and has(good.section, "type=\"HYPERLINK\"") and has(good.section, "https://example.org/#one</hp:stringParam>"));
    for ([_]S{ head ++ address ++ "https://other.org/" ++ tail, head ++ "javascript\\:\\;;1;0;0;" ++ tail }) |body| {
        const bad = try round(a, try build(a, body, "", &.{}));
        try expect(has(bad.losses, "unknown_field") and has(bad.section, "visible") and !has(bad.section, "fieldBegin"));
        try expect(has(bad.losses, "\"blockedLinkCount\":1") == has(body, "javascript"));
        try expect(!has(bad.section, "javascript"));
    }
}
test "reverse HWPX nests paired fields, counts normalized line breaks and retains formula caches" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const inner = "<hp:ctrl><hp:fieldBegin id='11' type='FORMULA'><hp:parameters><hp:integerParam name='Prop'>8</hp:integerParam><hp:stringParam name='Command'>=SUM(B?:E?)??%g,;;67.5</hp:stringParam><hp:stringParam name='LastResult'>67.5</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>67.5</hp:t>";
    const close = "<hp:ctrl><hp:fieldEnd beginIDRef='11'/></hp:ctrl>";
    const ok = try round(a, try build(a, start ++ begin ++ inner ++ close ++ end ++ stop, "", &.{}));
    try expect(eq(ok.losses, "[]") and has(ok.section, "type=\"FORMULA\"") and has(ok.section, "name=\"LastResult\">67.5") and has(ok.section, "type=\"CLICK_HERE\""));
    const bad = try round(a, try build(a, start ++ begin ++ inner ++ end ++ close ++ stop, "", &.{}));
    try expect(has(bad.losses, "unknown_field") and !has(bad.section, "fieldBegin"));
    const help = "<hp:ctrl><hp:fieldBegin id='7' type='CLICK_HERE'><hp:parameters><hp:stringParam name='Command'>Clickhere:set:20:HelpState:wstring:4:A\r\nB  </hp:stringParam><hp:stringParam name='HelpState'>A\r\nB</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>";
    const multiline = try round(a, try build(a, start ++ help ++ "<hp:t>entry</hp:t>" ++ end ++ stop, "", &.{}));
    try expect(eq(multiline.losses, "[]") and has(multiline.section, "name=\"HelpState\""));
}
// Page and cell border ID 0 becomes a reference to an explicit empty
// border. Compare the paragraph, ranges and every field record directly.
fn clickParagraphs(a: A, wire: S) !S {
    const file = try @import("../cfb/reader.zig").File.open(a, wire, .{ .strict = true });
    const bytes = try file.readStream(a, "/BodyText/Section0");
    var it = @import("../hwp5/record.zig").Iterator.init(bytes, .{});
    var copy = @import("hwp5_source.zig").Buffer{ .a = a };
    while (try it.next()) |r| switch (r.tag) {
        66...71, 87 => try copy.record(r.tag, r.level, r.payload),
        else => {},
    };
    try expect(copy.bytes().len != 0);
    return copy.bytes();
}

test "reverse HWPX preserves explicit CRLF in click commands through repeated conversions" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = start ++ "<hp:ctrl><hp:fieldBegin id='7' type='CLICK_HERE'><hp:parameters><hp:stringParam name='Command'>Clickhere:set:20:HelpState:wstring:4:A";
    const mid = "B  </hp:stringParam><hp:stringParam name='HelpState'>A";
    const tail = "B</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>entry</hp:t>" ++ end ++ stop;
    for ([_]S{ "\r\n", "&#13;&#10;", "&#xD;&#xA;" }) |eol| {
        const input = try build(a, try std.mem.concat(a, u8, &.{ head, eol, mid, eol, tail }), "", &.{});
        const first = try @import("hwp5.zig").convert(a, input);
        try expect(eq(first.losses, "[]"));
        const xml = try @import("root.zig").hwpx(a, first.bytes);
        const next = try @import("hwp5.zig").convert(a, xml.bytes);
        try expect(eq(next.losses, "[]"));
        try expect(eq(try clickParagraphs(a, first.bytes), try clickParagraphs(a, next.bytes)));
    }
    for ([_]S{ "&#13;", "&#10;&#13;", "&#13;&#10;x" }) |bad| {
        const result = try round(a, try build(a, try std.mem.concat(a, u8, &.{ head, "&#13;&#10;", mid, bad, tail }), "", &.{}));
        try expect(has(result.losses, "unknown_field") and has(result.section, "entry") and !has(result.section, "fieldBegin"));
    }
}

test "reverse HWPX rejects only the field when the declared length splits a surrogate pair" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = start ++ "<hp:ctrl><hp:fieldBegin id='7' type='CLICK_HERE'><hp:parameters><hp:stringParam name='Command'>Clickhere:set:20:HelpState:wstring:";
    const text = ":😺  </hp:stringParam>";
    const param = "<hp:stringParam name='HelpState'>😺</hp:stringParam>";
    const tail = "</hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>entry</hp:t>" ++ end ++ stop;
    const ok = try round(a, try build(a, head ++ "2" ++ text ++ param ++ tail, "", &.{}));
    try expect(eq(ok.losses, "[]") and has(ok.section, "😺"));
    for ([_]S{ head ++ "1" ++ text ++ param ++ tail, head ++ "1" ++ text ++ tail }) |body| {
        const bad = try round(a, try build(a, body, "", &.{}));
        try expect(has(bad.losses, "unknown_field") and has(bad.section, "entry") and !has(bad.section, "fieldBegin"));
    }
}
test "reverse HWPX encodes named anchors, index, ruby, composition and UTF-16 highlight ranges" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:bookmark name='mark'/><hp:ctrl><hp:indexmark><hp:firstKey>first</hp:firstKey><hp:secondKey>second</hp:secondKey></hp:indexmark></hp:ctrl>" ++
        "<hp:compose circleType='CHAR' charSz='-4' composeType='SPREAD' charPrCnt='2' composeText='AB'><hp:charPr prIDRef='0'/><hp:charPr prIDRef='4294967295'/></hp:compose>" ++
        "<hp:dutmal posType='BOTTOM' align='CENTER'><hp:mainText>above</hp:mainText><hp:subText>below</hp:subText></hp:dutmal>" ++
        "<hp:t>X<hp:markpenBegin color='#123456'/>A😀B<hp:markpenEnd/>Y</hp:t>" ++ stop;
    const got = try round(a, try build(a, body, "", &.{}));
    try std.testing.expectEqualStrings("[]", got.losses);
    for ([_]S{ "bookmark name=\"mark\"", "<hp:secondKey>second", "charSz=\"-4\"", "prIDRef=\"4294967295\"", "<hp:subText>below", "<hp:markpenBegin color=\"#123456\"/>A😀B<hp:markpenEnd/>" }) |token| try expect(has(got.section, token));
    const bad = try round(a, try build(a, start ++ "<hp:t><hp:markpenEnd/>Y</hp:t><hp:compose charPrCnt='9'/>" ++ stop, "", &.{}));
    try expect(has(bad.losses, "formatting") and has(bad.losses, "unknown_control"));
}
test "reverse HWPX emits passive form values and a connector including its subject and route" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const button = "<hp:checkBtn name='choice' value='CHECKED' caption='A 😀 B' foreColor='#123456'><hp:formCharPr charPrIDRef='0'/>" ++ size ++ "</hp:checkBtn>";
    const line = "<hp:connectLine id='42' type='STROKE_ONEWAY'><hp:startPt x='4' y='0' subjectIDRef='8' subjectIdx='2'/><hp:endPt x='9' y='10'/><hp:controlPoints><hp:point x='7' y='5' type='1'/></hp:controlPoints>" ++ size ++ "</hp:connectLine>";
    const got = try round(a, try build(a, start ++ button ++ line ++ stop, "", &.{}));
    try std.testing.expectEqualStrings("[]", got.losses);
    for ([_]S{ "caption=\"A 😀 B\"", "value=\"CHECKED\"", "foreColor=\"#123456\"", "STROKE_ONEWAY", "subjectIDRef=\"8\"", "x=\"7\" y=\"5\" type=\"1\"" }) |token| try expect(has(got.section, token));
    const action = try round(a, try build(a, start ++ "<hp:btn name='action' command='doIt()'>" ++ size ++ "</hp:btn>" ++ stop, "", &.{}));
    try expect(has(action.losses, "unknown_form") and !has(action.section, "doIt"));
}
test "reverse HWPX retains picture hairlines alpha and RGB shadow and rejects unknown effects" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = start ++ "<hp:pic id='1'>" ++ size ++ "<hp:lineShape color='#CCCCCC' style='SOLID' width='0'/><hp:imgDim dimwidth='7300' dimheight='4350'/><hc:img binaryItemIDRef='' alpha='201'/><hp:effects>";
    const tail = "</hp:effects></hp:pic>" ++ stop;
    const shadow = "<hp:shadow style='OUTSIDE' alpha='0.8' radius='400' direction='45' distance='1000' alignStyle='TOP_LEFT' rotationStyle='0'><hp:skew x='0' y='0'/><hp:scale x='1' y='1'/><hp:effectsColor type='RGB'><hp:rgb r='1' g='2' b='3'/></hp:effectsColor></hp:shadow>";
    const got = try round(a, try build(a, head ++ shadow ++ tail, "", &.{}));
    try expect(has(got.losses, "missing_binary") and !has(got.losses, "picture_effect"));
    try expect(has(got.section, "<hp:lineShape color=\"#CCCCCC\" width=\"0\" style=\"SOLID\""));
    try expect(has(got.section, "dimwidth=\"7300\"") and has(got.section, "alpha=\"201\"") and has(got.section, "r=\"1\" g=\"2\" b=\"3\""));
    const bad = try round(a, try build(a, head ++ "<hp:softEdge radius='nan'/>" ++ tail, "", &.{}));
    try expect(has(bad.losses, "picture_effect") and has(bad.section, "alpha=\"201\""));
}
test "reverse HWPX preserves picture inversion independently of flips and grayscale" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const image = "<hc:img binaryItemIDRef='' effect='GRAY_SCALE'/></hp:pic>";
    const body = start ++ "<hp:pic id='1' reverse='1'>" ++ size ++ "<hp:flip horizontal='0' vertical='1'/><hp:rotationInfo angle='0' rotateimage='0'/>" ++ image ++
        "<hp:pic id='2' reverse='0'>" ++ size ++ "<hp:flip horizontal='1' vertical='0'/><hp:rotationInfo angle='0' rotateimage='1'/>" ++ image ++ stop;
    const got = try round(a, try build(a, body, "", &.{}));
    const split = std.mem.indexOf(u8, got.section, "</hp:pic>") orelse return error.MissingPicture;
    try expect(has(got.section[0..split], "reverse=\"1\"") and has(got.section[0..split], "horizontal=\"0\" vertical=\"1\""));
    try expect(has(got.section[split..], "reverse=\"0\"") and has(got.section[split..], "horizontal=\"1\" vertical=\"0\""));
    try expect(has(got.section[0..split], "rotateimage=\"0\"") and has(got.section[split..], "rotateimage=\"1\""));
    try expect(std.mem.count(u8, got.section, "effect=\"GRAY_SCALE\"") == 2);
}

test "reverse HWPX supplies a Latin fallback only for a Korean-only font list" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const korean = "<hh:fontface lang='HANGUL' fontCnt='1'><hh:font id='0' face='함초롬바탕' type='TTF'/></hh:fontface>";
    const latin = "<hh:fontface lang='LATIN' fontCnt='1'><hh:font id='0' face='Example' type='TTF'/></hh:fontface>";
    for ([_]bool{ false, true }) |declared| {
        const refs = if (declared) "<hh:fontfaces itemCnt='2'>" ++ korean ++ latin ++ "</hh:fontfaces>" else "<hh:fontfaces itemCnt='1'>" ++ korean ++ "</hh:fontfaces>";
        const result = try round(a, try buildWithXml(a, start ++ "<hp:t>한글 ABC</hp:t>" ++ stop, "", &.{}, .{ .refs = refs }));
        const xml = try result.output.decode(result.output.find("Contents/header.xml").?, 1 << 20);
        const pos = std.mem.indexOf(u8, xml, "lang=\"LATIN\"") orelse return error.NoLatin;
        const last = std.mem.indexOfPos(u8, xml, pos, "</hh:fontface>") orelse return error.NoLatin;
        try expect(has(xml[pos..last], if (declared) "face=\"Example\"" else "face=\"함초롬돋움\""));
        const source = try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = refs });
        const converted = try @import("hwp5.zig").convert(a, source);
        const file = try @import("../cfb/reader.zig").File.open(a, converted.bytes, .{ .strict = true });
        var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/DocInfo"), .{});
        var count: usize = 0;
        while (try it.next()) |r| if (r.tag == 19) {
            try expect(r.payload[0] & 3 == 1);
            count += 1;
        };
        try expect(count == 7);
        try expect(has(xml[0..pos], "face=\"함초롬바탕\""));
    }
}

test "reverse HWPX selects verified paragraph margin units by XML version" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const version = "<v:HCFVersion xmlns:v='http://www.hancom.co.kr/hwpml/2011/version' major='5' minor='1' micro='0' buildNumber='1' os='1' tagetApplication='WORDPROCESSOR' application='Hancom Office Hangul' appVersion='11, 0, 0, 3524 WIN32LEWindows_8' xmlVersion='";
    const common = "<hc:right value='0' unit='HWPUNIT'/><hc:prev value='0' unit='HWPUNIT'/><hc:next value='0' unit='HWPUNIT'/></hh:margin><hh:lineSpacing type='PERCENT' value='180' unit='HWPUNIT'/>";
    const prefix = "<hh:paraProperties xmlns:hp='http://www.hancom.co.kr/hwpml/2011/paragraph' itemCnt='1'><hh:paraPr id='0'><hp:switch><hp:case hp:required-namespace='";
    const uri = "http://www.hancom.co.kr/hwpml/2016/HwpUnitChar";
    const suffix = "'><hh:margin><hc:intent value='-1400' unit='HWPUNIT'/><hc:left value='100' unit='HWPUNIT'/>" ++ common ++
        "</hp:case><hp:default><hh:margin><hc:intent value='-2800' unit='HWPUNIT'/><hc:left value='200' unit='HWPUNIT'/>" ++ common ++ "</hp:default></hp:switch></hh:paraPr></hh:paraProperties>";
    const direct = "<hh:paraProperties itemCnt='1'><hh:paraPr id='0'><hh:margin><hc:intent value='-2440' unit='HWPUNIT'/><hc:left value='0' unit='HWPUNIT'/>" ++ common ++ "</hh:paraPr></hh:paraProperties>";
    for ([_]S{ "1.2", "1.4", "1.2", "1.2", "1.5", "1.5", "1.5", "1.4", "1.2", "1.4" }, 0..) |ver, index| {
        const refs = try std.mem.concat(a, u8, &.{ prefix, if (index == 2) "urn:other" else uri, suffix });
        const input = try buildWithXml(a, start ++ "<hp:t>x</hp:t>" ++ stop, "", &.{}, .{
            .version = try std.mem.concat(a, u8, &.{ version, ver, "'/>" }),
            .refs = switch (index) {
                3, 4 => try std.mem.replaceOwned(u8, a, refs, "-1400", "-1401"),
                5 => try std.mem.replaceOwned(u8, a, refs, "-1400", "-2147483648"),
                6 => try std.mem.replaceOwned(u8, a, refs, "HWPUNIT", "CHAR"),
                7, 8 => direct,
                9 => try std.mem.replaceOwned(u8, a, direct, "hc:intent", "hh:intent"),
                else => refs,
            },
        });
        const result = try @import("hwp5.zig").convert(a, input);
        var file = try @import("../cfb/reader.zig").File.open(a, result.bytes, .{ .strict = true });
        var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/DocInfo"), .{});
        while (try it.next()) |item| {
            if (item.tag != 25) continue;
            try expect(std.mem.readInt(i32, item.payload[4..8], .little) == @as(i32, if (index >= 7) 0 else if (index == 0) 100 else 200));
            try expect(std.mem.readInt(i32, item.payload[12..16], .little) == @as(i32, switch (index) {
                0 => -1400,
                4 => -2802,
                7 => -4880,
                8, 9 => -2440,
                else => -2800,
            }));
            break;
        } else return error.MissingParagraphShape;
    }
}

test "reverse HWPX a stray cell end cannot close the surrounding field on re-export" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ begin ++ "<hp:tbl id='1' rowCnt='1' colCnt='1'>" ++ size ++ "<hp:tr><hp:tc><hp:subList>" ++ start ++
        "<hp:t>celltext</hp:t>" ++ stop ++ "</hp:subList><hp:cellAddr colAddr='0' rowAddr='0'/><hp:cellSz width='7200' height='4200'/></hp:tc></hp:tr></hp:tbl><hp:t>outside</hp:t>" ++ end ++ stop;
    const native = try @import("hwp5.zig").convert(a, try build(a, body, "", &.{}));
    const text = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("celltext"));
    const mark = [_]u8{ 4, 0, 'k', 'l', 'c', 9, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0 };
    const offset = std.mem.indexOf(u8, native.bytes, text) orelse return error.MissingText;
    @memcpy(native.bytes[offset..][0..16], &mark);
    const back = try @import("root.zig").hwpx(a, native.bytes);
    try expect(has(back.losses, "unknown_field") and !has(back.losses, "unclosedClickStarts"));
    const archive = try zip.open(a, back.bytes, .{});
    const section = try archive.decode(archive.find(section_name).?, 1 << 20);
    try expect(std.mem.count(u8, section, "<hp:fieldEnd ") == 1);
    try expect(std.mem.indexOf(u8, section, "outside").? < std.mem.indexOf(u8, section, "<hp:fieldEnd ").?);
}

test "reverse HWPX verifies only the intact terminal click paragraph and warns on export" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const refs = "<hh:charProperties itemCnt='2'><hh:charPr id='0' height='1000'/><hh:charPr id='1' height='1100'/></hh:charProperties>";
    const xml: XmlParts = .{ .refs = refs };
    const sample = start ++ "<hp:t>first</hp:t>" ++ stop ++ "<hp:p id='8'><hp:run charPrIDRef='0'><hp:ctrl><hp:fieldBegin id='7' name='body' type='CLICK_HERE' editable='1' dirty='1'>" ++
        "<hp:parameters cnt='1'><hp:stringParam name='Command'>Clickhere:set:43:Direction:wstring:1:a HelpState:wstring:0:  </hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl></hp:run>" ++
        "<hp:run charPrIDRef='1'><hp:t>visible</hp:t></hp:run><hp:linesegarray><hp:lineseg textpos='0' vertpos='20' flags='393216'/></hp:linesegarray></hp:p>";
    const initial = try round(a, try buildWithXml(a, sample, "", &.{}, xml));
    // Only the regenerated section refers to the additional empty border.
    // Use that output's definitions when putting it back in a test package.
    const header = try initial.output.decode(initial.output.find("Contents/header.xml").?, 1 << 20);
    const border_start = std.mem.indexOf(u8, header, "<hh:borderFills ") orelse return error.MissingRefList;
    const border_end = (std.mem.indexOf(u8, header, "</hh:borderFills>") orelse return error.MissingRefList) + "</hh:borderFills>".len;
    const regenerated: XmlParts = .{ .refs = try std.mem.concat(a, u8, &.{ refs, header[border_start..border_end] }) };
    const mark = "\"preservedUnclosedClick\":true";
    try expect(!has(initial.losses, mark));
    const section = initial.section;
    const full = section[std.mem.indexOf(u8, section, "<hp:p ").?..std.mem.indexOf(u8, section, "</hs:sec>").?];
    const minimal = try std.mem.replaceOwned(u8, a, try std.mem.replaceOwned(u8, a, full, " zorder=\"-1\"", ""), "<hp:t/>", "");
    try expect(minimal.len + 19 == full.len);
    for ([_]S{ full, minimal }) |body| {
        const native = try @import("hwp5.zig").convert(a, try buildWithXml(a, body, "", &.{}, regenerated));
        try expect(has(native.losses, mark) and has(native.losses, "unknown_field"));
        const back = try @import("root.zig").hwpx(a, native.bytes);
        try expect(has(back.losses, "unknown_field") and has(back.losses, mark));
        const archive = try zip.open(a, back.bytes, .{});
        try expect(eq(section, try archive.decode(archive.find(section_name).?, 1 << 20)));
    }
    for ([_]S{
        try std.mem.concat(a, u8, &.{ full, start, "<hp:t>next</hp:t>", stop }),
        try std.mem.replaceOwned(u8, a, full, "visible", ""),
        try std.mem.replaceOwned(u8, a, full, " zorder=\"-1\"", " zorder=\"2\""),
        try std.mem.replaceOwned(u8, a, full, " name=\"body\"", " name=\"body\" custom=\"1\""),
        try std.mem.replaceOwned(u8, a, full, "merged=\"0\"", "merged=\"1\""),
        try std.mem.replaceOwned(u8, a, full, "<hp:t/>", "<hp:t>extra</hp:t>"),
        try std.mem.concat(a, u8, &.{ full, full }),
    }) |body| {
        const bad = try round(a, try buildWithXml(a, body, "", &.{}, regenerated));
        try expect(has(bad.losses, "unknown_field") and !has(bad.losses, mark));
    }
    const extra = try round(a, try buildWithXml(a, full, "", &.{.{ .name = "BinData/unused.bin", .bytes = "lost" }}, regenerated));
    try expect(!has(extra.losses, mark));
}

test "reverse HWPX preserves one unclosed cell click without creating an end" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const first = start ++ "<hp:tbl id='1' rowCnt='1' colCnt='1'>" ++ size ++ "<hp:tr><hp:tc><hp:subList>" ++ start;
    const last = "<hp:t>visible</hp:t>" ++ stop ++ "</hp:subList><hp:cellAddr colAddr='0' rowAddr='0'/><hp:cellSz width='7200' height='4200'/></hp:tc></hp:tr></hp:tbl>" ++ stop;
    const entry = "<hp:ctrl><hp:fieldBegin id='7' type='CLICK_HERE'><hp:parameters cnt='1'><hp:stringParam name='Command'>Clickhere:set:43:Direction:wstring:1:a HelpState:wstring:0:  </hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>";
    const top = try round(a, try build(a, start ++ entry ++ "<hp:t>text</hp:t>" ++ stop, "", &.{}));
    try expect(has(top.losses, "unknown_field") and has(top.section, "type=\"CLICK_HERE\"") and !has(top.section, "fieldEnd"));
    const got = try round(a, try build(a, first ++ entry ++ last, "", &.{}));
    try expect(has(got.losses, "unknown_field") and has(got.section, "type=\"CLICK_HERE\"") and !has(got.section, "fieldEnd"));
    const cell = try @import("hwp5.zig").convert(a, try build(a, first ++ entry ++ last, "", &.{}));
    try expect(!has(cell.losses, "preservedUnclosedClick"));
    const again = try @import("root.zig").hwpx(a, cell.bytes);
    try expect(has(again.losses, "\"preservedUnclosedClick\":true"));
    const one = try std.mem.replaceOwned(u8, a, entry, "id='7'", "id='7' name='item' editable='1'");
    const two = try std.mem.replaceOwned(u8, a, one, "id='7'", "id='8'");
    const pair = try round(a, try build(a, try std.mem.concat(a, u8, &.{ first, one, two, last }), "", &.{}));
    try expect(has(pair.losses, "\"kind\":\"unknown_field\",\"count\":2") and !has(pair.section, "fieldEnd"));
    try expect(has(pair.section, "fieldBegin id=\"7\"") and has(pair.section, "fieldBegin id=\"8\""));
    try expect(std.mem.count(u8, pair.section, "name=\"item\"") == 2 and has(pair.section, "visible"));
    const input = try build(a, try std.mem.concat(a, u8, &.{ first, one, two, last }), "", &.{});
    const hwp = try @import("hwp5.zig").convert(a, input);
    const xml = try @import("root.zig").hwpx(a, hwp.bytes);
    const reread = try @import("hwp5.zig").convert(a, xml.bytes);
    try expect(has(reread.losses, "\"unclosedClickStarts\":2") and !has(reread.losses, "preservedUnclosedClick"));
    try expect(eq(try clickParagraphs(a, hwp.bytes), try clickParagraphs(a, reread.bytes)));
    const with_attrs = try std.mem.replaceOwned(u8, a, one, "editable='1'", "editable='1' dirty='0' zorder='-1' fieldid='627272811'");
    const expanded = try std.mem.replaceOwned(u8, a, try std.mem.replaceOwned(u8, a, with_attrs, "cnt='1'>", "cnt='3'><hp:integerParam name='Prop'>9</hp:integerParam>"), "</hp:parameters>", "<hp:stringParam name='Direction'>a</hp:stringParam></hp:parameters>");
    const other = try std.mem.replaceOwned(u8, a, expanded, "id='7'", "id='8'");
    for ([_]S{
        try std.mem.replaceOwned(u8, a, other, "dirty='0'", "dirty='1'"),
        try std.mem.replaceOwned(u8, a, other, "cnt='3'", "cnt='4'"),
        try std.mem.replaceOwned(u8, a, other, "Direction'>a", "Direction'>b"),
        two,
    }) |bad| {
        const rejected = try round(a, try build(a, try std.mem.concat(a, u8, &.{ first, expanded, bad, last }), "", &.{}));
        try expect(has(rejected.losses, "unknown_field") and !has(rejected.section, "fieldBegin") and has(rejected.section, "visible"));
    }
    for ([_]S{
        one,
        try std.mem.concat(a, u8, &.{ "<hp:t>between</hp:t>", two }),
        try std.mem.replaceOwned(u8, a, two, "item", "other"),
        try std.mem.replaceOwned(u8, a, two, "1:a ", "1:b "),
        try std.mem.replaceOwned(u8, a, two, "editable=", "dirty='0' editable="),
    }) |bad| {
        const rejected = try round(a, try build(a, try std.mem.concat(a, u8, &.{ first, one, bad, last }), "", &.{}));
        try expect(has(rejected.losses, "unknown_field") and !has(rejected.section, "fieldBegin") and has(rejected.section, "visible"));
    }
    const repeated = try round(a, try build(a, first ++ entry ++ entry ++ last, "", &.{}));
    try expect(has(repeated.losses, "unknown_field") and !has(repeated.section, "fieldBegin") and has(repeated.section, "visible"));
}

test "reverse HWPX preserves image bullets with a full BinData reference" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const first = "<hh:bullets itemCnt='1'><hh:bullet id='1' char='*' useImage='1'><hc:img binaryItemIDRef='photo' bright='-8' contrast='17' effect='GRAY_SCALE' ";
    const last = "/><hh:paraHead level='0' charPrIDRef='4294967295'/></hh:bullet></hh:bullets>";
    const manifest = "<opf:item id='photo' href='BinData/a.png' media-type='image/png' isEmbeded='1'/>";
    const entries = [_]store.Source{.{ .name = "BinData/a.png", .bytes = "\x89PNG\r\n\x1a\n" }};
    const content = start ++ "<hp:t>line</hp:t>" ++ stop;
    const got = try round(a, try buildWithXml(a, content, manifest, &entries, .{ .refs = first ++ "alpha='0'" ++ last }));
    try std.testing.expectEqualStrings("[]", got.losses);
    const hdr = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
    try expect(has(hdr, "useImage=\"1\"><hc:img binaryItemIDRef=\"image1\" bright=\"-8\" contrast=\"17\" effect=\"GRAY_SCALE\""));
    const missing = try round(a, try buildWithXml(a, content, "", &.{}, .{ .refs = first ++ last }));
    try expect(has(missing.losses, "missing_binary"));
    const alpha = try round(a, try buildWithXml(a, content, manifest, &entries, .{ .refs = first ++ "alpha='5'" ++ last }));
    try expect(has(alpha.losses, "picture_effect"));
}

test "reverse HWPX requires the complete company user field" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const first = start ++ "<hp:ctrl><hp:fieldBegin id='17' type='USER_INFO' fieldid='628454258'><hp:parameters cnt='2'><hp:integerParam name='Prop'>8</hp:integerParam><hp:stringParam name='Command'>";
    const last = "</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>company</hp:t><hp:ctrl><hp:fieldEnd beginIDRef='17' fieldid='628454258'/></hp:ctrl>" ++ stop;
    const good = try round(a, try build(a, first ++ "$Company" ++ last, "", &.{}));
    try std.testing.expectEqualStrings("[]", good.losses);
    try expect(has(good.section, "type=\"USER_INFO\"") and has(good.section, ">$Company</hp:stringParam>") and has(good.section, "beginIDRef=\"17\""));
    const bad = try round(a, try build(a, first ++ "$Other" ++ last, "", &.{}));
    try expect(has(bad.losses, "unknown_field") and !has(bad.section, "USER_INFO") and has(bad.section, "company"));
}

test "reverse HWPX accepts only the complete compact empty event pair" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const header = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("var Documents = XHwpDocuments;var Document = Documents.Active_XHwpDocument;"));
    const event = "function OnDocument_New(){\r\n\t//todo :\r\n}";
    const manifest = "<opf:item id='headersc' href='Scripts/headerScripts.js' media-type='application/x-javascript ;charset=utf-16'/>" ++
        "<opf:item id='sourcesc' href='Scripts/sourceScripts.js' media-type='application/x-javascript ;charset=utf-16'/>";
    inline for (.{ event, event ++ "x", "function OnDocument_New()\r\n{\r\n\t//todo : \r\n}\r\n" }, 0..) |raw, i| {
        const bytes = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(raw));
        const got = try round(a, try build(a, start ++ "<hp:t>test</hp:t>" ++ stop, manifest, &.{
            .{ .name = "Scripts/headerScripts.js", .bytes = header },
            .{ .name = "Scripts/sourceScripts.js", .bytes = bytes },
        }));
        if (i == 0) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try expect(eq(header, try got.output.decode(got.output.find("Scripts/headerScripts.js").?, 512)));
            try expect(eq(bytes, try got.output.decode(got.output.find("Scripts/sourceScripts.js").?, 512)));
        } else try expect(has(got.losses, "script") and got.output.find("Scripts/sourceScripts.js") == null);
    }
}

test "reverse HWPX keeps soft hyphens in the viewer spelling" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const got = try round(a, try build(a, start ++ "<hp:t>a<hp:hyphen/>b<hp:hypen/>c</hp:t>" ++ stop, "", &.{}));
    try expect(std.mem.count(u8, got.section, "<hp:hypen/>") == 2 and !has(got.section, "<hp:hyphen"));
}

test "reverse HWPX emits all three page border slots for omitted and partial definitions" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const blank = try round(a, try build(a, start ++ "<hp:secPr/><hp:t>x</hp:t>" ++ stop, "", &.{}));
    try std.testing.expectEqualStrings("[]", blank.losses);
    try expect(std.mem.count(u8, blank.section, "<hp:pageBorderFill ") == 3);
    try expect(std.mem.count(u8, blank.section, "<hp:offset left=\"1417\"") == 3);
    const body = start ++ "<hp:secPr><hp:pageBorderFill type='ODD' borderFillIDRef='2'><hp:offset left='435'/></hp:pageBorderFill>" ++
        "<hp:pageBorderFill type='BOTH' borderFillIDRef='1'><hp:offset left='120'/></hp:pageBorderFill></hp:secPr><hp:t>x</hp:t>" ++ stop;
    const refs = "<hh:borderFills itemCnt='2'><hh:borderFill id='1'/><hh:borderFill id='2'/></hh:borderFills>";
    const partial = try round(a, try buildWithXml(a, body, "", &.{}, .{ .refs = refs }));
    try std.testing.expectEqualStrings("[]", partial.losses);
    try expect(has(partial.section, "type=\"EVEN\" borderFillIDRef=\"1\""));
    try expect(has(partial.section, "type=\"ODD\" borderFillIDRef=\"2\""));
    try expect(std.mem.count(u8, partial.section, "<hp:offset left=\"120\"") == 2);
    try expect(std.mem.count(u8, partial.section, "<hp:offset left=\"435\"") == 1);
}

test "reverse HWPX repeated common page borders agree by value" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const box = "<hp:pageBorderFill type='BOTH' borderFillIDRef='0'><hp:offset left='7'/></hp:pageBorderFill>";
    const head = start ++ "<hp:secPr>" ++ box ++ box;
    const tail = "</hp:secPr><hp:t>x</hp:t>" ++ stop;
    const same = try round(a, try build(a, head ++ box ++ tail, "", &.{}));
    try std.testing.expectEqualStrings("[]", same.losses);
    try expect(std.mem.count(u8, same.section, "<hp:offset left=\"7\"") == 3);
    const conflict = try round(a, try build(a, head ++ "<hp:pageBorderFill type='BOTH'/>" ++ tail, "", &.{}));
    try expect(has(conflict.losses, "formatting"));
}

test "reverse HWPX zero parity slots do not mask the common page fill" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const common = start ++ "<hp:secPr><hp:pageBorderFill type='BOTH' borderFillIDRef='1'><hp:offset left='300'/></hp:pageBorderFill>";
    const section_end = "<hp:pageBorderFill type='ODD' borderFillIDRef='0'/></hp:secPr><hp:t>x</hp:t>" ++ stop;
    const refs = "<hh:borderFills itemCnt='2'><hh:borderFill id='1'/><hh:borderFill id='2'/></hh:borderFills>";
    const shared = try round(a, try buildWithXml(a, common ++ "<hp:pageBorderFill type='EVEN' borderFillIDRef='0'/>" ++ section_end, "", &.{}, .{ .refs = refs }));
    try std.testing.expectEqualStrings("[]", shared.losses);
    try expect(std.mem.count(u8, shared.section, "<hp:pageBorderFill ") == 1);
    try expect(has(shared.section, "type=\"BOTH\" borderFillIDRef=\"1\"") and has(shared.section, "<hp:offset left=\"300\""));
    const mixed = try round(a, try buildWithXml(a, common ++ "<hp:pageBorderFill type='EVEN' borderFillIDRef='2'/>" ++ section_end, "", &.{}, .{ .refs = refs }));
    try std.testing.expectEqualStrings("[]", mixed.losses);
    try expect(std.mem.count(u8, mixed.section, "<hp:pageBorderFill ") == 3);
    try expect(has(mixed.section, "type=\"EVEN\" borderFillIDRef=\"2\""));
}

test "reverse HWPX references one master and reports unresolved references" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:secPr masterPageCnt='1'><hp:masterPage idRef='masterpage0'/></hp:secPr><hp:t>content</hp:t>" ++ stop;
    const manifest = "<opf:item id='masterpage0' href='Contents/masterpage0.xml' media-type='application/xml'/>";
    const page = "<masterPage" ++ @import("package.zig").name_spaces ++ " id='masterpage0' type='ODD'><hp:subList textWidth='3600' textHeight='4400'>" ++ start ++ "<hp:t>stamp</hp:t>" ++ stop ++ "</hp:subList></masterPage>";
    const got = try round(a, try build(a, body, manifest, &.{.{ .name = "Contents/masterpage0.xml", .bytes = page }}));
    try std.testing.expectEqualStrings("[]", got.losses);
    const master = try got.output.decode(got.output.find("Contents/masterpage0.xml").?, 1 << 20);
    try expect(has(master, "stamp") and has(master, "type=\"ODD\"") and has(master, "textWidth=\"3600\"") and !has(got.section, "stamp"));
    const missing = try round(a, try build(a, body, "", &.{}));
    try expect(has(missing.losses, "formatting"));
}

test "reverse HWPX expands a BOTH page border and places the last master after the final paragraph" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = "<masterPage" ++ @import("package.zig").name_spaces;
    const page = head ++ " id='masterpage0' type='EVEN'><hp:subList textWidth='3600'>" ++ start ++ "<hp:t>ordinary</hp:t>" ++ stop ++ "</hp:subList></masterPage>";
    const final_page = head ++ " id='masterpage1' type='LAST_PAGE'><hp:subList textWidth='2000'>" ++ start ++ "<hp:t>final</hp:t>" ++ stop ++ "</hp:subList></masterPage>";
    const xml = start ++ "<hp:secPr masterPageCnt='2'><hp:pageBorderFill type='BOTH'><hp:offset left='320'/></hp:pageBorderFill>" ++
        "<hp:masterPage idRef='masterpage0'/><hp:masterPage idRef='masterpage1'/></hp:secPr><hp:t>first</hp:t>" ++ stop ++
        start ++ "<hp:t>second</hp:t>" ++ stop;
    const manifest = "<opf:item id='masterpage0' href='Contents/masterpage0.xml' media-type='application/xml'/>" ++
        "<opf:item id='masterpage1' href='Contents/masterpage1.xml' media-type='application/xml'/>";
    const input = try build(a, xml, manifest, &.{ .{ .name = "Contents/masterpage0.xml", .bytes = page }, .{ .name = "Contents/masterpage1.xml", .bytes = final_page } });
    const result = try @import("hwp5.zig").convert(a, input);
    try std.testing.expectEqualStrings("[]", result.losses);
    var file = try @import("../cfb/reader.zig").File.open(a, result.bytes, .{ .strict = true });
    var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/BodyText/Section0"), .{});
    var root: usize = 0;
    var lists: usize = 0;
    var borders: usize = 0;
    var notes: usize = 0;
    var extended = false;
    while (try it.next()) |item| switch (item.tag) {
        71 => if (std.mem.startsWith(u8, item.payload, "dces")) {
            try expect(item.payload.len == 47 and std.mem.readInt(u32, item.payload[30..34], .little) == 1);
            extended = true;
        },
        66 => if (item.level == 0) {
            root += 1;
        },
        74 => {
            try expect(item.level == 2 and borders == 0);
            notes += 1;
        },
        75 => {
            try expect(item.level == 2 and std.mem.readInt(u16, item.payload[4..6], .little) == 320);
            borders += 1;
        },
        72 => {
            if (lists == 0) {
                try expect(root == 1 and item.level == 2);
            } else {
                try expect(root == 2 and item.level == 1 and item.payload.len == 34);
                try expect(item.payload[18] == 3 and std.mem.allEqual(u8, item.payload[19..], 0));
            }
            lists += 1;
        },
        else => {},
    };
    try expect(extended and notes == 2 and borders == 3 and lists == 2);
    const pages = @import("../hwp5/edit/master_page_document.zig");
    const raw = try file.readStream(a, "/BodyText/Section0");
    const report = (try pages.read(a, raw)).?;
    try expect(report.pages.len == 2 and report.pages[1].side == .other);
    const tail = report.last_page.?;
    try expect(tail.first_node > report.end_node and tail.first_node < tail.end_node);
    const copy = try a.dupe(u8, raw);
    var again = @import("../hwp5/record.zig").Iterator.init(copy, .{});
    var list_at: usize = 0;
    for (0..tail.first_node + 1) |_| list_at = (try again.next()).?.offset;
    copy[list_at + 4 + 18] = 5;
    const numbered = (try pages.read(a, copy)).?;
    try expect(numbered.last_page == null and numbered.numbered_page.?.page_number == 2);
    copy[list_at + 4 + 18] = 2;
    try expect((try pages.read(a, copy)).?.last_page == null);
    try std.testing.expectError(error.InvalidMasterPage, pages.build(a, copy, 1, ""));
    copy[list_at + 4 + 18] = 3;
    copy[list_at + 4 + 22] = 1;
    try std.testing.expectError(error.InvalidMasterPage, pages.build(a, copy, 1, ""));
    copy[list_at + 4 + 22] = 0;
    copy[list_at + 4] = 2;
    try expect((try pages.read(a, copy)).?.last_page == null);
    const single = try pages.build(a, raw, 1, "");
    var parsed = @import("../hwp5/record.zig").Iterator.init(single, .{});
    try expect((try parsed.next()).?.level == 0);
    const back = try round(a, input);
    const last = try back.output.decode(back.output.find("Contents/masterpage1.xml").?, 65536);
    try expect(has(last, "final") and has(last, "type=\"LAST_PAGE\"") and has(last, "textWidth=\"2000\""));
    try expect(!has(back.section, "final") and has(back.section, "second"));
    while (try parsed.next()) |rec| {
        if (rec.tag == 71 and std.mem.startsWith(u8, rec.payload, "dces")) {
            try expect(std.mem.readInt(u32, rec.payload[30..34], .little) == 0);
        }
    }
}

test "reverse HWPX preserves a section-relative master page and warns on invalid targets" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const head = "<masterPage" ++ @import("package.zig").name_spaces;
    const page = head ++ " id='masterpage0' type='BOTH'><hp:subList>" ++ start ++ "<hp:t>base</hp:t>" ++ stop ++ "</hp:subList></masterPage>";
    const xml = start ++ "<hp:secPr masterPageCnt='2'><hp:masterPage idRef='masterpage0'/><hp:masterPage idRef='masterpage1'/></hp:secPr><hp:t>body</hp:t>" ++ stop;
    const manifest = "<opf:item id='masterpage0' href='Contents/masterpage0.xml' media-type='application/xml'/>" ++
        "<opf:item id='masterpage1' href='Contents/masterpage1.xml' media-type='application/xml'/>";
    for ([_]S{ "4", "0", "4294967293" }, 0..) |number, index| {
        const optional = try std.mem.concat(a, u8, &.{ head ++ " id='masterpage1' type='OPTIONAL_PAGE' pageNumber='", number, "'><hp:subList>" ++ start ++ "<hp:t>selected</hp:t>" ++ stop ++ "</hp:subList></masterPage>" });
        const input = try build(a, xml, manifest, &.{ .{ .name = "Contents/masterpage0.xml", .bytes = page }, .{ .name = "Contents/masterpage1.xml", .bytes = optional } });
        const back = try round(a, input);
        if (index > 0) {
            try expect(has(back.losses, "formatting") and back.output.find("Contents/masterpage1.xml") == null);
            continue;
        }
        try std.testing.expectEqualStrings("[]", back.losses);
        const chosen = try back.output.decode(back.output.find("Contents/masterpage1.xml").?, 65536);
        try expect(has(chosen, "selected") and has(chosen, "type=\"OPTIONAL_PAGE\" pageNumber=\"4\""));
        try expect(!has(back.section, "selected") and has(back.section, "body"));
    }
}

test "reverse HWPX maps inline object line ordinals past section and column markers" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const boxes = start ++ "<hp:rect id='2'>" ++ size ++ "</hp:rect><hp:rect id='3'>" ++ size ++ "</hp:rect></hp:run>" ++
        "<hp:linesegarray><hp:lineseg textpos='0' vertsize='4200'/><hp:lineseg textpos='";
    for ([_]S{ "1", "24", "16" }, [_]S{ "24", "24", "16" }) |pos, expected| {
        const body = try std.mem.concat(a, u8, &.{ boxes, pos, "' vertpos='4300' vertsize='4200'/></hp:linesegarray></hp:p>" });
        const back = try round(a, try build(a, body, "", &.{}));
        try std.testing.expectEqualStrings("[]", back.losses);
        try expect(has(back.section, try std.mem.concat(a, u8, &.{ "textpos=\"", expected, "\"" })));
    }
}

test "reverse HWPX discards stale trailing positions without losing a valid page reset" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const before = start ++ stop ++ start ++ "<hp:t>abcd</hp:t></hp:run><hp:linesegarray>" ++
        "<hp:lineseg textpos='0' vertpos='5000' flags='393216'/><hp:lineseg textpos='2' vertpos='0' flags='393216'/>";
    const past = "<hp:lineseg textpos='5' vertpos='1000' flags='393216'/>";
    for ([_]S{ past, past ++ "<hp:lineseg textpos='3' flags='393216'/>", "<hp:lineseg textpos='5' flags='131072'/>" }, 0..) |suffix, i| {
        const body = try std.mem.concat(a, u8, &.{ before, suffix, "</hp:linesegarray></hp:p>" });
        const got = try round(a, try build(a, body, "", &.{}));
        try expect(has(got.losses, "formatting") and !has(got.section, "textpos=\"5\""));
        try expect(has(got.section, "textpos=\"2\" vertpos=\"0\"") == (i == 0));
        try expect(has(got.losses, "\"discardedLineStarts\":1") == (i == 0));
    }
}

test "reverse HWPX keeps the second wrap segment after an empty paragraph only on the same line" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const first = start ++ "<hp:t/></hp:run><hp:linesegarray>" ++
        "<hp:lineseg textpos='0' flags='131072' vertpos='500' vertsize='1050' horzpos='0' horzsize='1610'/>";
    const last = "</hp:linesegarray></hp:p>";
    for ([_]S{
        "<hp:lineseg textpos='1' flags='327680' vertpos='500' vertsize='1050' horzpos='4510' horzsize='2609'/>",
        "<hp:lineseg textpos='1' flags='327680' vertpos='501' vertsize='1050' horzpos='4510' horzsize='2609'/>",
        "<hp:lineseg textpos='1' flags='327680' vertpos='500' vertsize='1050' horzpos='1609' horzsize='2609'/>",
        "<hp:lineseg textpos='2' flags='327680' vertpos='500' vertsize='1050' horzpos='4510' horzsize='2609'/>",
    }, 0..) |piece, i| {
        const body = try std.mem.concat(a, u8, &.{ start ++ "<hp:t>before</hp:t>" ++ stop, first, piece, last });
        const back = try round(a, try build(a, body, "", &.{}));
        if (i == 0) {
            try std.testing.expectEqualStrings("[]", back.losses);
            try expect(has(back.section, "textpos=\"1\"") and has(back.section, "horzpos=\"4510\""));
        } else {
            try expect(has(back.losses, "formatting") and !has(back.section, "textpos=\"1\""));
        }
    }
}

test "reverse HWPX compatibility target always has one layout child even for missing or unknown XML" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    for ([_]S{
        "<hh:compatibleDocument targetProgram='MS_WORD'/>",
        "<hh:compatibleDocument targetProgram='HWP201X'><hh:layoutCompatibility/></hh:compatibleDocument>",
        "<hh:compatibleDocument targetProgram='HWP200X'><hh:layoutCompatibility><hh:unknown/></hh:layoutCompatibility></hh:compatibleDocument>",
        "<hh:compatibleDocument targetProgram='MS_WORD'><hh:layoutCompatibility/><hh:layoutCompatibility/></hh:compatibleDocument>",
    }, [_]u32{ 2, 0, 1, 2 }, 0..) |xml, target, i| {
        const input = try buildWithXml(a, start ++ stop, "", &.{}, .{ .after_refs = xml });
        const hwp = try @import("hwp5.zig").convert(a, input);
        try expect(if (i < 2) eq(hwp.losses, "[]") else has(hwp.losses, "word_layout"));
        var file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
        var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/DocInfo"), .{});
        var seen = false;
        while (try it.next()) |item| {
            try expect(item.tag != 31);
            if (item.tag != 30) continue;
            try expect(!seen and item.level == 0 and std.mem.readInt(u32, item.payload[0..4], .little) == target);
            const child = (try it.next()) orelse return error.MissingLayoutRecord;
            try expect(child.tag == 31 and child.level == 1 and eq(child.payload, &@as([20]u8, @splat(0))));
            seen = true;
        }
        try expect(seen);
        if (i == 0) {
            const back = try @import("root.zig").hwpx(a, hwp.bytes);
            try expect(!has(back.losses, "word_layout"));
        }
    }
}

test "reverse HWPX keeps ordered UTF-16 prohibition lists and compatibility target" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const begin_words = "<hh:forbiddenWordList itemCnt='4'><hh:forbiddenWord>";
    const rest = "</hh:forbiddenWord><hh:forbiddenWord/><hh:forbiddenWord>IAA=</hh:forbiddenWord><hh:forbiddenWord>KQA=</hh:forbiddenWord></hh:forbiddenWordList>" ++
        "<hh:compatibleDocument targetProgram='HWP200X'><hh:layoutCompatibility/></hh:compatibleDocument>";
    const good = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .after_refs = begin_words ++ "IQ A=\n" ++ rest }));
    try std.testing.expectEqualStrings("[]", good.losses);
    const header = try good.output.decode(good.output.find("Contents/header.xml").?, 1 << 20);
    try expect(has(header, "targetProgram=\"HWP200X\"") and has(header, "<hh:forbiddenWord>IQA=</hh:forbiddenWord><hh:forbiddenWord></hh:forbiddenWord>"));
    // The one-sided default lists in paired HWPX files use one space
    // for each absent list. A real list with more characters is retained.
    const group = "</hh:forbiddenWord><hh:forbiddenWord>";
    const end_words = "</hh:forbiddenWord></hh:forbiddenWordList>";
    const absent = "IAA=";
    const pair = begin_words ++ absent ++ group ++ absent ++ group ++ "IQAlAA==" ++ group ++ absent ++ end_words;
    const single = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .after_refs = pair }));
    try std.testing.expectEqualStrings("[]", single.losses);
    const single_xml = try single.output.decode(single.output.find("Contents/header.xml").?, 1 << 20);
    try expect(has(single_xml, "<hh:forbiddenWord>" ++ group ++ group ++ "IQAlAA==" ++ group ++ end_words));
    try expect(has(header, "<hh:forbiddenWord>IAA=" ++ group ++ "KQA=" ++ end_words));
    for ([_]S{ "IQ==", "!!==" }) |bad| {
        const got = try round(a, try buildWithXml(a, start ++ stop, "", &.{}, .{ .after_refs = try std.mem.concat(a, u8, &.{ begin_words, bad, rest }) }));
        try expect(has(got.losses, "formatting"));
    }
}
fn wrapStorage(a: A, nodes: []const writer.Node) !S {
    const bytes = try writer.write(a, nodes, .{});
    var len: [4]u8 = undefined;
    std.mem.writeInt(u32, &len, @intCast(bytes.len), .little);
    return std.mem.concat(a, u8, &.{ &len, bytes });
}
const oleManifest = "<opf:item id='obj' href='BinData/test.ole' media-type='application/ole'/>";
const oleStart = start ++ "<hp:ole id='15' binaryItemIDRef='obj' drawAspect='CONTENT' hasMoniker='0' objectType='";
const oleStop = "'>" ++ size ++ "<hc:extent x='7200' y='4200'/></hp:ole>" ++ stop;

test "reverse HWPX recognizes flat VtChart storage and checks its class, size, streams and kind" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    for (0..5) |i| {
        var data: [64]u8 = @splat(0);
        data[2] = 1;
        data[32] = if (i == 1) 27 else 28;
        @memcpy(data[44..54], "\x08\x00VtChart\x00");
        var nodes = [_]writer.Node{
            .{ .name = "Root Entry", .kind = 5, .clsid = "\x80\x15\x72\x5a\xf0\x5a\xce\x11\x83\x84\x00\x20\xaf\x23\x37\xf2".* },
            .{ .name = "Contents", .parent = 0, .content = &data },
            .{ .name = "unrecognized", .parent = 0, .content = "extra" },
        };
        if (i == 2) nodes[0].clsid[0] ^= 1;
        const payload = try wrapStorage(a, nodes[0..if (i == 3) @as(usize, 3) else 2]);
        const got = try round(a, try build(a, if (i == 4) oleStart ++ "EMBEDDED" ++ oleStop else oleStart ++ "UNKNOWN" ++ oleStop, oleManifest, &.{.{ .name = "BinData/test.ole", .bytes = payload }}));
        if (i == 0) {
            try expect(eq(got.losses, "[]") and has(got.section, "objectType=\"UNKNOWN\""));
            try std.testing.expectEqualSlices(u8, payload, try got.output.decode(got.output.find("BinData/ole1.ole").?, 1 << 20));
        } else try expect(has(got.losses, "unknown_object") and !has(got.section, "<hp:ole "));
    }
}

test "reverse HWPX admits only matching native art data with a bounded presentation" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const clsid = "\x14\x42\x04\x00\x00\x00\x00\x00\xc0\x00\x00\x00\x00\x00\x00\x46";
    var presentation: [64]u8 = undefined;
    _ = try std.fmt.hexToBytes(&presentation, "ffffffff030000000400000001000000ffffffff0200000000000000d0070000d0070000180000000100090000030c0000000000030000000000030000000000");
    const flags = "\x01\x00\x00\x02" ++ @as([16]u8, @splat(0));
    const desc = @as([12]u8, @splat(0)) ++ clsid ++ "\x07\x00\x00\x00HMapsi\x00";
    for (0..4) |i| {
        var native = ("\x10\x00\x00\x00Hmapsi file\x1a\x01\x00\x01\x00").*;
        if (i == 1) native[0] += 1;
        if (i == 2) native[4] ^= 1;
        const nodes = [_]writer.Node{
            .{ .name = "Root Entry", .kind = 5, .clsid = clsid.* },
            .{ .name = "\x01Ole", .parent = 0, .content = flags },
            .{ .name = "\x01CompObj", .parent = 0, .content = desc },
            .{ .name = "\x02OlePres000", .parent = 0, .content = &presentation },
            .{ .name = "\x01Ole10Native", .parent = 0, .content = &native },
            .{ .name = "Extra", .parent = 0, .content = "other" },
        };
        const payload = try wrapStorage(a, nodes[0..if (i == 3) @as(usize, 6) else 5]);
        const got = try round(a, try build(a, oleStart ++ "UNKNOWN" ++ oleStop, oleManifest, &.{.{ .name = "BinData/test.ole", .bytes = payload }}));
        if (i == 0) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try std.testing.expectEqualSlices(u8, payload, try got.output.decode(got.output.find("BinData/ole1.ole").?, 1 << 20));
        } else try expect(has(got.losses, "unknown_object") and !has(got.section, "<hp:ole "));
    }
}

test "reverse HWPX retains a bounded numeric workbook and a static drawing but downgrades unexpected records" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const payloads = @import("legacy_payload.zig");
    const sheet_id = "\xee\x7a\x4f\xce\xd0\xdc\x6a\x45\x8d\x34\xaf\xe4\xb2\x58\x35\x87";
    const drawing_id = "\x14\x1a\x02\x00\x00\x00\x00\x00\xc0\x00\x00\x00\x00\x00\x00\x46";
    const zeros = @as([12]u8, @splat(0));
    const globals = "\x09\x08\x10\x00\x01\x10\x05\x00" ++ zeros ++
        "\x85\x00\x0a\x00\x26\x00\x00\x00\x00\x00\x01\x00X\x00\x0a\x00\x00\x00";
    const sheet = "\x09\x08\x10\x00\x01\x10\x10\x00" ++ zeros ++
        "\x00\x02\x0e\x00\x05\x00\x00\x00\x06\x00\x00\x00\x02\x00\x03\x00\x00\x00" ++
        "\xbd\x00\x0e\x00\x05\x00\x00\x00\x02\x00\x00\x00\x00\x00\xf0\x3f\x02\x00\x0a\x00\x00\x00";
    const book = globals ++ sheet;
    const desc = "\x01\x00\xfe\xff" ++ @as([8]u8, @splat(0)) ++ drawing_id ++
        "\x11\x00\x00\x00Microsoft Visio \x00\x11\x00\x00\x00VISIO 6.0 Shapes\x00\x11\x00\x00\x00Visio.Drawing.11\x00\xf4\x39\xb2\x71" ++ zeros;
    var draw: [64]u8 = @splat(0);
    @memcpy(draw[0..20], "Visio (TM) Drawing\r\n");
    draw[26] = 6;
    draw[28] = draw.len;
    draw[36] = 20;
    draw[44] = 54;
    draw[48] = 10;
    for (0..book.len) |len| try expect(!payloads.workbook(book[0..len]));
    for (0..draw.len) |len| try expect(!payloads.drawing(draw[0..len]));
    for (0..desc.len) |len| try expect(!payloads.component(desc[0..len], drawing_id));
    var image: [64]u8 = undefined;
    _ = try std.fmt.hexToBytes(&image, "ffffffff030000000400000001000000ffffffff0200000000000000d0070000d0070000180000000100090000030c0000000000030000000000030000000000");
    for (0..10) |i| {
        const drawing = i == 1 or i == 4 or i == 6;
        var data = try a.dupe(u8, if (drawing) &draw else book);
        switch (i) {
            2 => data[24] += 1, // sheet offset
            3 => data[globals.len + 20 + 18] = 6, // formula in place of numeric cells
            4 => data[48] += 1,
            5 => data[globals.len + 6] = 0x40, // macro sheet
            8 => data[data.len - 6] = 4, // wrong end column
            9 => { // The inclusive column count would overflow u16.
                @memset(data[data.len - 14 ..][0..2], 0);
                @memset(data[data.len - 6 ..][0..2], 0xff);
            },
            else => {},
        }
        var flags: [20]u8 = @splat(0);
        flags[0] = 1;
        flags[3] = 2;
        flags[4] = if (drawing) 4 else 0;
        const nodes = [_]writer.Node{
            .{ .name = "Root Entry", .kind = 5, .clsid = if (drawing) drawing_id.* else sheet_id.* },
            .{ .name = "\x01Ole", .parent = 0, .content = &flags },
            .{ .name = "\x02OlePres000", .parent = 0, .content = &image },
            .{ .name = if (drawing) "VisioDocument" else "Workbook", .parent = 0, .content = data },
            .{ .name = if (drawing) "\x01CompObj" else "extra", .parent = 0, .content = desc },
        };
        const n: usize = if (i == 6) 4 else if (drawing or i == 7) 5 else 4;
        const storage = try wrapStorage(a, nodes[0..n]);
        const got = try round(a, try build(a, if (drawing) oleStart ++ "STATIC" ++ oleStop else oleStart ++ "EMBEDDED" ++ oleStop, oleManifest, &.{.{ .name = "BinData/test.ole", .bytes = storage }}));
        if (i <= 1) {
            try std.testing.expectEqualStrings("[]", got.losses);
            try std.testing.expectEqualSlices(u8, storage, try got.output.decode(got.output.find("BinData/ole1.ole").?, 1 << 20));
        } else {
            try expect(has(got.losses, "unknown_object") and got.output.find("BinData/ole1.ole") == null);
            try std.testing.expectEqualSlices(u8, image[40..], try got.output.decode(got.output.find("BinData/image1.wmf").?, 128));
        }
    }
}

test "reverse HWPX exports only a validated WMF cache from a workbook and reports lost editing" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    for (0..5) |i| {
        var data: [64]u8 = undefined;
        _ = try std.fmt.hexToBytes(&data, "ffffffff030000000400000001000000ffffffff0200000000000000d0070000d0070000180000000100090000030c0000000000030000000000030000000000");
        var flags: [20]u8 = @splat(0);
        flags[3] = 2;
        flags[0] = 1;
        switch (i) {
            1 => flags[4] = 1,
            2 => data[36] = 25,
            3 => data[62] = 1,
            4 => data[12] = 4,
            else => {},
        }
        const nodes = [_]writer.Node{
            .{ .name = "Root Entry", .kind = 5, .clsid = "\xee\x7a\x4f\xce\xd0\xdc\x6a\x45\x8d\x34\xaf\xe4\xb2\x58\x35\x87".* },
            .{ .name = "\x01Ole", .parent = 0, .content = &flags },
            .{ .name = "\x02OlePres000", .parent = 0, .content = &data },
            .{ .name = "Workbook", .parent = 0, .content = "unused" },
        };
        const payload = try wrapStorage(a, &nodes);
        const got = try round(a, try build(a, oleStart ++ "EMBEDDED" ++ oleStop, oleManifest, &.{.{ .name = "BinData/test.ole", .bytes = payload }}));
        try expect(has(got.losses, "unknown_object") and !has(got.section, "<hp:ole ") and got.output.find("BinData/ole1.ole") == null);
        if (i == 0) {
            try expect(has(got.section, "<hp:pic ") and has(got.section, "width=\"7200\"") and has(got.section, "height=\"4200\""));
            try std.testing.expectEqualSlices(u8, data[40..], try got.output.decode(got.output.find("BinData/image1.wmf").?, 128));
        } else try expect(!has(got.section, "<hp:pic "));
    }
    const empty = try round(a, try build(a, start ++ "<hp:ole id='10' binaryItemIDRef='' objectType='EQUATION' hasMoniker='0'>" ++ size ++ "</hp:ole>" ++ stop, "", &.{}));
    try expect(has(empty.losses, "missing_binary") and has(empty.section, "<hp:pic ") and empty.output.find("BinData/image1.png") != null);
}

test "reverse HWPX keeps only verified local equation storage and rejects extra streams" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:ole id='70' binaryItemIDRef='ref' objectType='EQUATION' drawAspect='CONTENT' hasMoniker='0' eqBaseLine='63'>" ++ size ++ "<hc:extent x='1234' y='2222'/></hp:ole>" ++ stop;
    const manifest = "<opf:item id='ref' href='BinData/eq.ole' media-type='application/ole' isEmbeded='0'/>";
    for (0..3) |test_case| {
        const nodes = [_]writer.Node{
            .{ .name = "Root Entry", .kind = 5, .clsid = "\xc5\xa5\x2a\x8f\x9c\x8c\xd3\x11\x8a\xc6\x00\xa0\x24\xcd\x20\x88".* },
            .{ .name = "Contents", .parent = 0, .content = "Hwp 5.0 Equation Editor(HwpEq5x)\x00sample" },
            .{ .name = "unrecognized", .parent = 0, .content = "extra" },
        };
        const bytes = try writer.write(a, nodes[0..if (test_case == 1) @as(usize, 3) else 2], .{});
        var length: [4]u8 = undefined;
        std.mem.writeInt(u32, &length, @intCast(bytes.len + @as(usize, @intFromBool(test_case == 2))), .little);
        const data = try std.mem.concat(a, u8, &.{ &length, bytes });
        const got = try round(a, try build(a, body, manifest, &.{.{ .name = "BinData/eq.ole", .bytes = data }}));
        if (test_case == 0) {
            try expect(eq(got.losses, "[]") and has(got.section, "objectType=\"EQUATION\"") and has(got.section, "eqBaseLine=\"63\""));
            try std.testing.expectEqualSlices(u8, data, try got.output.decode(got.output.find("BinData/ole1.ole").?, 1 << 20));
        } else try expect(has(got.losses, "unknown_object") and !has(got.section, "<hp:ole "));
    }
}

test "reverse HWPX retains 5.1 outline levels and the extended numbering formats" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:t>list</hp:t>" ++ stop;
    const input = try build(a, body, "", &.{});
    const archive = try zip.open(a, input, .{});
    var parts: std.ArrayList(store.Source) = .empty;
    for (archive.entries) |entry| {
        var bytes: S = try archive.decode(entry, 1 << 20);
        if (eq(entry.name, "Contents/header.xml")) {
            const mark = "<hh:refList>";
            const at = (std.mem.indexOf(u8, bytes, mark) orelse return error.MissingRefList) + mark.len;
            const last = std.mem.indexOf(u8, bytes, "</hh:refList>") orelse return error.MissingRefList;
            bytes = try std.mem.concat(a, u8, &.{ bytes[0..at], "<hh:numberings><hh:numbering id='1'>" ++ "<hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead><hh:paraHead>^1.</hh:paraHead>" ++
                "<hh:paraHead start='3'>^10.</hh:paraHead></hh:numbering></hh:numberings>" ++
                "<hh:paraProperties><hh:paraPr id='0'><hp:switch xmlns:hp='http://www.hancom.co.kr/hwpml/2011/paragraph'><hp:case hp:required-namespace='http://www.hancom.co.kr/hwpml/2016/paragraph'><hh:heading type='OUTLINE' idRef='1' level='9'/></hp:case>" ++
                "<hp:default><hh:heading type='NONE' level='0'/></hp:default></hp:switch></hh:paraPr>" ++
                "<hh:paraPr id='1' xmlns:alt='http://www.idpf.org/2007/ops'><alt:switch>" ++
                "<alt:case alt:required-namespace='http://www.hancom.co.kr/hwpml/2016/paragraph'><hh:heading type='OUTLINE' idRef='0' level='7'/></alt:case>" ++
                "<alt:default><hh:heading type='NONE' level='0'/></alt:default></alt:switch></hh:paraPr>" ++
                "<hh:paraPr id='2' xmlns:alt='http://www.idpf.org/2007/ops'><alt:switch>" ++
                "<alt:case alt:required-namespace='urn:unsupported'><hh:heading type='OUTLINE' idRef='1' level='8'/></alt:case>" ++
                "<alt:default><hh:heading type='OUTLINE' idRef='1' level='2'/></alt:default></alt:switch></hh:paraPr></hh:paraProperties>", bytes[last..] });
        }
        try parts.append(a, .{ .name = entry.name, .bytes = bytes });
    }
    const result = try round(a, try store.write(a, parts.items, .{}));
    const header = try result.output.decode(result.output.find("Contents/header.xml").?, 1 << 20);
    try expect(has(header, "type=\"OUTLINE\" idRef=\"1\" level=\"9\"") and has(header, "^10.</hh:paraHead>"));
    try expect(has(header, "type=\"OUTLINE\" idRef=\"0\" level=\"7\""));
    try expect(has(header, "type=\"OUTLINE\" idRef=\"1\" level=\"2\"") and !has(header, "type=\"OUTLINE\" idRef=\"1\" level=\"8\""));
}

test "reverse HWPX distinguishes a split table rule from cell diagonals and centres" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const refs = "<hh:borderFills itemCnt='5'>" ++
        "<hh:borderFill id='1' breakCellSeparateLine='1'><hh:backSlash type='NONE' Crooked='0'/></hh:borderFill>" ++
        "<hh:borderFill id='2'><hh:backSlash type='NONE' Crooked='1'/></hh:borderFill>" ++
        "<hh:borderFill id='3' centerLine='HORIZONTAL'><hh:backSlash type='NONE' Crooked='1'/></hh:borderFill>" ++
        "<hh:borderFill id='4'><hh:slash type='NONE' Crooked='2' isCounter='1'/><hh:backSlash type='CENTER' isCounter='1'/></hh:borderFill>" ++
        "<hh:borderFill id='5' centerLine='VERTICAL'><hh:slash type='NONE' Crooked='1'/></hh:borderFill></hh:borderFills>";
    const tbl = start ++ "<hp:tbl id='1' rowCnt='1' colCnt='1' borderFillIDRef='1'>" ++ size ++
        "<hp:tr><hp:tc borderFillIDRef='2'><hp:subList>" ++ start ++ "<hp:t>cell</hp:t>" ++ stop ++
        "</hp:subList><hp:cellAddr colAddr='0' rowAddr='0'/><hp:cellSz width='7200' height='4200'/></hp:tc></hp:tr></hp:tbl>" ++ stop;
    const got = try round(a, try buildWithXml(a, tbl, "", &.{}, .{ .refs = refs }));
    try expect(eq(got.losses, "[]"));
    const h = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
    try expect(std.mem.count(u8, h, "breakCellSeparateLine=\"1\"") == 1);
    try expect(has(h, "centerLine=\"NONE\" breakCellSeparateLine=\"1\"><hh:slash type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/><hh:backSlash type=\"NONE\" Crooked=\"0\""));
    try expect(has(h, "centerLine=\"HORIZONTAL\" breakCellSeparateLine=\"0\""));
    try expect(has(h, "centerLine=\"VERTICAL\" breakCellSeparateLine=\"0\"><hh:slash type=\"NONE\" Crooked=\"1\""));
    try expect(has(h, "<hh:slash type=\"NONE\" Crooked=\"2\" isCounter=\"1\"/><hh:backSlash type=\"CENTER\" Crooked=\"0\" isCounter=\"1\""));
    try expect(std.mem.count(u8, h, "<hh:backSlash type=\"NONE\" Crooked=\"1\"") == 2);
    for ([_]S{
        "breakCellSeparateLine='2'",
        "breakCellSeparateLine='1' centerLine='CROSS'",
        "breakCellSeparateLine='1' shadow='1'",
    }) |bad| {
        const altered = try std.mem.replaceOwned(u8, a, refs, "breakCellSeparateLine='1'", bad);
        const rejected = try round(a, try buildWithXml(a, tbl, "", &.{}, .{ .refs = altered }));
        try expect(has(rejected.losses, "formatting"));
    }
    const shared = try std.mem.replaceOwned(u8, a, tbl, "borderFillIDRef='1'", "borderFillIDRef='2'");
    const ambiguous = try round(a, try buildWithXml(a, shared, "", &.{}, .{ .refs = refs }));
    try expect(has(ambiguous.losses, "formatting"));
}

test "reverse HWPX uses the HWP wire numbers for both diagonal hatch fills" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const refs = "<hh:borderFills itemCnt='2'>" ++
        "<hh:borderFill id='1'><hc:fillBrush><hc:winBrush hatchStyle='BACK_SLASH'/></hc:fillBrush></hh:borderFill>" ++
        "<hh:borderFill id='2'><hc:fillBrush><hc:winBrush hatchStyle='SLASH'/></hc:fillBrush></hh:borderFill></hh:borderFills>";
    const input = try buildWithXml(a, start ++ stop, "", &.{}, .{ .refs = refs });
    const hwp = try @import("hwp5.zig").convert(a, input);
    var file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
    var meta = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/DocInfo"), .{});
    const expected = [_]u32{ 3, 2 };
    var count: usize = 0;
    while (try meta.next()) |record| {
        if (record.tag != 20) continue;
        try expect(count < expected.len and record.payload.len >= 48);
        try std.testing.expectEqual(expected[count], std.mem.readInt(u32, record.payload[44..48], .little));
        count += 1;
    }
    try std.testing.expectEqual(expected.len, count);
    const got = try round(a, input);
    try expect(eq(got.losses, "[]"));
    const xml = try got.output.decode(got.output.find("Contents/header.xml").?, 1 << 20);
    const up = std.mem.indexOf(u8, xml, "hatchStyle=\"BACK_SLASH\"") orelse return error.MissingHatch;
    const down = std.mem.indexOf(u8, xml, "hatchStyle=\"SLASH\"") orelse return error.MissingHatch;
    try expect(up < down);
}

test "reverse HWPX retains a classic section gradient and rejects unrepresented effects" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const p = "<hp:presentation effect=\"none\" soundIDRef=\"\" invertText=\"1\" autoshow=\"0\" showtime=\"0\" applyto=\"WholeDoc\">" ++
        "<hc:fillBrush><hc:gradation type=\"LINEAR\" angle=\"15\" centerX=\"50\" centerY=\"5\" step=\"100\" colorNum=\"2\" stepCenter=\"17\" alpha=\"0\">" ++
        "<hc:color value=\"#127ABC\"/><hc:color value=\"#DE3456\"/></hc:gradation></hc:fillBrush></hp:presentation>";
    const before = start ++ "<hp:secPr>";
    const after = "</hp:secPr><hp:t>구역</hp:t>" ++ stop;
    const got = try round(a, try build(a, before ++ p ++ after, "", &.{}));
    try std.testing.expectEqualStrings("[]", got.losses);
    try expect(has(got.section, p));
    // Exercise the XML writer outside the package fixture arena.
    const native = try @import("hwp5.zig").convert(a, try build(a, before ++ p ++ after, "", &.{}));
    var exported = try @import("root.zig").hwpx(std.testing.allocator, native.bytes);
    defer exported.deinit();
    try std.testing.expectEqualStrings("[]", exported.losses);
    for ([_]S{ "soundIDRef=\"\"", "alpha=\"0\"", "colorNum=\"2\"", "centerX=\"50\"", "#127ABC", "hc:gradation" }, [_]S{ "soundIDRef=\"sound1\"", "alpha=\"1\"", "colorNum=\"1\"", "centerX=\"120\"", "none", "hp:gradation" }) |old, new| {
        const bad = try std.mem.replaceOwned(u8, a, before ++ p ++ after, old, new);
        const result = try round(a, try build(a, bad, "", &.{}));
        try expect(has(result.losses, "formatting") and !has(result.section, "<hp:presentation") and has(result.section, "구역"));
    }
    const prefix = "<ha:HWPApplicationSetting xmlns:ha='http://www.hancom.co.kr/hwpml/2011/app' xmlns:c='urn:oasis:names:tc:opendocument:xmlns:config:1.0'>";
    const left = "<c:config-item-set name='HWPJS.PresentationLayout.v1'><c:config-item name='ExpandedSections' type='string'>";
    const right = "</c:config-item></c:config-item-set>";
    const suffix = "</ha:HWPApplicationSetting>";
    const expanded = prefix ++ left ++ "0" ++ right ++ suffix;
    const edited = try std.mem.replaceOwned(u8, a, before ++ p ++ after, "#127ABC", "#A02F03");
    const layout = try round(a, try buildWithXml(a, edited, "", &.{}, .{ .settings = expanded }));
    try std.testing.expectEqualStrings("[]", layout.losses);
    try expect(has(layout.section, "#A02F03") and !has(layout.section, "#127ABC"));
    try expect(has(try layout.output.decode(layout.output.find("settings.xml").?, 8192), "ExpandedSections\" type=\"string\">0<"));
    for ([_]S{ "0,0", "1", "00", "-1", "1_0", "" }) |bad| {
        const setting = try std.mem.concat(a, u8, &.{ prefix, left, bad, right, suffix });
        const fallback = try round(a, try buildWithXml(a, before ++ p ++ after, "", &.{}, .{ .settings = setting }));
        try expect(has(fallback.losses, "formatting") and has(fallback.section, p));
        try expect(!has(try fallback.output.decode(fallback.output.find("settings.xml").?, 8192), "ExpandedSections"));
    }
    const duplicate = try round(a, try build(a, before ++ p ++ p ++ after, "", &.{}));
    try expect(has(duplicate.losses, "formatting") and !has(duplicate.section, "<hp:presentation"));
}

test "reverse HWPX table ParameterSet keeps names and typed numeric lists on the owning table only" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const before = start ++ "<hp:tbl id=\"1\" rowCnt=\"1\" colCnt=\"1\">" ++ size;
    const after = "<hp:tr><hp:tc><hp:subList>" ++ start ++ "<hp:t>내용</hp:t>" ++ stop ++ "</hp:subList><hp:cellAddr colAddr=\"0\" rowAddr=\"0\"/><hp:cellSz width=\"7200\" height=\"4200\"/></hp:tc></hp:tr></hp:tbl>" ++ stop;
    const set = "<hp:parameterset cnt=\"1\" name=\"539\">";
    const name = set ++ "<hp:stringParam name=\"16384\">표 &amp; 1</hp:stringParam></hp:parameterset>";
    const named = try round(a, try build(a, before ++ name ++ after, "", &.{}));
    try std.testing.expectEqualStrings("[]", named.losses);
    try expect(has(named.section, name));
    for ([_]usize{ 11, 13 }) |count| {
        var list = @import("xml_out.zig").Out{ .a = a };
        try list.print(set ++ "<hp:listParam cnt=\"{d}\" name=\"578\">", .{count});
        for (0..count) |i| {
            const id = 0x4000 + count - i - 1;
            try list.print("<hp:integerParam name=\"{d}\">{d}</hp:integerParam>", .{ id, if (id == 0x4008) @as(i32, -1) else @as(i32, @intCast(i * 98)) });
        }
        try list.raw("</hp:listParam></hp:parameterset>");
        const input = try std.mem.concat(a, u8, &.{ before, list.list.items, after });
        const got = try round(a, try build(a, input, "", &.{}));
        try std.testing.expectEqualStrings("[]", got.losses);
        try expect(has(got.section, list.list.items));
        for ([_]S{ "16384", "578", ">-1<" }, [_]S{ "16385", "579", ">2147483648<" }) |old, new| {
            const bad = try std.mem.replaceOwned(u8, a, input, old, new);
            const result = try round(a, try build(a, bad, "", &.{}));
            try expect(has(result.losses, "formatting") and !has(result.section, "<hp:parameterset") and has(result.section, "내용"));
        }
    }
}

test "reverse HWPX keeps parameters on their group and member and rejects unsafe or conflicting links" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const open = "<hp:parameterset cnt=\"1\" name=\"539\">";
    const close = "</hp:listParam></hp:parameterset>";
    const group = open ++ "<hp:listParam cnt=\"0\" name=\"623\"/></hp:parameterset>";
    const metadata = open ++ "<hp:listParam cnt=\"1\" name=\"12291\"><hp:unsignedintegerParam name=\"28673\">123</hp:unsignedintegerParam>" ++ close;
    const local = open ++ "<hp:listParam cnt=\"2\" name=\"623\"><hp:stringParam name=\"613\">?바로 가기;0;0;0;</hp:stringParam><hp:stringParam name=\"24677\">?바로 가기;0;0;0;</hp:stringParam>" ++ close;
    const remote = open ++ "<hp:listParam cnt=\"1\" name=\"623\"><hp:stringParam name=\"613\">https\\://example.org/abc;1;0;0;</hp:stringParam>" ++ close;
    const input = start ++ "<hp:container id='1'>" ++ size ++ "<hp:rect id='2'>" ++ local ++ "</hp:rect>" ++ group ++ "</hp:container><hp:rect id='3'>" ++ size ++ metadata ++ "</hp:rect><hp:rect id='4'>" ++ size ++ remote ++ "</hp:rect>" ++ stop;
    const result = try round(a, try build(a, input, "", &.{}));
    try std.testing.expectEqualStrings("[]", result.losses);
    try expect(has(result.section, local ++ "</hp:rect>") and has(result.section, group ++ "</hp:container>"));
    try expect(has(result.section, metadata ++ "</hp:rect>") and has(result.section, remote ++ "</hp:rect>"));
    for ([_]S{ "https\\://example.org/abc", "https\\://example.org/abc", "https\\://example.org/abc", "24677\">?바로", "24677\">?바로", "<hp:listParam cnt=\"0\" name=\"623\"/>" }, [_]S{ "javascript\\:alert(1)", "file\\://remote", "http\\://unknown;0", "24677\">?다른", "613\">?바로", "<hp:listParam cnt=\"1\" name=\"623\"/>" }) |old, new| {
        const bad = try std.mem.replaceOwned(u8, a, input, old, new);
        const rejected = try round(a, try build(a, bad, "", &.{}));
        try expect(has(rejected.losses, "formatting") and has(rejected.section, metadata) and !has(rejected.section, "javascript"));
        try std.testing.expectEqual(@as(usize, 3), std.mem.count(u8, rejected.section, "<hp:parameterset "));
    }
}

const font_refs = "<hh:fontfaces itemCnt='2'><hh:fontface lang='HANGUL' fontCnt='2'>" ++
    "<hh:font id='0' face='Plain' type='TTF' isEmbedded='0'/>" ++
    "<hh:font id='5' face='FamilyA' type='TTF' isEmbedded='1' binaryItemIDRef='font-A'/></hh:fontface>" ++
    "<hh:fontface lang='LATIN' fontCnt='1'><hh:font id='0' face='FamilyB' type='TTF'>" ++
    "<hh:substFont face='FamilyA' type='TTF' isEmbedded='true' binaryItemIDRef='font-A'/>" ++
    "</hh:font></hh:fontface></hh:fontfaces>";
const font_manifest = "<opf:item id='font-A' href='BinData/font-A.ttf' media-type='application/x-font-ttf' isEmbeded='1'/>";
const font_path = "BinData/font-A.ttf";

// Only the directory and table extents matter for opaque data preservation.
fn fontData() [104]u8 {
    var b: [104]u8 = @splat(0);
    b[1] = 1;
    b[5] = 2;
    @memcpy(b[12..16], "head");
    b[23] = 44;
    b[27] = 54;
    @memcpy(b[28..32], "cmap");
    b[39] = 100;
    b[43] = 4;
    return b;
}

test "reverse HWPX carries one TTF for distinct primary and substitute slots with warning" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const data = fontData();
    const original = try buildWithXml(a, start ++ "<hp:t>본문</hp:t>" ++ stop, font_manifest, &.{.{ .name = font_path, .bytes = &data }}, .{ .refs = font_refs });
    const got = try round(a, original);
    try expect(has(got.losses, "\"kind\":\"formatting\",\"count\":2"));
    try expect(has(got.losses, "\"embeddedFontLinks\":2,\"storedFontLinks\":2"));
    try expect(eq(&data, try got.output.decode(got.output.find(font_path).?, 1024)));
    const manifest = try got.output.decode(got.output.find("Contents/content.hpf").?, 65536);
    try expect(std.mem.count(u8, manifest, "id=\"font-A\" href=\"BinData/font-A.ttf\" media-type=\"application/x-font-ttf\" isEmbeded=\"1\"") == 1);
    const header = try got.output.decode(got.output.find("Contents/header.xml").?, 65536);
    try expect(std.mem.count(u8, header, "isEmbedded=\"1\" binaryItemIDRef=\"font-A\"") == 2);
    try expect(has(header, "<hh:font id=\"1\" face=\"FamilyA\" type=\"TTF\" isEmbedded=\"1\""));
    try expect(has(header, "<hh:substFont face=\"FamilyA\" type=\"TTF\" isEmbedded=\"1\""));
    try expect(has(header, "face=\"FamilyB\" type=\"TTF\" isEmbedded=\"0\""));
    try expect(has(got.section, "본문"));
}

test "reverse HWPX skips external, unsafe or malformed font data without masking formatting loss" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const data = fontData();
    var bad = data;
    bad[36] = 0xff;
    const external = "<opf:item id='font-A' href='https://example.invalid/font-A.ttf' media-type='font/ttf' isEmbeded='0'/>";
    const different = "<opf:item id='font-A' href='BinData/font-A.ttf' media-type='application/octet-stream' isEmbeded='1'/>";
    const nested = "<opf:item id='font-A' href='BinData/dir/font-A.ttf' media-type='font/ttf' isEmbeded='1'/>";
    for ([_]S{ "", external, different, nested, font_manifest, font_manifest }, 0..) |manifest, i| {
        const parts = [_]store.Source{.{ .name = if (i == 3) "BinData/dir/font-A.ttf" else font_path, .bytes = switch (i) {
            4 => &bad,
            5 => data[0..8],
            else => &data,
        } }};
        const input = try buildWithXml(a, start ++ stop, manifest, if (i < 2) &.{} else &parts, .{ .refs = font_refs });
        const got = try round(a, input);
        try expect(has(got.losses, "\"embeddedFontLinks\":2,\"storedFontLinks\":0"));
        const header = try got.output.decode(got.output.find("Contents/header.xml").?, 65536);
        try expect(!has(header, "isEmbedded=\"1\""));
        for (got.output.entries) |part| try expect(!std.mem.endsWith(u8, part.name, ".ttf"));
    }
}

test "reverse HWPX rejects stale font slots and damaged or conflicting bindings atomically" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const data = fontData();
    const input = try buildWithXml(a, start ++ stop, font_manifest, &.{.{ .name = font_path, .bytes = &data }}, .{ .refs = font_refs });
    const source = try @import("hwp5.zig").convert(a, input);
    const file = try @import("../cfb/reader.zig").File.open(a, source.bytes, .{ .strict = true });
    const name = @import("embedded_fonts.zig").stream_name;
    const stream = try file.readStream(a, "/" ++ name);
    const info = try file.readStream(a, "/DocInfo");
    const first = std.mem.indexOf(u8, info, "F\x00a\x00m\x00i\x00l\x00y\x00A\x00").?;
    for (0..8) |mode| {
        const meta = try a.dupe(u8, info);
        const b = try a.dupe(u8, stream);
        const link = b.len - 32 - 37 * 2;
        switch (mode) {
            0 => meta[first] = 'X',
            1 => b[link - 1] ^= 1,
            2 => @memcpy(b[link + 37 ..][0..37], b[link..][0..37]),
            3 => b[link] = 7,
            4 => b[link + 4] = 2,
            5 => b[5] = '"',
            6 => b[link + 3] = 2,
            7 => b[2] = 1,
            else => unreachable,
        }
        if (mode >= 2) std.crypto.hash.sha2.Sha256.hash(b[0 .. b.len - 32], b[b.len - 32 ..][0..32], .{});
        const cfb = try writer.write(a, &.{
            .{ .name = "Root Entry", .kind = 5 },
            .{ .name = "FileHeader", .parent = 0, .content = try file.readStream(a, "/FileHeader") },
            .{ .name = "DocInfo", .parent = 0, .content = meta },
            .{ .name = "BodyText", .parent = 0, .kind = 1 },
            .{ .name = "Section0", .parent = 3, .content = try file.readStream(a, "/BodyText/Section0") },
            .{ .name = name, .parent = 0, .content = b },
        }, .{});
        const converted = try @import("root.zig").hwpx(a, cfb);
        try expect(has(converted.losses, "formatting"));
        const result = try zip.open(a, converted.bytes, .{});
        const header = try result.decode(result.find("Contents/header.xml").?, 65536);
        try expect(result.find(font_path) == null and !has(header, "isEmbedded=\"1\""));
    }
}

test "reverse HWPX keeps signed and unsigned style language IDs through another HWP export" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const refs = "<hh:styles itemCnt='5'><hh:style id='0' langID='65283'/><hh:style id='1' langID='-253'/>" ++
        "<hh:style id='2' langID='-32768'/><hh:style id='3' langID='65535'/><hh:style id='4'/></hh:styles>";
    const input = try buildWithXml(a, start ++ "<hp:t>Body</hp:t>" ++ stop, "", &.{}, .{ .refs = refs });
    const hwp = try @import("hwp5.zig").convert(a, input);
    const xml = try @import("root.zig").hwpx(a, hwp.bytes);
    const again = try @import("hwp5.zig").convert(a, xml.bytes);
    for ([_]S{ hwp.bytes, again.bytes }) |wire| {
        const file = try @import("../cfb/reader.zig").File.open(a, wire, .{ .strict = true });
        var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/DocInfo"), .{});
        const expected = [_]i16{ -253, -253, -32768, -1, 1042 };
        var index: usize = 0;
        while (try it.next()) |r| if (r.tag == 26) {
            try expect(index < expected.len and r.payload.len >= 6);
            try expect(std.mem.readInt(i16, r.payload[r.payload.len - 6 ..][0..2], .little) == expected[index]);
            index += 1;
        };
        try expect(index == expected.len);
    }
}

test "reverse HWPX keeps drawing outline and shadow transparency separate on wire and in XML" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const rect = start ++ "<hp:rect id='99' instid='57'>" ++ size ++
        "<hp:rotationInfo angle='0' rotateimage='0'/><hp:lineShape color='#E72E4D' width='300' style='SOLID' alpha='53'/>" ++
        "<hc:fillBrush><hc:winBrush faceColor='#00AA55' hatchColor='#FFFFFFFF' alpha='23'/></hc:fillBrush>" ++
        "<hp:shadow type='PARELLEL_RIGHTBOTTOM' color='#136BD8' offsetX='630' offsetY='640' alpha='181'/></hp:rect>" ++ stop;
    const input = try build(a, rect, "", &.{});
    const first = try @import("hwp5.zig").convert(a, input);
    const file = try @import("../cfb/reader.zig").File.open(a, first.bytes, .{ .strict = true });
    var it = @import("../hwp5/record.zig").Iterator.init(try file.readStream(a, "/BodyText/Section0"), .{});
    const data = while (try it.next()) |rec| {
        if (rec.tag == 76) break rec.payload;
    } else return error.MissingShape;
    try expect(std.mem.endsWith(u8, data, &.{ 57, 0, 0, 0, 53, 181 }));
    const got = try round(a, input);
    try expect(eq(got.losses, "[]") and has(got.section, "rotateimage=\"0\""));
    const line = std.mem.indexOf(u8, got.section, "<hp:lineShape ") orelse return error.MissingLine;
    const stop_line = std.mem.indexOfPos(u8, got.section, line, "/>") orelse return error.MissingLine;
    try expect(has(got.section[line..stop_line], "alpha=\"53\""));
    try expect(has(got.section, "alpha=\"23\"") and has(got.section, "offsetY=\"640\" alpha=\"181\""));
}

test "reverse HWPX carries document properties and preview text through the native summary" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const meta =
        \\<dc:title>제목 &amp; &#x1f680;</dc:title><opf:meta name="subject">주제</opf:meta>
        \\<opf:meta name="creator">가</opf:meta><opf:meta name="lastsaveby">나</opf:meta><opf:meta name="keyword">한글</opf:meta>
        \\<opf:meta name="description">하나&#10;둘</opf:meta><opf:meta name="CreatedDate">2020-02-29T01:02:03Z</opf:meta>
        \\<opf:meta name="ModifiedDate">2026-12-30T01:02:03Z</opf:meta>
    ;
    const text = "첫 줄\r\n다음 \u{1f680}";
    const input = try buildWithXml(a, "<hp:p><hp:run><hp:t>본문</hp:t></hp:run></hp:p>", "", &.{.{ .name = "Preview/PrvText.txt", .bytes = text }}, .{ .metadata = meta });
    const result = try round(a, input);
    const data = try result.output.decode(result.output.find("Contents/content.hpf").?, 1 << 20);
    for ([_]S{ "제목 &amp; \u{1f680}", ">가<", ">나<", ">주제<", ">한글<", "하나", "둘", "2020-02-29T01:02:03Z", "2026-12-30T01:02:03Z" }) |field| try expect(has(data, field));
    try expect(eq(text, try result.output.decode(result.output.find("Preview/PrvText.txt").?, 1024)));
    try expect(has(result.section, "본문"));
}

test "reverse HWPX keeps literal dates, normalizes physical line endings and checks preview CRC" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const meta =
        "<dc:title> A\r\nB\rC&#13;D </dc:title><opf:meta name=\"date\">한글 날짜</opf:meta>" ++
        "<opf:meta name=\"CreatedDate\">2023-02-29T12:00:00Z</opf:meta>" ++
        "<opf:meta name=\"ModifiedDate\">2024-01-01T12:00:00+09:00</opf:meta>";
    const png = "\x89\x50\x4e\x47\x0d\x0a\x1a\x0a\x00\x00\x00\x0d\x49\x48\x44\x52\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90\x77\x53\xde\x00\x00\x00\x0c\x49\x44\x41\x54\x78\x9c\x63\x60\xf8\xcf\x00\x00\x02\x02\x01\x00\x7b\x09\x81\x78\x00\x00\x00\x00\x49\x45\x4e\x44\xae\x42\x60\x82";
    const key = "Preview/PrvImage.png";
    for ([_]bool{ false, true }) |corrupt| {
        const bytes = try a.dupe(u8, png);
        if (corrupt) bytes[bytes.len - 1] ^= 1;
        const input = try buildWithXml(a, "<hp:p><hp:run><hp:t>본문</hp:t></hp:run></hp:p>", "", &.{
            .{ .name = key, .bytes = bytes }, .{ .name = "Preview/PrvText.txt", .bytes = "\xff" },
        }, .{ .metadata = meta });
        const result = try round(a, input);
        const data = try result.output.decode(result.output.find("Contents/content.hpf").?, 1 << 20);
        try expect(has(data, "> A&#10;B&#10;C&#13;D <") and has(data, ">한글 날짜<"));
        try expect(!has(data, "CreatedDate") and !has(data, "ModifiedDate"));
        try expect(eq("", try result.output.decode(result.output.find("Preview/PrvText.txt").?, 1024)));
        try expect((result.output.find(key) == null) == corrupt);
        if (!corrupt) try expect(eq(png, try result.output.decode(result.output.find(key).?, 1024)));
    }
}

test "reverse HWPX compensates verified inline shadow spacing once and ignores stale shape bindings" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const xml = start ++ "<hp:rect id='75' instid='7'><hp:orgSz width='16401' height='2313'/><hp:lineShape alpha='53' width='300' style='SOLID'/>" ++
        "<hp:shadow type='PARELLEL_RIGHTBOTTOM' color='#136BD8' offsetX='630' offsetY='640' alpha='181'/>" ++
        "<hp:sz width='16401' height='2313'/><hp:pos treatAsChar='1'/><hp:outMargin bottom='400'/></hp:rect>" ++ stop;
    const input = try build(a, xml, "", &.{});
    const h = try @import("hwp5.zig").convert(a, input);
    const file = try @import("../cfb/reader.zig").File.open(a, h.bytes, .{ .strict = true });
    const body = try file.readStream(a, "/BodyText/Section0");
    const marker = std.mem.lastIndexOf(u8, body, " osg").?;
    try expect(std.mem.readInt(i16, body[marker + 30 ..][0..2], .little) == 1230);
    try expect(std.mem.readInt(i16, body[marker + 34 ..][0..2], .little) == 1640);
    const got = try round(a, input);
    try expect(has(got.section, "right=\"0\" top=\"0\" bottom=\"400\""));
    try expect(has(got.section, "bottom=\"400\""));
    const again = try @import("root.zig").hwpx(a, h.bytes);
    const third = try @import("hwp5.zig").convert(a, again.bytes);
    const again_file = try @import("../cfb/reader.zig").File.open(a, third.bytes, .{ .strict = true });
    const again_body = try again_file.readStream(a, "/BodyText/Section0");
    const next = std.mem.lastIndexOf(u8, again_body, " osg").?;
    try expect(std.mem.readInt(i16, again_body[next + 34 ..][0..2], .little) == 1640);
    const stale = try a.dupe(u8, body);
    std.mem.writeInt(i16, stale[marker + 34 ..][0..2], 1840, .little);
    const changed = try @import("../cfb/stream_replace.zig").rebuildExact(a, &file, "/BodyText/Section0", stale, .{});
    const edited = try @import("root.zig").hwpx(a, changed);
    const edited_zip = try zip.open(a, edited.bytes, .{});
    const edited_body = try edited_zip.decode(edited_zip.find(section_name).?, 1 << 20);
    try expect(has(edited_body, "bottom=\"1840\""));
    for ([_]S{ "treatAsChar='0'", "treatAsChar='1'" }, 0..) |flag, i| {
        var other = try std.mem.replaceOwned(u8, a, xml, "treatAsChar='1'", flag);
        if (i == 1) other = try std.mem.replaceOwned(u8, a, other, "bottom='400'", "bottom='32760'");
        const doc = try @import("hwp5.zig").convert(a, try build(a, other, "", &.{}));
        const f = try @import("../cfb/reader.zig").File.open(a, doc.bytes, .{ .strict = true });
        const stream = try f.readStream(a, "/BodyText/Section0");
        const j = std.mem.lastIndexOf(u8, stream, " osg").?;
        try expect(std.mem.readInt(i16, stream[j + 30 ..][0..2], .little) == 0);
        try expect(std.mem.readInt(i16, stream[j + 34 ..][0..2], .little) == (if (i == 1) @as(i16, 32760) else 400));
    }
}

const preview_version = "<v:HCFVersion xmlns:v='http://www.hancom.co.kr/hwpml/2011/version' major='5' minor='0' patch='0' revision='0' os='1' xmlVersion='1.1' tagetApplication='WORDPROCESSOR' application='Hancom Office Hangul' appVersion='";
const old_preview_version = preview_version ++ "9, 1, 0, 2172 WIN32LE'/>";
const empty_preview_version = preview_version ++ "11, 0, 0, 3524 WIN32LE'/>";
const preview_image_path = "Preview/PrvImage.png";
const preview_text_path = "Preview/PrvText.txt";

test "reverse HWPX preview validates legacy Unicode against the selected document" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const body = start ++ "<hp:t>여러&#160;줄을 </hp:t><hp:t>조합하는 중에도 문장을 보존합니다</hp:t>" ++ stop;
    const text = "여러 줄을 조합하는\n중에도 문장을 보존합니다";
    const good = comptime std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(text));
    const stale = std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("다른 문서의 미리보기는 가져오지 않습니다"));
    for ([_]struct { data: S, version: ?S = old_preview_version, want: S = "" }{
        .{ .data = good, .want = text },
        .{ .data = good, .version = null },
        .{ .data = stale },
        .{ .data = good[0 .. good.len - 1] },
        .{ .data = good ++ "\x00\xd8" },
        .{ .data = good ++ "\x01\x00" },
        .{ .data = "\xff\xfe" ++ good, .version = null, .want = text },
        .{ .data = "독립된 UTF-8 미리보기", .want = "독립된 UTF-8 미리보기" },
    }) |item| {
        const input = try buildWithColors(a, body, "", &.{.{ .name = preview_text_path, .bytes = item.data }}, item.version);
        const result = try round(a, input);
        try std.testing.expectEqualStrings(item.want, try result.output.decode(result.output.find(preview_text_path).?, 1024));
    }
}

test "reverse HWPX preview recovers only an empty grayscale alpha placeholder with two bad checksums" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const broken = "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x04\x00\x00\x00\xb5\x1c\x0c\x02\x00\x00\x00\x0bIDAT\x78\x9c\x63\x64\x60\x00\x00\x00\x05\x00\x01\x6f\x68\x67\xbc\x00\x00\x00\x00IEND\xae\x42\x60\x82";
    const corrected = try a.dupe(u8, broken);
    std.mem.writeInt(u32, corrected[48..52], std.hash.Adler32.hash("\x01\x00\x00"), .big);
    std.mem.writeInt(u32, corrected[52..56], std.hash.Crc32.hash(corrected[37..52]), .big);
    const badEnd = try a.dupe(u8, broken);
    badEnd[67] ^= 1;
    const visible = try a.dupe(u8, broken);
    visible[45] = 0x60;
    visible[46] = 0x04;
    const one = try a.dupe(u8, broken);
    @memcpy(one[48..52], corrected[48..52]);
    for ([_]struct { data: S, version: ?S = empty_preview_version, ok: bool = false }{ .{ .data = broken, .ok = true }, .{ .data = broken, .version = null }, .{ .data = badEnd }, .{ .data = visible }, .{ .data = one }, .{ .data = broken[0..67] }, .{ .data = corrected, .ok = true } }) |item| {
        const result = try round(a, try buildWithColors(a, start ++ stop, "", &.{.{ .name = preview_image_path, .bytes = item.data }}, item.version));
        const entry = result.output.find(preview_image_path);
        try expect((entry != null) == item.ok);
        if (entry) |v| try expect(eq(corrected, try result.output.decode(v, 1024)));
    }
}

test "reverse HWPX preview transcodes a complete JFIF but rejects truncated or ambiguous colour" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const q = [_]u8{ 255, 219, 0, 67, 0 } ++ @as([64]u8, @splat(8));
    const h = [_]u8{ 255, 196, 0, 38, 0, 1 } ++ @as([15]u8, @splat(0)) ++ .{ 1, 16, 1 } ++ @as([15]u8, @splat(0)) ++ .{0};
    const sof = [_]u8{ 255, 192, 0, 11, 8, 0, 1, 0, 1, 1, 1, 17, 0 };
    const scan = [_]u8{ 255, 218, 0, 8, 1, 1, 0, 0, 63, 0, 0x5f };
    const jfif = [_]u8{ 255, 216, 255, 224, 0, 16 } ++ "JFIF\x00".* ++ .{ 1, 2, 0, 0, 1, 0, 1, 0, 0 };
    const tail = q ++ h ++ sof ++ scan ++ .{ 255, 217 };
    const data = jfif ++ tail;
    const app = jfif ++ .{ 255, 225, 0, 8 } ++ "Exif\x00\x00".* ++ tail;
    for ([_]S{ &data, data[0 .. data.len - 1], &app, &(data ++ .{0}) }, 0..) |bytes, i| {
        const result = try round(a, try build(a, start ++ stop, "", &.{.{ .name = preview_image_path, .bytes = bytes }}));
        const entry = result.output.find(preview_image_path);
        try expect((entry != null) == (i == 0));
        if (entry) |v| {
            const png = try result.output.decode(v, 1024);
            const got = try @import("../image/png/pixels.zig").inspect(a, png, .{});
            try expect(got.reconstructed_crc32 == std.hash.Crc32.hash("\x81\x81\x81"));
        }
    }
}

test "reverse HWPX unzoned clocks survive without inventing UTC and ignore a stale or corrupt copy" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const local = "2008-09-16 09:00:00";
    const nbsp = "2016-02-29\u{a0}17:20:19";
    const utc = "2025-12-28T04:29:55Z";
    for ([_]struct { created: S, modified: S, copy: bool = true }{
        .{ .created = local, .modified = nbsp },
        .{ .created = utc, .modified = local },
        .{ .created = local, .modified = utc },
        .{ .created = "2023-02-29 06:01:00", .modified = "2024-01-01T12:00:00+09:00", .copy = false },
    }) |pair| {
        const meta = try std.fmt.allocPrint(a, "<dc:title>자료</dc:title><opf:meta name='CreatedDate'>{s}</opf:meta><opf:meta name='ModifiedDate'>{s}</opf:meta>", .{ pair.created, pair.modified });
        const input = try buildWithXml(a, start ++ stop, "", &.{}, .{ .metadata = meta });
        const hwp = try @import("hwp5.zig").convert(a, input);
        const file = try @import("../cfb/reader.zig").File.open(a, hwp.bytes, .{ .strict = true });
        const summary_bytes = try file.readStream(a, "/\x05HwpSummaryInformation");
        const doc = try @import("../hwp5/summary/parser.zig").Document.parse(a, summary_bytes, 1024);
        var clocks = [_]bool{ false, false };
        for (doc.properties) |row| if (row.id == 12 or row.id == 13) {
            clocks[row.id - 12] = true;
        };
        try expect(clocks[0] == eq(utc, pair.created) and clocks[1] == eq(utc, pair.modified));
        const got = try round(a, input);
        const output = try got.output.decode(got.output.find("Contents/content.hpf").?, 1 << 20);
        try expect(has(output, pair.created) == pair.copy and has(output, pair.modified) == pair.copy);
        const index = try file.findExact("/HWPJS.LocalTimes.v1");
        try expect((index != null) == pair.copy);
        if (index) |id| {
            const raw = file.entries[id].content;
            for ([_]bool{ true, false }) |damage| {
                const nodes = try file.toNodes(a);
                for (nodes) |*node| {
                    if (damage and eq(node.name, "HWPJS.LocalTimes.v1")) {
                        const corrupted = try a.dupe(u8, raw);
                        corrupted[corrupted.len - 1] ^= 1;
                        node.content = corrupted;
                    }
                    if (!damage and eq(node.name, "\x05HwpSummaryInformation")) {
                        const changed = try a.dupe(u8, summary_bytes);
                        const off = std.mem.indexOf(u8, changed, std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("자료"))).?;
                        changed[off] ^= 1;
                        node.content = changed;
                    }
                }
                const updated = try writer.write(a, nodes, .{});
                const back = try @import("root.zig").hwpx(a, updated);
                const archive = try zip.open(a, back.bytes, .{});
                const content = try archive.decode(archive.find("Contents/content.hpf").?, 1 << 20);
                try expect(!has(content, local) and !has(content, nbsp));
                try expect(has(content, utc) == (clocks[0] or clocks[1]));
            }
        }
    }
}

test "reverse HWPX tracking descriptor is bound to an unchanged history-free configuration" {
    const opts = @import("tracking_options.zig");
    const Records = @import("tracking_records.zig").Records;
    var data: [1032]u8 = @splat(0);
    data[0] = 56;
    var records = Records{ .configuration = &data };
    try expect(opts.matchesDescriptor(opts.descriptor_bytes, &records));
    try expect(!opts.matchesDescriptor(opts.descriptor_bytes ++ "x", &records));
    try expect(!opts.matchesDescriptor(opts.descriptor_bytes, &.{}));
    records.enabled = true;
    try expect(!opts.matchesDescriptor(opts.descriptor_bytes, &records));
    records.enabled = false;
    records.invalid = true;
    try expect(!opts.matchesDescriptor(opts.descriptor_bytes, &records));
    records.invalid = false;
    data[0] = 60;
    try expect(!opts.matchesDescriptor(opts.descriptor_bytes, &records));
    data[0] = 56;
    data[1031] = 1;
    try expect(!opts.matchesDescriptor(opts.descriptor_bytes, &records));
}
