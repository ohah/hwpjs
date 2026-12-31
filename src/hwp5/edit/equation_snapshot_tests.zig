const std = @import("std");
const snapshot = @import("equation_snapshot.zig");
const model = @import("../../model/document.zig");
const a = std.testing.allocator;
const version = @import("../version.zig").Version{ .raw = 0x05010001 };
const anchor = [_]u8{ 11, 0, 'd', 'e', 'q', 'e', 0, 0, 0, 0, 0, 0, 0, 0, 11, 0 };
// Independent EQEDIT bytes: script x, 1000 HWPUNIT, COLORREF 0x112233,
// baseline -2, unknown 7, version v, opaque trailing byte 0xab.
const payload = [_]u8{ 1, 0, 0, 0, 1, 0, 120, 0, 0xe8, 3, 0, 0, 0x33, 0x22, 0x11, 0, 0xfe, 0xff, 7, 0, 1, 0, 118, 0, 0xab };
fn record(out: *std.ArrayList(u8), tag: u32, level: u32, bytes: []const u8) !void {
    var header: [4]u8 = undefined;
    std.mem.writeInt(u32, &header, tag | (level << 10) | (@as(u32, @intCast(bytes.len)) << 20), .little);
    try out.appendSlice(a, &header);
    try out.appendSlice(a, bytes);
}
fn rawSection() ![]u8 {
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var header: [22]u8 = @splat(0);
    std.mem.writeInt(u32, header[0..4], 8, .little);
    try record(&out, 66, 0, &header);
    try record(&out, 67, 1, &anchor);
    try record(&out, 71, 1, &([_]u8{ 'd', 'e', 'q', 'e' } ++ @as([40]u8, @splat(0))));
    try record(&out, 88, 2, &payload);
    return out.toOwnedSlice(a);
}
fn paragraphs(tokens: []model.Token) [1]model.Paragraph {
    return .{.{ .source_node = 0, .parent_node = null, .declared_units = 8, .text_present = true, .para_shape_id = 0, .style_id = 0, .tokens = tokens, .character_runs = &.{}, .deferred_direct_records = 0 }};
}
fn allocationProbe(allocator: std.mem.Allocator, raw: []const u8, rows: []const model.Paragraph) !void {
    const result = try snapshot.encode(allocator, raw, version, rows, .version_only);
    defer allocator.free(result);
}
test "HWP5 equation snapshot owns script metadata and exact current physical binding" {
    const raw = try rawSection();
    var control = anchor;
    var tokens = [_]model.Token{.{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &control }};
    const rows = paragraphs(&tokens);
    const result = snapshot.encode(a, raw, version, &rows, .version_only) catch |err| {
        a.free(raw);
        return err;
    };
    a.free(raw);
    defer a.free(result);
    var value = try std.json.parseFromSlice(std.json.Value, a, result, .{});
    defer value.deinit();
    const sources = value.value.object.get("sources").?.array.items;
    try std.testing.expectEqual(@as(usize, 1), sources.len);
    const source = sources[0].object;
    try std.testing.expectEqual(@as(i64, 120), source.get("scriptUtf16LE").?.array.items[0].integer);
    try std.testing.expectEqual(@as(i64, 0xab), source.get("extraBytes").?.array.items[0].integer);
    try std.testing.expectEqual(@as(i64, -2), source.get("baseline").?.integer);
    const site = source.get("site").?.object;
    try std.testing.expectEqual(@as(i64, 3), site.get("equation_node").?.integer);
    try std.testing.expectEqual(@as(i64, 0), site.get("paragraph").?.integer);
    try std.testing.expectEqual(@as(i64, 0), site.get("current_unit").?.integer);
}
test "HWP5 equation snapshot rejects missing and duplicate current owners" {
    const raw = try rawSection();
    defer a.free(raw);
    var control = anchor;
    var tokens = [_]model.Token{.{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &control }};
    const rows = paragraphs(&tokens);
    try std.testing.expectError(error.MissingCurrentEquationAnchor, snapshot.encode(a, raw, version, &.{}, .version_only));
    try std.testing.expectError(error.SourceBindingMismatch, snapshot.encode(a, raw, version, &.{ rows[0], rows[0] }, .version_only));
}
test "HWP5 equation snapshot allocation failures release owned wire and lookup state" {
    const raw = try rawSection();
    defer a.free(raw);
    var control = anchor;
    var tokens = [_]model.Token{.{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &control }};
    const rows = paragraphs(&tokens);
    var calls: usize = 0;
    const sweep = @import("../../testing/allocation_failures.zig");
    try sweep.check(struct {
        fn run(allocator: std.mem.Allocator, bytes: []const u8, source_rows: []const model.Paragraph, count: *usize) !void {
            count.* += 1;
            try allocationProbe(allocator, bytes, source_rows);
        }
    }.run, .{ raw, @as([]const model.Paragraph, &rows), &calls });
    try std.testing.expect(calls >= sweep.success_controls);
    std.debug.print("H5_EQ_SNAPSHOT_OOM callbacks={d} induced={d}\n", .{ calls, calls - sweep.success_controls });
}

