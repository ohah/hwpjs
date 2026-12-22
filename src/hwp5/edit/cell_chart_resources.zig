//! A cell edit can append a BinData stream. A reference beyond the current
//! streams would then point to it, so such a table is refused.
const std = @import("std");
const picture = @import("../body/shape_picture.zig");
const ole = @import("../body/ole.zig");

pub fn require(a: std.mem.Allocator, session: anytype, state: anytype, section: usize, paragraph: usize) !void {
    if (section >= state.decoded.len or section >= state.document.sections.len) return error.InvalidSection;
    const part = state.document.sections[section];
    if (paragraph >= part.paragraphs.len) return error.InvalidParagraph;
    const parent = part.paragraphs[paragraph].parent_node orelse return;
    var tree = try @import("source_tree.zig").parse(a, state.decoded[section], state.source.header.version(), .{});
    defer tree.deinit(a);
    if (parent >= tree.nodes.len) return error.SourceBindingMismatch;
    const control = tree.nodes[parent];
    if (control.record.value != .control_header or control.record.value.control_header.id != @import("../body/control_rules.zig").table_id) return error.SourceBindingMismatch;
    // The highest reference of a picture and of a chart.
    var last: [2]u16 = @splat(0);
    for (tree.nodes[parent + 1 .. control.subtree_end]) |member| {
        const record = member.record.framing;
        switch (record.tag) {
            picture.tag => last[0] = @max(last[0], (try picture.Picture.parse(record.payload, .interleaved, .base73)).image.bin_data_id),
            ole.tag => last[1] = @max(last[1], (try ole.Properties.parseKnown(record.payload)).bin_data_id),
            else => {},
        }
    }
    if (last[0] == 0 and last[1] == 0) return;
    var source = try @import("../chart/created_resource_read.zig").prepare(a, session, !state.chart_resources.empty());
    defer source.deinit(a);
    var index = try @import("binary_resource_index.zig").Index.init(a, source.get(&state.source));
    defer index.deinit(a);
    if (last[0] > index.records.len) return error.UnsupportedCellPictureResource;
    if (last[1] > index.records.len) return error.UnsupportedCellChartResource;
}
