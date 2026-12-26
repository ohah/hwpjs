//! 기존 editor History.initV2가 사용하는 단일 순서 coordinator 후보. 미컴파일이다.
const std = @import("std");
const editor = @import("editor_session.zig");
const cp = @import("editor_checkpoint.zig");
const commands_mod = @import("editor_history.zig");
const legacy = commands_mod;
const resource_receipt = @import("display_resource_generation.zig");
const field_edit = @import("field_edit_confirmed.zig");
// 기존 CP 대조 결과만 관측한다. 추가 capture/matches 순회를 만들지 않는다.
fn observedMatches(v: *const cp.Checkpoint, session: *editor.Session, limit: usize) !bool {
    const same = cp.matches(v, session, limit) catch |err| {
        resource_receipt.pauseReceipt(session);
        return err;
    };
    resource_receipt.observedOwnedMatch(session, same);
    return same;
}
pub const Adapter = struct {
    pub const Session = editor.Session;
    pub const Snapshot = cp.Checkpoint;
    pub const Command = legacy.Command;
    pub fn dispose(v: *Snapshot) void {
        v.deinit();
    }
    pub fn payloadCost(s: *Session, limit: usize) !usize {
        return cp.size(s, limit);
    }
    pub fn capture(a: std.mem.Allocator, s: *Session, limit: usize) !Snapshot {
        var view = s.*;
        view.allocator = a;
        return cp.capture(&view, limit);
    }
    pub fn cloneForRestore(v: *const Snapshot, s: *Session, limit: usize) !Snapshot {
        return cp.cloneForRestore(v, s, limit);
    }
    pub fn matches(v: *const Snapshot, s: *Session, limit: usize) !bool {
        return observedMatches(v, s, limit);
    }
    pub fn apply(s: *Session, _: *Snapshot, commands: []const Command, limit: usize) !bool {
        return legacy.History.applyCommandsUnchecked(s, commands, limit);
    }
    pub fn exchange(s: *Session, v: *Snapshot) !void {
        try v.exchange(s);
    }
    pub fn rollback(s: *Session, v: *Snapshot) !void {
        v.rollback(s) catch |err| {
            resource_receipt.block(s);
            return err;
        };
        resource_receipt.pauseReceipt(s);
    }
};

