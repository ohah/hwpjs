//! Capture and apply a source-bound series change against the current HWPX save.
const std = @import("std");
const editor = @import("editor_session.zig");
const transaction = @import("chart_series_structure_package.zig");
const line_area_grouping = @import("chart_line_area_grouping_edit.zig");
const bar_grouping = @import("chart_bar_grouping_edit.zig");
const bar_direction = @import("chart_bar_direction_edit.zig");
const chart_kind = @import("chart_kind_edit.zig");
const right_axis = @import("chart_right_axis_bounds.zig");
const guarded = @import("chart_guarded_text_source.zig");
const xy_point = @import("chart_xy_point_structure.zig");
const category = @import("chart_category_structure.zig");
const structure = @import("chart_series_structure.zig");
const Pair = @import("chart_pair_target.zig").Pair;
const Sha256 = std.crypto.hash.sha2.Sha256;

/// Native-owned binding. An adapter should retain this value behind an opaque
/// handle rather than deserialize the fields from an untrusted request.
pub const Binding = struct {
    scope: u64,
    revision: u32,
    mutation_serial: u64,
    section: usize,
    live_wrapper: usize,
    saved_wrapper: usize,
    package_sha256: [32]u8,
    pair_sha256: [32]u8,
    chart_sha256: [32]u8,
    line_area_grouping_mode: bool = false,
    grouping_mode: bool = false,
    direction_mode: bool = false,
    kind_mode: ?chart_kind.Dimension = null,
    right_axis_mode: bool = false,
    category_mode: bool = false,
    plot_node: ?usize = null,
    point_series_idx: ?u32 = null,
    xy_kind: ?@import("chart_plot_kind.zig").Kind = null,
};
pub const Request = struct {
    binding: Binding,
    change: ?structure.Change = null,
    category_change: ?category.Change = null,
    xy_point_change: ?xy_point.Change = null,
    right_axis_change: ?right_axis.Change = null,
    kind_change: ?chart_kind.Change = null,
    direction_change: ?bar_direction.Change = null,
    grouping_change: ?bar_grouping.Change = null,
    line_area_grouping_change: ?line_area_grouping.Change = null,

    pub fn isLineAreaGrouping(self: Request) bool {
        const b = self.binding;
        return b.line_area_grouping_mode and !b.grouping_mode and !b.direction_mode and b.kind_mode == null and !b.right_axis_mode and !b.category_mode and b.plot_node == null and b.point_series_idx == null and b.xy_kind == null and
            self.line_area_grouping_change != null and self.grouping_change == null and self.direction_change == null and self.kind_change == null and self.change == null and self.category_change == null and self.xy_point_change == null and self.right_axis_change == null;
    }

    pub fn isGrouping(self: Request) bool {
        const b = self.binding;
        return b.grouping_mode and !b.line_area_grouping_mode and !b.direction_mode and b.kind_mode == null and !b.right_axis_mode and !b.category_mode and b.plot_node == null and b.point_series_idx == null and b.xy_kind == null and
            self.grouping_change != null and self.direction_change == null and self.kind_change == null and self.change == null and self.category_change == null and self.xy_point_change == null and self.right_axis_change == null and self.line_area_grouping_change == null;
    }

    pub fn isDirection(self: Request) bool {
        const b = self.binding;
        return b.direction_mode and !b.line_area_grouping_mode and !b.grouping_mode and b.kind_mode == null and !b.right_axis_mode and !b.category_mode and b.plot_node == null and b.point_series_idx == null and b.xy_kind == null and
            self.direction_change != null and self.kind_change == null and self.change == null and self.category_change == null and self.xy_point_change == null and self.right_axis_change == null and self.grouping_change == null and self.line_area_grouping_change == null;
    }

    pub fn isKind(self: Request) bool {
        const b = self.binding;
        return b.kind_mode != null and !b.line_area_grouping_mode and !b.grouping_mode and !b.direction_mode and !b.right_axis_mode and !b.category_mode and b.plot_node == null and b.point_series_idx == null and b.xy_kind == null and
            self.kind_change != null and self.kind_change.?.expected.dimension() == b.kind_mode.? and self.kind_change.?.value.dimension() == b.kind_mode.? and self.change == null and self.category_change == null and self.xy_point_change == null and self.right_axis_change == null and self.direction_change == null and self.grouping_change == null and self.line_area_grouping_change == null;
    }
};
pub const Series = struct { index: u32, name: []const u8, point_count: usize };

