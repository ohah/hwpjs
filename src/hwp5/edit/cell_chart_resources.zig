//! Cell edits retain their neighbors. A frame that looks like the writer's
//! spec24 OLE is insufficient if its existing BinData is absent or unrelated.
const std = @import("std");
const candidate = @import("../chart/candidate_snapshot.zig");
const unsupported = error.UnsupportedCellChartResource;

/// Use the *previous* resource set. A newly appended stream must never make
/// a dangling reference in another cell appear valid. The section writer
/// independently proves the exact owner chain, marker and component bytes.
pub fn require(a: std.mem.Allocator, session: anytype, state: anytype, section: usize, paragraph: usize) !void {
    if (section >= state.decoded.len or section >= state.document.sections.len) return error.InvalidSection;
    const part = state.document.sections[section];
    if (paragraph >= part.paragraphs.len) return error.InvalidParagraph;
    const parent = part.paragraphs[paragraph].parent_node orelse return;
    var tree = try @import("source_tree.zig").parse(a, state.decoded[section], state.source.header.version(), .{});
    defer tree.deinit(a);
    if (parent >= tree.nodes.len) return error.SourceBindingMismatch;
    const ctrl = tree.nodes[parent];
    if (ctrl.record.value != .control_header or ctrl.record.value.control_header.id != @import("../body/control_rules.zig").table_id) return error.SourceBindingMismatch;
    var ordinals: std.AutoHashMapUnmanaged(u16, void) = .empty;
    defer ordinals.deinit(a);
    for (tree.nodes[parent + 1 .. ctrl.subtree_end]) |member| {
        const f = member.record.framing;
        if (f.tag != @import("../body/ole.zig").tag) continue;
        if (ordinals.count() == candidate.max_sites) return error.LimitExceeded;
        const ole = try @import("../body/ole.zig").Properties.read(f.payload, .{ .explicit = .spec24 });
        if (ole.bin_data_id == 0 or (try ordinals.getOrPut(a, ole.bin_data_id)).found_existing) return unsupported;
    }
    if (ordinals.count() == 0) return;
    var source = try @import("../chart/created_resource_read.zig").prepare(a, session, !state.chart_resources.empty());
    defer source.deinit(a);
    var index = try @import("binary_resource_index.zig").Index.init(a, source.get(&state.source));
    defer index.deinit(a);
    var ids: std.AutoHashMapUnmanaged(u16, void) = .empty;
    defer ids.deinit(a);
    var total: usize = 0;
    var iter = ordinals.keyIterator();
    while (iter.next()) |ordinal| {
        const item = try candidate.inspect(a, &index, ordinal.*, &total);
        if (item.state != .modern_chart or item.resource_sha256 == null or item.presentation_streams != 1) return unsupported;
        const id = item.physical_id orelse return unsupported;
        if ((try ids.getOrPut(a, id)).found_existing) return unsupported;
    }
}
