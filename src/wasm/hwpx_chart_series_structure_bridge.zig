//! The optional exports and focused ABI probe share this portable bridge.
const std = @import("std");
const editor = @import("../hwpx/editor_session.zig");
const histories = @import("../hwpx/editor_history.zig");
const structure_history = @import("../hwpx/chart_series_structure_history.zig");
const chart_kind = @import("../hwpx/chart_kind_edit.zig");
const wire = @import("../hwpx/chart_series_structure_wire.zig");
const Generation = @import("../model/document_text_read_generation.zig").State;

pub const version = wire.schema_version;
pub const plot_version: u32 = 1;
pub const max_key_bytes = 20; // canonical decimal u64

const Frame = struct { instance_epoch: u64, view_epoch: u64 };
pub const Lease = struct { id: u64, frame: Frame, binding: structure_history.Binding, standard_bar: bool = false };

pub const Store = struct {
    serial: u64 = 0,
    lease: ?Lease = null,

    pub fn clear(self: *Store) void {
        // Keep the serial across document close/reopen. The slot contains only
        // value copies, with no references into capture or output allocations.
        self.lease = null;
    }

    fn publish(self: *Store, a: std.mem.Allocator, observed: *const structure_history.Capture, frame: Frame, id: u64) ![]u8 {
        const Row = struct { idx: u32, name: []const u8 };
        const rows = try a.alloc(Row, observed.series.len);
        defer a.free(rows);
        for (observed.series, rows) |series, *row| row.* = .{ .idx = series.index, .name = series.name };
        var key_buffer: [max_key_bytes]u8 = undefined;
        const key = try std.fmt.bufPrint(&key_buffer, "{d}", .{id});
        const kind = if (observed.profile) |profile| @tagName(profile.kind) else "barChart";
        const bytes = if (observed.line_area_grouping_observation) |change|
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = line_area_grouping_version,
                .leaseKey = key,
                .grouping = change.grouping,
                .plotKind = change.plot_kind,
            }, .{})
        else if (observed.direction_observation) |change|
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = if (observed.standard_bar) @as(u32, 2) else if (observed.binding.grouping_mode) bar_grouping_version else bar_direction_version,
                .leaseKey = key,
                .direction = change.direction,
                .grouping = change.grouping,
                .plotKind = change.plot_kind,
            }, .{})
        else if (observed.kind_observation) |change|
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = if (observed.binding.kind_mode == .depth) chart_kind_3d_version else chart_kind_version,
                .leaseKey = key,
                .kind = change.kind,
                .grouping = change.grouping,
            }, .{})
        else if (observed.right_bounds) |bounds|
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = right_axis_version,
                .leaseKey = key,
                .minimum = bounds.minimum,
                .maximum = bounds.maximum,
            }, .{})
        else if (observed.binding.point_series_idx) |idx| blk: {
            const row = for (rows) |row| {
                if (row.idx == idx) break row;
            } else return error.InvalidChartXYSeriesIndex;
            break :blk try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = xy_point_version,
                .leaseKey = key,
                .plotKind = kind,
                .scatterStyle = observed.profile.?.scatter_style,
                .series = row,
                .points = observed.xy_points,
                .canAdd = observed.can_add_xy_point,
                .canRemove = observed.xy_points.len > 1,
            }, .{});
        } else if (observed.binding.category_mode)
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = category_version,
                .leaseKey = key,
                .categories = observed.categories,
                .series = rows,
                .canAdd = observed.can_add_category,
                .canRemove = observed.can_remove_category,
            }, .{})
        else if (observed.binding.xy_kind != null) blk: {
            const XYRow = struct { idx: u32, name: []const u8, pointCount: usize };
            const xy_rows = try a.alloc(XYRow, observed.series.len);
            defer a.free(xy_rows);
            for (observed.series, xy_rows) |series, *row| row.* = .{ .idx = series.index, .name = series.name, .pointCount = series.point_count };
            break :blk try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = xy_version,
                .leaseKey = key,
                .plotKind = kind,
                .scatterStyle = observed.profile.?.scatter_style,
                .series = xy_rows,
                .maxAdditionalPoints = observed.max_additional_points,
            }, .{});
        } else if (observed.binding.plot_node) |node|
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = plot_version,
                .leaseKey = key,
                .plotNode = node,
                .plotKind = kind,
                .categories = observed.categories,
                .series = rows,
            }, .{})
        else
            try std.json.Stringify.valueAlloc(a, .{
                .schemaVersion = version,
                .leaseKey = key,
                .plotKind = kind,
                .categories = observed.categories,
                .series = rows,
            }, .{});
        self.serial = id;
        self.lease = .{ .id = id, .frame = frame, .binding = observed.binding, .standard_bar = observed.standard_bar };
        return bytes;
    }

    pub fn take(self: *Store, bytes: []const u8) !Lease {
        const token = try wire.CaptureToken.borrow(bytes);
        if (token.bytes.len > max_key_bytes or token.bytes[0] == '0')
            return error.InvalidChartSeriesCapture;
        for (token.bytes) |byte| if (!std.ascii.isDigit(byte)) return error.InvalidChartSeriesCapture;
        const id = std.fmt.parseInt(u64, token.bytes, 10) catch return error.InvalidChartSeriesCapture;
        const lease = self.lease orelse return error.StaleChartSeriesCapture;
        if (lease.id != id) return error.StaleChartSeriesCapture;
        self.clear();
        return lease;
    }
};

