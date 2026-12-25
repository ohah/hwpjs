const std = @import("std");
const editor = @import("editor_session.zig");
const histories = @import("editor_history.zig");
const a = std.testing.allocator;
const fixture_path = "apps/docs/docs/public/editor/fixtures/hyperlink.hwpx";
const new_url = "https://example.org/document?q=one&lang=ko";

fn readFixture() ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, fixture_path, a, .limited(2_000_000));
}

fn sourceTarget(session: *const editor.Session, id: u32, url: []const u8) !@import("hyperlink_edit.zig").Target {
    var lease = try @import("source_field_analysis.zig").leaseForExterior(session);
    defer lease.deinit(a);
    const markers = lease.source.report.markers;
    for (markers) |marker| {
        const begin = marker.begin orelse continue;
        if (marker.section_ordinal != 0 or begin.id != id) continue;
        return .{
            .begin_element = marker.element_index,
            .end_element = markers[marker.matched_marker_index orelse return error.MissingEnd].element_index,
            .begin_id = id,
            .expected_url = url,
        };
    }
    return error.MissingHyperlink;
}

fn writeEvidence(name: []const u8, bytes: []const u8) !void {
    const Sink = @import("../testing/evidence_output.zig").Sink;
    if (try Sink.fromEnviron(a, std.testing.io, std.testing.environ, "HWPJS_HYPERLINK_EVIDENCE")) |value| {
        var sink = value;
        defer sink.deinit();
        try sink.writeFile(name, bytes);
    }
}

fn checkUndoRedo(session: *editor.Session, history: *histories.History, before: []const u8, after: []const u8) !void {
    try std.testing.expect(try history.undo(session));
    const revision = history.revision();
    try std.testing.expectError(error.InvalidHyperlinkUrl, history.apply(session, .{
        .kind = .hyperlink_insert,
        .section = 0,
        .paragraph = 1,
        .start = 10,
        .deleted = 9,
        .inserted = "https://:",
    }));
    try std.testing.expectEqual(revision, history.revision());
    try std.testing.expectEqual(@as(usize, 1), history.stats().redoCount);
    const undone = try session.save();
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(session));
    const redone = try session.save();
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}

