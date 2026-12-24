//! Built from synthetic documents: this contract also runs where the sample files are not.
const std = @import("std");
const editor = @import("editor_session.zig");
const Fixture = @import("document_text_test_fixture.zig").Fixture;
const Reading = @import("document_text_reading.zig").Reading;
const State = @import("../model/formatting_binding.zig").State;

test "document text HX reading answers like a fresh one and ends with the next edit" {
    const a = std.testing.allocator;
    const fixture = try Fixture.create(a, 2);
    defer fixture.deinit();
    const session = &fixture.session;
    var lifetime: State = .{};
    try lifetime.open();
    const stamp: @import("../model/document_text_read_binding.zig").Stamp = .{ .epoch = lifetime.epoch, .serial = 7 };
    var reading = try Reading.open(a, session, lifetime, null, stamp);
    defer reading.deinit();
    try std.testing.expect(reading.isCurrent(session, lifetime, null, stamp));
    var other = lifetime;
    try other.open();
    try std.testing.expect(!reading.isCurrent(session, other, null, stamp));
    try std.testing.expect(!reading.isCurrent(session, lifetime, 1, stamp));
    try std.testing.expect(!reading.isCurrent(session, lifetime, null, .{ .epoch = stamp.epoch, .serial = 8 }));
    try std.testing.expect(!reading.isCurrent(session, lifetime, null, null));

    const rows = reading.observation.snapshot.rows.items;
    var paragraphs: usize = 0;
    for (rows) |row| {
        if (row.source != .paragraph) continue;
        const shown = try reading.paragraph(session, row.section, row.source.paragraph);
        // The list shows a table made in this session as an object. The text of the display leaves it out.
        const expected = if (row.source.paragraph == 1) "😀" else row.text;
        try std.testing.expectEqualStrings(expected, shown.text);
        paragraphs += 1;
    }
    try std.testing.expectEqual(@as(usize, 2), paragraphs);
    try std.testing.expectError(error.SourceBindingMismatch, reading.paragraph(session, 0, rows.len));
    try std.testing.expectError(error.SourceBindingMismatch, reading.paragraph(session, 1, 0));

    try std.testing.expect(try session.splice(0, 1, 0, 0, "x"));
    // The caller counts edits. A reading never outlives the count it was opened with.
    const edited: @TypeOf(stamp) = .{ .epoch = stamp.epoch, .serial = stamp.serial + 1 };
    try std.testing.expect(!reading.isCurrent(session, lifetime, null, edited));
    var next = try Reading.open(a, session, lifetime, null, edited);
    defer next.deinit();
    var edits: usize = 0;
    for (next.observation.snapshot.rows.items, rows) |now, before| {
        if (!std.mem.eql(u8, now.text, before.text)) {
            try std.testing.expectEqualStrings("xneedle", now.text);
            try std.testing.expectEqualStrings(now.text, (try next.paragraph(session, 0, now.source.paragraph)).text);
            edits += 1;
        }
    }
    try std.testing.expectEqual(@as(usize, 1), edits);
}

test "document text HX reading gives back everything when memory runs out" {
    const a = std.testing.allocator;
    const fixture = try Fixture.create(a, 2);
    defer fixture.deinit();
    const Run = struct {
        fn read(allocator: std.mem.Allocator, live: *const editor.Session) !void {
            var lifetime: State = .{};
            try lifetime.open();
            var reading = try Reading.open(allocator, live, lifetime, null, null);
            defer reading.deinit();
            _ = try reading.paragraph(live, 0, 0);
        }
    };
    try @import("../testing/allocation_failures.zig").check(Run.read, .{@as(*const editor.Session, &fixture.session)});
}
