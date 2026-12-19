//! Add or remove the canonical HWPX chart title through a paired archive edit.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("chart_tree.zig").Tree;
const paired = @import("chart_series_structure_package.zig");
const guarded = @import("chart_guarded_text_source.zig");
const observed_bar = @import("chart_observed_bar_title.zig");
const authored = @import("chart_create_title.zig");
const uri = @import("chart_namespace.zig").uri;
const Sha256 = std.crypto.hash.sha2.Sha256;
const unsupported = error.UnsupportedChartTitlePresence;

pub const version: u32 = 1;
pub const digest_bytes = Sha256.digest_length;
pub const max_title_bytes = @import("chart_rich_text_values.zig").default_max_value_bytes;
pub const Frame = @import("chart_title_edit.zig").Frame;

pub const Binding = struct {
    section: u32,
    wrapper: u32,
    revision: u32,
    serial: u64,
    archive: [digest_bytes]u8,
};
pub const Request = struct {
    binding: Binding,
    expected: ?[]const u8,
    value: ?[]const u8,
};

pub const Observation = struct {
    binding: Binding,
    title: ?[]u8,
    witness: [digest_bytes]u8,

    pub fn deinit(self: Observation, a: std.mem.Allocator) void {
        if (self.title) |text| a.free(text);
    }
};

const Site = struct {
    node: ?usize = null,
    observed_end: ?usize = null,
    title: ?[]u8,

    fn deinit(self: Site, a: std.mem.Allocator) void {
        if (self.title) |text| a.free(text);
    }
};

fn site(a: std.mem.Allocator, tree: *const Tree) !Site {
    if (std.mem.startsWith(u8, tree.source, observed_bar.prefix)) {
        // The flag is editable only with the complete paired literal plot.
        // A noncanonical title can still use the independent text editor.
        var scratch = std.heap.ArenaAllocator.init(a);
        defer scratch.deinit();
        const plot = @import("chart_bar_direction_edit.zig").read(scratch.allocator(), tree) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => return unsupported,
        };
        const title = plot.observed orelse return unsupported;
        return .{ .observed_end = title.end, .title = if (title.text) |text| try a.dupe(u8, text) else null };
    }
    if (!std.mem.startsWith(u8, tree.source, authored.chart_start)) return unsupported;
    const chart = tree.elements[0].first_child orelse return unsupported;
    const owner = tree.elements[chart];
    if (!owner.is(uri, "chart") or owner.next_sibling != null or owner.start_tag.end != authored.chart_start.len)
        return unsupported;
    var area = false;
    var child = owner.first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        const element = tree.elements[node];
        if (element.is(uri, "plotArea")) {
            if (area) return unsupported;
            area = true;
        } else {
            inline for (.{ "title", "view3D", "legend", "plotVisOnly", "dispBlanksAs", "showDLblsOverMax" }) |allowed| {
                if (element.is(uri, allowed)) break;
            } else return unsupported;
        }
    }
    if (!area) return unsupported;
    var text: []u8 = undefined;
    const node = authored.canonicalNodeWithText(a, tree, chart, &text) catch |err| switch (err) {
        error.UnsupportedChartSeriesStructure => return unsupported,
        else => return err,
    };
    return .{ .node = node, .title = if (node != null) text else null };
}

fn bind(a: std.mem.Allocator, session: *editor.Session, section: u32, wrapper: u32) !guarded.Source {
    for (session.sections) |part| if (part.created_tables.entries.items.len != 0)
        return error.UnsupportedInsertPendingTable;
    return guarded.load(a, session, section, wrapper, error.ProtectedChartTitleOwner, .authored_title);
}

fn digest(bytes: []const u8) [digest_bytes]u8 {
    var hash: [digest_bytes]u8 = undefined;
    Sha256.hash(bytes, &hash, .{});
    return hash;
}

pub fn same(left: ?[]const u8, right: ?[]const u8) bool {
    if (left) |text| return if (right) |other| std.mem.eql(u8, text, other) else false;
    return right == null;
}

pub fn observe(a: std.mem.Allocator, session: *editor.Session, frame: Frame, section: u32, wrapper: u32) !Observation {
    var bound = bind(a, session, section, wrapper) catch |err| switch (err) {
        // This is an archive-publication limit. The separate replacement API
        // still makes its own physical owner and protection checks.
        error.UnsupportedInsertPendingTable => return unsupported,
        else => return err,
    };
    defer bound.deinit(a, session);
    const current = try site(a, &bound.current);
    const binding: Binding = .{
        .section = section,
        .wrapper = wrapper,
        .revision = frame.revision,
        .serial = session.mutation_serial,
        .archive = digest(bound.bytes),
    };
    const facts = [_]u64{
        frame.instance, frame.view, frame.revision, session.mutation_serial, section, wrapper, bound.saved.pair.wrapper_node,
    };
    var hash = Sha256.init(.{});
    hash.update("hwpjs hwpx chart title presence v1");
    hash.update(std.mem.asBytes(&facts));
    hash.update(&binding.archive);
    var witness: [digest_bytes]u8 = undefined;
    hash.final(&witness);
    return .{ .binding = binding, .title = current.title, .witness = witness };
}

pub fn prepare(a: std.mem.Allocator, session: *editor.Session, before: []const u8, request: Request) !editor.Session {
    const binding = request.binding;
    if (binding.serial != session.mutation_serial or !std.mem.eql(u8, &binding.archive, &digest(before)))
        return error.StaleChartTitlePresence;
    if ((request.expected == null) == (request.value == null)) return error.InvalidChartTitlePresenceRequest;
    var bound = try bind(a, session, binding.section, binding.wrapper);
    defer bound.deinit(a, session);
    if (!std.mem.eql(u8, before, bound.bytes)) return error.StaleChartTitlePresence;
    const current = try site(a, &bound.current);
    defer current.deinit(a);
    if (!same(current.title, request.expected)) return error.StaleChartTitlePresence;
    const xml = if (current.observed_end) |end|
        try observed_bar.write(a, bound.current.source, end, request.value, session.options.max_xml_bytes)
    else if (request.value) |title|
        try authored.insert(a, bound.current.source, title)
    else blk: {
        const element = bound.current.elements[current.node orelse return error.StaleChartTitlePresence];
        break :blk try @import("xml_source_writer.zig").write(a, bound.current.source, &.{.{
            .start = element.start_tag.start,
            .end = element.end,
            .text = "",
            .serialized_xml = "",
        }}, session.options.max_xml_bytes);
    };
    defer a.free(xml);
    var checked = try @import("chart_tree.zig").parse(a, xml, 0, .{ .max_xml_bytes = session.options.max_xml_bytes });
    defer checked.deinit(a);
    const after = try site(a, &checked);
    defer after.deinit(a);
    if (!same(after.title, request.value)) return error.ChartCreateVerificationFailed;
    const output = try paired.replaceBoundXml(a, before, &bound.saved, xml, session.options.max_output_bytes, .authored_title);
    defer a.free(output);
    return editor.open(a, output, session.options);
}