pub const Capture = struct {
    arena: std.heap.ArenaAllocator,
    binding: Binding,
    profile: ?@import("chart_create_profile.zig").Profile,
    categories: []const []const u8,
    max_additional_points: usize = 0,
    series: []const Series,
    line_area_grouping_observation: ?line_area_grouping.Observation = null,
    direction_observation: ?bar_direction.Observation = null,
    standard_bar: bool = false,
    kind_observation: ?chart_kind.Observation = null,
    right_bounds: ?right_axis.Bounds = null,
    xy_points: []const xy_point.Point = &.{},
    can_add_xy_point: bool = false,
    can_add_category: bool = false,
    can_remove_category: bool = false,

    pub fn deinit(self: *Capture) void {
        self.arena.deinit();
        self.* = undefined;
    }
};

fn hash(bytes: []const u8) [32]u8 {
    var result: [32]u8 = undefined;
    Sha256.hash(bytes, &result, .{});
    return result;
}

fn pairHash(pair: *const Pair) [32]u8 {
    var sha = Sha256.init(.{});
    sha.update(pair.chart_path);
    sha.update(&.{0});
    sha.update(pair.ole_path);
    return sha.finalResult();
}

fn livePair(a: std.mem.Allocator, session: *const editor.Session, section: usize, wrapper: usize) !Pair {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    var document = try @import("package.zig").inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    return @import("chart_pair_target.zig").resolve(a, &document, &session.sections[section].tree, wrapper);
}

pub fn discoverCombo(a: std.mem.Allocator, session: *editor.Session, section: usize, wrapper: usize) !structure.ComboDiscovery {
    var live = try livePair(a, session, section, wrapper);
    defer live.deinit(a);
    const bytes = try session.save();
    defer session.allocator.free(bytes);
    var source = try transaction.load(a, bytes, section, .{ .live = &live }, session.options.max_output_bytes);
    defer source.deinit(a);
    return structure.discoverCombo(a, source.xml);
}

pub fn capture(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: usize, wrapper: usize) !Capture {
    return captureSelected(a, session, scope, revision, section, wrapper, null);
}

pub fn captureSelected(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: usize, wrapper: usize, selection: ?structure.PlotSelection) !Capture {
    return captureMode(a, session, scope, revision, section, wrapper, selection, false, null);
}

pub fn captureXY(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: usize, wrapper: usize) !Capture {
    return captureMode(a, session, scope, revision, section, wrapper, null, true, null);
}

pub fn captureXYPoints(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: usize, wrapper: usize, idx: u32) !Capture {
    return captureMode(a, session, scope, revision, section, wrapper, null, true, idx);
}

fn bindGuarded(a: std.mem.Allocator, session: *editor.Session, section: u32, wrapper: u32, protection_error: anyerror, profile: transaction.ChartProfile) !guarded.Source {
    for (session.sections) |part| if (part.created_tables.entries.items.len != 0)
        return error.UnsupportedInsertPendingTable;
    return guarded.load(a, session, section, wrapper, protection_error, profile);
}

pub fn captureRightAxis(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: u32, wrapper: u32) !Capture {
    var bound = try bindGuarded(a, session, section, wrapper, error.ProtectedChartRightAxisOwner, .created);
    defer bound.deinit(a, session);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const site = try right_axis.read(scratch.allocator(), &bound.current);

    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    const bounds: right_axis.Bounds = .{
        .minimum = try owned.dupe(u8, site.bounds.minimum),
        .maximum = try owned.dupe(u8, site.bounds.maximum),
    };
    return .{
        .arena = arena,
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = bound.saved.pair.wrapper_node,
            .package_sha256 = hash(bound.bytes),
            .pair_sha256 = pairHash(&bound.saved.pair),
            .chart_sha256 = hash(bound.saved.xml),
            .right_axis_mode = true,
        },
        .profile = null,
        .categories = &.{},
        .series = &.{},
        .right_bounds = bounds,
    };
}

