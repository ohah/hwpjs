//! A replay of the element index must report what the XML parser reports for the same source.
const std = @import("std");
const trees = @import("xml_part_tree.zig");
const content = @import("xml_part_content.zig");
const scanner = @import("section_text.zig");
const sites_mod = @import("text_sites.zig");
const a = std.testing.allocator;
const prefix = "<s:sec xmlns:s='http://www.hancom.co.kr/hwpml/2011/section' xmlns:p='http://www.hancom.co.kr/hwpml/2011/paragraph' xmlns:e='http://www.idpf.org/2007/ops' xmlns:x='urn:x'>";
const suffix = "</s:sec>";

const Recorded = struct {
    tag: std.meta.Tag(trees.Tree.OrderedEvent),
    index: usize,
    kind: ?@import("../xml/text_content.zig").Kind = null,
    start: usize = 0,
    len: usize = 0,
};
const Trace = struct {
    source: []const u8,
    items: std.ArrayList(Recorded) = .empty,

    fn event(raw: *anyopaque, value: trees.Tree.OrderedEvent) anyerror!void {
        const self: *Trace = @ptrCast(@alignCast(raw));
        try self.items.append(a, switch (value) {
            .start_element, .end_element, .empty_element => |index| .{ .tag = value, .index = index },
            .content => |item| .{ .tag = value, .index = item.parent_index, .kind = item.value.kind, .start = @intFromPtr(item.value.raw.ptr) - @intFromPtr(self.source.ptr), .len = item.value.raw.len },
        });
    }
};

fn compare(tree: *const trees.Tree) !void {
    var fast: Trace = .{ .source = tree.source };
    defer fast.items.deinit(a);
    var parsed: Trace = .{ .source = tree.source };
    defer parsed.items.deinit(a);
    try tree.visitOrdered(a, .{ .context = &fast, .on_event = Trace.event });
    try content.visitParsed(a, tree, .{ .context = &parsed, .on_event = Trace.event });
    try std.testing.expectEqualSlices(Recorded, parsed.items.items, fast.items.items);
}

const Paragraphs = struct {
    tree: *const trees.Tree,
    next: usize = 0,
    items: std.ArrayList(struct { element: usize, location: scanner.Location }) = .empty,

    fn paragraph(raw: *anyopaque, index: usize, location: scanner.Location) anyerror!void {
        const self: *Paragraphs = @ptrCast(@alignCast(raw));
        try self.items.append(a, .{ .element = index, .location = location });
    }
    fn event(raw: *anyopaque, value: scanner.Event) anyerror!void {
        const self: *Paragraphs = @ptrCast(@alignCast(raw));
        if (value != .paragraph_start) return;
        const start = value.paragraph_start;
        try paragraph(raw, try self.tree.startTagIndexForward(start.tag.raw, &self.next), start.location);
    }
};

fn compareScan(tree: *const trees.Tree, options: scanner.Options) !void {
    var fast: Paragraphs = .{ .tree = tree };
    defer fast.items.deinit(a);
    var parsed: Paragraphs = .{ .tree = tree };
    defer parsed.items.deinit(a);
    var fast_report: scanner.Report = .{ .paragraphs = 7, .runs = 3 };
    var parsed_report = fast_report;
    try std.testing.expect(try scanner.scanTree(a, tree, options, &fast_report, .{ .context = &fast, .on_paragraph = Paragraphs.paragraph }));
    try scanner.scanSource(a, tree.source, tree.section_ordinal.?, tree.item_index, options, &parsed_report, .{ .context = &parsed, .on_event = Paragraphs.event });
    try std.testing.expectEqualDeep(parsed_report, fast_report);
    try std.testing.expectEqualDeep(parsed.items.items, fast.items.items);
}

const policies = [_]scanner.Options{
    .{},
    .{ .branch_policy = .{ .mode = .selected } },
    .{ .branch_policy = .{ .mode = .selected, .supported_namespaces = &.{"urn:feature"} } },
};

test "xml replay reports the parser's events for every kind of markup between tags" {
    for ([_][]const u8{
        "",
        "<p:p/>",
        " \r\n<p:p a='>' b=\"--]]&gt;?>\">A&amp;B<!-- <x> ]]> --><?pi <p:p> ?>C<![CDATA[<p:t>]] >]]><![CDATA[]]>D</p:p>\n",
        "<p:p><p:run><p:switch><p:case p:required-namespace='urn:feature'><p:t>한</p:t></p:case><p:case e:required-namespace='urn:other'><p:p/></p:case><p:default><p:t>글</p:t></p:default></p:switch></p:run><p:run/></p:p><x:p>&#x41;</x:p>",
        "<p:p><p:run><p:t>앞<p:tab/>뒤<x:mark>속</x:mark></p:t><p:tbl><p:tr><p:tc><p:subList><p:p><p:run><p:t/></p:run></p:p></p:subList></p:tc></p:tr></p:tbl></p:run></p:p>",
    }) |body| {
        const source = try std.mem.concat(a, u8, &.{ "\xef\xbb\xbf<?xml version='1.0'?><!-- before -->", prefix, body, suffix, "<!-- after -->\n" });
        defer a.free(source);
        var tree = try trees.parse(a, source, .section, 2, 5, .{});
        defer tree.deinit(a);
        try compare(&tree);
        for (policies) |options| try compareScan(&tree, options);
    }
}

test "xml replay reports the parser's events for a real section and header" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "reference/rhwp/samples/hwpx/pr-1674.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try @import("editor_session.zig").open(a, bytes, .{});
    defer session.deinit();
    for (session.sections) |*section| {
        try compare(&section.tree);
        for (policies) |options| try compareScan(&section.tree, options);
    }
}

test "xml replay falls back to the parser for other encodings and stricter limits" {
    const source = prefix ++ "<p:p><p:run><p:t>한<!-- c -->글</p:t></p:run></p:p>" ++ suffix;
    const wide = try std.unicode.utf8ToUtf16LeAlloc(a, "\u{feff}" ++ source);
    defer a.free(wide);
    var tree = try trees.parse(a, std.mem.sliceAsBytes(wide), .section, 0, 0, .{});
    defer tree.deinit(a);
    try compare(&tree);
    var narrow = try trees.parse(a, source, .section, 0, 0, .{});
    defer narrow.deinit(a);
    var report: scanner.Report = .{ .paragraphs = 4 };
    var sink: Paragraphs = .{ .tree = &narrow };
    defer sink.items.deinit(a);
    for ([_]scanner.Options{ .{ .max_section_xml_bytes = 1 }, .{ .xml = .{ .max_elements = 1 } }, .{ .xml = .{ .max_depth = 2 } } }) |options|
        try std.testing.expect(!try scanner.scanTree(a, &narrow, options, &report, .{ .context = &sink, .on_paragraph = Paragraphs.paragraph }));
    try std.testing.expectEqualDeep(scanner.Report{ .paragraphs = 4 }, report);
    try std.testing.expectEqual(@as(usize, 0), sink.items.items.len);
}
