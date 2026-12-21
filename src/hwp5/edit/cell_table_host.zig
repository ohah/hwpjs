//! HWP5 Tables 6, 58, 59. An existing paragraph can carry a terminal CR
//! without reporting it in its control mask. Prove the actual text and
//! ordered direct controls. Neither a mask nor a break flag creates a target.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const rules = @import("../body/control_rules.zig");
const wire = @import("../body/object_anchor_write.zig");

pub fn matches(tree: Tree, version: Version, table: usize) bool {
    if (version.raw != 0x05010001 or table >= tree.nodes.len) return false;
    const host = tree.nodes[table].parent orelse return false;
    const root = tree.nodes[host];
    if (root.parent != null or root.record.value != .header or root.record.framing.level != 0) return false;
    const head = root.record.value.header;
    if (head.line_segment_count != 0 or head.range_tag_count != 0 or (head.merge_tracking orelse 0) != 0 or head.extra.len != 0) return false;
    const prefix = head.break_flags == 3;
    if (prefix) {
        if (host != 0) return false;
    } else if (head.break_flags != 0 and head.break_flags != 4) return false;
    const numbered = head.control_mask & (1 << 21) != 0;
    if (numbered and !prefix) return false;
    var mask: u32 = 1 << 11;
    if (prefix) mask |= 1 << 2;
    if (numbered) mask |= 1 << 21;
    if (head.control_mask & ~@as(u32, 1 << 13) != mask) return false;

    const parts = @import("../body/paragraph_children.zig").collect(tree, host) catch return false;
    const text = tree.nodes[parts.text_node orelse return false].record.framing.payload;
    if (text.len / 2 != head.characterUnits() or parts.metadata.runs == null) return false;
    var cursor = host + 1;
    // TEXT and CHAR_SHAPE must be leaves, before all controls.
    while (cursor < root.subtree_end) : (cursor += 1) {
        const child = tree.nodes[cursor];
        if (child.record.value != .text and child.record.value != .char_runs) break;
        if (child.parent != host or child.record.framing.level != 1 or child.subtree_end != cursor + 1) return false;
    }
    if (prefix) {
        if (!takeControl(tree, host, &cursor, rules.section_id, version) or
            !takeControl(tree, host, &cursor, rules.column_id, version)) return false;
        if (numbered and !takeControl(tree, host, &cursor, rules.id("pgnp"), version)) return false;
    }
    if (cursor != table or !takeControl(tree, host, &cursor, rules.table_id, version) or cursor != root.subtree_end) return false;

    var it = @import("../body/text.zig").Iterator.init(text) catch return false;
    if (prefix) {
        if (!takeMarker(&it, 2, rules.section_id) or !takeMarker(&it, 2, rules.column_id)) return false;
        if (numbered and !takeMarker(&it, 21, rules.id("pgnp"))) return false;
    }
    var bound = false;
    while (it.next() catch return false) |item| {
        if (item.value == .text) continue;
        if (item.value.control.code == 13) return bound and item.start_unit + 1 == head.characterUnits();
        if (bound or !std.mem.eql(u8, item.raw, &wire.extended(11, rules.table_id))) return false;
        bound = true;
    }
    return false;
}

/// A fixed table never consumes a cached line. Only keep validated
/// paragraphs outside its entire host subtree, including header/footer text.
/// A null root retains the strict no-cache rule.
pub fn checkLineCache(tree: Tree, index: usize, retained_root: ?usize) !void {
    const node = tree.nodes[index];
    const paragraph = switch (node.record.value) {
        .line_segments => node.parent orelse return error.UnsupportedSourceLineCache,
        .header => |h| if (h.line_segment_count != 0) index else return,
        else => return,
    };
    const root = retained_root orelse return error.UnsupportedSourceLineCache;
    if (paragraph >= root and paragraph < tree.nodes[root].subtree_end) return error.UnsupportedSourceLineCache;
    // Validate the payload once at its header. Also reject stray records
    // whose parent did not declare any line segments.
    if (paragraph == index) return @import("source_grid_line_cache.zig").validateRetained(tree, paragraph);
    const parent = tree.nodes[paragraph].record.value;
    if (parent != .header or parent.header.line_segment_count == 0) return error.UnsupportedSourceLineCache;
}

fn takeMarker(it: *@import("../body/text.zig").Iterator, code: u16, id: u32) bool {
    const token = (it.next() catch return false) orelse return false;
    return std.mem.eql(u8, token.raw, &wire.extended(code, id));
}

fn takeControl(tree: Tree, host: usize, cursor: *usize, id: u32, version: Version) bool {
    const index = cursor.*;
    if (index >= tree.nodes[host].subtree_end) return false;
    const node = tree.nodes[index];
    if (node.parent != host or node.record.framing.level != 1 or node.record.value != .control_header) return false;
    const control = node.record.value.control_header;
    if (control.id != id) return false;
    switch (id) {
        rules.section_id => {
            _ = @import("../body/section_def.zig").Definition.parse(control.properties, version) catch return false;
        },
        rules.column_id => {
            const columns = @import("../body/column_def.zig").Definition.parse(control.properties) catch return false;
            if (node.subtree_end != index + 1 or columns.extra.len != 0 or columns.count() == 0) return false;
        },
        rules.id("pgnp") => {
            const number = @import("../body/page_number.zig").Properties.parse(control.properties) catch return false;
            if (node.subtree_end != index + 1 or number.extra.len != 0 or number.position() > 10) return false;
        },
        rules.table_id => {},
        else => return false,
    }
    cursor.* = node.subtree_end;
    return true;
}