const policy = @import("../model/history_policy.zig");
const entries = @import("history_state_entry.zig");
const OwnedCheckpoint = @import("history_checkpoint_owner.zig").CheckpointOwner;
const stacks = @import("history_state_stack.zig");
const text = @import("suffix_text_delta.zig");
const document = @import("document_insert_history.zig");
const HistoryValue = union(enum) {
    anchor,
    full: cp.Checkpoint,
    delta: text.Delta,
    state,
    document: *document.Edge,
};
fn dispose(v: *HistoryValue) void {
    switch (v.*) {
        .full => |*value| value.deinit(),
        .document => |edge| edge.destroy(),

        // delta bytes는 entry의 arena가 고유 소유하며 arena 해제로 일괄 정리한다.
        .anchor, .delta, .state => {},
    }
}
pub const History = struct {
    const Self = @This();
    pub const Counters = struct { delta: usize = 0, bridge: usize = 0, full: usize = 0, capture: usize = 0 };

    pub const E = entries.Entry(HistoryValue, dispose);
    pub const S = stacks.Stack(E);
    owner: *editor.Session,
    allocator: std.mem.Allocator,
    requested: policy.Options,
    stack: *S,
    poisoned: bool = false,
    managed: bool,
    observed_serial: u64,
    cell_vertical_alignment_scope: u64 = 0,
    page_restart_scope: u64 = 0,
    picture_owner_scope: u64 = 0,
    chart_series_structure_scope: u64 = 0,
    source: [*]const u8,
    lane: ?text.Lane = null,
    total_text_bytes: usize,
    counters: Counters = .{},
    pub fn create(a: std.mem.Allocator, session: *editor.Session, options: policy.Options) !*Self {
        const p = try policy.resolve(options);
        const payload = try cp.size(session, p.max_checkpoint_bytes);
        const total = try totalText(session);
        const initial = try E.create(a, p.max_retained_bytes, p.max_checkpoint_owned_bytes);
        errdefer initial.deinit();
        const managed = session.history_delta_managed;
        if (managed) initial.finish(.anchor, payload) else {
            const value = try captureIn(initial.snapshotAllocator(), session, p.max_checkpoint_bytes);
            initial.finish(.{ .full = value }, payload);
        }
        const self = try a.create(Self);
        errdefer a.destroy(self);
        // Unmanaged history only retains full CPs. Every CP allocates one State
        // per section; source binding/matches/exchange keep that count fixed.
        // Managed delta/state lanes may have no CP, so only E itself is a bound.
        const State = @typeInfo(@TypeOf(initial.value.full.states)).pointer.child;
        const state_bytes = if (managed) 0 else try std.math.mul(usize, initial.value.full.states.len, @sizeOf(State));
        const minimum_entry = try std.math.add(usize, @sizeOf(E), state_bytes);
        const capacity = @import("history_metadata_reservation.zig").capacity(p.max_entries, p.max_retained_bytes, minimum_entry);
        const stack = try S.createWithReservedEntries(a, p, initial, @sizeOf(Self), capacity);
        self.* = .{ .owner = session, .allocator = a, .requested = options, .stack = stack, .managed = managed, .observed_serial = session.mutation_serial, .source = session.source.ptr, .total_text_bytes = total };
        if (managed) self.installWatches();
        return self;
    }
    pub fn deinit(self: *Self) void {
        const a = self.allocator;
        self.stack.deinit();
        // live buffer는 Session.sites의 소유다. history 해제가 text view를 무효화하지 않는다.
        a.destroy(self);
    }
    fn installWatches(self: *Self) void {
        const watch = @import("text_sites.zig").MutationWatch{ .serial = &self.owner.mutation_serial, .active = &self.owner.history_transaction_active };
        for (self.owner.sections) |*section| {
            section.sites.delta_watch = watch;
            if (section.structure_values) |*values| for (values.paragraphs) |*paragraph| {
                paragraph.sites.delta_watch = watch;
            };
        }
    }
    fn totalText(s: *editor.Session) !usize {
        var total: usize = 0;
        for (s.sections) |section| total = std.math.add(usize, total, try section.textBytes(s.options.max_text_bytes -| total)) catch return error.LimitExceeded;
        return total;
    }
    fn captureIn(a: std.mem.Allocator, s: *editor.Session, limit: usize) !cp.Checkpoint {
        var proxy = s.*;
        proxy.allocator = a;
        return cp.capture(&proxy, limit);
    }
    pub fn ownsSession(self: *const Self, s: *const editor.Session) bool {
        return self.owner == s;
    }
    fn bind(self: *Self, s: *editor.Session) !void {
        // 이 이력에 귀속된 owner만 차단한다. 잘못 전달된 foreign Session은 쓰지 않는다.
        if (self.poisoned) {
            resource_receipt.block(self.owner);
            return error.HistoryMutationUncertain;
        }
        if (s.history_transaction_active) return error.MutationInProgress;
        if (s != self.owner or s.source.ptr != self.source) {
            resource_receipt.block(self.owner);
            return error.SourceBindingMismatch;
        }
        if (self.managed and s.mutation_serial != self.observed_serial) {
            resource_receipt.block(self.owner);
            return error.HistoryCurrentMismatch;
        }
        if (s.mutation_serial == std.math.maxInt(u64)) {
            resource_receipt.block(self.owner);
            return error.HistoryRevisionExhausted;
        }
    }
    fn changedSerial(self: *Self) void {
        self.owner.mutation_serial += 1;
        self.observed_serial = self.owner.mutation_serial;
    }
    fn rollback(self: *Self, before: *cp.Checkpoint, failure: anyerror) anyerror {
        resource_receipt.pauseReceipt(self.owner);
        const same = cp.matches(before, self.owner, self.stack.policy.max_checkpoint_bytes) catch false;
        if (same) {
            self.observed_serial = self.owner.mutation_serial;
            self.lane = null;
            return failure;
        }
        before.rollback(self.owner) catch {
            self.poisoned = true;
            resource_receipt.block(self.owner);
            return error.MutationUncertain;
        };
        if (self.managed) self.installWatches();
        self.lane = null;
        // legacy writer가 증가시킨 serial과 별개로 복원도 이전 ticket을 무효화한다.
        if (self.owner.mutation_serial == std.math.maxInt(u64)) {
            self.poisoned = true;
            resource_receipt.block(self.owner);
            return error.MutationUncertain;
        }
        self.changedSerial();
        return failure;
    }
    fn pageRestartTicket(self: *Self) !@import("../model/history_mutation_epoch.zig").Ticket {
        if (!self.managed) return error.HistoryProtocol2Required;
        if (self.page_restart_scope == 0) self.page_restart_scope = try @import("../model/page_restart_scope.zig").issue();
        return .{ .binding = .{ .document = self.page_restart_scope, .generation = 1, .owner = self.page_restart_scope }, .epoch = self.owner.mutation_serial };
    }
    pub fn pageRestartInventoryContext(self: *Self, session: *editor.Session) !@import("page_restart_inventory.zig").Context {
        try self.bind(session);
        return @import("page_restart_inventory.zig").makeContext(session, try self.pageRestartTicket(), self.stack.current.revision);
    }
    pub fn pageRestartInventory(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize) ![]@import("page_restart_inventory.zig").Candidate {
        try self.bind(session);
        return @import("page_restart_inventory.zig").read(a, session, section, try self.pageRestartTicket(), self.stack.current.revision);
    }
    pub fn pageRestart(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, control: usize) !@import("page_restart_history.zig").Observation {
        try self.bind(session);
        return @import("page_restart_history.zig").observe(a, session, section, control, try self.pageRestartTicket(), self.stack.current.revision);
    }
    fn cellVerticalAlignmentTicket(self: *Self) !@import("../model/history_mutation_epoch.zig").Ticket {
        if (!self.managed) return error.HistoryProtocol2Required;
        if (self.cell_vertical_alignment_scope == 0) self.cell_vertical_alignment_scope = try @import("../model/cell_vertical_alignment_scope.zig").issue();
        return .{ .binding = .{ .document = self.cell_vertical_alignment_scope, .generation = 1, .owner = self.cell_vertical_alignment_scope }, .epoch = self.owner.mutation_serial };
    }
    pub fn cellVerticalAlignmentBlock(self: *Self, session: *editor.Session, a: std.mem.Allocator, witness: @import("cell_vertical_alignment_batch_plan.zig").Witness) !@import("cell_vertical_alignment_batch_plan.zig").Observation {
        try self.bind(session);
        return @import("cell_vertical_alignment_batch_plan.zig").observe(a, session, witness, try self.cellVerticalAlignmentTicket());
    }
    pub fn originalTableDefaultInsets(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, paragraph: usize) !@import("original_table_default_insets_history.zig").Observation {
        try self.bind(session);
        return @import("original_table_default_insets_history.zig").observe(a, session, section, paragraph, try self.cellVerticalAlignmentTicket(), self.stack.current.revision);
    }
    pub fn originalCellInsets(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, paragraph: usize) !@import("original_cell_insets_plan.zig").Observation {
        try self.bind(session);
        return @import("original_cell_insets_history.zig").observe(a, session, section, paragraph, try self.cellVerticalAlignmentTicket());
    }
    pub fn cellVerticalAlignment(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, paragraph: usize) !@import("cell_vertical_alignment_plan.zig").Observation {
        try self.bind(session);
        return @import("cell_vertical_alignment_history.zig").observe(a, session, section, paragraph, try self.cellVerticalAlignmentTicket());
    }
    fn pictureCropTicket(self: *Self) !@import("../model/history_mutation_epoch.zig").Ticket {
        if (!self.managed) return error.HistoryProtocol2Required;
        const scope = try self.pictureOwnerScope();
        return .{ .binding = .{ .document = scope, .generation = 1, .owner = scope }, .epoch = self.owner.mutation_serial };
    }
    fn pictureOwnerScope(self: *Self) !u64 {
        if (self.picture_owner_scope == 0) self.picture_owner_scope = try @import("../model/picture_crop_scope.zig").issue();
        return self.picture_owner_scope;
    }
    pub fn capturePictureDelete(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("picture_delete.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        const scope = try self.pictureOwnerScope();
        return @import("picture_delete.zig").observe(a, session, scope, self.stack.current.revision, section, node);
    }
    pub fn captureEquationDelete(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("equation_delete.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        const scope = try self.pictureOwnerScope();
        return @import("equation_delete.zig").observe(a, session, scope, self.stack.current.revision, section, node);
    }
    pub fn captureDrawingOutlineColor(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_color.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        return @import("drawing_color.zig").observe(a, session, try self.pictureOwnerScope(), self.stack.current.revision, section, node);
    }
    pub fn captureDrawingFillColor(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_color.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        return @import("drawing_color.zig").observePart(a, session, try self.pictureOwnerScope(), self.stack.current.revision, section, node, .fill);
    }
    pub fn captureDrawingOutlineWidth(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_outline_width.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        return @import("drawing_outline_width.zig").observe(a, session, try self.pictureOwnerScope(), self.stack.current.revision, section, node);
    }
    pub fn captureDrawingOutlineStyle(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_outline_style.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        return @import("drawing_outline_style.zig").observe(a, session, try self.pictureOwnerScope(), self.stack.current.revision, section, node);
    }
    pub fn captureDrawingDelete(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_delete.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        const scope = try self.pictureOwnerScope();
        return @import("drawing_delete.zig").observe(a, session, scope, self.stack.current.revision, section, node);
    }
    pub fn captureTextboxInnerInsets(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("textbox_inner_insets.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        const scope = try self.pictureOwnerScope();
        return @import("textbox_inner_insets.zig").observe(a, session, scope, self.stack.current.revision, section, node);
    }
    pub fn validatePictureCrop(self: *Self, session: *editor.Session, request: @import("picture_crop_edit.zig").Request) !bool {
        try self.bind(session);
        return @import("picture_crop_edit.zig").validate(session.allocator, session, request, try self.pictureCropTicket(), self.stack.current.revision);
    }
    pub fn pictureCrop(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, picture: u32) !@import("picture_crop_edit.zig").Observation {
        try self.bind(session);
        return @import("picture_crop_edit.zig").observe(a, session, section, picture, self.stack.current.revision, try self.pictureCropTicket());
    }
    pub fn captureTableCaptionSide(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("table_caption_side.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        return @import("table_caption_side.zig").observe(a, session, try self.pictureOwnerScope(), self.stack.current.revision, section, node);
    }
    pub fn captureTableCaptionLateral(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("table_caption_side.zig").Binding {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        return @import("table_caption_side.zig").observeAxis(a, session, try self.pictureOwnerScope(), self.stack.current.revision, section, node, .lateral);
    }
    pub fn captureChartSeries(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize) !@import("chart_series_structure_history.zig").Capture {
        return self.captureChartSeriesSelected(session, a, section, wrapper, null);
    }
    pub fn captureChartSeriesSelected(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize, selection: ?@import("chart_series_structure.zig").PlotSelection) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureSelected(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper, selection);
    }
    pub fn captureChartCategories(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureCategories(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper);
    }
    pub fn captureChartLineAreaGrouping(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureLineAreaGrouping(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper);
    }
    pub fn captureChartGrouping(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureGrouping(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper);
    }
    pub fn captureChartDirection(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureDirection(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper);
    }
    pub fn captureChartKind(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32, dimension: @import("chart_kind_edit.zig").Dimension) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureKind(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper, dimension);
    }
    pub fn captureChartRightAxis(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureRightAxis(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper);
    }
    pub fn captureChartXYPoints(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize, idx: u32) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureXYPoints(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper, idx);
    }
    pub fn captureChartSeriesXY(self: *Self, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize) !@import("chart_series_structure_history.zig").Capture {
        try self.admitChartSeriesCapture(session);
        return @import("chart_series_structure_history.zig").captureXY(a, session, self.chart_series_structure_scope, self.stack.current.revision, section, wrapper);
    }
    fn admitChartSeriesCapture(self: *Self, session: *editor.Session) !void {
        try self.bind(session);
        if (!self.managed) return error.HistoryProtocol2Required;
        if (self.chart_series_structure_scope == 0)
            self.chart_series_structure_scope = try @import("../model/chart_series_structure_scope.zig").issue();
    }
    pub fn applyBatch(self: *Self, s: *editor.Session, commands: []const commands_mod.Command) !bool {
        try self.bind(s);
        for (commands) |command| if (command.kind == .page_restart) {
            if (commands.len != 1 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null) return error.InvalidPageRestartCommand;
            const request = command.page_restart orelse return error.InvalidPageRestartCommand;
            if (command.section != request.before.target.section or command.paragraph != request.before.paragraph) return error.InvalidPageRestartCommand;
            if (!try @import("page_restart_history.zig").validate(s.allocator, s, request.*, try self.pageRestartTicket(), self.stack.current.revision)) return false;
        };
        for (commands) |command| if (command.picture_resize_anchor != null) {
            if (!self.managed) return error.HistoryProtocol2Required;
            if (commands.len != 1 or command.kind != .picture_resize or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null) return error.InvalidAnchoredPictureResizeCommand;
        };
        for (commands) |command| if (command.kind == .original_table_default_insets) {
            if (!self.managed) return error.HistoryProtocol2Required;
            const request = command.original_table_default_insets orelse return error.InvalidOriginalTableInsetsCommand;
            if (commands.len != 1 or command.break_before != null or command.deleted != 0 or command.start != 0 or command.inserted.len != 0 or
                command.section != request.before.section or command.paragraph != request.before.paragraph) return error.InvalidOriginalTableInsetsCommand;
            if (!try @import("original_table_default_insets_history.zig").validate(s.allocator, s, request.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) return false;
        };
        for (commands) |command| if (command.kind == .original_cell_insets) {
            if (commands.len != 1 or command.break_before != null or command.deleted != 0) return error.InvalidInsertDocumentBatch;
            if (!self.managed) return error.HistoryProtocol2Required;
            const request = command.original_cell_insets orelse return error.InvalidOriginalCellInsets;
            if (command.section != request.section or command.paragraph != request.paragraph or command.inserted.len != 0 or command.start != 0) return error.InvalidOriginalCellInsets;
            if (!try @import("original_cell_insets_history.zig").validate(s.allocator, s, request.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) return false;
        };
        for (commands) |command| if (command.kind == .picture_crop) {
            if (commands.len != 1 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null) return error.InvalidPictureCropCommand;
            const request = command.picture_crop orelse return error.InvalidPictureCropCommand;
            if (command.section != request.before.owner.section) return error.InvalidPictureCropCommand;
            // Validate before stack.prepare: no-op preserves a valid prior redo edge.
            if (!try @import("picture_crop_edit.zig").validate(s.allocator, s, request.*, try self.pictureCropTicket(), self.stack.current.revision)) return false;
        };
        for (commands) |command| if (command.kind == .chart_series_structure) {
            if (!self.managed) return error.HistoryProtocol2Required;
            if (commands.len != 1 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                return error.InvalidChartSeriesStructureCommand;
            const request = command.chart_series_structure orelse return error.InvalidChartSeriesStructureCommand;
            if (request.binding.section != command.section) return error.InvalidChartSeriesStructureCommand;
            if (self.chart_series_structure_scope == 0 or request.binding.scope != self.chart_series_structure_scope or
                request.binding.revision != self.stack.current.revision or request.binding.mutation_serial != s.mutation_serial)
                return error.StaleChartSeriesStructure;
            if (request.line_area_grouping_change) |change| {
                if (!request.isLineAreaGrouping()) return error.InvalidChartSeriesStructureCommand;
                if (change.expected == change.value) {
                    const section = std.math.cast(u32, request.binding.section) orelse return error.SourceBindingMismatch;
                    const wrapper = std.math.cast(u32, request.binding.live_wrapper) orelse return error.SourceBindingMismatch;
                    var fresh = try self.captureChartLineAreaGrouping(s, s.allocator, section, wrapper);
                    defer fresh.deinit();
                    if (!std.meta.eql(fresh.binding, request.binding) or fresh.line_area_grouping_observation.?.grouping != change.expected)
                        return error.StaleChartLineAreaGrouping;
                    return false;
                }
            }
            if (request.grouping_change) |change| {
                if (!request.isGrouping()) return error.InvalidChartSeriesStructureCommand;
                if (change.expected == change.value) {
                    const section = std.math.cast(u32, request.binding.section) orelse return error.SourceBindingMismatch;
                    const wrapper = std.math.cast(u32, request.binding.live_wrapper) orelse return error.SourceBindingMismatch;
                    var fresh = try self.captureChartGrouping(s, s.allocator, section, wrapper);
                    defer fresh.deinit();
                    if (!std.meta.eql(fresh.binding, request.binding) or fresh.direction_observation.?.grouping != change.expected)
                        return error.StaleChartBarGrouping;
                    return false;
                }
            }
            if (request.direction_change) |change| {
                if (!request.isDirection()) return error.InvalidChartSeriesStructureCommand;
                if (change.expected == change.value) {
                    const section = std.math.cast(u32, request.binding.section) orelse return error.SourceBindingMismatch;
                    const wrapper = std.math.cast(u32, request.binding.live_wrapper) orelse return error.SourceBindingMismatch;
                    var fresh = try self.captureChartDirection(s, s.allocator, section, wrapper);
                    defer fresh.deinit();
                    if (!std.meta.eql(fresh.binding, request.binding) or fresh.direction_observation.?.direction != change.expected)
                        return error.StaleChartBarDirection;
                    return false;
                }
            }
            if (request.kind_change) |change| {
                if (!request.isKind()) return error.InvalidChartSeriesStructureCommand;
                if (change.expected == change.value) {
                    const section = std.math.cast(u32, request.binding.section) orelse return error.SourceBindingMismatch;
                    const wrapper = std.math.cast(u32, request.binding.live_wrapper) orelse return error.SourceBindingMismatch;
                    var fresh = try self.captureChartKind(s, s.allocator, section, wrapper, request.binding.kind_mode.?);
                    defer fresh.deinit();
                    if (!std.meta.eql(fresh.binding, request.binding) or fresh.kind_observation.?.kind != change.expected)
                        return error.StaleChartKind;
                    return false;
                }
            }
            if (request.right_axis_change) |change| {
                const axis = @import("chart_right_axis_bounds.zig");
                if (!request.binding.right_axis_mode or request.binding.line_area_grouping_mode or request.line_area_grouping_change != null or request.binding.grouping_mode or request.grouping_change != null or request.binding.direction_mode or request.direction_change != null or request.change != null or request.category_change != null or request.xy_point_change != null or
                    request.binding.category_mode or request.binding.plot_node != null or request.binding.point_series_idx != null or request.binding.xy_kind != null)
                    return error.InvalidChartSeriesStructureCommand;
                if (axis.same(change.expected, change.value)) {
                    const section = std.math.cast(u32, request.binding.section) orelse return error.SourceBindingMismatch;
                    const wrapper = std.math.cast(u32, request.binding.live_wrapper) orelse return error.SourceBindingMismatch;
                    var fresh = try self.captureChartRightAxis(s, s.allocator, section, wrapper);
                    defer fresh.deinit();
                    if (!std.meta.eql(fresh.binding, request.binding) or !axis.same(fresh.right_bounds.?, change.expected))
                        return error.StaleChartRightAxisBounds;
                    return false;
                }
            }
        };
        for (commands) |command| if (command.kind == .picture_delete) {
            const binding = command.picture_delete orelse return error.InvalidPictureDeleteRequest;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidPictureDeleteRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StalePictureDeleteCapture;
        };
        for (commands) |command| if (command.kind == .equation_delete) {
            const binding = command.equation_delete orelse return error.InvalidEquationDeleteRequest;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidEquationDeleteRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleEquationDeleteCapture;
        };
        for (commands) |command| if (command.kind == .equation_color) {
            const request = command.equation_color orelse return error.InvalidEquationColorRequest;
            const binding = request.before;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidEquationColorRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleEquationColorLease;
        };
        for (commands) |command| if (command.kind == .drawing_color) {
            const request = command.drawing_color orelse return error.InvalidDrawingOutlineColorRequest;
            const binding = request.binding;
            if (commands.len != 1 or command.section != binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                return error.InvalidDrawingOutlineColorRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return binding.part.stale();
        };
        for (commands) |command| if (command.kind == .drawing_outline_width) {
            const request = command.drawing_outline_width orelse return error.InvalidDrawingOutlineWidthRequest;
            const binding = request.binding;
            if (commands.len != 1 or command.section != binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                return error.InvalidDrawingOutlineWidthRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleDrawingOutlineWidthLease;
        };
        for (commands) |command| if (command.kind == .drawing_outline_style) {
            const request = command.drawing_outline_style orelse return error.InvalidDrawingOutlineStyleRequest;
            const binding = request.binding;
            if (commands.len != 1 or command.section != binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                return error.InvalidDrawingOutlineStyleRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleDrawingOutlineStyleLease;
        };
        for (commands) |command| if (command.kind == .drawing_delete) {
            const binding = command.drawing_delete orelse return error.InvalidDrawingDeleteRequest;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidDrawingDeleteRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleDrawingDeleteCapture;
        };
        for (commands) |command| if (command.kind == .chart_delete) {
            const binding = command.chart_delete orelse return error.InvalidChartDeleteRequest;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidChartDeleteRequest;
            if (binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleChartDeleteCapture;
        };
        for (commands) |command| if (command.kind == .table_caption_side) {
            const request = command.table_caption_side orelse return error.InvalidTableCaptionSideRequest;
            const binding = request.binding;
            if (commands.len != 1 or command.section != binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                return error.InvalidTableCaptionSideRequest;
            if (!self.managed) return error.HistoryProtocol2Required;
            if (self.picture_owner_scope == 0 or binding.scope != self.picture_owner_scope or
                binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleTableCaptionSideLease;
        };
        for (commands) |command| if (command.kind == .original_table_delete) {
            const binding = command.original_table_delete orelse return error.InvalidOriginalTableDeleteRequest;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidOriginalTableDeleteRequest;
            if (binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleOriginalTableDeleteCapture;
        };
        for (commands) |command| if (command.kind == .created_table_delete) {
            if (!self.managed) return error.HistoryProtocol2Required;
            const binding = command.created_table_delete orelse return error.InvalidCreatedTableDeleteRequest;
            if (commands.len != 1 or command.section != binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                return error.InvalidCreatedTableDeleteRequest;
            if (binding.revision != self.stack.current.revision) return error.StaleCreatedTableDeleteCapture;
            try @import("created_table_delete_session.zig").validateTicket(s, binding.*);
        };
        for (commands) |command| if (command.kind == .chart_title_presence) {
            const request = command.chart_title_presence orelse return error.InvalidChartTitlePresenceRequest;
            const binding = request.binding;
            if (commands.len != 1 or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null or command.section != binding.section)
                return error.InvalidChartTitlePresenceRequest;
            if (binding.revision != self.stack.current.revision or binding.serial != s.mutation_serial)
                return error.StaleChartTitlePresence;
        };
        s.history_transaction_active = true;
        defer s.history_transaction_active = false;
        try self.stack.prepare();
        // The commands after it add lines and styles to the same candidate.
        if (commands.len != 0 and commands[0].kind == .object_ranges) {
            if (!self.managed) return error.HistoryProtocol2Required;
            if (commands[0].break_before != null or commands[0].deleted != 0) return error.InvalidInsertDocumentBatch;
            return self.insertDocumentThen(commands[0], commands[1..]);
        }
        for (commands) |command| if (command.kind == .note_delete or command.kind == .note_create or command.kind == .control_insert or command.kind == .field_remove or command.kind == .paragraph_move or command.kind == .insert_document or command.kind == .source_table_insert or command.kind == .equation_insert or command.kind == .chart_create or command.kind == .chart_delete or command.kind == .picture_delete or command.kind == .equation_delete or command.kind == .equation_color or command.kind == .drawing_color or command.kind == .drawing_outline_width or command.kind == .drawing_outline_style or command.kind == .drawing_delete or command.kind == .chart_title_presence or command.kind == .original_table_delete or command.kind == .table_caption_side or command.kind == .chart_series_structure or command.kind == .image_insert or command.kind == .picture_replace or command.kind == .picture_crop or command.kind == .bullet_definition or command.kind == .page_restart or command.kind == .page_settings or command.kind == .object_geometry or command.kind == .object_order or command.kind == .section_rewrite or command.kind == .object_outer_margins or command.kind == .textbox_inner_insets or command.kind == .object_body_flow or command.kind == .original_table_default_insets or command.kind == .original_cell_insets or command.kind == .cell_vertical_alignment or command.kind == .cell_vertical_alignment_block) {
            if (commands.len != 1 or command.break_before != null or command.deleted != 0)
                return error.InvalidInsertDocumentBatch;
            if (!self.managed) return error.HistoryProtocol2Required;
            return self.insertDocument(command);
        };
        if (!self.managed) return self.snapshotApply(commands);
        if (commands.len == 1 and commands[0].break_before == null and field_edit.needed(s, commands[0])) return self.insertDocument(commands[0]);
        if (commands.len == 1 and commands[0].kind == .plain and commands[0].break_before == null) {
            if (try self.deltaApply(commands[0])) |result| return result;
        }
        return self.bridgeApply(commands);
    }
    fn insertDocument(self: *Self, command: commands_mod.Command) !bool {
        return self.insertDocumentThen(command, &.{});
    }
    fn insertDocumentThen(self: *Self, command: commands_mod.Command, following: []const commands_mod.Command) !bool {
        const s = self.owner;
        const inline_creation = command.kind == .equation_insert or command.kind == .chart_create or command.kind == .image_insert or command.kind == .note_create or command.kind == .control_insert;
        const confirmed_field = field_edit.needed(s, command);
        if (!inline_creation and !confirmed_field and command.kind != .object_ranges and command.kind != .source_table_insert and command.kind != .note_delete and command.kind != .picture_replace and command.kind != .picture_crop and command.kind != .object_outer_margins and command.kind != .textbox_inner_insets and command.kind != .object_body_flow and command.kind != .original_table_default_insets and command.kind != .original_cell_insets and command.kind != .cell_vertical_alignment and command.kind != .cell_vertical_alignment_block and command.kind != .page_restart and command.kind != .chart_series_structure and command.kind != .chart_delete and command.kind != .picture_delete and command.kind != .equation_delete and command.kind != .equation_color and command.kind != .drawing_color and command.kind != .drawing_outline_width and command.kind != .drawing_outline_style and command.kind != .drawing_delete and command.kind != .chart_title_presence and command.kind != .original_table_delete and command.kind != .table_caption_side and command.kind != .insert_document and command.section != 0) return error.UnsupportedInsertSections;
        // Inline creation proves logical-to-physical owners using serializer
        // receipts. Geometry keeps its separately validated source-frame path.
        // Every other document transaction retains the pending-owner refusal.
        if (!inline_creation and command.kind != .object_geometry) for (s.sections) |section| {
            if (section.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
        };
        const policy_limit = self.stack.policy;
        try document.validateParkable(s, policy_limit.max_checkpoint_bytes);

        if (command.kind == .picture_replace) {
            const request = command.picture_replace orelse return error.InvalidPictureReplacementOwner;
            if (command.inserted.len != 0 or command.deleted != 0 or request.owner.section != command.section) return error.InvalidPictureReplacementOwner;
            if (request.owner.historyRevision != self.stack.current.revision) return error.StalePictureReplacementOwner;
            if (try @import("../model/formatting_binding.zig").decimal(request.owner.binding.serial) != s.mutation_serial) return error.StalePictureReplacementOwner;
            try @import("picture_replacement_current.zig").validate(s.allocator, s, request.owner);
            _ = try @import("../image/picture_input.zig").inspectImage(request.image, @import("../model/picture_replacement.zig").max_image_bytes);
            const old = try @import("picture_source_bytes.zig").read(s.allocator, s, request.owner.section, request.owner.pictureNode, @import("../model/picture_replacement.zig").max_image_bytes);
            defer s.allocator.free(old);
            if (std.mem.eql(u8, old, request.image)) return false;
        }
        if (command.kind == .note_delete) {
            const request = command.note_delete orelse return error.InvalidNoteDeleteRequest;
            if (command.inserted.len != 0) return error.InvalidNoteDeleteRequest;
            if (request.selector.section != command.section or request.paragraph != command.paragraph or request.anchor_unit != command.start) return error.SourceBindingMismatch;
            try @import("note_delete_owner.zig").validate(s.allocator, s, request.*, self.stack.current.revision);
        }
        if (command.kind == .image_insert) {
            const request = command.image_insert orelse return error.InvalidImageInsertRequest;
            try @import("image_insert.zig").validate(request.*);
            if (request.target.owner.?.binding.revision != self.stack.current.revision) return error.StaleInlineObjectOwner;
        }
        if (command.kind == .note_create) {
            const request = command.note_create orelse return error.InvalidNoteCreateRequest;
            if (command.inserted.len != 0 or command.deleted != 0 or request.target.section != command.section or request.target.paragraph != command.paragraph or request.target.unit != command.start) return error.SourceBindingMismatch;
            try @import("note_create_owner.zig").validate(s, request.lease, request.target, self.stack.current.revision);
        }
        if (command.kind == .control_insert) {
            const request = command.control_insert orelse return error.InvalidControlInsertRequest;
            if (command.inserted.len != 0 or command.deleted != 0 or request.target.section != command.section or request.target.paragraph != command.paragraph or request.target.unit != command.start) return error.SourceBindingMismatch;
            try @import("../model/control_insertion.zig").validate(request.value);
            try @import("note_create_owner.zig").validate(s, request.lease, request.target, self.stack.current.revision);
        }
        if (command.kind == .cell_vertical_alignment_block) {
            const request = command.cell_vertical_alignment_block orelse return error.InvalidCellVerticalAlignment;
            if (request.before.entries.len == 0 or request.before.entries[0].paragraphs.len == 0 or command.section != request.before.section or command.paragraph != request.before.entries[0].paragraphs[0] or command.inserted.len != 0 or command.deleted != 0 or command.start != 0) return error.InvalidCellVerticalAlignment;
            if (!try @import("cell_vertical_alignment_batch_plan.zig").validate(s.allocator, s, request.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) return false;
        }

        if (command.kind == .cell_vertical_alignment) {
            const request = command.cell_vertical_alignment orelse return error.InvalidCellVerticalAlignment;
            if (command.section != request.section or command.paragraph != request.paragraph or command.inserted.len != 0 or command.start != 0) return error.InvalidCellVerticalAlignment;
            if (!try @import("cell_vertical_alignment_history.zig").validate(s.allocator, s, request.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) return false;
        }
        if (command.kind == .section_rewrite) {
            const request = command.section_rewrite orelse return error.InvalidSectionRewrite;
            if (request.revision != self.stack.current.revision) return error.StaleObjectOrderTarget;
        }
        if (command.kind == .object_order) {
            const request = command.object_order orelse return error.InvalidObjectOrderTarget;
            if (request.revision != self.stack.current.revision) return error.StaleObjectOrderTarget;
        }
        if (command.kind == .object_geometry) {
            const request = command.object_geometry orelse return error.InvalidObjectGeometryRequest;
            if (request.historyRevision != self.stack.current.revision) return error.StaleObjectGeometryBinding;
            try @import("object_geometry_owner.zig").validate(s.allocator, s, request.*);
        }
        if (command.kind == .object_outer_margins) {
            const request = command.object_outer_margins orelse return error.InvalidObjectOuterMargins;
            if (command.section != request.geometry.selector.section or command.inserted.len != 0 or command.start != 0) return error.InvalidObjectOuterMargins;
            if (request.geometry.historyRevision != self.stack.current.revision or try @import("../model/formatting_binding.zig").decimal(request.geometry.binding.serial) != s.mutation_serial) return error.StaleObjectGeometryBinding;
            try @import("object_outer_margins.zig").validate(s.allocator, s, request.*);
            // Validate even identical values; preserve the current redo edge without preparing a candidate.
            if (std.meta.eql(request.margins, request.expectedMargins)) return false;
        }
        if (command.kind == .textbox_inner_insets) {
            const request = command.textbox_inner_insets orelse return error.InvalidTextboxInnerInsets;
            if (command.section != request.binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0)
                return error.InvalidTextboxInnerInsets;
            if (request.binding.scope != try self.pictureOwnerScope() or request.binding.revision != self.stack.current.revision)
                return error.StaleTextboxInnerInsets;
            if (!try @import("textbox_inner_insets.zig").validate(s.allocator, s, request.*)) return false;
        }
        if (command.kind == .object_body_flow) {
            const request = command.object_body_flow orelse return error.InvalidObjectBodyFlow;
            if (command.section != request.geometry.selector.section or command.inserted.len != 0 or command.start != 0) return error.InvalidObjectBodyFlow;
            if (request.geometry.historyRevision != self.stack.current.revision or try @import("../model/formatting_binding.zig").decimal(request.geometry.binding.serial) != s.mutation_serial) return error.StaleObjectGeometryBinding;
            try @import("object_body_flow.zig").validate(s.allocator, s, request.*);
            // Validate even identical values; preserve the current redo edge without preparing a candidate.
            if (std.meta.eql(request.flow, request.expectedFlow)) return false;
        }
        if (command.kind == .page_settings) try @import("page_settings_edit_owners.zig").validateTargets(s.allocator, s, (command.page_settings orelse return error.InvalidPageSettingsRequest).*);
        var placements: @import("created_table_placement_receipts.zig").Receipts = .{};
        defer placements.deinit(s.allocator);
        const before = if (inline_creation) try s.saveWithTablePlacements(&placements) else try s.save();
        defer s.allocator.free(before);
        var saved_owner: ?editor.Session = if (inline_creation) try editor.open(s.allocator, before, s.options) else null;
        defer if (saved_owner) |*saved| saved.deinit();
        const transfer = @import("inline_object_table_transfer.zig");
        var owner_proof: ?transfer.Proof = if (saved_owner) |*saved| try transfer.verify(s, saved, &placements) else null;
        defer if (owner_proof) |*proof| proof.deinit();
        var physical_target: ?struct { section: usize, paragraph: usize } = null;
        var note_receipt: ?@import("note_create_caret.zig").Receipt = null;
        var control_receipt: ?@import("control_insert.zig").Receipt = null;
        var candidate = if (command.kind == .picture_crop) blk: {
            break :blk (try @import("picture_crop_edit.zig").prepare(s.allocator, s, before, command.picture_crop.?.*, try self.pictureCropTicket(), self.stack.current.revision)) orelse return false;
        } else if (command.kind == .object_ranges) blk: {
            break :blk try @import("object_range_delete.zig").prepare(s.allocator, s, before, command.object_ranges, command.inserted, following, policy_limit.max_checkpoint_bytes);
        } else if (command.kind == .picture_replace) blk: {
            break :blk try @import("picture_replacement_current.zig").prepare(s.allocator, before, command.picture_replace.?.*, s.options);
        } else if (command.kind == .source_table_insert) blk: {
            const request = command.source_table_insert orelse return error.InvalidTableCreationRequest;
            if (request.section != command.section or request.paragraph != command.paragraph or request.unit != command.start or command.inserted.len != 0) return error.SourceBindingMismatch;
            var placed: @import("source_table_insert.zig").Placed = .{};
            const result = try @import("source_table_insert.zig").prepare(s.allocator, before, request, s.options, &placed);
            if (command.source_table_placed) |output| output.* = placed;
            break :blk result;
        } else if (confirmed_field) blk: {
            break :blk (try field_edit.prepare(s, before, command, policy_limit.max_checkpoint_bytes)) orelse return false;
        } else if (command.kind == .note_delete) blk: {
            break :blk try @import("note_delete.zig").prepare(s.allocator, before, command.note_delete.?.*, s.options);
        } else if (command.kind == .note_create) blk: {
            const request = command.note_create.?;
            var placement = try @import("inline_object_target_resolve.zig").resolve(s, &saved_owner.?, &owner_proof.?, request.target);
            defer placement.deinit(s.allocator);
            physical_target = .{ .section = placement.target.section, .paragraph = placement.target.paragraph };
            var result = try @import("note_create.zig").prepare(s.allocator, before, placement.target, request.*, s.options);
            defer result.deinit(s.allocator);
            note_receipt = result.receipt;
            break :blk try editor.open(s.allocator, result.bytes, s.options);
        } else if (command.kind == .control_insert) blk: {
            const request = command.control_insert.?;
            var placement = try @import("inline_object_target_resolve.zig").resolve(s, &saved_owner.?, &owner_proof.?, request.target);
            defer placement.deinit(s.allocator);
            physical_target = .{ .section = placement.target.section, .paragraph = placement.target.paragraph };
            var result = try @import("control_insert.zig").prepare(s.allocator, before, placement.target, request.*, s.options);
            defer result.deinit(s.allocator);
            control_receipt = result.receipt;
            break :blk try editor.open(s.allocator, result.bytes, s.options);
        } else if (command.kind == .equation_insert) blk: {
            const request = command.equation_insert orelse return error.InvalidEquationInsertRequest;
            if (request.target.section != command.section or request.target.paragraph != command.paragraph or request.target.unit != command.start) return error.SourceBindingMismatch;
            var resolved = request.*;
            var placement = try @import("inline_object_target_resolve.zig").resolve(s, &saved_owner.?, &owner_proof.?, request.target);
            defer placement.deinit(s.allocator);
            resolved.target = placement.target;
            physical_target = .{ .section = resolved.target.section, .paragraph = resolved.target.paragraph };
            var prepared = try @import("equation_insert.zig").prepare(s.allocator, before, resolved, .{});
            defer prepared.deinit(s.allocator);
            break :blk try editor.open(s.allocator, prepared.bytes, s.options);
        } else if (command.kind == .chart_create) blk: {
            const request = command.chart_create orelse return error.InvalidChartCreateRequest;
            if (request.target.section != command.section or request.target.paragraph != command.paragraph or request.target.unit != command.start) return error.SourceBindingMismatch;
            var resolved = request.*;
            var placement = try @import("inline_object_target_resolve.zig").resolve(s, &saved_owner.?, &owner_proof.?, request.target);
            defer placement.deinit(s.allocator);
            resolved.target = placement.target;
            physical_target = .{ .section = resolved.target.section, .paragraph = resolved.target.paragraph };
            var prepared = try @import("chart_create.zig").prepare(s.allocator, before, resolved);
            defer prepared.deinit(s.allocator);
            break :blk try editor.open(s.allocator, prepared.bytes, s.options);
        } else if (command.kind == .picture_delete) blk: {
            break :blk try @import("picture_delete.zig").prepare(s.allocator, s, before, command.picture_delete.?.*);
        } else if (command.kind == .equation_delete) blk: {
            break :blk try @import("equation_delete.zig").prepare(s.allocator, s, before, command.equation_delete.?.*);
        } else if (command.kind == .equation_color) blk: {
            break :blk (try @import("equation_color.zig").prepare(s.allocator, s, before, command.equation_color.?.*)) orelse return false;
        } else if (command.kind == .drawing_color) blk: {
            break :blk (try @import("drawing_color.zig").prepare(s.allocator, s, before, command.drawing_color.?.*)) orelse return false;
        } else if (command.kind == .drawing_outline_width) blk: {
            break :blk (try @import("drawing_outline_width.zig").prepare(s.allocator, s, before, command.drawing_outline_width.?.*)) orelse return false;
        } else if (command.kind == .drawing_outline_style) blk: {
            break :blk (try @import("drawing_outline_style.zig").prepare(s.allocator, s, before, command.drawing_outline_style.?.*)) orelse return false;
        } else if (command.kind == .drawing_delete) blk: {
            break :blk try @import("drawing_delete.zig").prepare(s.allocator, s, before, command.drawing_delete.?.*);
        } else if (command.kind == .chart_delete) blk: {
            break :blk try @import("chart_delete.zig").prepare(s.allocator, s, before, command.chart_delete.?.*);
        } else if (command.kind == .chart_title_presence) blk: {
            break :blk try @import("chart_title_presence.zig").prepare(s.allocator, s, before, command.chart_title_presence.?.*);
        } else if (command.kind == .table_caption_side) blk: {
            break :blk (try @import("table_caption_side.zig").prepare(s.allocator, s, before, command.table_caption_side.?.*)) orelse return false;
        } else if (command.kind == .original_table_delete) blk: {
            break :blk try @import("original_table_delete.zig").prepare(s.allocator, s, before, command.original_table_delete.?.*);
        } else if (command.kind == .chart_series_structure) blk: {
            break :blk try @import("chart_series_structure_history.zig").prepare(s.allocator, s, before, command.chart_series_structure.?.*);
        } else if (command.kind == .image_insert) blk: {
            const request = command.image_insert orelse return error.InvalidImageInsertRequest;
            if (command.inserted.len != 0 or request.target.section != command.section or request.target.paragraph != command.paragraph or request.target.unit != command.start) return error.SourceBindingMismatch;
            try @import("image_insert.zig").validate(request.*);
            var placement = try @import("inline_object_target_resolve.zig").resolve(s, &saved_owner.?, &owner_proof.?, request.target);
            defer placement.deinit(s.allocator);
            physical_target = .{ .section = placement.target.section, .paragraph = placement.target.paragraph };
            break :blk try @import("image_insert.zig").prepareCandidate(s, &saved_owner.?, before, request.*, placement.target, &owner_proof.?);
        } else if (command.kind == .cell_vertical_alignment_block) blk: {
            break :blk (try @import("cell_vertical_alignment_batch_plan.zig").prepare(s.allocator, s, before, command.cell_vertical_alignment_block.?.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) orelse return false;
        } else if (command.kind == .original_table_default_insets) blk: {
            break :blk (try @import("original_table_default_insets_history.zig").prepare(s.allocator, s, before, command.original_table_default_insets.?.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) orelse return false;
        } else if (command.kind == .original_cell_insets) blk: {
            break :blk (try @import("original_cell_insets_history.zig").prepare(s.allocator, s, before, command.original_cell_insets.?.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) orelse return false;
        } else if (command.kind == .cell_vertical_alignment) blk: {
            break :blk (try @import("cell_vertical_alignment_history.zig").prepare(s.allocator, s, before, command.cell_vertical_alignment.?.*, try self.cellVerticalAlignmentTicket(), self.stack.current.revision)) orelse return false;
        } else if (command.kind == .object_outer_margins) blk: {
            break :blk (try @import("object_outer_margins_write.zig").prepare(s.allocator, before, command.object_outer_margins.?.*, s.options)) orelse return false;
        } else if (command.kind == .textbox_inner_insets) blk: {
            break :blk try @import("textbox_inner_insets.zig").prepare(s.allocator, s, before, command.textbox_inner_insets.?.*);
        } else if (command.kind == .object_body_flow) blk: {
            break :blk (try @import("object_body_flow_write.zig").prepare(s.allocator, before, command.object_body_flow.?.*, s.options)) orelse return false;
        } else if (command.kind == .object_geometry) blk: {
            break :blk (try @import("object_geometry_write.zig").prepare(s.allocator, before, command.object_geometry.?.*, s.options)) orelse return false;
        } else if (command.kind == .section_rewrite) blk: {
            break :blk (try @import("section_rewrite.zig").prepare(s.allocator, s, before, command.section_rewrite.?.*, s.options)) orelse return false;
        } else if (command.kind == .object_order) blk: {
            break :blk (try @import("object_order.zig").prepare(s.allocator, s, before, command.object_order.?.*, s.options)) orelse return false;
        } else if (command.kind == .page_restart) blk: {
            break :blk (try @import("page_restart_history.zig").prepare(s.allocator, s, before, command.page_restart.?.*, try self.pageRestartTicket(), self.stack.current.revision)) orelse return false;
        } else if (command.kind == .page_settings) blk: {
            break :blk (try @import("page_settings_write.zig").prepare(s.allocator, before, command.page_settings.?.*, s.options)) orelse return false;
        } else if (command.kind == .bullet_definition) blk: {
            const request = command.bullet_definition orelse return error.InvalidBulletDefinitionRequest;
            break :blk (try @import("bullet_definition_write.zig").prepare(s.allocator, before, request.*, s.options)) orelse return false;
        } else if (command.document_object) |selector| blk: {
            const bytes = try @import("object_paste.zig").prepare(self.allocator, before, command.inserted, selector, .{ .section = command.section, .paragraph = command.paragraph, .unit = command.start }, s.options);
            defer self.allocator.free(bytes);
            break :blk try editor.open(s.allocator, bytes, s.options);
        } else blk: {
            var prepared = try @import("document_insert.zig").prepare(self.allocator, before, command.inserted, .{ .section = command.section, .paragraph = command.paragraph, .unit = command.start }, s.options);
            defer prepared.deinit(self.allocator);
            if (command.document_behind) |output| output.* = prepared.behind;
            break :blk try editor.open(s.allocator, prepared.bytes, s.options);
        };
        var adopted = false;
        defer if (!adopted) candidate.deinit();
        if (physical_target) |target| {
            if (note_receipt) |receipt| {
                const prefix = try @import("note_create_caret.zig").observe(&candidate, receipt, self.stack.current.revision);
                var view = try @import("display_current_paragraphs.zig").read(s.allocator, &candidate.sections[target.section], candidate.options);
                defer view.deinit(s.allocator);
                const node = view.paragraphs[prefix.paragraph - candidate.sections[target.section].first_paragraph].template_element;
                try transfer.verifyNoteCandidate(&saved_owner.?, &candidate, &owner_proof.?, target.section, target.paragraph, node);
            } else if (control_receipt != null and control_receipt.?.kind == .section_break) {
                // Tables that are not saved yet are bound to their section.
                if (owner_proof) |proof| if (proof.owners.count() != 0) return error.UnsupportedInsertPendingTable;
            } else if (control_receipt) |receipt| {
                const observed = try @import("control_insert.zig").observe(&candidate, receipt);
                try transfer.verifyControlCandidate(&saved_owner.?, &candidate, &owner_proof.?, target.section, target.paragraph, if (observed.paragraph) |p| p.element else null);
            } else try transfer.verifyCandidate(&saved_owner.?, &candidate, &owner_proof.?, target.section, target.paragraph);
        }
        candidate.history_delta_managed = true;
        try document.validateParkable(&candidate, policy_limit.max_checkpoint_bytes);
        const payload = try cp.size(&candidate, policy_limit.max_checkpoint_bytes);
        const after_text = try totalText(&candidate);

        const next = try E.create(self.allocator, policy_limit.max_retained_bytes, policy_limit.max_checkpoint_owned_bytes);
        var transferred = false;
        defer if (!transferred) next.deinit();
        // Either side can be the one that is parked, always as it was at this edge. Its text may have
        // room to spare in its buffers. The limit of one state would leave space for one insertion.
        const parked = @max(self.stack.current.payload_bytes, payload);
        const charge = try document.reservation(s, &candidate, @min(policy_limit.max_checkpoint_bytes, parked *| 2 +| 1024 * 1024));
        // Keep later checkpoint upgrades subject to the same entry and stack budget.
        if (charge > policy_limit.max_retained_bytes) return error.HistoryEntryOwnedLimitExceeded;
        next.parked_document_bytes = charge;
        const edge_allocator = next.snapshotAllocator();
        const edge = edge_allocator.create(document.Edge) catch |err| return next.captureError(err);
        edge.* = .{ .allocator = edge_allocator, .parked = candidate, .parked_text_bytes = after_text, .left = s.source.ptr, .right = candidate.source.ptr };
        adopted = true;
        next.finish(.{ .document = edge }, payload);
        const plan = try self.stack.plan(next);
        try text.normalize(s);
        try self.stack.commit(plan);
        transferred = true;

        resource_receipt.openOwned(&edge.parked);
        @import("tree_source_reads.zig").attach(&edge.parked);
        edge.exchange(s, &self.total_text_bytes);
        if (note_receipt) |receipt| if (command.note_create.?.receipt_out) |output| {
            output.* = receipt;
        };
        if (control_receipt) |receipt| if (command.control_insert.?.receipt_out) |output| {
            output.* = receipt;
        };
        self.source = s.source.ptr;
        self.lane = null;
        self.installWatches();
        self.changedSerial();
        return true;
    }

    fn deltaApply(self: *Self, command: commands_mod.Command) !?bool {
        const s = self.owner;
        if (self.lane == null or self.lane.?.section != command.section or self.lane.?.paragraph != command.paragraph) self.lane = try text.locate(s, command.section, command.paragraph);
        const lane = self.lane orelse return null;
        const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
        if (end != lane.units) return null; // 중간 편집은 명시 snapshot fallback이다.
        const next = try E.create(self.allocator, self.stack.policy.max_retained_bytes, self.stack.policy.max_checkpoint_owned_bytes);
        var transferred = false;
        defer if (!transferred) next.deinit();
        const delta = text.prepare(next.allocator(), s, lane, command.deleted, command.inserted) catch |err| return next.captureError(err);
        if (std.mem.eql(u8, delta.removed, delta.inserted)) return false;
        const added = delta.inserted.len;
        const removed = delta.removed.len;
        const total = std.math.add(usize, self.total_text_bytes - removed, added) catch return error.LimitExceeded;
        if (total > s.options.max_text_bytes) return error.LimitExceeded;
        const payload = std.math.add(usize, self.stack.current.payload_bytes - removed, added) catch return error.HistoryCheckpointPayloadLimitExceeded;
        next.finish(.{ .delta = delta }, payload);
        const plan = try self.stack.plan(next);
        try text.validate(s, &delta, true);
        try text.reserve(s, &delta, true);
        text.commit(s, &delta, true);
        self.stack.commit(plan) catch |err| {
            text.commit(s, &delta, false); // reserve가 이전 길이도 확보하여 역연산은 무할당이다.
            self.changedSerial();
            return err;
        };
        transferred = true;
        self.total_text_bytes = total;
        self.lane = .{ .section = delta.section, .paragraph = delta.paragraph, .site = delta.site, .element = delta.element, .units = delta.after_units, .bytes = delta.start_byte + added };
        self.changedSerial();
        self.counters.delta += 1;
        return true;
    }
    fn checkpointRemaining(self: *Self, entry: *const E) !usize {
        const cap: usize = if (self.stack.policy.max_checkpoint_owned_bytes) |n| @min(n, self.stack.policy.max_retained_bytes) else self.stack.policy.max_retained_bytes;
        return std.math.sub(usize, cap, entry.ownedBytes()) catch error.HistoryEntryOwnedLimitExceeded;
    }
    fn bridgeApply(self: *Self, commands: []const commands_mod.Command) !bool {
        const s = self.owner;
        const p = self.stack.policy;
        // rollback CP는 Parent allocator 소유이며 retained CP와 live allocation을 교환하지 않는다.
        var parent_before = try cp.capture(s, p.max_checkpoint_bytes);
        defer parent_before.deinit();
        var upgrade: ?*OwnedCheckpoint = null;
        var upgrade_transferred = false;
        defer if (!upgrade_transferred) {
            if (upgrade) |owned| owned.deinit();
        };
        if (self.stack.current.checkpoint == null) {
            upgrade = try OwnedCheckpoint.create(self.allocator, s, try self.checkpointRemaining(self.stack.current), p.max_checkpoint_bytes);
        }
        const next = try E.create(self.allocator, p.max_retained_bytes, p.max_checkpoint_owned_bytes);
        var transferred = false;
        defer if (!transferred) next.deinit();
        try text.normalize(s);
        self.lane = null;
        const changed = commands_mod.History.applyCommandsUnchecked(s, commands, p.max_checkpoint_bytes) catch |err| return self.rollback(&parent_before, err);
        if (!changed) {
            const same = observedMatches(&parent_before, s, p.max_checkpoint_bytes) catch |err| return self.rollback(&parent_before, err);
            if (!same) return self.rollback(&parent_before, error.HistoryNoOpChangedState);
            self.observed_serial = s.mutation_serial;
            return false;
        }
        const payload = cp.size(s, p.max_checkpoint_bytes) catch |err| return self.rollback(&parent_before, err);
        const total = totalText(s) catch |err| return self.rollback(&parent_before, err);
        const after = OwnedCheckpoint.create(self.allocator, s, self.checkpointRemaining(next) catch |err| return self.rollback(&parent_before, err), p.max_checkpoint_bytes) catch |err| return self.rollback(&parent_before, err);
        next.attach(after);
        next.finish(.state, payload);
        // current 승격과 next 추가를 한 plan으로 검증한다. commit 전 current 비용은 불변이다.
        const plan = self.stack.planUpgrade(next, upgrade) catch |err| return self.rollback(&parent_before, err);
        self.stack.commit(plan) catch |err| return self.rollback(&parent_before, err);
        upgrade_transferred = true;
        transferred = true;
        self.changedSerial();
        self.total_text_bytes = total;
        if (self.managed) self.installWatches();
        self.counters.bridge += 1;
        self.counters.capture += if (upgrade != null) @as(usize, 3) else @as(usize, 2);
        return true;
    }
    /// 기존 direct Zig Session은 full matches/restore guard를 유지한다.
    fn snapshotApply(self: *Self, commands: []const commands_mod.Command) !bool {
        const s = self.owner;
        const p = self.stack.policy;
        if (!try observedMatches(&self.stack.current.value.full, s, p.max_checkpoint_bytes)) return error.HistoryCurrentMismatch;
        var before = try cp.cloneForRestore(&self.stack.current.value.full, s, p.max_checkpoint_bytes);
        defer before.deinit();
        const changed = commands_mod.History.applyCommandsUnchecked(s, commands, p.max_checkpoint_bytes) catch |err| return self.rollback(&before, err);
        if (!changed) {
            const same = observedMatches(&self.stack.current.value.full, s, p.max_checkpoint_bytes) catch |err| return self.rollback(&before, err);
            if (!same) return self.rollback(&before, error.HistoryNoOpChangedState);
            return false;
        }
        const payload = cp.size(s, p.max_checkpoint_bytes) catch |err| return self.rollback(&before, err);
        const next = E.create(self.allocator, p.max_retained_bytes, p.max_checkpoint_owned_bytes) catch |err| return self.rollback(&before, err);
        var transferred = false;
        defer if (!transferred) next.deinit();
        const value = captureIn(next.snapshotAllocator(), s, p.max_checkpoint_bytes) catch |err| return self.rollback(&before, next.captureError(err));
        next.finish(.{ .full = value }, payload);
        const plan = self.stack.plan(next) catch |err| return self.rollback(&before, err);
        self.stack.commit(plan) catch |err| return self.rollback(&before, err);
        transferred = true;
        self.observed_serial = s.mutation_serial;
        self.counters.full += 1;
        return true;
    }
    const Travel = struct { history: *Self, redo: bool };
    fn restore(target: *const E, context: Travel) !void {
        const self = context.history;
        const edge = if (context.redo) &target.value else &self.stack.current.value;
        switch (edge.*) {
            .delta => |*delta| {
                try text.validate(self.owner, delta, context.redo);
                try text.reserve(self.owner, delta, context.redo);
                text.commit(self.owner, delta, context.redo);
            },
            .document => |parked| {
                try parked.validate(self.owner, context.redo, self.stack.policy.max_checkpoint_bytes);
                try text.normalize(self.owner);
                parked.exchange(self.owner, &self.total_text_bytes);
                self.source = self.owner.source.ptr;
                self.installWatches();
            },
            .state => {
                const owned = target.checkpoint orelse return error.InvalidHistoryTransition;
                var parent = try cp.cloneForRestore(&owned.value, self.owner, self.stack.policy.max_checkpoint_bytes);
                defer parent.deinit();
                try parent.exchange(self.owner);
                if (self.managed) self.installWatches();
            },
            .full => {
                if (!try observedMatches(&self.stack.current.value.full, self.owner, self.stack.policy.max_checkpoint_bytes)) return error.HistoryCurrentMismatch;
                var parent = try cp.cloneForRestore(&target.value.full, self.owner, self.stack.policy.max_checkpoint_bytes);
                defer parent.deinit();
                try parent.exchange(self.owner);
            },
            .anchor => return error.InvalidHistoryTransition,
        }
    }
    fn travel(self: *Self, s: *editor.Session, is_redo: bool) !bool {
        try self.bind(s);
        s.history_transaction_active = true;
        defer s.history_transaction_active = false;
        const previous_source = self.source;
        const changed = try self.stack.move(is_redo, Travel{ .history = self, .redo = is_redo }, restore);
        if (changed) {
            self.changedSerial();
            self.lane = null;
            // 아직 bridge와 delta를 나누지 않아 undo 메타데이터 계산에도 전체 순회가 남는다.
            if (self.source == previous_source) self.total_text_bytes = totalText(s) catch {
                self.poisoned = true;
                resource_receipt.block(self.owner);
                return error.MutationUncertain;
            };
        }
        return changed;
    }
    pub fn undo(self: *Self, s: *editor.Session) !bool {
        return self.travel(s, false);
    }
    pub fn redo(self: *Self, s: *editor.Session) !bool {
        return self.travel(s, true);
    }
};
