//! The public archive is an existing physical 2x3 grid, before its merge operation.
const std = @import("std");
const t = std.testing;
const a = t.allocator;
const editor = @import("editor_session.zig");
const History = @import("editor_history.zig").History;
const image = @import("image_insert.zig");
const placement = @import("inline_object_placement.zig");
const png = @embedFile("../hwp5/chart/test_fixtures/create-transport-bars-64.png");
const object = "\xef\xbf\xbc";

fn fixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/hwpx-table-merge.hwpx", a, .limited(2 * 1024 * 1024));
}

fn replace(input: []const u8, old: []const u8, new: []const u8) ![]u8 {
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    const section = &s.sections[0];
    const xml = try std.mem.replaceOwned(u8, a, section.tree.source, old, new);
    defer a.free(xml);
    try t.expect(!std.mem.eql(u8, xml, section.tree.source));
    return @import("../zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = section.entry_index, .bytes = xml }}, .{});
}

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn request(s: *editor.Session, h: *History, serial: *[20]u8) !image.Request {
    return requestAt(s, h, serial, 2, 3);
}

fn requestAt(s: *editor.Session, h: *History, serial: *[20]u8, paragraph: u32, unit: u32) !image.Request {
    const before = try s.save();
    defer a.free(before);
    var obs = try placement.current(s, .{ .section = 0, .paragraph = paragraph }, .{
        .session = "s1",
        .revision = h.revision(),
        .serial = try std.fmt.bufPrint(serial, "{d}", .{s.mutation_serial}),
    });
    errdefer obs.deinit(a);
    try t.expect(obs.owner.kind == .sourceCell);
    return .{ .expected_source_sha256 = digest(before), .target = .{ .section = 0, .paragraph = paragraph, .owner = obs.owner, .unit = unit, .expected_text = obs.text }, .width = 1200, .height = 900, .image = png };
}

fn apply(s: *editor.Session, h: *History, r: *const image.Request) !bool {
    return h.apply(s, .{ .kind = .image_insert, .section = 0, .paragraph = r.target.paragraph, .start = r.target.unit, .deleted = 0, .inserted = "", .image_insert = r });
}

fn same(s: *editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try t.expectEqualSlices(u8, expected, bytes);
}

fn check(s: *editor.Session, text: []const u8) !void {
    return checkAt(s, text, 3);
}

fn checkAt(s: *editor.Session, text: []const u8, unit: u32) !void {
    const current = try s.anchorText(0, 2);
    defer a.free(current);
    try t.expectEqualStrings(text, current);
    const sibling = try s.anchorText(0, 3);
    defer a.free(sibling);
    try t.expectEqualStrings("첫 행의 문단", sibling);
    const sites = try @import("picture_display_sites.zig").read(a, s, 0);
    defer a.free(sites);
    try t.expectEqual(@as(usize, 1), sites.len);
    const site = sites[0];
    try t.expect(site.state == .located and site.paragraph == 2 and site.anchor_unit == unit);
    const bytes = try @import("picture_source_bytes.zig").read(a, s, 0, site.picture_node, 1024 * 1024);
    defer a.free(bytes);
    try t.expectEqualSlices(u8, png, bytes);
}

test "live image HX source cell real wire, owner and text checks, save reopen undo stale redo" {
    const input = try fixture();
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    const r = try request(&s, &h, &serial);
    defer a.free(r.target.expected_text);
    try t.expectEqualStrings("첫 행", r.target.expected_text);
    const o = r.target.owner.?;
    const wire = try std.json.Stringify.valueAlloc(a, .{ .target = .{
        .section = 0,
        .paragraph = 2,
        .unit = 3,
        .affinity = "forward",
        .expected_text = r.target.expected_text,
        .owner = .{ .kind = "sourceCell", .binding = o.binding, .table_node = o.table_node.?, .list_node = o.list_node.? },
    }, .width = r.width, .height = r.height }, .{});
    defer a.free(wire);
    const parse = @import("image_insert_request.zig").parse;
    var parsed = try parse(a, wire, png, r.expected_source_sha256);
    defer parsed.deinit();
    const internal = try std.mem.replaceOwned(u8, a, wire, "\"unit\":3", "\"unit\":3,\"physical_paragraph\":21");
    defer a.free(internal);
    try t.expectError(error.UnsupportedPictureInsertionHost, parse(a, internal, png, r.expected_source_sha256));
    const rev = h.revision();
    var bad = r;
    bad.target.owner.?.list_node = o.list_node.? + 1;
    try t.expectError(error.SourceBindingMismatch, apply(&s, &h, &bad));
    bad = r;
    bad.target.owner.?.table_node = o.table_node.? + 1;
    try t.expectError(error.SourceBindingMismatch, apply(&s, &h, &bad));
    bad = r;
    bad.target.expected_text = "다른글";
    try t.expectError(error.SourceBindingMismatch, apply(&s, &h, &bad));
    bad = r;
    bad.target.owner.?.binding.serial = "999";
    try t.expectError(error.StaleInlineObjectOwner, apply(&s, &h, &bad));
    bad = r;
    bad.target.owner.?.kind = .createdCell;
    try t.expectError(error.UnsupportedPictureInsertionHost, apply(&s, &h, &bad));
    bad = r;
    bad.expected_source_sha256[0] ^= 1;
    try t.expectError(error.SourceHashMismatch, apply(&s, &h, &bad));
    try t.expectEqual(rev, h.revision());
    try same(&s, input);
    try t.expect(try apply(&s, &h, &parsed.request));
    try check(&s, "첫 행" ++ object);
    const saved = try s.save();
    defer a.free(saved);
    var fresh = try editor.open(a, saved, .{});
    defer fresh.deinit();
    try check(&fresh, "첫 행" ++ object);
    try same(&fresh, saved);
    try t.expect(try h.undo(&s));
    try same(&s, input);
    try t.expectError(error.StaleInlineObjectOwner, apply(&s, &h, &r));
    try t.expect(try h.redo(&s));
    try same(&s, saved);
}

test "live image HX source cell current escaped text preserves UTF16 boundaries after a real edit" {
    const input = try fixture();
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    try t.expect(try h.apply(&s, .{ .section = 0, .paragraph = 2, .start = 1, .deleted = 0, .inserted = "😀&" }));
    var serial: [20]u8 = undefined;
    const r = try request(&s, &h, &serial);
    defer a.free(r.target.expected_text);
    try t.expectEqualStrings("첫😀& 행", r.target.expected_text);
    var split = r;
    split.target.unit = 2;
    try t.expectError(error.InvalidPictureInsertionPosition, apply(&s, &h, &split));
    try t.expect(try apply(&s, &h, &r));
    try check(&s, "첫😀" ++ object ++ "& 행");
}

test "live image HX source cell only removes selected and enclosing body caches" {
    const input = try fixture();
    defer a.free(input);
    const cache = "<hp:linesegarray><hp:lineseg textpos=\"0\" vertpos=\"0\" vertsize=\"1000\" textheight=\"1000\" baseline=\"800\" spacing=\"0\" horzpos=\"0\" horzsize=\"12000\" flags=\"3\"/></hp:linesegarray>";
    const cached = try replace(input, "</hp:p>", cache ++ "</hp:p>");
    defer a.free(cached);
    var s = try editor.open(a, cached, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    const r = try request(&s, &h, &serial);
    defer a.free(r.target.expected_text);
    try t.expect(try apply(&s, &h, &r));
    try check(&s, "첫 행" ++ object);
    const xml = s.sections[0].tree.source;
    try t.expectEqual(@as(usize, 5), std.mem.count(u8, xml, cache));
    try t.expect(std.mem.indexOf(u8, xml, "첫 행의 문단</hp:t></hp:run>" ++ cache) != null);
    try t.expect(try h.undo(&s));
    try same(&s, cached);
}

fn sizeBoundary(input: []const u8, width: u32, height: u32) !void {
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    var r = try request(&s, &h, &serial);
    defer a.free(r.target.expected_text);
    const rev = h.revision();
    r.width = width + 1;
    try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &r));
    try t.expectEqual(rev, h.revision());
    try same(&s, input);
    r.width = width;
    r.height = height + 1;
    try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &r));
    try t.expectEqual(rev, h.revision());
    try same(&s, input);
    r.height = height;
    try t.expect(try apply(&s, &h, &r));
    try check(&s, "첫 행" ++ object);
}

