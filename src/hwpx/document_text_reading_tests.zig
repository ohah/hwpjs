const std = @import("std");
const editor = @import("editor_session.zig");
const Reading = @import("document_text_reading.zig").Reading;
const State = @import("../model/formatting_binding.zig").State;
const anchor = @import("document_text_anchor.zig");
const fixture = "legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx";

fn open(a: std.mem.Allocator) !editor.Session {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture, a, .limited(4_000_000));
    defer a.free(bytes);
    return editor.open(a, bytes, .{});
}

test "document text HX reading answers like a fresh one and ends with the next edit" {
    const a = std.testing.allocator;
    var session = try open(a);
    defer session.deinit();
    var lifetime: State = .{};
    try lifetime.open();
    const stamp: @import("../model/document_text_read_binding.zig").Stamp = .{ .epoch = lifetime.epoch, .serial = 7 };
    var reading = try Reading.open(a, &session, lifetime, null, stamp);
    defer reading.deinit();
    try std.testing.expect(reading.isCurrent(&session, lifetime, null, stamp));
    var other = lifetime;
    try other.open();
    try std.testing.expect(!reading.isCurrent(&session, other, null, stamp));
    try std.testing.expect(!reading.isCurrent(&session, lifetime, 1, stamp));
    try std.testing.expect(!reading.isCurrent(&session, lifetime, null, .{ .epoch = stamp.epoch, .serial = 8 }));
    try std.testing.expect(!reading.isCurrent(&session, lifetime, null, null));

    var found = false;
    const rows = reading.observation.snapshot.rows.items;
    for (0..rows.len) |index| {
        const row = reading.observation.snapshot.rows.items[index];
        const shown = try reading.paragraph(&session, row.section, row.source.paragraph);
        try std.testing.expectEqualStrings(row.text, shown.text);
        found = found or shown.text.len > 4;
    }
    try std.testing.expect(found);
    try std.testing.expectError(error.SourceBindingMismatch, reading.paragraph(&session, 0, rows.len));
    try std.testing.expectError(error.SourceBindingMismatch, reading.paragraph(&session, 1, 0));

    try std.testing.expect(try session.splice(0, 1, 0, 0, "x"));
    // The caller counts edits. A reading never outlives the count it was opened with.
    const edited: @TypeOf(stamp) = .{ .epoch = stamp.epoch, .serial = stamp.serial + 1 };
    try std.testing.expect(!reading.isCurrent(&session, lifetime, null, edited));
    var next = try Reading.open(a, &session, lifetime, null, edited);
    defer next.deinit();
    var edits: usize = 0;
    for (0..rows.len) |index| {
        const text = next.observation.snapshot.rows.items[index].text;
        try std.testing.expectEqualStrings(text, (try next.paragraph(&session, 0, index)).text);
        if (!std.mem.eql(u8, text, reading.observation.snapshot.rows.items[index].text)) {
            try std.testing.expectEqual(@as(u8, 'x'), text[0]);
            edits += 1;
        }
    }
    try std.testing.expectEqual(@as(usize, 1), edits);
}

test "document text HX reading gives back everything when memory runs out" {
    const a = std.testing.allocator;
    var session = try open(a);
    defer session.deinit();
    const Run = struct {
        fn read(allocator: std.mem.Allocator, live: *const editor.Session) !void {
            var lifetime: State = .{};
            try lifetime.open();
            var reading = try Reading.open(allocator, live, lifetime, null, null);
            defer reading.deinit();
            _ = try reading.paragraph(live, 0, 0);
        }
    };
    try @import("../testing/allocation_failures.zig").check(Run.read, .{&session});
}
