//! Current archive and live physical-owner proof for guarded chart text edits.
const std = @import("std");
const Session = @import("editor_session.zig").Session;
const Tree = @import("chart_tree.zig").Tree;
const resources = @import("chart_resource_values.zig");

pub fn validateOverlay(entry: *const resources.Entry, chart_path: []const u8, ole_path: []const u8) !void {
    if (!std.mem.eql(u8, entry.chart_path, chart_path) or
        !std.mem.eql(u8, entry.ole_path, ole_path)) return error.AmbiguousChartPair;
    // The resource group includes its seed. Only different path pairs imply
    // additional destinations. The archive proof checks physical owners.
    for (entry.aliases) |alias| {
        if (!std.mem.eql(u8, alias.chart_path, chart_path) or
            !std.mem.eql(u8, alias.ole_path, ole_path)) return error.AmbiguousChartPair;
    }
}

pub const Source = struct {
    live: @import("chart_source_context.zig").Context,
    bytes: []u8,
    saved: @import("chart_series_structure_package.zig").Source,
    current: Tree,

    pub fn deinit(self: *Source, a: std.mem.Allocator, session: *Session) void {
        self.current.deinit(a);
        self.saved.deinit(a);
        session.allocator.free(self.bytes);
        self.live.deinit(a);
    }
};

const package = @import("chart_series_structure_package.zig");

pub fn load(a: std.mem.Allocator, session: *Session, section: u32, wrapper: u32, protected_error: anyerror, profile: package.ChartProfile) !Source {
    var live = try @import("chart_source_context.zig").load(a, session, section, wrapper);
    errdefer live.deinit(a);
    const live_tree = &session.sections[section].tree;
    const objects = try @import("chart_pair_target.zig").objects(live_tree, wrapper);
    for ([_]usize{ objects.chart, objects.ole }) |node| {
        if ((try @import("object_geometry_owner.zig").protection(a, live_tree, node)).locked)
            return protected_error;
    }

    const resource = try session.chart_resources.find(live.pair.chart_path, live.pair.ole_path);
    if (resource) |entry| try validateOverlay(entry, live.pair.chart_path, live.pair.ole_path);

    const bytes = try session.save();
    errdefer session.allocator.free(bytes);
    if (!std.mem.eql(u8, session.source, bytes)) {
        var original_pair = try package.loadForProfile(a, session.source, section, .{ .wrapper = wrapper }, session.options.max_output_bytes, profile);
        defer original_pair.deinit(a);
        if (!std.mem.eql(u8, original_pair.xml, live.tree.source)) return error.SourceBindingMismatch;
    }
    var source = try package.loadForProfile(a, bytes, section, .{ .live = &live.pair }, session.options.max_output_bytes, profile);
    errdefer source.deinit(a);
    try @import("file_transform_security.zig").validate(a, &source.document, session.options.max_xml_bytes);
    if (session.original_header) |*header| try @import("file_transform_security.zig").validateTree(header);
    for (session.sections) |part| try @import("file_transform_security.zig").validateTree(&part.tree);

    var current = try @import("chart_tree.zig").parse(a, source.xml, source.chart_index, .{ .max_xml_bytes = session.options.max_xml_bytes });
    errdefer current.deinit(a);
    try @import("file_transform_security.zig").validateTree(&current);
    return .{ .live = live, .bytes = bytes, .saved = source, .current = current };
}