test "live image HX source cell width and unsplit page height use only active margins" {
    const input = try fixture();
    defer a.free(input);
    try sizeBoundary(input, 12000, 42520);
    const inset = try replace(input, "<hp:inMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"", "<hp:inMargin left=\"0\" right=\"0\" top=\"100\" bottom=\"200\"");
    defer a.free(inset);
    try sizeBoundary(inset, 12000, 42220);
    const table = try replace(input, "<hp:inMargin left=\"0\" right=\"0\"", "<hp:inMargin left=\"120\" right=\"180\"");
    defer a.free(table);
    const dormant = try replace(table, "<hp:cellMargin left=\"0\" right=\"0\"", "<hp:cellMargin left=\"700\" right=\"200\"");
    defer a.free(dormant);
    try sizeBoundary(dormant, 11700, 42520);
    const custom = try replace(dormant, "hasMargin=\"0\"", "hasMargin=\"1\"");
    defer a.free(custom);
    try sizeBoundary(custom, 11100, 42520);
}

test "live image HX text cell grows from its active vertical insets" {
    const input = try fixture();
    defer a.free(input);
    const inset = try replace(input, "<hp:inMargin left=\"0\" right=\"0\" top=\"0\" bottom=\"0\"", "<hp:inMargin left=\"0\" right=\"0\" top=\"1200\" bottom=\"2000\"");
    defer a.free(inset);
    try sizeBoundary(inset, 12000, 42520 - 3200);

    // The stored row is shorter than its insets; the content still makes it taller.
    const short = try replace(inset, "bottom=\"2000\"", "bottom=\"2001\"");
    defer a.free(short);
    try sizeBoundary(short, 12000, 42520 - 3201);

    // The insets alone fill the page.
    const full = try replace(inset, "top=\"1200\" bottom=\"2000\"", "top=\"12000\" bottom=\"30520\"");
    defer a.free(full);
    var s = try editor.open(a, full, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    var r = try request(&s, &h, &serial);
    defer a.free(r.target.expected_text);
    const rev = h.revision();
    try t.expectError(error.InvalidCellInsetsInnerBox, apply(&s, &h, &r));
    try t.expectEqual(rev, h.revision());
    try same(&s, full);
}

test "live image HX source cell protected, linked, overlapping, extra paragraph and unknown cache stay closed" {
    const input = try fixture();
    defer a.free(input);
    const Case = struct { old: []const u8, new: []const u8, err: anyerror };
    const unsupported = error.UnsupportedPictureInsertionHost;
    const protected = error.ProtectedInlineObjectOwner;
    for ([_]Case{
        .{ .old = "lock=\"0\"", .new = "lock=\"1\"", .err = protected },
        .{ .old = "hasMargin=\"0\" protect=\"0\"", .new = "hasMargin=\"0\" protect=\"1\"", .err = protected },
        .{ .old = "heightRelTo=\"ABSOLUTE\" protect=\"0\"", .new = "heightRelTo=\"ABSOLUTE\" protect=\"1\"", .err = protected },
        .{ .old = "hasTextRef=\"0\"", .new = "hasTextRef=\"1\"", .err = unsupported },
        .{ .old = "linkListNextIDRef=\"0\"", .new = "linkListNextIDRef=\"42\"", .err = unsupported },
        .{ .old = "colSpan=\"1\"", .new = "colSpan=\"2\"", .err = error.InvalidSourceTableGrid },
        .{ .old = "hasMargin=\"0\"", .new = "", .err = error.UnknownCellInsets },
        .{ .old = "첫 행</hp:t></hp:run></hp:p>", .new = "첫 행</hp:t></hp:run></hp:p><hp:p id=\"100\"><hp:run charPrIDRef=\"0\"><hp:t>more</hp:t></hp:run></hp:p>", .err = unsupported },
        .{ .old = "첫 행</hp:t></hp:run>", .new = "첫 행</hp:t></hp:run><hp:linesegarray><hp:opaque/></hp:linesegarray>", .err = error.UnsupportedSourceLineCache },
        .{ .old = "</hp:p></hs:sec>", .new = "<hp:linesegarray><hp:opaque/></hp:linesegarray></hp:p></hs:sec>", .err = error.UnsupportedSourceLineCache },
    }) |case| {
        const changed = try replace(input, case.old, case.new);
        defer a.free(changed);
        var s = try editor.open(a, changed, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        const rev = h.revision();
        var serial: [20]u8 = undefined;
        if (request(&s, &h, &serial)) |r| {
            defer a.free(r.target.expected_text);
            try t.expectError(case.err, apply(&s, &h, &r));
        } else |err| {
            try t.expectEqual(case.err, err);
        }
        try t.expectEqual(rev, h.revision());
        try same(&s, changed);
    }
}

test "live image HX blank cell with a bare run and zero stored inner height" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/table2.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    var r = try requestAt(&s, &h, &serial, 3, 0);
    defer a.free(r.target.expected_text);
    try t.expectEqualStrings("", r.target.expected_text);
    try t.expect(try apply(&s, &h, &r));
    const edited = try s.save();
    defer a.free(edited);
    const txt = try s.anchorText(0, 3);
    defer a.free(txt);
    try t.expectEqualStrings(object, txt);
    try t.expect(try h.undo(&s));
    try same(&s, input);
    try t.expect(try h.redo(&s));
    try same(&s, edited);
}

test "live image HX blank cell refuses ambiguous runs and protection atomically" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/table2.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const run = "<hp:run charPrIDRef=\"0\"/>";
    const unsupported = error.UnsupportedPictureInsertionHost;
    const Case = struct { old: []const u8 = run, new: []const u8, err: anyerror = unsupported };
    for ([_]Case{
        .{ .new = "<hp:run/>" },
        .{ .new = "<hp:run charPrIDRef=\"0\" unknown=\"1\"/>" },
        .{ .new = run ++ run },
        .{ .new = "<hp:run charPrIDRef=\"0\"><hp:t></hp:t></hp:run>" ++ run },
        .{ .new = run ++ "<hp:run charPrIDRef=\"0\"><hp:t></hp:t></hp:run>" },
        .{ .old = "hasMargin=\"0\" protect=\"0\"", .new = "hasMargin=\"0\" protect=\"1\"", .err = error.ProtectedInlineObjectOwner },
    }) |case| {
        const changed = try replace(input, case.old, case.new);
        defer a.free(changed);
        var s = try editor.open(a, changed, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        const rev = h.revision();
        var serial: [20]u8 = undefined;
        if (requestAt(&s, &h, &serial, 3, 0)) |r| {
            defer a.free(r.target.expected_text);
            try t.expectError(case.err, apply(&s, &h, &r));
        } else |err| {
            try t.expectEqual(case.err, err);
        }
        try t.expectEqual(rev, h.revision());
        try same(&s, changed);
    }
}

test "live image HX two by three grid has four physical cells, including row and column spans" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/table.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    for ([_]u32{ 2, 3, 4, 5 }, [_]u32{ 3497, 3497, 3497, 7276 }) |paragraph, width| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        var serial: [20]u8 = undefined;
        var r = try requestAt(&s, &h, &serial, paragraph, 0);
        defer a.free(r.target.expected_text);
        const rev = h.revision();
        r.width = width + 1;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &r));
        try t.expectEqual(rev, h.revision());
        try same(&s, input);
        r.width = width;
        try t.expect(try apply(&s, &h, &r));
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const sites = try @import("picture_display_sites.zig").read(a, &reopened, 0);
        defer a.free(sites);
        try t.expectEqual(@as(usize, 1), sites.len);
        try t.expect(sites[0].paragraph == paragraph and sites[0].anchor_unit == 0);
        for (2..6) |i| {
            const text = try reopened.anchorText(0, @intCast(i));
            defer a.free(text);
            try t.expectEqualStrings(if (i == paragraph) object else "", text);
        }
        try t.expect(try h.undo(&s));
        try same(&s, input);
        try t.expect(try h.redo(&s));
        try same(&s, edited);
    }
}

