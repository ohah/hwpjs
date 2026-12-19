//! The Korean bar-chart shell owns the rich title and the following
//! automatic-title flag together. Never erase arbitrary rich formatting.
const std = @import("std");
const Tree = @import("chart_tree.zig").Tree;
const uri = @import("chart_namespace.zig").uri;
const authored = @import("chart_create_title.zig");
const unsupported = error.UnsupportedChartBarDirection;

pub const prefix = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" ++
    "<c:chartSpace xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\">" ++
    "<c:lang val=\"ko-KR\"/><c:chart>";
const title_prefix = "<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang=\"ko-KR\"/><a:t>";
const title_suffix = "</a:t></a:r></a:p></c:rich></c:tx><c:overlay val=\"0\"/></c:title>";
const present = "<c:autoTitleDeleted val=\"0\"/>";
const deleted = "<c:autoTitleDeleted val=\"1\"/>";

pub const Site = struct {
    text: ?[]const u8,
    end: usize,
};

fn fragment(a: std.mem.Allocator, title: []const u8) ![]u8 {
    try authored.validate(title);
    const encoded = try @import("../xml/text_writer.zig").encode(a, title, @import("chart_create_data.zig").max_text_bytes);
    defer a.free(encoded);
    return std.mem.concat(a, u8, &.{ title_prefix, encoded, title_suffix });
}

// The caller checks the rest of the plot against the bar authoring profile.
pub fn read(a: std.mem.Allocator, tree: *const Tree, chart: usize) !Site {
    if (tree.elements[chart].start_tag.end != prefix.len or !std.mem.startsWith(u8, tree.source, prefix))
        return unsupported;
    const first = tree.elements[chart].first_child orelse return unsupported;
    if (tree.elements[first].start_tag.start != prefix.len) return unsupported;
    const flag = if (tree.elements[first].is(uri, "title")) tree.elements[first].next_sibling orelse return unsupported else first;
    const area = tree.elements[flag].next_sibling orelse return unsupported;
    if (!tree.elements[area].is(uri, "plotArea") or tree.elements[area].start_tag.start != tree.elements[flag].end) return unsupported;
    if (tree.elements[first].is(uri, "autoTitleDeleted") and std.mem.eql(u8, tree.sourceOf(first), deleted))
        return .{ .text = null, .end = tree.elements[first].end };
    if (!tree.elements[first].is(uri, "title")) return unsupported;
    if (!tree.elements[flag].is(uri, "autoTitleDeleted") or tree.elements[flag].start_tag.start != tree.elements[first].end or
        !std.mem.eql(u8, tree.sourceOf(flag), present)) return unsupported;
    var titles = try @import("chart_rich_text_values.zig").collect(a, tree, .{ .max_values = 1 });
    defer titles.deinit(a);
    if (titles.items.len != 1 or titles.items[0].owner_node != first or
        titles.items[0].owner_role != .chart_title or !titles.items[0].plain_text_complete) return unsupported;
    const text = titles.items[0].text;
    const xml = fragment(a, text) catch |err| switch (err) {
        error.InvalidChartCreateTitle => return unsupported,
        else => return err,
    };
    defer a.free(xml);
    if (!std.mem.eql(u8, tree.sourceOf(first), xml)) return unsupported;
    return .{ .text = try a.dupe(u8, text), .end = tree.elements[flag].end };
}

pub fn write(a: std.mem.Allocator, source: []const u8, end: usize, title: ?[]const u8, limit: usize) ![]u8 {
    const xml = if (title) |text| try fragment(a, text) else "";
    defer if (title != null) a.free(xml);
    const replacement = try std.mem.concat(a, u8, &.{ xml, if (title != null) present else deleted });
    defer a.free(replacement);
    return @import("xml_source_writer.zig").write(a, source, &.{.{
        .start = prefix.len,
        .end = end,
        .text = "",
        .serialized_xml = replacement,
    }}, limit);
}
