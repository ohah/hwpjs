//! Build an isolated HWPX candidate. Publication and History are caller-owned.
const std = @import("std");
const package = @import("package.zig");
const structure = @import("chart_series_structure.zig");
const tree_module = @import("xml_part_tree.zig");
const Sha256 = std.crypto.hash.sha2.Sha256;
const xml_limit = @import("chart_create_data.zig").max_xml_bytes;
const ole_limit = 2 * xml_limit + 4;

pub const Target = struct {
    expected_package_sha256: [32]u8,
    section: usize,
    wrapper: usize,
};
pub const Result = struct { bytes: []u8, identity: structure.Identity };

fn itemForProfile(document: *const package.Document, path: []const u8, media: []const u8, profile: ChartProfile) !@import("content_manifest.zig").Item {
    var selected: ?@import("content_manifest.zig").Item = null;
    for (document.manifest.items) |item| {
        if (!std.mem.eql(u8, item.href, path)) continue;
        const observed_chart = profile == .authored_title and std.mem.eql(u8, media, "application/xml") and
            std.mem.eql(u8, item.media_type, "application/vnd.openxmlformats-officedocument.drawingml.chart+xml") and item.embedded != false;
        const created_item = item.embedded == true and std.mem.eql(u8, item.media_type, media);
        if (selected != null or item.entry_index == null or !(created_item or observed_chart))
            return error.UnsupportedChartSeriesOwner;
        selected = item;
    }
    return selected orelse error.UnsupportedChartSeriesOwner;
}

fn itemFor(document: *const package.Document, path: []const u8, media: []const u8) !@import("content_manifest.zig").Item {
    return itemForProfile(document, path, media, .created);
}

fn matches(a: std.mem.Allocator, tree: *const tree_module.Tree, node: usize, attribute: []const u8, expected: []const u8) !bool {
    const value = try tree.attributeValue(a, node, "", attribute) orelse return false;
    const text = try value.toUtf8(a, 4096);
    defer a.free(text);
    return std.mem.eql(u8, text, expected);
}

const References = struct {
    a: std.mem.Allocator,
    chart_path: []const u8,
    ole_id: []const u8,
    chart_count: usize = 0,
    ole_count: usize = 0,

    fn tag(raw: *anyopaque, token: @import("../xml/root.zig").tags.Tag, scope: *const @import("../xml/root.zig").namespaces.State, _: usize) !void {
        if (token.kind == .end) return;
        const self: *References = @ptrCast(@alignCast(raw));
        const attribute = @import("xml_attributes.zig").attribute;
        if (try attribute(self.a, token, scope, "chartIDRef", 4096)) |path| {
            defer self.a.free(path);
            if (std.mem.eql(u8, path, self.chart_path)) self.chart_count += 1;
        }
        if (try attribute(self.a, token, scope, "binaryItemIDRef", 4096)) |id| {
            defer self.a.free(id);
            if (std.mem.eql(u8, id, self.ole_id)) self.ole_count += 1;
        }
        if (self.chart_count > 1 or self.ole_count > 1) return error.AmbiguousChartPair;
    }
};

fn verifyUniqueOwner(a: std.mem.Allocator, document: *const package.Document, chart_path: []const u8, ole_id: []const u8, max_bytes: usize) !void {
    // The spine uses this same OPF media type. The manifest also covers
    // recognized XML parts outside the spine, including master pages.
    var references: References = .{ .a = a, .chart_path = chart_path, .ole_id = ole_id };
    var report = try @import("manifest_xml.zig").inspectWithVisitor(a, document.archive, document.manifest.items, .{
        .max_total_xml_bytes = max_bytes,
    }, .{ .context = &references, .on_tag = References.tag });
    defer report.deinit(a);
    // A physical XML entry may occupy multiple logical spine positions under
    // different manifest IDs. The visitor visits that entry only once.
    if (report.duplicate_xml_bindings != 0) return error.AmbiguousChartPair;
    if (references.chart_count != 1 or references.ole_count != 1) return error.UnsupportedChartSeriesOwner;
}