test "live image HX merged neighbor cannot cover an unrelated slot twice or leave a gap" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/table.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    for ([_][]const u8{ "colSpan=\"1\"", "colSpan=\"3\"" }) |span| {
        const changed = try replace(input, "colSpan=\"2\"", span);
        defer a.free(changed);
        var s = try editor.open(a, changed, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        const rev = h.revision();
        var serial: [20]u8 = undefined;
        const r = try requestAt(&s, &h, &serial, 2, 0);
        defer a.free(r.target.expected_text);
        try t.expectError(error.InvalidSourceTableGrid, apply(&s, &h, &r));
        try t.expectEqual(rev, h.revision());
        try same(&s, changed);
    }
}

test "live image HX squeezed cell reserves a trailing picture and leaves space for the text" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/sample-5017.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    var r = try requestAt(&s, &h, &serial, 8, 1);
    defer a.free(r.target.expected_text);
    try t.expectEqualStrings("B0", r.target.expected_text);
    const rev = h.revision();
    try t.expectError(error.UnsupportedPictureInsertionHost, apply(&s, &h, &r));
    r.target.unit = 2;
    r.width = 19945;
    try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &r));
    try t.expectEqual(rev, h.revision());
    try same(&s, input);
    r.width = 1200;
    try t.expect(try apply(&s, &h, &r));
    const saved = try s.save();
    defer a.free(saved);
    var reopened = try editor.open(a, saved, .{});
    defer reopened.deinit();
    const current = try reopened.anchorText(0, 8);
    defer a.free(current);
    try t.expectEqualStrings("B0" ++ object, current);
}

test "live image HX squeeze appends after the picture suffix and keeps room for the text" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/sample-5017.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    var first = try requestAt(&s, &h, &serial, 8, 2);
    defer a.free(first.target.expected_text);
    first.width = 1200;
    try t.expect(try apply(&s, &h, &first));
    const one = try s.save();
    defer a.free(one);
    var second = try requestAt(&s, &h, &serial, 8, 2);
    defer a.free(second.target.expected_text);
    const revision = h.revision();
    try t.expectError(error.UnsupportedPictureInsertionHost, apply(&s, &h, &second));
    second.target.unit = 3;
    second.width = 19945 - 1200;
    try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &second));
    try t.expectEqual(revision, h.revision());
    try same(&s, one);
    second.width = 4800;
    try t.expect(try apply(&s, &h, &second));
    const two = try s.save();
    defer a.free(two);
    var reopened = try editor.open(a, two, .{});
    defer reopened.deinit();
    const current = try reopened.anchorText(0, 8);
    defer a.free(current);
    try t.expectEqualStrings("B0" ++ object ++ object, current);
    try t.expect(try h.undo(&s));
    try same(&s, one);
    try t.expect(try h.redo(&s));
    try same(&s, two);
}

