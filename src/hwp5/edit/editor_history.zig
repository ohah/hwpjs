//! HWP5 adapter: current native values are authoritative, never saved HWP bytes.
const std = @import("std");
const edit = @import("style_preservation.zig");
const Stacks = @import("../../model/history_stack.zig").Stack(*edit.Checkpoint, release);

pub const History = struct {
    owner: *edit.Session,
    max_checkpoint_bytes: usize,
    stack: Stacks,
    owned: ?*@import("history_v2.zig").History = null,

    pub fn init(a: std.mem.Allocator, session: *edit.Session, max_entries: usize, max_checkpoint_bytes: usize) !History {
        if (max_checkpoint_bytes == 0) return error.LimitExceeded;
        _ = std.math.mul(usize, max_entries, max_checkpoint_bytes) catch return error.LimitExceeded;
        return .{ .owner = session, .max_checkpoint_bytes = max_checkpoint_bytes, .stack = try Stacks.init(a, max_entries) };
    }
    pub fn initV2(a: std.mem.Allocator, session: *edit.Session, options: @import("../../model/history_policy.zig").Options) !History {
        const value = try @import("history_v2.zig").History.create(a, session, options);
        errdefer value.deinit();
        return .{ .owner = session, .max_checkpoint_bytes = value.stack.policy.max_checkpoint_bytes, .stack = try Stacks.init(a, 1), .owned = value };
    }
    /// Saving layout does not create an undo revision or modify the live model.
    pub fn prepareStrictLayout(self: *const History, session: *edit.Session, a: std.mem.Allocator) !@import("strict_plain_layout.zig").Snapshot {
        try self.bind(session);
        if (self.stats().poisoned) return error.HistoryMutationUncertain;
        if (self.owned) |h| try h.validateCurrentForLayout(session);
        return session.prepareStrictLayout(a);
    }
    pub fn saveStrictLayout(self: *const History, session: *edit.Session, a: std.mem.Allocator, request: @import("strict_plain_layout.zig").Request) !edit.Saved {
        try self.bind(session);
        if (self.stats().poisoned) return error.HistoryMutationUncertain;
        if (self.owned) |h| try h.validateCurrentForLayout(session);
        return session.save(a, .{ .strict_layout = request });
    }
    pub fn revision(self: *const History) u32 {
        return if (self.owned) |h| h.stack.current.revision else self.stack.revision;
    }
    pub fn revisionCount(self: *const History) usize {
        return if (self.owned) |h| h.stack.revisionCount() else self.stack.revisionCount();
    }
    pub fn revisionAt(self: *const History, index: usize) ?u32 {
        return if (self.owned) |h| h.stack.revisionAt(index) else self.stack.revisionAt(index);
    }
    pub fn stats(self: *const History) @import("../../model/history_stats.zig").Stats {
        const wire = @import("../../model/history_stats.zig");
        return if (self.owned) |h| wire.v2(h) else wire.v1(self);
    }
    pub fn deinit(self: *History) void {
        if (self.owned) |h| h.deinit();
        self.stack.deinit();
        self.* = undefined;
    }
    fn bind(self: *const History, session: *edit.Session) !void {
        if (self.owner != session) return error.SourceBindingMismatch;
    }
    pub fn pageRestartInventory(self: *History, session: *edit.Session, a: std.mem.Allocator, section: usize) ![]@import("page_restart_inventory.zig").Candidate {
        try self.bind(session);
        if (self.owned == null) return error.HistoryProtocol2Required;
        return session.pageRestartInventory(a, section, self.revision());
    }
    pub fn pageRestart(self: *History, session: *edit.Session, a: std.mem.Allocator, section: usize, control: usize) !@import("page_restart_history.zig").Observation {
        try self.bind(session);
        if (self.owned == null) return error.HistoryProtocol2Required;
        return session.pageRestart(a, section, control, self.revision());
    }
    pub fn apply(self: *History, session: *edit.Session, command: edit.Command) !bool {
        return self.applyBatch(session, &.{command});
    }
    pub fn applyBatch(self: *History, session: *edit.Session, commands: []const edit.Command) !bool {
        try self.bind(session);
        for (commands) |command| if (command == .edit_page_restart or command == .edit_textbox_body_flow or command == .delete_table or command == .delete_created_table) {
            const owned = self.owned orelse return error.HistoryProtocol2Required;
            return owned.applyBatch(session, commands);
        };
        if (self.owned == null) for (commands) |command| if (command == .resize_picture_anchored or command == .set_picture_crop) return error.HistoryProtocol2Required;
        session.invalidateStrictLayout();
        if (self.owned) |h| return h.applyBatch(session, commands);
        for (commands) |command| if (command == .edit_object_outer_margins or command == .edit_object_vertical_margins or command == .set_cell_insets or command == .set_table_default_insets or command == .set_created_table_default_insets or command == .set_cell_vertical_alignment or command == .set_cell_vertical_alignment_block or command == .resize_picture_anchored or command == .set_picture_crop) return error.HistoryProtocol2Required;
        try self.bind(session);
        const before = try session.createCheckpoint(self.max_checkpoint_bytes);
        var transferred = false;
        defer if (!transferred) before.deinit();
        try self.stack.prepare();
        if (!try session.applyBatchCheckpointed(before, self.max_checkpoint_bytes, commands)) return false;
        self.stack.commit(before);
        transferred = true;
        return true;
    }
    pub fn undo(self: *History, session: *edit.Session) !bool {
        try self.bind(session);
        session.invalidateStrictLayout();
        if (self.owned) |h| return h.undo(session);
        try self.bind(session);
        return self.stack.move(false, session, exchange);
    }
    pub fn redo(self: *History, session: *edit.Session) !bool {
        try self.bind(session);
        session.invalidateStrictLayout();
        if (self.owned) |h| return h.redo(session);
        try self.bind(session);
        return self.stack.move(true, session, exchange);
    }
};
fn release(checkpoint: **edit.Checkpoint) void {
    checkpoint.*.deinit();
}
fn exchange(checkpoint: **edit.Checkpoint, session: *edit.Session) !void {
    try session.restoreCheckpoint(checkpoint.*);
}