fn verifyOle(a: std.mem.Allocator, ole: []const u8, xml: []const u8) !void {
    var container = try @import("../ole/container.zig").open(a, ole, .observed_size_prefix, .{ .strict = true, .max_input_bytes = ole_limit, .max_stream_bytes = xml_limit });
    defer container.deinit();
    const stream = try container.findExact("/OOXMLChartContents") orelse return error.UnsupportedChartSeriesOwner;
    if (container.entries[stream].kind != 2 or !std.mem.eql(u8, container.entries[stream].content, xml))
        return error.ChartRepresentationMismatch;
    for (container.entries, 0..) |entry, i| {
        if (entry.kind != 0 and entry.kind != 5 and i != stream) return error.UnsupportedChartSeriesOwner;
    }
}

const pair_target = @import("chart_pair_target.zig");
pub const Selector = union(enum) { wrapper: usize, live: *const pair_target.Pair };

pub const Source = struct {
    document: package.Document,
    pair: pair_target.Pair,
    chart_index: usize,
    ole_index: usize,
    xml: []u8,
    fallback: []u8,
    content_protected: bool,

    pub fn deinit(self: *Source, a: std.mem.Allocator) void {
        a.free(self.fallback);
        a.free(self.xml);
        self.pair.deinit(a);
        self.document.deinit(a);
    }
};

fn savedWrapper(a: std.mem.Allocator, document: *const package.Document, tree: *const tree_module.Tree, live: *const pair_target.Pair) !usize {
    const ole = try itemFor(document, live.ole_path, "application/ole");
    var selected: ?usize = null;
    for (tree.elements, 0..) |_, node| {
        if (!@import("run_switch_anchor.zig").supported(tree, node)) continue;
        const owners = pair_target.objects(tree, node) catch continue;
        if (!try matches(a, tree, owners.chart, "chartIDRef", live.chart_path) or
            !try matches(a, tree, owners.ole, "binaryItemIDRef", ole.id)) continue;
        if (selected != null) return error.AmbiguousChartPair;
        selected = node;
    }
    return selected orelse error.SourceBindingMismatch;
}

pub fn load(a: std.mem.Allocator, input: []const u8, section_index: usize, selector: Selector, max_output_bytes: usize) !Source {
    return loadForProfile(a, input, section_index, selector, max_output_bytes, .created);
}

pub const ChartProfile = enum { created, authored_title };

pub fn loadForProfile(a: std.mem.Allocator, input: []const u8, section_index: usize, selector: Selector, max_output_bytes: usize, profile: ChartProfile) !Source {
    if (input.len > max_output_bytes) return error.LimitExceeded;
    var document = try package.inspectDocument(a, input, .{});
    errdefer document.deinit(a);
    var section = try document.readSectionTree(a, section_index, .{});
    defer section.deinit(a);
    const wrapper = switch (selector) {
        .wrapper => |node| node,
        .live => |live| try savedWrapper(a, &document, &section, live),
    };
    var pair = try pair_target.resolve(a, &document, &section, wrapper);
    errdefer pair.deinit(a);
    if (selector == .live and (selector.live.declared_external or selector.live.section_ordinal != section_index or
        !std.mem.eql(u8, pair.chart_path, selector.live.chart_path) or !std.mem.eql(u8, pair.ole_path, selector.live.ole_path)))
        return error.SourceBindingMismatch;
    const owners = try pair_target.objects(&section, wrapper);
    const chart = try itemForProfile(&document, pair.chart_path, "application/xml", profile);
    const ole = try itemFor(&document, pair.ole_path, "application/ole");
    if (pair.declared_external or !try matches(a, &section, owners.ole, "objectType", "EMBEDDED"))
        return error.UnsupportedChartSeriesOwner;
    try verifyUniqueOwner(a, &document, pair.chart_path, ole.id, max_output_bytes);
    const chart_index = chart.entry_index.?;
    const ole_index = ole.entry_index.?;
    const xml = try document.archive.decode(document.archive.entries[chart_index], xml_limit);
    errdefer a.free(xml);
    const fallback = try document.archive.decode(document.archive.entries[ole_index], ole_limit);
    errdefer a.free(fallback);
    try verifyOle(a, fallback, xml);
    return .{ .document = document, .pair = pair, .chart_index = chart_index, .ole_index = ole_index, .xml = xml, .fallback = fallback, .content_protected = try pair_target.contentProtected(a, &section, owners) };
}