test "live image HX squeeze refuses an inline picture between text runs" {
    const input = try fixture();
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    const middle = try requestAt(&s, &h, &serial, 2, 1);
    defer a.free(middle.target.expected_text);
    try t.expect(try apply(&s, &h, &middle));
    const one = try s.save();
    defer a.free(one);
    const changed = try replace(one, "lineWrap=\"BREAK\"", "lineWrap=\"SQUEEZE\"");
    defer a.free(changed);
    var fresh = try editor.open(a, changed, .{});
    defer fresh.deinit();
    fresh.history_delta_managed = true;
    var history = try History.initV2(&fresh, .{});
    defer history.deinit();
    const second = try requestAt(&fresh, &history, &serial, 2, 4);
    defer a.free(second.target.expected_text);
    try t.expectError(error.UnsupportedPictureInsertionHost, apply(&fresh, &history, &second));
    try same(&fresh, changed);
}

test "live image HX selected cell paragraph retires only its own and subsequent line positions" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/sample-5017.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    for ([_]u32{ 10, 11 }) |paragraph| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        var serial: [20]u8 = undefined;
        var r = try requestAt(&s, &h, &serial, paragraph, 3);
        defer a.free(r.target.expected_text);
        try t.expectEqualStrings(if (paragraph == 10) "B10" else "B11", r.target.expected_text);
        r.width = 19946;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &r));
        try same(&s, input);
        r.width = 1200;
        try t.expect(try apply(&s, &h, &r));
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const tree = &reopened.sections[0].tree;
        var member = tree.elements[110].first_child;
        for ([_]u32{ 10, 11 }) |id| {
            const label = try reopened.anchorText(0, id);
            defer a.free(label);
            const expected: []const u8 = if (id == 10) (if (id == paragraph) "B10" ++ object else "B10") else (if (id == paragraph) "B11" ++ object else "B11");
            try t.expectEqualStrings(expected, label);
            const index = member orelse return error.MissingCellMember;
            var hits: usize = 0;
            var run = tree.elements[index].first_child;
            while (run) |node| : (run = tree.elements[node].next_sibling) {
                if (@import("table_xml_fields.zig").childIs(tree, node, "linesegarray")) hits += 1;
            }
            try t.expectEqual(@as(usize, @intFromBool(id < paragraph)), hits);
            member = tree.elements[index].next_sibling;
        }
        try t.expect(member == null);
        try t.expect(try h.undo(&s));
        try same(&s, input);
        try t.expect(try h.redo(&s));
        try same(&s, edited);
    }
}

test "live image HX refuses a sibling column break, unknown line attributes or opaque cell line cache before mutation" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/sample-5017.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const Case = struct { old: []const u8, new: []const u8, err: anyerror };
    const tail = " merged=\"0\"><hp:run charPrIDRef=\"1\"><hp:t>B11";
    for ([_]Case{
        .{ .old = "columnBreak=\"0\"" ++ tail, .new = "columnBreak=\"1\"" ++ tail, .err = error.UnsupportedPictureInsertionHost },
        .{ .old = "<hp:t>B10</hp:t>", .new = "<hp:t>B10<hp:lineBreak unknown=\"1\"/></hp:t>", .err = error.UnsupportedPictureInsertionHost },
        .{ .old = "B11</hp:t></hp:run><hp:linesegarray>", .new = "B11</hp:t></hp:run><hp:linesegarray><hp:opaque/>", .err = error.UnsupportedSourceLineCache },
    }, [_]u32{ 10, 11, 10 }) |case, paragraph| {
        const changed = try replace(input, case.old, case.new);
        defer a.free(changed);
        var s = try editor.open(a, changed, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        const rev = h.revision();
        var serial: [20]u8 = undefined;
        var r = try requestAt(&s, &h, &serial, paragraph, 3);
        defer a.free(r.target.expected_text);
        try t.expectError(case.err, apply(&s, &h, &r));
        try t.expectEqual(rev, h.revision());
        try same(&s, changed);
    }
}

test "live image HX table keeps empty paragraphs before and after the selected member" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/table-bug.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    // A cell with seven paragraphs has four blank styled lines.
    // Another consists of two empty runs in separate paragraphs.
    for ([_]u32{ 207, 208, 309, 310, 440 }, [_]u32{ 1, 0, 0, 0, 4 }) |paragraph, unit| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        var serial: [20]u8 = undefined;
        var r = try requestAt(&s, &h, &serial, paragraph, unit);
        defer a.free(r.target.expected_text);
        const original: []const u8 = switch (paragraph) {
            207 => "신",
            440 => "유의사항",
            else => "",
        };
        try t.expectEqualStrings(original, r.target.expected_text);
        try t.expect(try apply(&s, &h, &r));
        const edited = try s.save();
        defer a.free(edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        const first: u32 = if (paragraph <= 208) 207 else if (paragraph <= 310) 309 else 439;
        const count: u32 = if (first == 207) 7 else 2;
        for (first..first + count) |id| {
            const actual = try reopened.anchorText(0, @intCast(id));
            defer a.free(actual);
            if (id == paragraph) {
                try t.expect(std.mem.startsWith(u8, actual, original));
                try t.expectEqualStrings(object, actual[original.len..]);
            } else {
                const prior: []const u8 = switch (id) {
                    207 => "신",
                    210 => "청",
                    213 => "자",
                    440 => "유의사항",
                    else => "",
                };
                try t.expectEqualStrings(prior, actual);
            }
        }
        try t.expect(try h.undo(&s));
        try same(&s, input);
        try t.expect(try h.redo(&s));
        try same(&s, edited);
    }
}

test "live image HX refuses ambiguous empty siblings without touching current history" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/sample-5017.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    const old = "<hp:run charPrIDRef=\"1\"><hp:t>B11</hp:t></hp:run>";
    const blank = "<hp:run charPrIDRef=\"1\"/>";
    for ([_][]const u8{
        "<hp:run/>",
        blank ++ blank,
        "<hp:run charPrIDRef=\"1\" extra=\"1\"/>",
        blank ++ old,
        "<hp:run charPrIDRef=\"1\"><hp:opaque/></hp:run>",
    }) |bad| {
        const changed = try replace(input, old, bad);
        defer a.free(changed);
        var s = try editor.open(a, changed, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        const rev = h.revision();
        var serial: [20]u8 = undefined;
        var r = try requestAt(&s, &h, &serial, 10, 3);
        defer a.free(r.target.expected_text);
        try t.expectError(error.UnsupportedPictureInsertionHost, apply(&s, &h, &r));
        try t.expectEqual(rev, h.revision());
        try same(&s, changed);
    }
}