fn prepareRightAxis(a: std.mem.Allocator, live: *editor.Session, before: []const u8, binding: Binding, change: right_axis.Change) !editor.Session {
    const section = std.math.cast(u32, binding.section) orelse return error.SourceBindingMismatch;
    const wrapper = std.math.cast(u32, binding.live_wrapper) orelse return error.SourceBindingMismatch;
    var bound = try bindGuarded(a, live, section, wrapper, error.ProtectedChartRightAxisOwner, .created);
    defer bound.deinit(a, live);
    try verifyGuardedBinding(before, &bound, binding);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const site = try right_axis.read(scratch.allocator(), &bound.current);
    const xml = try right_axis.write(a, &bound.current, site, change, live.options.max_xml_bytes);
    defer a.free(xml);
    return openWithBoundXml(a, live, before, &bound.saved, xml, .created);
}

fn verifyGuardedBinding(before: []const u8, bound: *const guarded.Source, binding: Binding) !void {
    if (!std.mem.eql(u8, before, bound.bytes) or bound.saved.pair.wrapper_node != binding.saved_wrapper or
        !std.mem.eql(u8, &pairHash(&bound.saved.pair), &binding.pair_sha256) or
        !std.mem.eql(u8, &hash(bound.saved.xml), &binding.chart_sha256))
        return error.SourceBindingMismatch;
}

pub fn captureKind(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: u32, wrapper: u32, dimension: chart_kind.Dimension) !Capture {
    var bound = try bindGuarded(a, session, section, wrapper, error.ProtectedChartKindOwner, .created);
    defer bound.deinit(a, session);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const observed = try chart_kind.observe(scratch.allocator(), &bound.current, dimension);
    return .{
        .arena = std.heap.ArenaAllocator.init(a),
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = bound.saved.pair.wrapper_node,
            .package_sha256 = hash(bound.bytes),
            .pair_sha256 = pairHash(&bound.saved.pair),
            .chart_sha256 = hash(bound.saved.xml),
            .kind_mode = dimension,
        },
        .profile = null,
        .categories = &.{},
        .series = &.{},
        .kind_observation = observed,
    };
}

fn prepareKind(a: std.mem.Allocator, live: *editor.Session, before: []const u8, binding: Binding, change: chart_kind.Change) !editor.Session {
    const section = std.math.cast(u32, binding.section) orelse return error.SourceBindingMismatch;
    const wrapper = std.math.cast(u32, binding.live_wrapper) orelse return error.SourceBindingMismatch;
    var bound = try bindGuarded(a, live, section, wrapper, error.ProtectedChartKindOwner, .created);
    defer bound.deinit(a, live);
    try verifyGuardedBinding(before, &bound, binding);
    const xml = try chart_kind.write(a, &bound.current, change, live.options.max_xml_bytes);
    defer a.free(xml);
    return openWithBoundXml(a, live, before, &bound.saved, xml, .created);
}

pub fn captureLineAreaGrouping(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: u32, wrapper: u32) !Capture {
    var bound = try bindGuarded(a, session, section, wrapper, error.ProtectedChartLineAreaGroupingOwner, .created);
    defer bound.deinit(a, session);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const observed = try line_area_grouping.observe(scratch.allocator(), &bound.current);
    return .{
        .arena = std.heap.ArenaAllocator.init(a),
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = bound.saved.pair.wrapper_node,
            .package_sha256 = hash(bound.bytes),
            .pair_sha256 = pairHash(&bound.saved.pair),
            .chart_sha256 = hash(bound.saved.xml),
            .line_area_grouping_mode = true,
        },
        .profile = null,
        .categories = &.{},
        .series = &.{},
        .line_area_grouping_observation = observed,
    };
}

fn prepareLineAreaGrouping(a: std.mem.Allocator, live: *editor.Session, before: []const u8, binding: Binding, change: line_area_grouping.Change) !editor.Session {
    const section = std.math.cast(u32, binding.section) orelse return error.SourceBindingMismatch;
    const wrapper = std.math.cast(u32, binding.live_wrapper) orelse return error.SourceBindingMismatch;
    var bound = try bindGuarded(a, live, section, wrapper, error.ProtectedChartLineAreaGroupingOwner, .created);
    defer bound.deinit(a, live);
    try verifyGuardedBinding(before, &bound, binding);
    const xml = try line_area_grouping.write(a, &bound.current, change, live.options.max_xml_bytes);
    defer a.free(xml);
    return openWithBoundXml(a, live, before, &bound.saved, xml, .created);
}