test "HWP5 inline equation print sources require fixed geometry and exact live anchor" {
    const query = @import("equation_sources.zig");
    const raw = try rawSection();
    defer a.free(raw);
    // Use the public inline control's exact 46-byte layout and flags.
    // rawSection holds 22B paragraph + 16B text before the control.
    const control = 4 + 22 + 4 + 16 + 4;
    // The old snapshot fixture has no description word. Construct an exact
    // control without changing any old snapshot cases.
    var inline_raw: std.ArrayList(u8) = .empty;
    defer inline_raw.deinit(a);
    try inline_raw.appendSlice(a, raw[0 .. control - 4]);
    var fixed: [46]u8 = @splat(0);
    @memcpy(fixed[0..4], "deqe");
    std.mem.writeInt(u32, fixed[4..8], 0x000a0315, .little);
    std.mem.writeInt(u32, fixed[16..20], 6000, .little);
    std.mem.writeInt(u32, fixed[20..24], 2000, .little);
    std.mem.writeInt(u32, fixed[36..40], 1, .little);
    try record(&inline_raw, 71, 1, &fixed);
    var eq = payload;
    eq[0] = 0;
    try record(&inline_raw, 88, 2, &eq);
    var live = anchor;
    var tokens = [_]model.Token{.{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &live }};
    const rows = paragraphs(&tokens);
    const nodes = try query.inlinePrintNodes(a, inline_raw.items, version, &rows, .{});
    defer a.free(nodes);
    try std.testing.expectEqualSlices(u32, &.{3}, nodes);

    for ([_]struct { offset: usize, value: u32 }{
        .{ .offset = control + 4, .value = 0x000a0314 }, // floating
        .{ .offset = control + 4, .value = 0x200a0315 }, // caption flag
        .{ .offset = control + 20, .value = 0 }, // zero height
        .{ .offset = control + fixed.len + 4, .value = 1 }, // EQEDIT line mode
    }) |case| {
        const word = inline_raw.items[case.offset..][0..4];
        const before = std.mem.readInt(u32, word, .little);
        std.mem.writeInt(u32, word, case.value, .little);
        defer std.mem.writeInt(u32, word, before, .little);
        const rejected = try query.inlinePrintNodes(a, inline_raw.items, version, &rows, .{});
        defer a.free(rejected);
        try std.testing.expectEqualSlices(u32, &.{}, rejected);
    }
    live[6] = 1;
    try std.testing.expectError(error.SourceBindingMismatch, query.inlinePrintNodes(a, inline_raw.items, version, &rows, .{}));
}