test "live image HX existing inline cell pictures keep their anchors and share the width" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 4, 3, 0 }) |at| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        var serial: [20]u8 = undefined;
        const first = try request(&s, &h, &serial);
        defer a.free(first.target.expected_text);
        try t.expect(try apply(&s, &h, &first));
        const one = try s.save();
        defer a.free(one);
        var second = try requestAt(&s, &h, &serial, 2, at);
        defer a.free(second.target.expected_text);
        try t.expectEqualStrings("첫 행" ++ object, second.target.expected_text);
        const revision = h.revision();
        second.width = 10801;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &second));
        try t.expectEqual(revision, h.revision());
        try same(&s, one);
        second.width = 4800;
        try t.expect(try apply(&s, &h, &second));
        const two = try s.save();
        defer a.free(two);
        const current = try s.anchorText(0, 2);
        defer a.free(current);
        try t.expectEqualStrings(if (at == 0) object ++ "첫 행" ++ object else "첫 행" ++ object ++ object, current);
        const sites = try @import("picture_display_sites.zig").read(a, &s, 0);
        defer a.free(sites);
        try t.expectEqual(@as(usize, 2), sites.len);
        for (sites, 0..) |site, index| {
            try t.expect(site.paragraph == 2 and site.state == .located);
            try t.expect(site.anchor_unit == (if (index == 0) @min(at, 3) else @as(u32, 4)));
            const box = try @import("picture_geometry_values.zig").read(a, &s.sections[0].tree, site.picture_node);
            try t.expect(box.width == @as(u32, if (site.anchor_unit == at) 4800 else 1200));
        }
        try t.expect(try h.undo(&s));
        try same(&s, one);
        try t.expect(try h.redo(&s));
        try same(&s, two);
        var third = try requestAt(&s, &h, &serial, 2, 4);
        defer a.free(third.target.expected_text);
        third.width = 6001;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &third));
        try same(&s, two);
        third.width = 6000;
        try t.expect(try apply(&s, &h, &third));
        const three = try s.save();
        defer a.free(three);
        var fresh = try editor.open(a, three, .{});
        defer fresh.deinit();
        try same(&fresh, three);
    }
}

test "live image HX existing inline cell pictures reject unsupported peers without rewriting the package" {
    const original = try fixture();
    defer a.free(original);
    var s = try editor.open(a, original, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    const first = try request(&s, &h, &serial);
    defer a.free(first.target.expected_text);
    try t.expect(try apply(&s, &h, &first));
    const one = try s.save();
    defer a.free(one);
    for ([_]struct { old: []const u8, new: []const u8 }{
        .{ .old = "bright=\"0\" contrast=\"0\"", .new = "bright=\"1\" contrast=\"0\"" },
        .{ .old = "affectLSpacing=\"1\" flowWithText=\"1\"", .new = "affectLSpacing=\"0\" flowWithText=\"1\"" },
        .{ .old = "lineWrap=\"BREAK\"", .new = "lineWrap=\"KEEP\"" },
    }) |case| {
        const changed = try replace(one, case.old, case.new);
        defer a.free(changed);
        var fresh = try editor.open(a, changed, .{});
        defer fresh.deinit();
        fresh.history_delta_managed = true;
        var history = try History.initV2(&fresh, .{});
        defer history.deinit();
        const revision = history.revision();
        const second = try requestAt(&fresh, &history, &serial, 2, 4);
        defer a.free(second.target.expected_text);
        try t.expectError(error.UnsupportedPictureInsertionHost, apply(&fresh, &history, &second));
        try t.expectEqual(revision, history.revision());
        try same(&fresh, changed);
    }
}

test "live image HX sibling pictures bind equal offsets in different cell paragraphs" {
    const input = try std.Io.Dir.cwd().readFileAlloc(t.io, "apps/docs/docs/public/editor/fixtures/sample-5017.hwpx", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    for ([_]u32{ 10, 11 }, [_]u32{ 11, 10 }) |p, q| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        var serial: [20]u8 = undefined;
        const first = try requestAt(&s, &h, &serial, p, 3);
        defer a.free(first.target.expected_text);
        try t.expect(try apply(&s, &h, &first));
        const one = try s.save();
        defer a.free(one);
        const altered = try replace(one, "binaryItemIDRef=\"hwpjs-insertion-0\" bright=\"0\"", "binaryItemIDRef=\"hwpjs-insertion-0\" bright=\"1\"");
        defer a.free(altered);
        {
            var invalid = try editor.open(a, altered, .{});
            defer invalid.deinit();
            invalid.history_delta_managed = true;
            var other = try History.initV2(&invalid, .{});
            defer other.deinit();
            const rejected = try requestAt(&invalid, &other, &serial, q, 3);
            defer a.free(rejected.target.expected_text);
            const revision = other.revision();
            try t.expectError(error.UnsupportedPictureInsertionHost, apply(&invalid, &other, &rejected));
            try t.expectEqual(revision, other.revision());
            try same(&invalid, altered);
        }
        var second = try requestAt(&s, &h, &serial, q, 3);
        defer a.free(second.target.expected_text);
        const rev = h.revision();
        second.width = 19946;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &second));
        second.width = 19945;
        second.height = 65482 - 900 + 1;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &second));
        try t.expectEqual(rev, h.revision());
        try same(&s, one);
        second.height = 2400;
        try t.expect(try apply(&s, &h, &second));
        const two = try s.save();
        defer a.free(two);
        try t.expect(try h.undo(&s));
        try same(&s, one);
        try t.expect(try h.redo(&s));
        try same(&s, two);
        var fresh = try editor.open(a, two, .{});
        defer fresh.deinit();
        try same(&fresh, two);
        for ([_]u32{ 10, 11 }) |id| {
            const text = try fresh.anchorText(0, id);
            defer a.free(text);
            try t.expectEqualStrings(if (id == 10) "B10" ++ object else "B11" ++ object, text);
        }
        const sites = try @import("picture_display_sites.zig").read(a, &fresh, 0);
        defer a.free(sites);
        var found: u32 = 0;
        for (sites) |site| {
            if (site.paragraph != p and site.paragraph != q) continue;
            try t.expect(site.paragraph == 10 + found and site.anchor_unit == 3 and site.state == .located);
            const box = try @import("picture_geometry_values.zig").read(a, &fresh.sections[0].tree, site.picture_node);
            try t.expect(box.width == @as(u32, if (site.paragraph == p) 1200 else 19945));
            found += 1;
        }
        try t.expectEqual(2, found);
    }
}

