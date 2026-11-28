const std = @import("std");
const records = @import("note_create_records.zig");
const RecordIterator = @import("../record.zig").Iterator;
const a = std.testing.allocator;
const modern = @import("../version.zig").Version{ .raw = 0x05010001 };

fn options() records.Options {
    return .{
        .kind = .footnote,
        .number = 1,
        .instance_id = 0x7cacaf75,
        .paragraph_shape = 10,
        .character_shape = 4,
        .style = 11,
        .body = "각주입니다.",
    };
}

test "HWP5 note fragment exact observed footnote bytes and no line cache" {
    var fragment = try records.create(a, modern, options(), 0, 4096);
    defer fragment.deinit();
    try std.testing.expectEqualSlices(u8, &.{ 17, 0, 32, 32, 'n', 'f', 0, 0, 0, 0, 0, 0, 0, 0, 17, 0 }, &fragment.anchor_bytes);
    const tags = [_]u10{ 71, 72, 66, 67, 68, 71 };
    const levels = [_]u10{ 1, 2, 2, 3, 3, 3 };
    const expected = [_][]const u8{
        "20206e6601000000000029000000000075afac7c",
        "01000000000000000000000000000000",
        "10000080000004000a000b00010000000000000000000000",
        "12006f6e746100000000000000001200200001acfcc885c7c8b2e4b22e000d00",
        "0000000004000000",
        "6f6e7461010000000100000000002900",
    };
    var it = RecordIterator.init(fragment.records, .{});
    for (tags, levels, expected) |tag, level, hex| {
        const item = (try it.next()).?;
        try std.testing.expectEqual(tag, item.tag);
        try std.testing.expectEqual(level, item.level);
        var bytes: [32]u8 = undefined;
        try std.testing.expectEqualSlices(u8, try std.fmt.hexToBytes(&bytes, hex), item.payload);
    }
    try std.testing.expectEqual(null, try it.next());
}

test "HWP5 note fragment endnote numbering, invalid body, limits and allocation failures" {
    var opts = options();
    opts.kind = .endnote;
    opts.number = 42;
    opts.body = "끝😀";
    var fragment = try records.create(a, modern, opts, 1, 4096);
    defer fragment.deinit();
    try std.testing.expectEqualSlices(u8, "  ne", fragment.anchor_bytes[2..6]);
    var it = RecordIterator.init(fragment.records, .{});
    for (0..5) |_| _ = (try it.next()).?;
    const numbering = (try it.next()).?;
    const auto = try @import("../body/number_control.zig").Auto.parse(numbering.payload[4..]);
    try std.testing.expectEqual(@as(u4, 2), auto.header.kind());
    try std.testing.expectEqual(@as(u16, 42), auto.header.number);
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, valid: records.Options) !void {
            var result = try records.create(allocator, modern, valid, 1, 4096);
            result.deinit();
        }
    }.run, .{opts});
    try std.testing.expectError(error.UnsupportedNoteCreationProfile, records.create(a, .{ .raw = 0x05000300 }, opts, 0, 4096));
    try std.testing.expectError(error.LimitExceeded, records.create(a, modern, opts, 1022, 4096));
    try std.testing.expectError(error.LimitExceeded, records.create(a, modern, opts, 0, fragment.records.len - 1));
    opts.body = "한\n줄";
    try std.testing.expectError(error.InvalidNoteBody, records.create(a, modern, opts, 0, 4096));
}

test "HWP5 note fragment inserts into the actual section and preserves every unrelated record" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{raw});
    defer document.deinit(a);
    var before = try @import("source_tree.zig").parse(a, raw, modern, .{});
    defer before.deinit(a);
    const paragraph: usize = 0;
    const unit: u32 = 20;
    const owner = try document.sections[0].paragraphs[paragraph].originalNode();
    const writer = @import("note_create_section.zig");
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }) |kind| {
        var opts = options();
        opts.kind = kind;
        opts.instance_id += 10;
        opts.number = 3;
        var result = try writer.write(a, raw, modern, document.sections[0], paragraph, unit, opts, 128, 4_000_000);
        defer result.deinit(a);
        var after = try @import("source_tree.zig").parse(a, result.raw, modern, .{});
        defer after.deinit(a);
        try std.testing.expectEqual(@as(u32, 11), result.control_node);
        try std.testing.expectEqual(before.nodes.len + records.record_count - 1, after.nodes.len);
        try std.testing.expectEqual(@as(u32, 17), try result.map.get(12));
        const shared = @import("../body/paragraph_children.zig");
        const parts = try shared.collect(before, owner);
        const new_parts = try shared.collect(after, try result.map.get(owner));
        try std.testing.expectEqual(null, new_parts.line_node);
        for (before.nodes, 0..) |node, index| {
            if (index == owner or index == parts.text_node or index == parts.line_node or
                (node.parent == owner and (node.record.framing.tag == 68 or node.record.framing.tag == 70))) continue;
            const mapped = try result.map.get(@intCast(index));
            try std.testing.expectEqualSlices(u8, node.record.framing.raw, after.nodes[mapped].record.framing.raw);
        }
    }
    try std.testing.expectError(error.InvalidInlineCaret, writer.write(a, raw, modern, document.sections[0], paragraph, 0, options(), 128, 4_000_000));
}

test "HWP5 note fragment renumbers the actual stored reference and directly owned auto-number in order" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{raw});
    defer document.deinit(a);
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }, [_]usize{ 0, 3 }, [_]u32{ 28, 12 }) |kind, paragraph, unit| {
        var opts = options();
        opts.kind = kind;
        opts.number = 1;
        opts.instance_id += 200;
        var numbered = try @import("note_create_section.zig").writeNumbered(a, raw, modern, document.sections[0], paragraph, unit, opts, 128, 4_000_000);
        defer numbered.section.deinit(a);
        const changed = numbered.section;
        try std.testing.expectEqual(@as(u16, 2), numbered.number);
        var tree = try @import("source_tree.zig").parse(a, changed.raw, modern, .{});
        defer tree.deinit(a);
        var groups = try @import("../body/list_groups.zig").Groups.build(a, tree);
        defer groups.deinit(a);
        const report = try @import("../body/note_number_links.zig").inspect(tree, groups.items, .observed16);
        try std.testing.expectEqual(@as(usize, 5), report.matching_stored_numbers);
        try std.testing.expectEqual(@as(usize, 5), report.matching_kinds);
        var iterator = RecordIterator.init(changed.raw, .{});
        var target: u16 = 1;
        var other: u16 = 1;
        while (try iterator.next()) |record| {
            if (record.tag != 71) continue;
            const control = try @import("../body/control_header.zig").Header.parse(record.payload);
            const actual_kind = @import("../body/note_control.zig").kind(control.id) orelse continue;
            const expected = if (actual_kind == kind) &target else &other;
            try std.testing.expectEqual(@as(u32, expected.*), std.mem.readInt(u32, record.payload[4..8], .little));
            expected.* += 1;
        }
        try std.testing.expectEqual(@as(u16, 4), target);
        try std.testing.expectEqual(@as(u16, 3), other);
    }
}
