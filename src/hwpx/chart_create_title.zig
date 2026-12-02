//! Canonical HWPX-only chart title. DrawingML a:t is XML CharData.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const c = @import("chart_namespace.zig").uri;
const limit = @import("chart_create_data.zig").max_xml_bytes;
pub const version: u32 = 1;
pub const max_scalars = 128;
pub const max_bytes = 4 * max_scalars;
pub const chart_start = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><c:chartSpace xmlns:c=\"" ++ c ++ "\"><c:chart>";
const prefix = "<c:title><c:tx><c:rich xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\"><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>";
const suffix = "</a:t></a:r></a:p></c:rich></c:tx><c:overlay val=\"0\"/></c:title>";

pub fn validate(title: []const u8) !void {
    if (title.len == 0 or title.len > max_bytes) return error.InvalidChartCreateTitle;
    const utf8 = std.unicode.Utf8View.init(title) catch return error.InvalidChartCreateTitle;
    var it = utf8.iterator();
    var count: usize = 0;
    while (it.nextCodepoint()) |cp| {
        count += 1;
        if (count > max_scalars or cp < 0x20 or !@import("../xml/characters.zig").valid(cp))
            return error.InvalidChartCreateTitle;
    }
}

fn fragment(a: std.mem.Allocator, title: []const u8) ![]u8 {
    const encoded = try @import("../xml/text_writer.zig").encode(a, title, limit - prefix.len - suffix.len);
    defer a.free(encoded);
    return std.mem.concat(a, u8, &.{ prefix, encoded, suffix });
}

/// Only insert into one of the already-generated canonical outputs.
pub fn insert(a: std.mem.Allocator, chart: []const u8, title: []const u8) ![]u8 {
    try validate(title);
    if (!std.mem.startsWith(u8, chart, chart_start)) return error.ChartCreateVerificationFailed;
    const title_xml = try fragment(a, title);
    defer a.free(title_xml);
    if (title_xml.len > limit -| chart.len) return error.LimitExceeded;
    return std.mem.concat(a, u8, &.{ chart_start, title_xml, chart[chart_start.len..] });
}

/// Admit only the authored envelope, including text changed by the guarded
/// title editor. A chart with no title keeps the existing series proof.
pub fn canonicalNode(a: std.mem.Allocator, tree: *const Tree, chart: usize) !?usize {
    return canonicalNodeWithText(a, tree, chart, null);
}

pub fn canonicalNodeWithText(a: std.mem.Allocator, tree: *const Tree, chart: usize, text_out: ?*[]u8) !?usize {
    const unsupported = error.UnsupportedChartSeriesStructure;
    var selected: ?usize = null;
    var child = tree.elements[chart].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        if (!tree.elements[node].is(c, "title")) continue;
        if (selected != null or tree.elements[chart].first_child != node or
            tree.elements[chart].start_tag.end != tree.elements[node].start_tag.start) return unsupported;
        selected = node;
    }
    const node = selected orelse return null;
    const raw = tree.sourceOf(node);
    if (!std.mem.startsWith(u8, raw, prefix) or !std.mem.endsWith(u8, raw, suffix)) return unsupported;
    var values = try @import("chart_rich_text_values.zig").collect(a, tree, .{});
    defer values.deinit(a);
    var text: ?[]const u8 = null;
    for (values.items) |value| {
        if (value.owner_node != node) continue;
        if (text != null or value.owner_role != .chart_title or !value.plain_text_complete) return unsupported;
        text = value.text;
    }
    const expected = try fragment(a, text orelse return unsupported);
    defer a.free(expected);
    if (!std.mem.eql(u8, raw, expected)) return unsupported;
    if (text_out) |out| out.* = try a.dupe(u8, text.?);
    return node;
}