test "live image HX single plain cell split matches reopening for both members including empty ends" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 1, 0, 3 }) |offset| {
        for ([_]u32{ 2, 3 }) |paragraph| {
            var s = try editor.open(a, input, .{});
            defer s.deinit();
            s.history_delta_managed = true;
            var h = try History.initV2(&s, .{});
            defer h.deinit();
            try t.expect(try h.apply(&s, .{ .kind = .split, .section = 0, .paragraph = 2, .start = offset, .deleted = 0, .inserted = "" }));
            const pair = try s.save();
            defer a.free(pair);
            const unit = if (paragraph == 2) offset else 3 - offset;
            var serial: [20]u8 = undefined;
            const r = try requestAt(&s, &h, &serial, paragraph, unit);
            defer a.free(r.target.expected_text);
            const rev = h.revision();
            var wide = r;
            wide.width = 40000;
            try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &wide));
            try t.expectEqual(rev, h.revision());
            try same(&s, pair);
            try t.expect(try apply(&s, &h, &r));
            const saved = try s.save();
            defer a.free(saved);
            var other = try editor.open(a, pair, .{});
            defer other.deinit();
            other.history_delta_managed = true;
            var prior = try History.initV2(&other, .{});
            defer prior.deinit();
            var reopened_serial: [20]u8 = undefined;
            const rr = try requestAt(&other, &prior, &reopened_serial, paragraph, unit);
            defer a.free(rr.target.expected_text);
            try t.expect(try apply(&other, &prior, &rr));
            try same(&other, saved);
            try t.expect(try h.undo(&s));
            try same(&s, pair);
            try t.expectError(error.StaleInlineObjectOwner, apply(&s, &h, &r));
            try t.expect(try h.undo(&s));
            try same(&s, input);
            try t.expect(try h.redo(&s));
            try same(&s, pair);
            try t.expect(try h.redo(&s));
            try same(&s, saved);
        }
    }
}

test "live image HX split cell refuses another cell split, stale text and wrong list without publication" {
    const input = try fixture();
    defer a.free(input);
    for ([_]enum { again, text, peer, claim }{ .again, .text, .peer, .claim }) |mode| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        try t.expect(try h.apply(&s, .{ .kind = .split, .section = 0, .paragraph = 2, .start = 1, .deleted = 0, .inserted = "" }));
        if (mode == .again) try t.expect(try h.apply(&s, .{ .kind = .split, .paragraph = 4, .start = 1, .deleted = 0, .inserted = "" }));
        if (mode == .text or mode == .peer) try t.expect(try h.apply(&s, .{ .paragraph = if (mode == .text) 2 else 4, .start = 0, .deleted = 0, .inserted = "검" }));
        const saved = try s.save();
        defer a.free(saved);
        const rev = h.revision();
        var serial: [20]u8 = undefined;
        var r = try requestAt(&s, &h, &serial, 3, 0);
        const requested = r.target.expected_text;
        defer a.free(requested);
        if (mode == .text) r.target.expected_text = "stale";
        if (mode == .claim) r.target.owner.?.list_node.? += 1;
        if (apply(&s, &h, &r)) |_| return error.ExpectedRefusal else |err| switch (err) {
            error.SourceBindingMismatch, error.UnsupportedPictureInsertionHost, error.StaleInlineObjectOwner => {},
            else => return err,
        }
        try t.expectEqual(rev, h.revision());
        try same(&s, saved);
    }
}

test "live image HX split and type binds both live members including escaped text" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 2, 3 }) |pi| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        try t.expect(try h.apply(&s, .{ .kind = .split, .paragraph = 2, .start = 1, .deleted = 0, .inserted = "" }));
        try t.expect(try h.apply(&s, .{ .paragraph = pi, .start = 1, .deleted = 0, .inserted = "한😀&" }));
        const peer = 5 - pi;
        try t.expect(try h.apply(&s, .{ .paragraph = peer, .start = 0, .deleted = 0, .inserted = "추가<&" }));
        const before = try s.save();
        defer a.free(before);
        var serial: [20]u8 = undefined;
        const r = try requestAt(&s, &h, &serial, pi, 5);
        defer a.free(r.target.expected_text);
        try t.expectEqualStrings(if (pi == 2) "첫한😀&" else " 한😀&행", r.target.expected_text);
        // Only the unselected sibling differs. The selected text, table
        // and list still resolve, but this pair must not be published.
        const changed = try replace(before, "추가", "다른");
        defer a.free(changed);
        var stale = try editor.open(a, changed, .{});
        defer stale.deinit();
        var proof = try @import("inline_object_table_transfer.zig").verify(&s, &stale, &.{});
        defer proof.deinit();
        var resolved = try @import("inline_object_target_resolve.zig").resolve(&s, &stale, &proof, r.target);
        defer resolved.deinit(a);
        try t.expectError(error.SourceBindingMismatch, @import("image_insert_cell.zig").prove(&s, &stale, r.target, resolved.target, r.width, r.height));
        try same(&s, before);
        try t.expect(try apply(&s, &h, &r));
        const saved = try s.save();
        defer a.free(saved);
        var fresh = try editor.open(a, saved, .{});
        defer fresh.deinit();
        const kept = try fresh.anchorText(0, peer);
        defer a.free(kept);
        try t.expectEqualStrings(if (pi == 2) "추가<& 행" else "추가<&첫", kept);
        const inserted = try fresh.anchorText(0, pi);
        defer a.free(inserted);
        try t.expectEqualStrings(if (pi == 2) "첫한😀&" ++ object else " 한😀&" ++ object ++ "행", inserted);
        try t.expect(try h.undo(&s));
        try same(&s, before);
        try t.expect(try h.redo(&s));
        try same(&s, saved);
    }
}