test "HWP5 floating equation print sources prove the observed frame and live marker" {
    const query = @import("equation_sources.zig");
    var raw: std.ArrayList(u8) = .empty;
    defer raw.deinit(a);
    var header: [22]u8 = @splat(0);
    std.mem.writeInt(u32, header[0..4], 8, .little);
    try record(&raw, 66, 0, &header);
    try record(&raw, 67, 1, &anchor);
    const owner = [_]u8{ 0x64, 0x65, 0x71, 0x65, 0x10, 0x23, 0x6a, 0xc, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x16, 0x17, 0x0, 0x0, 0x45, 0x15, 0x0, 0x0, 0x0, 0x0, 0x0, 0x0, 0x38, 0x0, 0x38, 0x0, 0x0, 0x0, 0x0, 0x0, 0x8c, 0xe5, 0xb0, 0x41, 0x0, 0x0, 0x0, 0x0, 0x6, 0x0, 0x18, 0xc2, 0xdd, 0xc2, 0x85, 0xc7, 0xc8, 0xb2, 0xe4, 0xb2, 0x2e, 0x0, 0x0, 0x0 };
    try record(&raw, 71, 1, &owner);
    var eq = payload;
    eq[0] = 0;
    try record(&raw, 88, 2, &eq);
    var live = anchor;
    var tokens = [_]model.Token{.{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &live }};
    const rows = paragraphs(&tokens);
    const sources = try query.floatingPrintSources(a, raw.items, version, &rows, .{});
    defer a.free(sources);
    try std.testing.expectEqualSlices(query.FloatingPrintSource, &.{.{ .node = 3, .width = 5910, .height = 5445, .margins = .{ 56, 56, 0, 0 } }}, sources);
    const inline_nodes = try query.inlinePrintNodes(a, raw.items, version, &rows, .{});
    defer a.free(inline_nodes);
    try std.testing.expectEqual(@as(usize, 0), inline_nodes.len);
    const boxes = try query.boxes(a, raw.items, version, .{});
    defer a.free(boxes);
    // 0x0c6a2310 places the frame in front of text, relative to the paragraph.
    try std.testing.expectEqualSlices(query.Box, &.{.{
        .node = 3,
        .width = 5910,
        .height = 5445,
        .place = .{ .margins = .{ 56, 56, 0, 0 }, .x = 0, .y = 0, .relations = .{ 2, 3, 0, 0 }, .wrap = 3, .order = 0 },
    }}, boxes);

    const offset = 4 + 22 + 4 + anchor.len + 4;
    for ([_]usize{ 4, 12, 16, 28, 58 }) |index| {
        raw.items[offset + index] ^= 1;
        defer raw.items[offset + index] ^= 1;
        const refused = try query.floatingPrintSources(a, raw.items, version, &rows, .{});
        defer a.free(refused);
        try std.testing.expectEqual(@as(usize, 0), refused.len);
    }
    live[6] = 1;
    try std.testing.expectError(error.SourceBindingMismatch, query.floatingPrintSources(a, raw.items, version, &rows, .{}));
}

test "HWP5 inline equation print sources bind all public latex equation query owners" {
    const query = @import("equation_sources.zig");
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/latex.hwp", a, .limited(2 * 1024 * 1024));
    defer a.free(input);
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const section = try source.decodeSection(a, 0);
    defer a.free(section);
    const v = source.header.version();
    var document = try @import("../model_projection.zig").fromDecodedSections(a, v, &.{section});
    defer document.deinit(a);
    const rows = document.sections[0].paragraphs;
    const nodes = try query.inlinePrintNodes(a, section, v, rows, .{});
    defer a.free(nodes);
    // Two controls per body paragraph. Only 78, 133 and 135 carry a description.
    try std.testing.expectEqualSlices(u32, &.{ 34, 36, 45, 47, 56, 58, 67, 69, 78, 80, 89, 91, 100, 102, 111, 113, 122, 124, 133, 135 }, nodes);
    const floating = try query.floatingPrintSources(a, section, v, rows, .{});
    defer a.free(floating);
    try std.testing.expectEqual(@as(usize, 0), floating.len);
}

