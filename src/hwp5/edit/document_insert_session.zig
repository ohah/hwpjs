//! The text of another HWP5 document in the body of this one. Its resources, tables and pictures
//! come along, and the page stays that of this document.
const std = @import("std");
const model = @import("../../model/document.zig");
const anchor = @import("created_table_anchor.zig");
const mapping = @import("equation_create_map.zig");
const records = @import("created_table_records.zig");
const store = @import("../chart/created_resources.zig");
const Version = @import("../version.zig").Version;
const Tables = @import("created_table_values.zig").Values;
const Backgrounds = @import("cell_background_values.zig").Values;
const Source = @import("../text_source.zig").Source;

pub const max_source_bytes: usize = 8 * 1024 * 1024;
/// A document that only gives an object is the one it was copied in, with all its pictures.
pub const max_object_source_bytes: usize = 64 * 1024 * 1024;
/// Later versions only add fields at the ends of the records, and readers go by the length.
const first_version: u32 = 0x05000100;

pub const Request = struct {
    section: usize,
    /// A caret in a paragraph of the body.
    paragraph: usize,
    unit: u32,
    bytes: []const u8,
    /// Only this object of the document comes in, into the paragraph of the caret.
    object: ?@import("document_insert_source.zig").Selector = null,
    /// The place behind the inserted text, written after publication.
    placed: ?*?usize = null,
};

/// The how-manieth paragraph of the body this one is, tables and boxes left out.
pub fn bodyOrdinal(section: model.Section, paragraph: usize) usize {
    var count: usize = 0;
    for (section.paragraphs[0..paragraph]) |p| count += @intFromBool(p.parent_node == null);
    return count;
}
pub fn bodyParagraph(section: model.Section, ordinal: usize) ?usize {
    var count: usize = 0;
    for (section.paragraphs, 0..) |p, index| if (p.parent_node == null) {
        if (count == ordinal) return index;
        count += 1;
    };
    return null;
}

pub const Place = struct {
    at_end: bool,
    /// Nothing but the page and column settings stands before the caret.
    only_settings: bool,
};
pub fn placeOf(text: []const u8, unit: u32) !Place {
    try @import("control_boundaries.zig").validate(text, unit, unit);
    var at: usize = 0;
    var settings = unit != 0;
    while (at < unit) : (at += 8) {
        if (std.mem.readInt(u16, text[at * 2 ..][0..2], .little) != 2) {
            settings = false;
            break;
        }
    }
    return .{ .at_end = @as(usize, unit) * 2 == text.len, .only_settings = settings };
}

/// Everything of the donor, ready for this document.
pub const Donor = struct {
    raw: []u8,
    top_level: usize,
    resources: store.Values,
    object: ?struct { marker: [16]u8, count: u32 } = null,

    pub fn deinit(self: *Donor, a: std.mem.Allocator) void {
        a.free(self.raw);
        self.resources.deinit(a);
    }
};