test "live image HX repeated splits bind every paragraph including a blank continuation" {
    const input = try fixture();
    defer a.free(input);
    for ([_]u32{ 2, 3, 4, 5 }) |pi| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        for ([_]u32{ 2, 3, 3 }, [_]u32{ 1, 1, 0 }) |paragraph, at| {
            try t.expect(try h.apply(&s, .{ .kind = .split, .paragraph = paragraph, .start = at, .deleted = 0, .inserted = "" }));
        }
        const before = try s.save();
        defer a.free(before);
        var serial: [20]u8 = undefined;
        const r = try requestAt(&s, &h, &serial, pi, if (pi == 3) 0 else 1);
        defer a.free(r.target.expected_text);
        const expected = [_][]const u8{ "첫", "", " ", "행" };
        try t.expectEqualStrings(expected[pi - 2], r.target.expected_text);
        try t.expect(try apply(&s, &h, &r));
        const saved = try s.save();
        defer a.free(saved);
        var fresh = try editor.open(a, saved, .{});
        defer fresh.deinit();
        for (expected, 2..) |text, i| {
            const got = try fresh.anchorText(0, i);
            defer a.free(got);
            if (i == pi) {
                try t.expectEqual(text.len + object.len, got.len);
                try t.expectEqualStrings(text, got[0..text.len]);
                try t.expectEqualStrings(object, got[text.len..]);
            } else try t.expectEqualStrings(text, got);
        }
        try t.expect(try h.undo(&s));
        try same(&s, before);
        try t.expect(try h.redo(&s));
        try same(&s, saved);
    }
}

test "live image HX cell explicit line breaks preserve empty lines, entities and independent widths" {
    const base = try fixture();
    defer a.free(base);
    const xml = "<hp:t>첫😀&amp;<hp:lineBreak/><hp:lineBreak/>행</hp:t>";
    const input = try replace(base, "<hp:t>첫 행</hp:t>", xml);
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    var first = try requestAt(&s, &h, &serial, 2, 5);
    defer a.free(first.target.expected_text);
    try t.expectEqualStrings("첫😀&\n\n행", first.target.expected_text);
    first.width = 7200;
    try t.expect(try apply(&s, &h, &first));
    const one = try s.save();
    defer a.free(one);
    var second = try requestAt(&s, &h, &serial, 2, 5);
    defer a.free(second.target.expected_text);
    try t.expectEqualStrings("첫😀&\n" ++ object ++ "\n행", second.target.expected_text);
    second.width = 7200;
    try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &second));
    try same(&s, one);
    second.target.unit = 4;
    try t.expect(try apply(&s, &h, &second));
    const saved = try s.save();
    defer a.free(saved);
    var fresh = try editor.open(a, saved, .{});
    defer fresh.deinit();
    const actual = try fresh.anchorText(0, 2);
    defer a.free(actual);
    try t.expectEqualStrings("첫😀&" ++ object ++ "\n" ++ object ++ "\n행", actual);
    try t.expectEqual(@as(usize, 2), std.mem.count(u8, fresh.sections[0].tree.source, "<hp:lineBreak/>"));
    try t.expect(try h.undo(&s));
    try same(&s, one);
    try t.expect(try h.redo(&s));
    try same(&s, saved);
}

test "live image HX reserves equation and chart widths before inserting a cell picture" {
    const input = try fixture();
    defer a.free(input);
    for ([_]bool{ true, false }) |chart_first| {
        var s = try editor.open(a, input, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var h = try History.initV2(&s, .{});
        defer h.deinit();
        var serial: [20]u8 = undefined;
        for ([_]bool{ chart_first, !chart_first }, 3..) |chart, unit| {
            const r = try requestAt(&s, &h, &serial, 2, @intCast(unit));
            defer a.free(r.target.expected_text);
            if (chart) {
                const c: @import("chart_create.zig").Request = .{ .target = r.target, .expected_source_sha256 = r.expected_source_sha256, .size = .{ .width = 5100, .height = 2400 }, .data = .{ .categories = &.{ "A", "B" }, .series = &.{.{ .name = "S", .values = &.{ "10", "-2" } }} } };
                try t.expect(try h.apply(&s, .{ .kind = .chart_create, .section = 0, .paragraph = 2, .start = r.target.unit, .deleted = 0, .inserted = "", .chart_create = &c }));
            } else {
                const eq: @import("equation_insert.zig").Request = .{ .target = r.target, .expected_source_sha256 = r.expected_source_sha256, .script = "x over y", .width = 3800, .height = 2000, .base_line = 85, .base_unit = 1000, .font = "HYhwpEQ", .version = "Equation Version 60" };
                try t.expect(try h.apply(&s, .{ .kind = .equation_insert, .section = 0, .paragraph = 2, .start = r.target.unit, .deleted = 0, .inserted = "", .equation_insert = &eq }));
            }
        }
        const before = try s.save();
        defer a.free(before);
        if (chart_first) {
            try rejectWrongOleType(before);
            try rejectChangedPeer(before, "lineMode=\"CHAR\"", "lineMode=\"LINE\"");
            try rejectChangedPeer(before, "<hp:orgSz width=\"5100\"", "<hp:orgSz width=\"5101\"");
        }
        const revision = h.revision();
        var picture_request = try requestAt(&s, &h, &serial, 2, if (chart_first) 4 else 5);
        defer a.free(picture_request.target.expected_text);
        try t.expectEqualStrings("첫 행" ++ object ++ object, picture_request.target.expected_text);
        picture_request.width = 3101;
        try t.expectError(error.InvalidPictureInsertionSize, apply(&s, &h, &picture_request));
        try t.expectEqual(revision, h.revision());
        try same(&s, before);
        picture_request.width = 3100;
        try t.expect(try apply(&s, &h, &picture_request));
        const after = try s.save();
        defer a.free(after);
        var reopened = try editor.open(a, after, .{});
        defer reopened.deinit();
        try checkAt(&reopened, "첫 행" ++ object ++ object ++ object, picture_request.target.unit);
        try same(&reopened, after);
        try t.expect(try h.undo(&s));
        try same(&s, before);
        try t.expect(try h.redo(&s));
        try same(&s, after);
    }
}

fn rejectWrongOleType(before: []const u8) !void {
    var doc = try @import("package.zig").inspectDocument(a, before, .{});
    defer doc.deinit(a);
    const index = for (doc.archive.entries, 0..) |entry, i| {
        if (std.mem.eql(u8, entry.name, doc.container.path)) break i;
    } else return error.TestMissingManifest;
    const original = try doc.archive.decode(doc.archive.entries[index], 1024 * 1024);
    defer a.free(original);
    const xml = try std.mem.replaceOwned(u8, a, original, "application/ole", "image/png");
    defer a.free(xml);
    try t.expect(!std.mem.eql(u8, original, xml));
    const changed = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = index, .bytes = xml }}, .{});
    defer a.free(changed);
    try expectPeerRefusal(changed, error.ChartCreateVerificationFailed);
}

fn rejectChangedPeer(before: []const u8, old: []const u8, new: []const u8) !void {
    const changed = try replace(before, old, new);
    defer a.free(changed);
    try expectPeerRefusal(changed, error.UnsupportedPictureInsertionHost);
}