pub fn captureGrouping(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: u32, wrapper: u32) !Capture {
    var bound = try bindGuarded(a, session, section, wrapper, error.ProtectedChartBarGroupingOwner, .authored_title);
    defer bound.deinit(a, session);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const observed = try bar_grouping.observe(scratch.allocator(), &bound.current);
    return .{
        .arena = std.heap.ArenaAllocator.init(a),
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = bound.saved.pair.wrapper_node,
            .package_sha256 = hash(bound.bytes),
            .pair_sha256 = pairHash(&bound.saved.pair),
            .chart_sha256 = hash(bound.saved.xml),
            .grouping_mode = true,
        },
        .profile = null,
        .categories = &.{},
        .series = &.{},
        .direction_observation = observed,
        .standard_bar = !bar_direction.observedEnvelope(&bound.current),
    };
}

fn prepareGrouping(a: std.mem.Allocator, live: *editor.Session, before: []const u8, binding: Binding, change: bar_grouping.Change) !editor.Session {
    const section = std.math.cast(u32, binding.section) orelse return error.SourceBindingMismatch;
    const wrapper = std.math.cast(u32, binding.live_wrapper) orelse return error.SourceBindingMismatch;
    var bound = try bindGuarded(a, live, section, wrapper, error.ProtectedChartBarGroupingOwner, .authored_title);
    defer bound.deinit(a, live);
    try verifyGuardedBinding(before, &bound, binding);
    const xml = try bar_grouping.write(a, &bound.current, change, live.options.max_xml_bytes);
    defer a.free(xml);
    return openWithBoundXml(a, live, before, &bound.saved, xml, .authored_title);
}

pub fn captureDirection(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: u32, wrapper: u32) !Capture {
    var bound = try bindGuarded(a, session, section, wrapper, error.ProtectedChartBarDirectionOwner, .authored_title);
    defer bound.deinit(a, session);
    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const observed = try bar_direction.observe(scratch.allocator(), &bound.current);
    return .{
        .arena = std.heap.ArenaAllocator.init(a),
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = bound.saved.pair.wrapper_node,
            .package_sha256 = hash(bound.bytes),
            .pair_sha256 = pairHash(&bound.saved.pair),
            .chart_sha256 = hash(bound.saved.xml),
            .direction_mode = true,
        },
        .profile = null,
        .categories = &.{},
        .series = &.{},
        .direction_observation = observed,
        .standard_bar = !bar_direction.observedEnvelope(&bound.current),
    };
}

fn prepareDirection(a: std.mem.Allocator, live: *editor.Session, before: []const u8, binding: Binding, change: bar_direction.Change) !editor.Session {
    const section = std.math.cast(u32, binding.section) orelse return error.SourceBindingMismatch;
    const wrapper = std.math.cast(u32, binding.live_wrapper) orelse return error.SourceBindingMismatch;
    var bound = try bindGuarded(a, live, section, wrapper, error.ProtectedChartBarDirectionOwner, .authored_title);
    defer bound.deinit(a, live);
    try verifyGuardedBinding(before, &bound, binding);
    const xml = try bar_direction.write(a, &bound.current, change, live.options.max_xml_bytes);
    defer a.free(xml);
    return openWithBoundXml(a, live, before, &bound.saved, xml, .authored_title);
}

pub fn captureCategories(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: usize, wrapper: usize) !Capture {
    var live = try livePair(a, session, section, wrapper);
    defer live.deinit(a);
    const bytes = try session.save();
    defer session.allocator.free(bytes);
    var source = try transaction.load(a, bytes, section, .{ .live = &live }, session.options.max_output_bytes);
    defer source.deinit(a);

    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    const view = try category.read(owned, source.xml);
    const rows = try owned.alloc(Series, view.seriesCount());
    var offset: usize = 0;
    for (view.plots) |plot| {
        for (plot.data.series, plot.identities) |row, identity| {
            rows[offset] = .{ .index = identity.index, .name = row.name, .point_count = row.values.len };
            offset += 1;
        }
    }
    return .{
        .arena = arena,
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = source.pair.wrapper_node,
            .package_sha256 = hash(bytes),
            .pair_sha256 = pairHash(&source.pair),
            .chart_sha256 = hash(source.xml),
            .category_mode = true,
        },
        .profile = null,
        .categories = view.categories,
        .series = rows,
        .can_add_category = view.canAdd(),
        .can_remove_category = view.canRemove(),
    };
}