test "HWPX hyperlink edit retargets actual selected pair and preserves all other package data" {
    const bytes = try readFixture();
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const target = try sourceTarget(&session, 2100945676, "http://naver.com");
    const other = try sourceTarget(&session, 2100945677, "http://naver.com");
    var command: histories.Command = .{ .kind = .hyperlink_retarget, .section = 0, .paragraph = 1, .start = 0, .deleted = 0, .inserted = new_url, .hyperlink_target = target };
    const revision = history.revision();
    command.hyperlink_target.?.end_element = other.end_element;
    try std.testing.expectError(error.InvalidHyperlinkTarget, history.apply(&session, command));
    try std.testing.expectEqual(revision, history.revision());
    command.hyperlink_target = target;
    command.inserted = target.expected_url;
    try std.testing.expect(!try history.apply(&session, command));
    command.inserted = new_url;
    try std.testing.expect(try history.apply(&session, command));
    try std.testing.expectEqual(@as(usize, 1), history.stats().undoCount);
    try std.testing.expectError(error.HyperlinkUrlMismatch, history.apply(&session, command));

    const after = try session.save();
    defer a.free(after);
    var before_pkg = try @import("package.zig").inspectDocument(a, bytes, .{});
    defer before_pkg.deinit(a);
    var after_pkg = try @import("package.zig").inspectDocument(a, after, .{});
    defer after_pkg.deinit(a);
    try std.testing.expectEqual(before_pkg.archive.entries.len, after_pkg.archive.entries.len);
    for (before_pkg.archive.entries, after_pkg.archive.entries) |source, output| {
        try std.testing.expectEqualStrings(source.name, output.name);
        const lhs = try before_pkg.archive.decode(source, 2_000_000);
        defer a.free(lhs);
        const rhs = try after_pkg.archive.decode(output, 2_000_000);
        defer a.free(rhs);
        if (std.mem.eql(u8, source.name, "Contents/section0.xml")) {
            const first = try std.mem.replaceOwned(u8, a, lhs, "http\\://naver.com;1;0;0;", "https\\://example.org/document?q=one&amp;lang=ko;1;0;0;");
            defer a.free(first);
            const expected = try std.mem.replaceOwned(u8, a, first, ">http://naver.com</", ">https://example.org/document?q=one&amp;lang=ko</");
            defer a.free(expected);
            try std.testing.expectEqualStrings(expected, rhs);
        } else try std.testing.expectEqualSlices(u8, lhs, rhs);
    }
    try checkUndoRedo(&session, &history, bytes, after);
    var reopened = try editor.open(a, after, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var next_history = try histories.History.initV2(&reopened, .{});
    defer next_history.deinit();
    command.hyperlink_target = try sourceTarget(&reopened, target.begin_id, new_url);
    try std.testing.expect(!try next_history.apply(&reopened, command));
    try writeEvidence("retargeted.hwpx", after);
}

test "HWPX hyperlink edit inserts around actual exterior text and reopens the paired link" {
    const bytes = try readFixture();
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const id = try @import("named_fields.zig").nextLinkId(&session);
    var command: histories.Command = .{ .kind = .hyperlink_insert, .section = 0, .paragraph = 1, .start = 10, .deleted = 9, .inserted = new_url, .expected_field_creation_text = "naver.com" };
    command.inserted = "javascript:alert(1)";
    try std.testing.expectError(error.InvalidHyperlinkUrl, history.apply(&session, command));
    command.inserted = new_url;
    command.expected_field_creation_text = "stale";
    try std.testing.expectError(error.NamedFieldValueMismatch, history.apply(&session, command));
    command.expected_field_creation_text = "naver.com";
    try std.testing.expect(try history.apply(&session, command));
    try std.testing.expectEqual(@as(usize, 1), history.stats().undoCount);
    const after = try session.save();
    defer a.free(after);
    try checkUndoRedo(&session, &history, bytes, after);
    var reopened = try editor.open(a, after, .{});
    defer reopened.deinit();
    reopened.history_delta_managed = true;
    var next_history = try histories.History.initV2(&reopened, .{});
    defer next_history.deinit();
    const target = try sourceTarget(&reopened, id, new_url);
    const xml = reopened.sections[0].tree.source;
    try std.testing.expect(std.mem.indexOf(u8, xml, "<hp:t>naver.com</hp:t>") != null);
    try std.testing.expect(!try next_history.apply(&reopened, .{
        .kind = .hyperlink_retarget,
        .section = 0,
        .paragraph = 1,
        .start = 0,
        .deleted = 0,
        .inserted = new_url,
        .hyperlink_target = target,
    }));
    try writeEvidence("inserted.hwpx", after);
}

test "HWPX hyperlink edit writes the text of a link at a caret in one history unit" {
    const bytes = try readFixture();
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const id = try @import("named_fields.zig").nextLinkId(&session);
    var command: histories.Command = .{ .kind = .hyperlink_insert, .section = 0, .paragraph = 1, .start = 10, .deleted = 0, .inserted = new_url };
    try std.testing.expectError(error.InvalidHyperlinkLabel, history.apply(&session, command));
    command.expected_field_creation_text = "누리집 <1>";
    try std.testing.expect(try history.apply(&session, command));
    try std.testing.expectEqual(@as(usize, 1), history.stats().undoCount);
    const after = try session.save();
    defer a.free(after);
    try checkUndoRedo(&session, &history, bytes, after);
    var reopened = try editor.open(a, after, .{});
    defer reopened.deinit();
    _ = try sourceTarget(&reopened, id, new_url);
    try std.testing.expect(std.mem.indexOf(u8, reopened.sections[0].tree.source, "<hp:t>누리집 &lt;1&gt;</hp:t>") != null);
}

test "HWPX hyperlink edit validates the shared URL lexical profile without normalization" {
    const validate = @import("hyperlink_edit.zig").validateUrl;
    for ([_][]const u8{
        "http://naver.com", "https://EXAMPLE.org.:00443/a%2fb?q=a&value=b#HERE", "http://127.0.0.1:8080",
    }) |value| try validate(value);
    for ([_][]const u8{
        "https://:",             "https://.",             "https://a..example",   "https://-a.example",    "https://a.example:",   "https://a.example:65536",
        "HTTPS://a.example",     "http://user@a.example", "http://[::1]",
        "http://한글.example",
        "http://a.example/a%z0", "http://a.example/a;b",  "http://a.example/a|b", "http://a.example/a\\b", "http://a.example/a b",
    }) |value| try std.testing.expectError(error.InvalidHyperlinkUrl, validate(value));
    const long = "http://a/" ++ @as([4096]u8, @splat(120));
    try std.testing.expectError(error.LimitExceeded, validate(long));
}

test "HWPX hyperlink discovery distinguishes linked label from adjacent and crossing selections" {
    const bytes = try readFixture();
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    const find = @import("hyperlink_selection.zig").find;
    const first = (try find(scratch, &session, 0, 1, 0, 9)).?;
    try std.testing.expectEqual(@as(u32, 2100945676), first.selector.begin_id);
    try std.testing.expectError(error.UnsupportedHyperlinkParameters, find(scratch, &session, 0, 3, 0, 9));
    try std.testing.expectEqualStrings("http://naver.com", first.url);
    const partial = (try find(scratch, &session, 0, 1, 2, 5)).?;
    try std.testing.expectEqualDeep(first.selector, partial.selector);
    try std.testing.expect(try find(scratch, &session, 0, 1, 10, 19) == null);
    try std.testing.expect(try find(scratch, &session, 0, 1, 8, 11) == null);
    try std.testing.expectError(error.InvalidTextPosition, find(scratch, &session, 0, 1, 3, 3));
}