pub fn prepare(a: std.mem.Allocator, input: []const u8, target: Target, current: @import("chart_create_data.zig").Data, request: structure.Request, max_output_bytes: usize) !Result {
    var hash: [32]u8 = undefined;
    Sha256.hash(input, &hash, .{});
    if (!std.mem.eql(u8, &hash, &target.expected_package_sha256)) return error.SourceBindingMismatch;
    var source = try load(a, input, target.section, .{ .wrapper = target.wrapper }, max_output_bytes);
    defer source.deinit(a);
    return build(a, input, &source, current, request, max_output_bytes);
}

pub fn build(a: std.mem.Allocator, input: []const u8, source: *const Source, current: @import("chart_create_data.zig").Data, request: structure.Request, max_output_bytes: usize) !Result {
    const edited = try structure.write(a, source.xml, current, request);
    defer a.free(edited.xml);
    return buildEdited(a, input, source, edited, max_output_bytes);
}

pub fn buildCombo(a: std.mem.Allocator, input: []const u8, source: *const Source, selection: structure.PlotSelection, change: structure.Change, max_output_bytes: usize) !Result {
    const edited = try structure.writeCombo(a, source.xml, selection, change);
    defer a.free(edited.xml);
    return buildEdited(a, input, source, edited, max_output_bytes);
}

fn buildEdited(a: std.mem.Allocator, input: []const u8, source: *const Source, edited: structure.Result, max_output_bytes: usize) !Result {
    return .{
        .bytes = try replaceBoundXml(a, input, source, edited.xml, max_output_bytes, .created),
        .identity = edited.identity,
    };
}

pub fn replaceBoundXml(a: std.mem.Allocator, input: []const u8, source: *const Source, xml: []const u8, max_output_bytes: usize, profile: ChartProfile) ![]u8 {
    if (source.content_protected) return error.ProtectedChartContentOwner;
    const updated_ole = try @import("chart_ole_candidate.zig").prepare(a, source.fallback, source.xml, xml, .{ .max_output_bytes = ole_limit });
    defer a.free(updated_ole.bytes);
    try verifyOle(a, updated_ole.bytes, xml);
    const output = try @import("../zip/replace_writer.zig").write(a, input, &.{
        .{ .entry_index = source.chart_index, .bytes = xml },
        .{ .entry_index = source.ole_index, .bytes = updated_ole.bytes },
    }, .{ .max_output_bytes = max_output_bytes });
    errdefer a.free(output);
    var reopened = try package.inspectDocument(a, output, .{});
    defer reopened.deinit(a);
    const saved_chart_index = (try itemForProfile(&reopened, source.pair.chart_path, "application/xml", profile)).entry_index.?;
    const saved_ole_index = (try itemFor(&reopened, source.pair.ole_path, "application/ole")).entry_index.?;
    const saved_xml = try reopened.archive.decode(reopened.archive.entries[saved_chart_index], xml_limit);
    defer a.free(saved_xml);
    const saved_ole = try reopened.archive.decode(reopened.archive.entries[saved_ole_index], ole_limit);
    defer a.free(saved_ole);
    if (!std.mem.eql(u8, saved_xml, xml)) return error.ChartRepresentationMismatch;
    try verifyOle(a, saved_ole, saved_xml);
    return output;
}
