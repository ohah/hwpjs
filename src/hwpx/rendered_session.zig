//! Calculations in a section with changed paragraphs are read from the section as it would be saved.
//! One display asks for that several times. The owner of the one live session keeps the opened
//! document from the first question to the next change or the end of the display.
const std = @import("std");
const editor = @import("editor_session.zig");
const Key = struct {
    owner: usize,
    serial: u64,
    fn of(session: *const editor.Session) Key {
        return .{ .owner = @intFromPtr(session), .serial = session.mutation_serial };
    }
};

/// Only the owner of the live session turns this on, and drops at every change of the session.
pub var enabled = false;
var opened: ?struct { key: Key, session: *editor.Session } = null;
var saved: ?struct { key: Key, allocator: std.mem.Allocator, bytes: []u8 } = null;

fn close(session: *editor.Session) void {
    const a = session.allocator;
    session.deinit();
    a.destroy(session);
}

pub fn drop() void {
    if (opened) |value| close(value.session);
    opened = null;
    if (saved) |value| value.allocator.free(value.bytes);
    saved = null;
}

/// The bytes just saved for the display, when calculations will be read from them.
pub fn keep(session: *const editor.Session, bytes: []const u8) !void {
    if (!enabled or !usable(session)) return;
    const wanted = for (session.sections) |*section| {
        if (section.structure_values != null and try @import("formula_source_query.zig").hasFormula(session.allocator, &section.tree)) break true;
    } else false;
    if (!wanted) return;
    drop();
    const own = try session.allocator.dupe(u8, bytes);
    saved = .{ .key = .of(session), .allocator = session.allocator, .bytes = own };
}

fn usable(session: *const editor.Session) bool {
    return !session.history_transaction_active and session.formatting_batch == null and !@import("created_table_host_splice.zig").hasPending(session);
}

pub const Reading = struct {
    session: *const editor.Session,
    own: ?*editor.Session = null,

    pub fn deinit(self: *Reading) void {
        if (self.own) |session| close(session);
        self.* = undefined;
    }
};

pub fn read(a: std.mem.Allocator, session: *const editor.Session) !Reading {
    if (!enabled or !usable(session)) return fresh(a, session);
    if (opened) |value| {
        if (std.meta.eql(value.key, Key.of(session))) return .{ .session = value.session };
        close(value.session);
        opened = null;
    }
    const result = try open(session.allocator, session);
    opened = .{ .key = .of(session), .session = result };
    return .{ .session = result };
}

/// For a caller that reads another view of the session than the live one.
pub fn fresh(a: std.mem.Allocator, session: *const editor.Session) !Reading {
    const own = try open(a, session);
    return .{ .session = own, .own = own };
}

fn open(a: std.mem.Allocator, session: *const editor.Session) !*editor.Session {
    const known = if (saved) |value| (if (std.meta.eql(value.key, Key.of(session))) value.bytes else null) else null;
    const own = if (known == null) try session.save() else null;
    defer if (own) |bytes| session.allocator.free(bytes);
    const result = try a.create(editor.Session);
    errdefer a.destroy(result);
    result.* = try editor.open(a, known orelse own.?, session.options);
    return result;
}

test "calculations read the same from the kept document as from a new one" {
    const a = std.testing.allocator;
    const bytes = try @import("test_formula_fixture.zig").zipWithParagraphs(a, "<p:p id='9'><p:run><p:t>AB</p:t></p:run></p:p>");
    defer a.free(bytes);
    var session = try editor.open(a, bytes, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    defer {
        drop();
        enabled = false;
    }
    const display = @import("formula_result_display_snapshot.zig");
    for (0..2) |round| {
        try std.testing.expect(try session.splitParagraph(0, 1, 1, 0));
        enabled = false;
        const plain = try display.read(&session, 0);
        defer display.free(a, plain);
        enabled = true;
        a.free(try @import("editor_display_save.zig").save(&session));
        try std.testing.expect(saved != null);
        const kept = try display.read(&session, 0);
        defer display.free(a, kept);
        try std.testing.expectEqualDeep(plain, kept);
        const first = opened.?.session;
        const again = try display.read(&session, 0);
        defer display.free(a, again);
        try std.testing.expectEqualDeep(plain, again);
        try std.testing.expectEqual(first, opened.?.session);
        if (round == 0) try std.testing.expect(try session.mergeParagraph(0, 1));
    }
}