fn captureMode(a: std.mem.Allocator, session: *editor.Session, scope: u64, revision: u32, section: usize, wrapper: usize, selection: ?structure.PlotSelection, xy: bool, point_series_idx: ?u32) !Capture {
    var live = try livePair(a, session, section, wrapper);
    defer live.deinit(a);
    const bytes = try session.save();
    defer session.allocator.free(bytes);
    var source = try transaction.load(a, bytes, section, .{ .live = &live }, session.options.max_output_bytes);
    defer source.deinit(a);

    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const current = if (selection) |plot|
        try structure.readCombo(scratch.allocator(), source.xml, plot)
    else if (xy)
        try structure.readXY(scratch.allocator(), source.xml)
    else
        try structure.readCurrent(scratch.allocator(), source.xml);

    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    const series = try owned.alloc(Series, current.data.series.len);
    const limits = @import("chart_create_data.zig");
    const arity: usize = if (xy and current.profile.?.kind == .bubbleChart) 3 else 2;
    var slots: usize = 0;
    var can_add = xy and series.len < limits.max_series;
    for (series, current.data.series, current.identities) |*row, data, identity| {
        row.* = .{ .index = identity.index, .name = try owned.dupe(u8, data.name), .point_count = data.values.len };
        if (xy) slots += data.values.len * arity;
        if (identity.index == std.math.maxInt(u32)) can_add = false;
    }
    var points: []const xy_point.Point = &.{};
    var can_add_xy_point = false;
    if (point_series_idx) |idx| {
        const row = current.data.series[try xy_point.selected(current, idx)];
        const values = try owned.alloc(xy_point.Point, row.values.len);
        for (values, 0..) |*value, i| {
            const point = xy_point.pointAt(row, i);
            value.* = .{
                .x = try owned.dupe(u8, point.x),
                .y = try owned.dupe(u8, point.y),
                .size = if (point.size) |size| try owned.dupe(u8, size) else null,
            };
        }
        points = values;
        can_add_xy_point = xy_point.canAdd(current, row);
    }
    const categories = try owned.alloc([]const u8, current.data.categories.len);
    for (categories, current.data.categories) |*label, value| label.* = try owned.dupe(u8, value);
    return .{
        .arena = arena,
        .binding = .{
            .scope = scope,
            .revision = revision,
            .mutation_serial = session.mutation_serial,
            .section = section,
            .live_wrapper = wrapper,
            .saved_wrapper = source.pair.wrapper_node,
            .package_sha256 = hash(bytes),
            .pair_sha256 = pairHash(&source.pair),
            .chart_sha256 = hash(source.xml),
            .plot_node = if (selection) |plot| plot.node else null,
            .point_series_idx = point_series_idx,
            .xy_kind = if (xy) current.profile.?.kind else null,
        },
        .profile = current.profile,
        .categories = categories,
        .max_additional_points = if (can_add) @min(limits.max_categories, (limits.max_points -| slots) / arity) else 0,
        .series = series,
        .xy_points = points,
        .can_add_xy_point = can_add_xy_point,
    };
}