fn expectPeerRefusal(changed: []const u8, expected: anyerror) !void {
    var s = try editor.open(a, changed, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    const r = try requestAt(&s, &h, &serial, 2, 5);
    defer a.free(r.target.expected_text);
    const rev = h.revision();
    try t.expectError(expected, apply(&s, &h, &r));
    try t.expectEqual(rev, h.revision());
    try same(&s, changed);
}

test "live image HX selected cell picture deletion retains other picture and text across history" {
    const input = try fixture();
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    for ([_]u32{ 3, 4 }) |unit| {
        var serial: [20]u8 = undefined;
        const r = try requestAt(&s, &h, &serial, 2, unit);
        defer a.free(r.target.expected_text);
        try t.expect(try apply(&s, &h, &r));
    }
    const before = try s.save();
    defer a.free(before);
    const sites = try @import("picture_display_sites.zig").read(a, &s, 0);
    defer a.free(sites);
    try t.expectEqual(2, sites.len);
    const tree = &s.sections[0].tree;
    const survivor = try a.dupe(u8, tree.sourceOf(sites[1].picture_node));
    defer a.free(survivor);
    const binding = try h.capturePictureDelete(&s, a, 0, @intCast(sites[0].picture_node));
    const cmd = @import("editor_history.zig").Command{ .kind = .picture_delete, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .picture_delete = &binding };
    try t.expect(try h.apply(&s, cmd));
    try check(&s, "첫 행" ++ object);
    const after = try s.save();
    defer a.free(after);
    try t.expectError(error.StalePictureDeleteCapture, h.apply(&s, cmd));
    try t.expect(try h.undo(&s));
    try same(&s, before);
    try t.expect(try h.redo(&s));
    try same(&s, after);
    var reopened = try editor.open(a, after, .{});
    defer reopened.deinit();
    try check(&reopened, "첫 행" ++ object);
    const current = try @import("picture_display_sites.zig").read(a, &reopened, 0);
    defer a.free(current);
    try t.expectEqualSlices(u8, survivor, reopened.sections[0].tree.sourceOf(current[0].picture_node));
    try same(&reopened, after);
}

test "live image HX selected cell picture deletion checks canonical shape, list protection and both caches" {
    const input = try fixture();
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var h = try History.initV2(&s, .{});
    defer h.deinit();
    var serial: [20]u8 = undefined;
    const r = try request(&s, &h, &serial);
    defer a.free(r.target.expected_text);
    try t.expect(try apply(&s, &h, &r));
    const saved = try s.save();
    defer a.free(saved);
    const cache = "<hp:linesegarray><hp:lineseg textpos=\"0\" vertpos=\"0\" vertsize=\"1000\" textheight=\"1000\" baseline=\"800\" spacing=\"0\" horzpos=\"0\" horzsize=\"12000\" flags=\"3\"/></hp:linesegarray>";
    const cached = try replace(saved, "</hp:p>", cache ++ "</hp:p>");
    defer a.free(cached);
    const unsupported = error.UnsupportedPictureDeleteOwner;
    const cases = [_]struct { old: []const u8, new: []const u8, err: anyerror }{
        .{ .old = "hasMargin=\"0\" protect=\"0\"", .new = "hasMargin=\"0\" protect=\"1\"", .err = error.ProtectedInlineObjectOwner },
        .{ .old = "lineWrap=\"BREAK\"", .new = "lineWrap=\"SQUEEZE\"", .err = unsupported },
        .{ .old = "linkListNextIDRef=\"0\"", .new = "linkListNextIDRef=\"7\"", .err = error.UnsupportedInlineObjectOwner },
        .{ .old = "effect=\"REAL_PIC\"", .new = "effect=\"GRAY_SCALE\"", .err = unsupported },
        .{ .old = "<hp:effects/>", .new = "<hp:effects unexpected=\"1\"/>", .err = unsupported },
        .{ .old = "<hp:imgClip left=\"0\"", .new = "<hp:imgClip left=\"-1\"", .err = unsupported },
        .{ .old = "<hp:imgClip left=\"0\"", .new = "<hp:imgClip left=\"4800\"", .err = unsupported },
        .{ .old = "<hp:imgClip left=\"0\"", .new = "<hp:imgClip left=\"01\"", .err = unsupported },
        .{ .old = "<hp:imgClip left=\"0\"", .new = "<hp:imgClip", .err = unsupported },
        .{ .old = "right=\"4800\" top=", .new = "right=\"4801\" top=", .err = unsupported },
        .{ .old = "top=\"0\" bottom=\"4800\"", .new = "top=\"1500\" bottom=\"1499\"", .err = unsupported },
    };
    for (cases) |case| {
        const mutated = try replace(cached, case.old, case.new);
        defer a.free(mutated);
        var invalid = try editor.open(a, mutated, .{});
        defer invalid.deinit();
        const sites = try @import("picture_display_sites.zig").read(a, &invalid, 0);
        defer a.free(sites);
        try t.expectEqual(1, sites.len);
        try t.expectError(case.err, @import("picture_delete.zig").observe(a, &invalid, 1, 0, 0, @intCast(sites[0].picture_node)));
        try same(&invalid, mutated);
    }
    // This 64 x 64 raster uses 75 source units per pixel, independent of display size.
    const clipped = try replace(cached, "left=\"0\" right=\"4800\" top=\"0\" bottom=\"4800\"", "left=\"37\" right=\"2337\" top=\"51\" bottom=\"2113\"");
    defer a.free(clipped);
    for ([_][]const u8{ cached, clipped }) |source| {
        var current = try editor.open(a, source, .{});
        defer current.deinit();
        const sites = try @import("picture_display_sites.zig").read(a, &current, 0);
        defer a.free(sites);
        const deletion = @import("picture_delete.zig");
        const bound = try deletion.observe(a, &current, 1, 0, 0, @intCast(sites[0].picture_node));
        var removed = try deletion.prepare(a, &current, source, bound);
        defer removed.deinit();
        const xml = removed.sections[0].tree.source;
        try t.expectEqual(@as(usize, 5), std.mem.count(u8, xml, cache));
        try t.expect(std.mem.indexOf(u8, xml, "첫 행의 문단</hp:t></hp:run>" ++ cache) != null);
        try t.expect(std.mem.indexOf(u8, xml, "<hp:pic ") == null);
        try same(&current, source);
    }
}
