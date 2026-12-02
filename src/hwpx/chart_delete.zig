//! Remove one physical chart/OLE switch. The OPF and all payloads stay intact.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const pair = @import("chart_pair_target.zig");
const security = @import("file_transform_security.zig");
const publication = @import("original_object_delete_package.zig");
const uri = @import("document_xml.zig").paragraph_uri;

pub const Binding = struct {
    section: usize,
    wrapper: usize,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    package_sha256: [32]u8,
};

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn owner(a: std.mem.Allocator, document: *const package.Document, tree: *const Tree, wrapper: usize) !void {
    _ = try publication.sectionEntry(document, tree, error.AmbiguousChartDeleteOwner);
    const objects = try pair.objects(tree, wrapper);
    const selected = (try @import("run_switch_anchor.zig").resolve(a, tree, wrapper, .{
        .mode = .selected,
        .supported_namespaces = &.{"http://www.hancom.co.kr/hwpml/2016/ooxmlchart"},
    })) orelse return error.UnsupportedChartDeleteOwner;
    if (selected.object != objects.chart) return error.UnsupportedChartDeleteOwner;
    var resolved = try pair.resolve(a, document, tree, wrapper);
    defer resolved.deinit(a);
    if (resolved.declared_external) return error.UnsupportedChartDeleteOwner;
    const object_type = try tree.attributeValue(a, objects.ole, "", "objectType") orelse return error.UnsupportedChartDeleteOwner;
    const text = try object_type.toUtf8(a, 4096);
    defer a.free(text);
    if (!std.mem.eql(u8, text, "EMBEDDED")) return error.UnsupportedChartDeleteOwner;
    for ([_]usize{ objects.chart, objects.ole }) |node| {
        const flags = try @import("object_geometry_owner.zig").protection(a, tree, node);
        if (flags.locked or flags.size) return error.ProtectedChartDeleteOwner;
    }
}

fn validateLive(a: std.mem.Allocator, session: *const editor.Session, section: usize, wrapper: usize) !void {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    var document = try package.inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    if (session.original_header) |*header| try security.validateTree(header);
    for (session.sections) |part| try security.validateTree(&part.tree);
    const tree = &session.sections[section].tree;
    try owner(a, &document, tree, wrapper);
    const rows = try @import("chart_display_sites.zig").read(a, session, section);
    defer a.free(rows);
    var found = false;
    for (rows) |row| {
        if (row.wrapper != wrapper) continue;
        if (found or row.error_name != null) return error.AmbiguousChartDeleteOwner;
        const paragraph = row.paragraph orelse return error.UnsupportedChartDeleteOwner;
        const unit = std.math.cast(u32, row.anchorUnit orelse return error.UnsupportedChartDeleteOwner) orelse return error.LimitExceeded;
        const end = std.math.add(u32, unit, 1) catch return error.LimitExceeded;
        const positions = try @import("field_source_outside_positions.zig").prepare(session, section, paragraph, unit, end);
        if (positions) |segments| session.allocator.free(segments);
        found = true;
    }
    if (!found) return error.UnsupportedChartDeleteOwner;
    const run = tree.elements[wrapper].parent.?;
    try @import("source_grid_line_cache.zig").validate(a, tree, tree.elements[run].parent.?);
}

fn mappedWrapper(source: *const Tree, wrapper: usize, saved: *const Tree) !usize {
    if (std.mem.eql(u8, source.source, saved.source)) return wrapper;
    const raw = source.sourceOf(wrapper);
    var found: ?usize = null;
    for (saved.elements, 0..) |element, node| {
        if (!element.is(uri, "switch") or !std.mem.eql(u8, saved.sourceOf(node), raw)) continue;
        if (found != null) return error.AmbiguousChartDeleteOwner;
        found = node;
    }
    return found orelse error.SourceBindingMismatch;
}

fn savedOwner(a: std.mem.Allocator, source: *const Tree, wrapper: usize, document: *const package.Document, saved: *const Tree) !usize {
    const node = try mappedWrapper(source, wrapper, saved);
    try owner(a, document, saved, node);
    const run = saved.elements[node].parent.?;
    try @import("source_grid_line_cache.zig").validate(a, saved, saved.elements[run].parent.?);
    return node;
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, revision: u32, section: usize, wrapper: usize) !Binding {
    try validateLive(a, session, section, wrapper);
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    const before = try session.save();
    defer session.allocator.free(before);
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, section, .{});
    defer saved.deinit(a);
    const tree = &session.sections[section].tree;
    _ = try savedOwner(a, tree, wrapper, &document, &saved);
    return .{
        .section = section,
        .wrapper = wrapper,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = digest(tree.source),
        .package_sha256 = digest(before),
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding) !editor.Session {
    if (!std.mem.eql(u8, &digest(before), &binding.package_sha256)) return error.StaleChartDeleteCapture;
    try validateLive(a, session, binding.section, binding.wrapper);
    const source = &session.sections[binding.section].tree;
    if (!std.mem.eql(u8, &digest(source.source), &binding.source_sha256)) return error.StaleChartDeleteCapture;
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, binding.section, .{});
    defer saved.deinit(a);
    const node = try savedOwner(a, source, binding.wrapper, &document, &saved);
    const run = saved.elements[node].parent.?;
    const paragraph = saved.elements[run].parent.?;
    const entry = try publication.sectionEntry(&document, &saved, error.AmbiguousChartDeleteOwner);
    return publication.remove(a, session, before, binding.section, entry, &saved, paragraph, node, error.InvalidChartDeleteResult);
}