pub const Selected = struct { object: @import("document_insert_source.zig").Selector, level: u10, z_order: i32 };
pub fn read(a: std.mem.Allocator, file: *const @import("../../cfb/reader.zig").File, decoded: []const []u8, previous: store.Values, docinfo: []const u8, version: Version, bytes: []const u8, host: @import("document_insert_source.zig").Host, selected: ?Selected, limit: usize) !Donor {
    if (bytes.len == 0 or bytes.len > @as(usize, if (selected == null) max_source_bytes else max_object_source_bytes)) return error.LimitExceeded;
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var source = try Source.open(scratch, bytes);
    const theirs = source.header.version().raw;
    if (theirs != version.raw and (theirs < first_version or version.raw < first_version)) return error.UnsupportedInsertVersion;
    var names: std.ArrayList([]const u8) = .empty;
    if (try file.findExact("/BinData")) |parent| for (file.entries) |entry| {
        if (entry.kind != 0 and entry.parent == parent) try names.append(scratch, entry.name);
    };
    for (previous.entries) |entry| try names.append(scratch, entry.path["/BinData/".len..]);
    var merge = try @import("document_insert_docinfo.zig").Merge.init(scratch, docinfo, version, &source, names.items);
    const content = @import("document_insert_source.zig");
    var instance = try content.nextInstance(decoded);
    const single = if (selected) |value| try content.object(&merge, &instance, host, value.object, value.level, value.z_order, limit) else null;
    const written: content.Written = if (single) |value| .{ .raw = value.raw, .top_level = 0 } else try content.write(&merge, &instance, host, limit);
    const info = try merge.write(docinfo, limit);
    const report = try @import("../docinfo/resources.zig").inspect(info, version, .{});
    try report.validateKnownCounts();
    var entries: std.ArrayList(store.Entry) = .empty;
    try entries.appendSlice(scratch, previous.entries);
    try entries.appendSlice(scratch, merge.entries.items);
    const view: store.Values = .{ .docinfo = info, .entries = entries.items, .summary = previous.summary };
    var resources = try view.clone(a, limit);
    errdefer resources.deinit(a);
    return .{ .raw = try a.dupe(u8, written.raw), .top_level = written.top_level, .resources = resources, .object = if (single) |value| .{ .marker = value.marker, .count = value.count } else null };
}

pub const Prepared = struct {
    target: @import("equation_create_session.zig").Prepared,
    /// The first paragraph of the donor, and the one behind the last.
    first: usize,
    end: usize,
};

pub fn levelOf(a: std.mem.Allocator, raw: []const u8, version: Version, node: usize) !u10 {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (node >= tree.nodes.len) return error.SourceBindingMismatch;
    return tree.nodes[node].record.framing.level;
}

/// How the text around a paragraph takes that of another document.
pub fn hostOf(a: std.mem.Allocator, raw: []const u8, version: Version, node: usize) !@import("document_insert_source.zig").Host {
    const lists = @import("text_list_owner.zig");
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (try lists.inProtectedCell(tree, node)) return error.ProtectedInlineObjectOwner;
    var result: @import("document_insert_source.zig").Host = .{};
    var at = node;
    while (tree.nodes[at].parent != null) {
        const owner = lists.find(tree, at) orelse return error.UnsupportedInsertCaretOwner;
        result = .{ .nested = true, .notes = result.notes and owner.kind == .table };
        at = owner.host;
    }
    return result;
}

/// The list that a paragraph belongs to stands in front of its first one.
fn listOf(tree: @import("../body/tree.zig").Tree, paragraph: usize) !usize {
    var list: ?usize = null;
    var child = (tree.nodes[paragraph].parent orelse return error.SourceBindingMismatch) + 1;
    while (child < paragraph) : (child = tree.nodes[child].subtree_end) if (tree.nodes[child].record.value == .list_header) {
        list = child;
    };
    return list orelse error.SourceBindingMismatch;
}

/// The records of the donor as deep as the paragraphs of the list.
fn deepen(a: std.mem.Allocator, raw: []const u8, by: u10) ![]u8 {
    const result = try a.dupe(u8, raw);
    var items = @import("../record.zig").Iterator.init(raw, .{});
    while (try items.next()) |item| {
        const at = item.offset;
        const head = std.mem.readInt(u32, result[at..][0..4], .little);
        const level = std.math.add(u10, item.level, by) catch return error.LimitExceeded;
        std.mem.writeInt(u32, result[at..][0..4], (head & ~(@as(u32, 0x3ff) << 10)) | (@as(u32, level) << 10), .little);
    }
    return result;
}

