//! A new caption for the object at a place in a paragraph: a list with one paragraph right behind
//! the control of the object.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Version = @import("../version.zig").Version;
const Header = @import("../body/paragraph_header.zig").Header;
const values = @import("../../model/control_insertion.zig");
const rules = @import("../body/control_rules.zig");
const common = @import("../body/object_common.zig");
const numbers = @import("../body/number_control.zig");
const append = @import("../record_writer.zig").append;
const Result = @import("inline_create_section.zig").Result;

const has_caption = 1 << 29;
const number_mark = 18;
/// What an automatic number counts, and the same thing as the flags of an object name it.
const Kind = struct { number: u4, object: u3, label: []const u8 };

/// Hangul counts every object of a kind, with a caption or without.
fn count(nodes: []const @import("../body/tree.zig").Node, kind: Kind, from: u16) u16 {
    var last = from;
    for (nodes) |node| {
        if (node.record.value != .control_header) continue;
        const header = node.record.value.control_header;
        if (common.supports(header.id)) {
            const object = common.parseControl(header) catch continue;
            if (object.flags >> 26 & 7 == kind.object) last +|= 1;
        } else if (numbers.parse(header.id, header.properties) catch null) |value| switch (value) {
            .auto => {},
            .restart => |restart| if (restart.header.kind() == kind.number) {
                last = restart.header.number -| 1;
            },
        };
    }
    return last;
}

fn controlAt(a: std.mem.Allocator, tree: Tree, owner: usize, unit: u32) !usize {
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    for (links.items) |link| if (link.paragraph_node == owner and link.start_unit == unit and link.code == 11) return link.control_node;
    return error.MissingCaptionOwner;
}

pub fn write(a: std.mem.Allocator, earlier: []const []u8, version: Version, tree: Tree, owner: usize, unit: u32, caption: values.Caption, resources: values.Resources, limit: usize) !Result {
    if (tree.nodes[owner].parent != null) _ = @import("cell_object_host.zig").find(a, tree, owner) catch |err| switch (err) {
        error.UnsupportedPictureInsertionHost => return error.UnsupportedInlineHost,
        else => return err,
    };
    const control = try controlAt(a, tree, owner, unit);
    const header = tree.nodes[control].record.value.control_header;
    if (!common.supports(header.id)) return error.UnsupportedCaptionOwner;
    const object = try common.parseControl(header);
    if (object.hasCaption()) return error.ControlCaptionExists;
    const kind: Kind = if (header.id == rules.table_id) .{ .number = 4, .object = 2, .label = "표" } else if (header.id == rules.equation_id) .{ .number = 5, .object = 3, .label = "수식" } else .{ .number = 3, .object = 1, .label = "그림" };

    var number: u16 = 0;
    for (earlier) |raw| {
        var section = try @import("source_tree.zig").parse(a, raw, version, .{});
        defer section.deinit(a);
        number = count(section.nodes, kind, number);
    }
    number = count(tree.nodes[0..control], kind, number) +| 1;

    const map = try a.alloc(?u32, tree.nodes.len);
    errdefer a.free(map);
    @memset(map, null);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var emitted: u32 = 0;
    var target: u32 = 0;
    for (tree.nodes, 0..) |node, old| {
        const record = node.record.framing;
        // The line that holds the object gets another height.
        if (record.tag == 69 and node.parent == owner) continue;
        map[old] = emitted;
        if (old == control or old == owner) {
            const payload = try a.dupe(u8, record.payload);
            defer a.free(payload);
            if (old == owner) {
                std.mem.writeInt(u16, payload[Header.line_segment_count_offset..][0..2], 0, .little);
            } else std.mem.writeInt(u32, payload[4..8], object.flags | has_caption, .little);
            try append(a, &out, record.tag, record.level, payload, limit);
        } else try out.appendSlice(a, record.raw);
        emitted += 1;
        if (old == control) {
            target = emitted - 1;
            emitted += try list(a, &out, version, caption, kind, number, object.width, resources, record.level + 1, limit);
        }
    }
    if (out.items.len > limit) return error.LimitExceeded;
    return .{ .raw = try out.toOwnedSlice(a), .map = .{ .nodes = map }, .control_node = target };
}

fn list(a: std.mem.Allocator, out: *std.ArrayList(u8), version: Version, caption: values.Caption, kind: Kind, number: u16, object_width: u32, resources: values.Resources, level: u10, limit: usize) !u32 {
    var head: [30]u8 = @splat(0);
    std.mem.writeInt(u32, head[0..4], 1, .little);
    std.mem.writeInt(u32, head[8..12], @backingInt(caption.side), .little);
    std.mem.writeInt(u32, head[12..16], values.Caption.width, .little);
    std.mem.writeInt(u16, head[16..18], values.Caption.gap, .little);
    std.mem.writeInt(u32, head[18..22], object_width, .little);
    // Files since 5.1 keep eight more bytes.
    try append(a, out, 72, level, head[0..if (version.raw >= 0x05010000) 30 else 22], limit);

    const label = try std.unicode.utf8ToUtf16LeAlloc(a, kind.label);
    defer a.free(label);
    var text: std.ArrayList(u8) = .empty;
    defer text.deinit(a);
    try text.appendSlice(a, std.mem.sliceAsBytes(label));
    try text.appendSlice(a, &.{ ' ', 0 });
    try text.appendSlice(a, &@import("../body/object_anchor_write.zig").extended(number_mark, rules.id("atno")));
    try text.appendSlice(a, &.{ ' ', 0, 13, 0 });
    var paragraph: [24]u8 = @splat(0);
    std.mem.writeInt(u32, paragraph[Header.character_count_offset..][0..4], 0x80000000, .little);
    Header.writeTextCounts(&paragraph, @intCast(text.items.len / 2), 1, 0);
    std.mem.writeInt(u32, paragraph[Header.control_mask_offset..][0..4], 1 << number_mark, .little);
    std.mem.writeInt(u16, paragraph[Header.para_shape_id_offset..][0..2], std.math.cast(u16, resources.paragraph) orelse return error.InvalidParagraphShapeReference, .little);
    paragraph[Header.style_id_offset] = std.math.cast(u8, resources.style) orelse return error.InvalidStyleReference;
    // 5.0.3.2 added the merge tracking word.
    try append(a, out, 66, level, paragraph[0..if (version.raw >= 0x05000302) 24 else 22], limit);
    try append(a, out, 67, level + 1, text.items, limit);
    var runs: [8]u8 = @splat(0);
    std.mem.writeInt(u32, runs[4..8], resources.character, .little);
    try append(a, out, 68, level + 1, &runs, limit);
    var automatic: [16]u8 = @splat(0);
    std.mem.writeInt(u32, automatic[0..4], rules.id("atno"), .little);
    std.mem.writeInt(u32, automatic[4..8], kind.number, .little);
    std.mem.writeInt(u16, automatic[8..10], number, .little);
    try append(a, out, 71, level + 1, &automatic, limit);
    return 5;
}