pub fn prepare(a: std.mem.Allocator, live: *editor.Session, before: []const u8, request: Request) !editor.Session {
    const binding = request.binding;
    if (!std.mem.eql(u8, &hash(before), &binding.package_sha256)) return error.SourceBindingMismatch;
    if (binding.line_area_grouping_mode) {
        if (!request.isLineAreaGrouping()) return error.InvalidChartSeriesStructureCommand;
        return prepareLineAreaGrouping(a, live, before, binding, request.line_area_grouping_change.?);
    }
    if (request.line_area_grouping_change != null) return error.InvalidChartSeriesStructureCommand;
    if (binding.grouping_mode) {
        if (!request.isGrouping()) return error.InvalidChartSeriesStructureCommand;
        return prepareGrouping(a, live, before, binding, request.grouping_change.?);
    }
    if (request.grouping_change != null) return error.InvalidChartSeriesStructureCommand;
    if (binding.direction_mode) {
        if (!request.isDirection()) return error.InvalidChartSeriesStructureCommand;
        return prepareDirection(a, live, before, binding, request.direction_change.?);
    }
    if (request.direction_change != null) return error.InvalidChartSeriesStructureCommand;
    if (binding.kind_mode != null) {
        if (!request.isKind()) return error.InvalidChartSeriesStructureCommand;
        return prepareKind(a, live, before, binding, request.kind_change.?);
    }
    if (request.kind_change != null) return error.InvalidChartSeriesStructureCommand;
    if (binding.right_axis_mode) {
        if (request.change != null or request.category_change != null or request.xy_point_change != null or
            binding.category_mode or binding.plot_node != null or binding.point_series_idx != null or binding.xy_kind != null)
            return error.InvalidChartSeriesStructureCommand;
        return prepareRightAxis(a, live, before, binding, request.right_axis_change orelse return error.InvalidChartSeriesStructureCommand);
    }
    if (request.right_axis_change != null) return error.InvalidChartSeriesStructureCommand;
    var pair = try livePair(a, live, binding.section, binding.live_wrapper);
    defer pair.deinit(a);
    var source = try transaction.load(a, before, binding.section, .{ .live = &pair }, live.options.max_output_bytes);
    defer source.deinit(a);
    if (source.pair.wrapper_node != binding.saved_wrapper or
        !std.mem.eql(u8, &pairHash(&source.pair), &binding.pair_sha256) or
        !std.mem.eql(u8, &hash(source.xml), &binding.chart_sha256))
        return error.SourceBindingMismatch;

    if (binding.point_series_idx) |idx| {
        if (request.change != null or request.category_change != null or binding.category_mode or binding.plot_node != null or binding.xy_kind == null)
            return error.InvalidChartSeriesStructureCommand;
        const xml = try xy_point.write(a, source.xml, idx, request.xy_point_change orelse return error.InvalidChartSeriesStructureCommand);
        defer a.free(xml);
        return openWithBoundXml(a, live, before, &source, xml, .created);
    }
    if (request.xy_point_change != null) return error.InvalidChartSeriesStructureCommand;
    if (binding.category_mode) {
        if (request.change != null or binding.plot_node != null or binding.xy_kind != null)
            return error.InvalidChartSeriesStructureCommand;
        const xml = try category.write(a, source.xml, request.category_change orelse return error.InvalidChartSeriesStructureCommand);
        defer a.free(xml);
        return openWithBoundXml(a, live, before, &source, xml, .created);
    }
    if (request.category_change != null) return error.InvalidChartSeriesStructureCommand;
    const change = request.change orelse return error.InvalidChartSeriesStructureCommand;
    const candidate = if (binding.plot_node) |node|
        try transaction.buildCombo(a, before, &source, .{ .node = node, .chart_sha256 = binding.chart_sha256 }, change, live.options.max_output_bytes)
    else blk: {
        var scratch = std.heap.ArenaAllocator.init(a);
        defer scratch.deinit();
        const current = if (binding.xy_kind) |kind| blk2: {
            const value = try structure.readXY(scratch.allocator(), source.xml);
            if (value.profile.?.kind != kind) return error.SourceBindingMismatch;
            break :blk2 value;
        } else try structure.readCurrent(scratch.allocator(), source.xml);
        break :blk try transaction.build(a, before, &source, current.data, .{
            .expected_xml_sha256 = binding.chart_sha256,
            .profile = current.profile,
            .change = change,
        }, live.options.max_output_bytes);
    };
    defer a.free(candidate.bytes);
    return editor.open(a, candidate.bytes, live.options);
}

fn openWithBoundXml(a: std.mem.Allocator, live: *const editor.Session, before: []const u8, source: *const transaction.Source, xml: []const u8, profile: transaction.ChartProfile) !editor.Session {
    const candidate = try transaction.replaceBoundXml(a, before, source, xml, live.options.max_output_bytes, profile);
    defer a.free(candidate);
    return editor.open(a, candidate, live.options);
}