/// Put the records before a paragraph of the body, a cell, a box, a header or a footer.
pub fn prepare(a: std.mem.Allocator, raw: []const u8, current: model.Section, pending: Tables, backgrounds: Backgrounds, version: Version, section: usize, paragraph: usize, donor: []const u8, top_level: usize, resources: records.Resources, limits: records.Limits) !Prepared {
    if (paragraph >= current.paragraphs.len) return error.UnsupportedInsertCaretOwner;
    const emitted = try @import("structure_section_writer.zig").writeWithDeletions(a, raw, current, version, resources.paragraphs.char_shapes, limits.max_bytes, true);
    defer a.free(emitted);
    var old_tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer old_tree.deinit(a);
    var tree = try @import("source_tree.zig").parse(a, emitted, version, .{});
    defer tree.deinit(a);
    const projector = @import("../model_projection.zig");
    var projection = try projector.fromDecodedSections(a, version, &.{emitted});
    defer projection.deinit(a);
    var first = try mapping.fromNativeWriter(a, old_tree, tree, current, projection.sections[0]);
    defer first.deinit(a);
    var normalized = try mapping.section(a, current, projection.sections[0], first);
    defer normalized.deinit(a);

    const node = try normalized.paragraphs[paragraph].originalNode();
    const at = tree.nodes[node].record.framing.offset;
    if (donor.len > limits.max_bytes -| emitted.len) return error.LimitExceeded;
    const level = tree.nodes[node].record.framing.level;
    const deep = if (level == 0) null else try deepen(a, donor, level);
    defer if (deep) |bytes| a.free(bytes);
    const written = try std.mem.concat(a, u8, &.{ emitted[0..at], deep orelse donor, emitted[at..] });
    defer a.free(written);
    if (level != 0) {
        const list = try listOf(tree, node);
        var bytes: [4]u8 = undefined;
        const total = try (try @import("paragraph_list_count.zig").read(tree, list)).encode(&bytes, std.math.cast(u32, top_level) orelse return error.LimitExceeded, 0);
        const head = tree.nodes[list].record.framing;
        @memcpy(written[head.offset + head.raw.len - head.payload.len ..][0..total.len], total);
    }
    try @import("document_insert_notes.zig").renumber(a, written, version, at, at + donor.len);
    var changed = try @import("source_tree.zig").parse(a, written, version, .{});
    defer changed.deinit(a);
    const added = changed.nodes.len - tree.nodes.len;
    const nodes = try a.alloc(?u32, tree.nodes.len);
    defer a.free(nodes);
    for (nodes, 0..) |*mapped, index| mapped.* = @intCast(if (index < node) index else index + added);
    var result = try projector.fromDecodedSections(a, version, &.{written});
    defer result.deinit(a);
    const count = result.sections[0].paragraphs.len - normalized.paragraphs.len;
    const range: mapping.ParagraphRange = .{ .first = paragraph, .end = paragraph + count };
    const map: mapping.Map = .{ .nodes = nodes };
    var candidate = try mapping.sectionWithInsertion(a, normalized, result.sections[0], map, range);
    errdefer candidate.deinit(a);

    var tables = try pending.clone(a, limits.max_bytes);
    errdefer tables.deinit(a);
    for (tables.entries) |*entry| {
        const host = try anchor.resolve(a, &current, entry.anchor);
        entry.anchor.host = .{ .original_node = try candidate.paragraphs[if (host < paragraph) host else host + count].originalNode() };
    }
    var cells = try backgrounds.clone(a);
    errdefer cells.deinit(a);
    for (cells.entries) |*entry| if (entry.edit.section == section) {
        entry.edit.table_node = try map.get(try first.get(entry.edit.table_node));
        entry.edit.list_node = try map.get(try first.get(entry.edit.list_node));
    };
    const offsets = try @import("equation_create_session.zig").styleOffsets(a, written, version, candidate, resources.paragraphs.styles);
    const owned = a.dupe(u8, written) catch |err| {
        a.free(offsets);
        return err;
    };
    if (candidate.rebased_source) |*old| old.deinit(a);
    candidate.rebased_source = .{
        .bytes = owned,
        .style_offsets = offsets,
        .original_record_count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count,
    };
    const verified = try @import("created_table_section.zig").write(a, owned, candidate, &tables, version, resources, limits);
    defer a.free(verified);
    return .{ .target = .{ .section = candidate, .tables = tables, .backgrounds = cells }, .first = range.first, .end = range.end };
}
