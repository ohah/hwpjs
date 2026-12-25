const std = @import("std");
const edit = @import("style_preservation.zig");
const History = @import("editor_history.zig").History;
const a = std.testing.allocator;
const fixtures = "legacy/rust/crates/hwp-core/tests/fixtures/";

fn load(name: []const u8) ![]u8 {
    const path = try std.fmt.allocPrint(a, fixtures ++ "{s}.hwp", .{name});
    defer a.free(path);
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, path, a, .limited(16_000_000));
}
fn save(session: *const edit.Session) ![]u8 {
    return (try session.save(a, .{ .allow_stale_layout = true })).bytes;
}
/// The words of every paragraph. Controls are left out.
fn words(session: *edit.Session) ![]u8 {
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (0..session.sectionCount()) |section| for (0..try session.paragraphCount(section)) |paragraph| {
        const text = try session.copyText(a, section, paragraph);
        defer a.free(text);
        try out.appendSlice(a, text);
        try out.append(a, '\n');
    };
    return out.toOwnedSlice(a);
}

fn check(target: []const u8, name: []const u8, paragraph: usize, unit: u32) !void {
    const input = try load(target);
    defer a.free(input);
    const donor = try load(name);
    defer a.free(donor);
    const session = try edit.Session.open(a, input);
    defer session.close();
    const before = try save(session);
    defer a.free(before);
    var history = try History.initV2(a, session, .{});
    defer history.deinit();
    var placed: ?usize = null;
    const command: edit.Command = .{ .insert_document = .{ .section = 0, .paragraph = paragraph, .unit = unit, .bytes = donor, .placed = &placed } };
    try std.testing.expect(try history.apply(session, command));
    try std.testing.expect(placed != null);
    const after = try save(session);
    defer a.free(after);
    const reopened = try edit.Session.open(a, after);
    defer reopened.close();
    const live = try words(session);
    defer a.free(live);
    const saved = try words(reopened);
    defer a.free(saved);
    try std.testing.expectEqualStrings(live, saved);
    // The document takes another one, and a second time the same.
    try std.testing.expect(try history.apply(session, command));
    const twice = try save(session);
    defer a.free(twice);
    (try edit.Session.open(a, twice)).close();
    _ = try history.undo(session);
    _ = try history.undo(session);
    const restored = try save(session);
    defer a.free(restored);
    try std.testing.expectEqualSlices(u8, before, restored);
    _ = try history.redo(session);
    const again = try save(session);
    defer a.free(again);
    try std.testing.expectEqualSlices(u8, after, again);
}

test "HWP5 document insertion brings text, shapes, tables and pictures of the donor" {
    var failed = false;
    // The second document is older and has a shorter paragraph header.
    for ([_][]const u8{ "lists", "table-bug", "footnote-endnote", "sample-5017-pics", "textbox", "chart", "noori" }) |name| for ([_][]const u8{ "footnote-endnote", "charshape" }, [_]struct { usize, u32 }{ .{ 0, 16 }, .{ 1, 2 } }) |target, place| {
        check(target, name, place[0], place[1]) catch |err| {
            std.debug.print("\n{s} in {s}: {t}\n", .{ name, target, err });
            failed = true;
        };
    };
    try std.testing.expect(!failed);
}

test "HWP5 document insertion counts the notes on in the order of the text" {
    const input = try load("footnote-endnote");
    defer a.free(input);
    const session = try edit.Session.open(a, input);
    defer session.close();
    try session.apply(.{ .insert_document = .{ .section = 0, .paragraph = 0, .unit = 16, .bytes = input } });
    const saved = try save(session);
    defer a.free(saved);
    var source = try @import("../text_source.zig").Source.open(a, saved);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const note = @import("../body/note_control.zig");
    var next = [2]u32{ 1, 1 };
    var records = @import("../record.zig").Iterator.init(raw, .{});
    while (try records.next()) |record| {
        if (record.tag != 71) continue;
        const kind = note.kind((try @import("../body/control_header.zig").Header.parse(record.payload)).id) orelse continue;
        try std.testing.expectEqual(next[@backingInt(kind)], std.mem.readInt(u32, record.payload[4..8], .little));
        next[@backingInt(kind)] += 1;
    }
    try std.testing.expectEqual([2]u32{ 5, 5 }, next);
}