test "HWP5 inline equation print sources keep latex equation query profiles and captions separate" {
    const query = @import("equation_sources.zig");
    var header: [22]u8 = @splat(0);
    std.mem.writeInt(u32, header[0..4], 8, .little);
    var live = anchor;
    var tokens = [_]model.Token{.{ .start_unit = 0, .kind = .control, .encoding = .utf16le, .raw = &live }};
    const rows = paragraphs(&tokens);
    var raw: std.ArrayList(u8) = .empty;
    defer raw.deinit(a);
    try record(&raw, 66, 0, &header);
    try record(&raw, 67, 1, &anchor);
    const prefix = raw.items.len;

    // Default to the 58-byte form, with independently encoded UTF-16LE bytes.
    const Case = struct {
        flags: u32 = 0x0c2a2311,
        side: u8 = 56,
        size: usize = 58,
        units: u8 = 6,
        width: u32 = 9500,
        height: u32 = 2654,
        flip: ?usize = null,
        list_level: ?u32 = null,
        line_mode: u8 = 0,
        accepted: bool = false,
    };
    for ([_]Case{
        .{ .flags = 0x000a0315, .side = 0, .size = 46, .units = 0, .accepted = true },
        .{ .size = 46, .units = 0, .accepted = true },
        .{ .flags = 0x000a0315, .size = 46, .units = 0 },
        .{ .side = 0, .size = 46, .units = 0 },
        .{ .flags = 0x000a0315, .side = 0 }, // old profile with a description
        .{ .size = 44 }, // missing length
        .{ .units = 5 }, // unclaimed bytes
        .{ .units = 7 }, // truncated
        .{ .flip = 46 }, // different description of the same length
        .{ .size = 60 }, // trailing zero word
        .{ .flags = 0x2c2a2311 }, // declared caption
        .{ .list_level = 2 }, // undeclared list under the control
        .{ .list_level = 3 }, // undeclared list under EQEDIT
        .{ .flags = 0x0c2a2310 }, // floating
        .{ .flags = 0x0c282311 }, // relative width
        .{ .flip = 12 }, // x offset
        .{ .width = 0 },
        .{ .height = 0x80000000 },
        .{ .flip = 32 }, // top margin
        .{ .flip = 36 }, // zero instance ID
        .{ .flip = 40 }, // page break
        .{ .line_mode = 1 },
        .{ .accepted = true }, // keep the named form for the ownership checks
    }) |case| {
        raw.shrinkRetainingCapacity(prefix);
        var fixed: [60]u8 = @splat(0);
        @memcpy(fixed[0..4], "deqe");
        std.mem.writeInt(u32, fixed[4..8], case.flags, .little);
        std.mem.writeInt(u32, fixed[16..20], case.width, .little);
        std.mem.writeInt(u32, fixed[20..24], case.height, .little);
        fixed[28] = case.side;
        fixed[30] = case.side;
        fixed[36] = 1;
        fixed[44] = case.units;
        @memcpy(fixed[46..58], &[_]u8{ 0x18, 0xc2, 0xdd, 0xc2, 0x85, 0xc7, 0xc8, 0xb2, 0xe4, 0xb2, 0x2e, 0 });
        if (case.flip) |i| fixed[i] ^= 1;
        try record(&raw, 71, 1, fixed[0..case.size]);
        var eq = payload;
        eq[0] = case.line_mode;
        try record(&raw, 88, 2, &eq);
        if (case.list_level) |level| try record(&raw, 72, level, &@as([22]u8, @splat(0)));
        const nodes = try query.inlinePrintNodes(a, raw.items, version, &rows, .{});
        defer a.free(nodes);
        const expected: []const u32 = if (case.accepted) &.{3} else &.{};
        try std.testing.expectEqualSlices(u32, expected, nodes);
    }
    try std.testing.expectError(error.SourceBindingMismatch, query.inlinePrintNodes(a, raw.items, version, &.{ rows[0], rows[0] }, .{}));
    live[6] = 1;
    try std.testing.expectError(error.SourceBindingMismatch, query.inlinePrintNodes(a, raw.items, version, &rows, .{}));
    live[6] = 0;
    raw.items[prefix - anchor.len + 6] = 1;
    try std.testing.expectError(error.SourceBindingMismatch, query.inlinePrintNodes(a, raw.items, version, &rows, .{}));
}