pub const Context = struct {
    session: *editor.Session,
    history: *histories.History,
    generation: *Generation,
    instance_epoch: u64,
    read_scope_active: bool = false,

    fn frame(self: Context) !Frame {
        if (self.read_scope_active) return error.ReadObservationScopeActive;
        if (self.instance_epoch == 0) return error.EditorNotOpen;
        const managed = self.history.owned orelse return error.HistoryProtocol2Required;
        if (!managed.managed) return error.HistoryProtocol2Required;
        if (managed.poisoned) return error.HistoryMutationUncertain;
        if (!self.history.ownsSession(self.session)) return error.SourceBindingMismatch;
        return .{ .instance_epoch = self.instance_epoch, .view_epoch = try self.generation.current() };
    }

    fn validate(self: Context, lease: Lease) !void {
        if (!std.meta.eql(lease.frame, try self.frame()) or
            lease.binding.revision != self.history.revision() or
            lease.binding.mutation_serial != self.session.mutation_serial)
            return error.StaleChartSeriesCapture;
    }
};

pub fn capture(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartSeries(context.session, a, section, wrapper);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub const category_version: u32 = 1;

pub fn captureCategories(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartCategories(context.session, a, section, wrapper);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub const xy_point_version: u32 = 1;

pub fn captureXYPoints(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32, idx: u32) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartXYPoints(context.session, a, section, wrapper, idx);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub const line_area_grouping_version: u32 = 1;

pub fn captureLineAreaGrouping(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartLineAreaGrouping(context.session, a, section, wrapper);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub const bar_grouping_version: u32 = 1;

pub fn captureGrouping(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32, allow_standard: bool) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartGrouping(context.session, a, section, wrapper);
    defer observed.deinit();
    // The original entry point never publishes a standard grouping or a v2 lease.
    if (!allow_standard) {
        if (observed.direction_observation.?.grouping == .standard) return error.UnsupportedChartBarDirection;
        observed.standard_bar = false;
    }
    return store.publish(a, &observed, frame, id);
}

pub const bar_direction_version: u32 = 1;

pub fn captureDirection(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32, allow_standard: bool) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartDirection(context.session, a, section, wrapper);
    defer observed.deinit();
    // The original entry point never publishes a standard grouping or a v2 lease.
    if (!allow_standard) {
        if (observed.direction_observation.?.grouping == .standard) return error.UnsupportedChartBarDirection;
        observed.standard_bar = false;
    }
    return store.publish(a, &observed, frame, id);
}

pub const chart_kind_version: u32 = 1;
pub const chart_kind_3d_version: u32 = 1;

pub fn captureKind(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32, dimension: chart_kind.Dimension) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = if (dimension == .flat)
        try context.history.captureChartKind(context.session, a, section, wrapper)
    else
        try context.history.captureChartKind3D(context.session, a, section, wrapper);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub const right_axis_version: u32 = 1;

pub fn captureRightAxis(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartRightAxis(context.session, a, section, wrapper);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub const xy_version: u32 = 1;

pub fn captureXY(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartSeriesXY(context.session, a, section, wrapper);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub fn discoverPlot(a: std.mem.Allocator, context: Context, section: u32, wrapper: u32) ![]u8 {
    _ = try context.frame();
    const observation = try structure_history.discoverCombo(a, context.session, section, wrapper);
    return std.json.Stringify.valueAlloc(a, observation, .{});
}

pub fn capturePlot(a: std.mem.Allocator, store: *Store, context: Context, section: u32, wrapper: u32, selection: @import("../hwpx/chart_series_structure.zig").PlotSelection) ![]u8 {
    store.clear();
    const frame = try context.frame();
    const id = std.math.add(u64, store.serial, 1) catch return error.ChartSeriesCaptureExhausted;
    var observed = try context.history.captureChartSeriesSelected(context.session, a, section, wrapper, selection);
    defer observed.deinit();
    return store.publish(a, &observed, frame, id);
}

pub fn release(lease: Lease, context: Context) !void {
    return context.validate(lease);
}

/// The export takes the matching lease before checking the body or context.
pub fn apply(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !void {
    try context.validate(lease);
    var parsed = if (lease.binding.xy_kind) |kind| try wire.parseXY(a, bytes, kind == .bubbleChart) else try wire.parse(a, bytes);
    defer parsed.deinit();
    const request: structure_history.Request = .{
        .binding = lease.binding,
        .change = switch (parsed.change) {
            .add => |add| .{ .append = .{ .name = add.name, .values = add.values, .x_values = add.x_values, .bubble_sizes = add.bubble_sizes } },
            .remove => |idx| .{ .remove = idx },
        },
    };
    try applyRequest(context, &request);
}

pub fn applyCategory(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !void {
    try context.validate(lease);
    var parsed = try wire.parseCategory(a, bytes);
    defer parsed.deinit();
    const request: structure_history.Request = .{ .binding = lease.binding, .category_change = parsed.change };
    try applyRequest(context, &request);
}

pub fn applyXYPoint(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !void {
    try context.validate(lease);
    const kind = lease.binding.xy_kind orelse return error.InvalidChartSeriesCapture;
    var parsed = try wire.parseXYPoint(a, bytes, kind == .bubbleChart);
    defer parsed.deinit();
    const request: structure_history.Request = .{ .binding = lease.binding, .xy_point_change = parsed.change };
    try applyRequest(context, &request);
}

pub fn applyRightAxis(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !bool {
    try context.validate(lease);
    if (!lease.binding.right_axis_mode) return error.InvalidChartSeriesCapture;
    var parsed = try wire.parseRightAxis(a, bytes);
    defer parsed.deinit();
    const axis = @import("../hwpx/chart_right_axis_bounds.zig");
    const change: axis.Change = .{ .expected = parsed.value.expected, .value = parsed.value.value };
    const request: structure_history.Request = .{ .binding = lease.binding, .right_axis_change = change };
    if (axis.same(change.expected, change.value)) {
        // Revalidate the owner and witness without invalidating the view or redo.
        return context.history.apply(context.session, commandFor(&request));
    }
    try applyRequest(context, &request);
    return true;
}

pub fn applyLineAreaGrouping(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !bool {
    try context.validate(lease);
    if (!lease.binding.line_area_grouping_mode) return error.InvalidChartSeriesCapture;
    const change = try wire.parseChartLineAreaGrouping(a, bytes);
    const request: structure_history.Request = .{ .binding = lease.binding, .line_area_grouping_change = change };
    if (change.expected == change.value) return context.history.apply(context.session, commandFor(&request));
    try applyRequest(context, &request);
    return true;
}

pub fn applyGrouping(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !bool {
    try context.validate(lease);
    if (!lease.binding.grouping_mode) return error.InvalidChartSeriesCapture;
    const change = try wire.parseChartBarGrouping(a, bytes);
    if (!lease.standard_bar and (change.expected == .standard or change.value == .standard))
        return error.InvalidChartBarGroupingWire;
    const request: structure_history.Request = .{ .binding = lease.binding, .grouping_change = change };
    if (change.expected == change.value) return context.history.apply(context.session, commandFor(&request));
    try applyRequest(context, &request);
    return true;
}

pub fn applyDirection(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8) !bool {
    try context.validate(lease);
    if (!lease.binding.direction_mode) return error.InvalidChartSeriesCapture;
    const change = try wire.parseChartBarDirection(a, bytes);
    const request: structure_history.Request = .{ .binding = lease.binding, .direction_change = change };
    if (change.expected == change.value) return context.history.apply(context.session, commandFor(&request));
    try applyRequest(context, &request);
    return true;
}

pub fn applyKind(a: std.mem.Allocator, lease: Lease, context: Context, bytes: []const u8, dimension: chart_kind.Dimension) !bool {
    try context.validate(lease);
    if (lease.binding.kind_mode != dimension) return error.InvalidChartSeriesCapture;
    const change = try wire.parseChartKind(a, bytes, dimension);
    const request: structure_history.Request = .{ .binding = lease.binding, .kind_change = change };
    if (change.expected == change.value) return context.history.apply(context.session, commandFor(&request));
    try applyRequest(context, &request);
    return true;
}

fn commandFor(request: *const structure_history.Request) histories.Command {
    return .{
        .kind = .chart_series_structure,
        .section = request.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .chart_series_structure = request,
    };
}

fn applyRequest(context: Context, request: *const structure_history.Request) !void {
    const command = commandFor(request);
    try context.generation.enterMutation();
    if (!try @import("../hwpx/display_resource_generation.zig").applyOwned(context.history, context.session, &.{command}))
        return error.ChartSeriesStructureUnchanged;
}

test "HX series structure ABI allocation failure leaves capture unpublished" {
    try std.testing.checkAllAllocationFailures(std.testing.allocator, struct {
        fn run(a: std.mem.Allocator) !void {
            var store: Store = .{};
            var observed: structure_history.Capture = .{
                .arena = std.heap.ArenaAllocator.init(a),
                .binding = std.mem.zeroes(structure_history.Binding),
                .profile = null,
                .categories = &.{"한<&"},
                .series = &.{.{ .index = 8, .name = "계열😀" }},
            };
            defer observed.deinit();
            const bytes = store.publish(a, &observed, .{ .instance_epoch = 1, .view_epoch = 0 }, 1) catch |err| {
                try std.testing.expect(store.lease == null);
                try std.testing.expectEqual(@as(u64, 0), store.serial);
                return err;
            };
            a.free(bytes);
            try std.testing.expectEqual(@as(u64, 1), (try store.take("1")).id);
        }
    }.run, .{});
}
