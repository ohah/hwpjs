//! Shared immutable source splice for newly authored inline objects.
//! No ZIP/OPF/model/history ownership. Fragment authors must validate their payload.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const names = @import("document_xml.zig");
const scanner = @import("section_text.zig");
const writer = @import("xml_source_writer.zig");
const picture = @import("../image/image_insertion.zig");

pub const Target = struct {
    section: usize,
    paragraph: usize = 0,
    owner: ?@import("inline_object_placement.zig").Owner = null,
    affinity: enum { forward, backward } = .forward,
    /// Internal saved-tree binding. Public wire schemas reject this property.
    physical_paragraph: ?usize = null,
    /// Opt-in internal path after current Native owner proof, never public wire.
    anchor_insertion: bool = false,
    unit: u32,
    expected_text: []const u8,
};

pub fn verifySource(input: []const u8, expected: [32]u8) !void {
    var actual: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(input, &actual, .{});
    if (!std.mem.eql(u8, &actual, &expected)) return error.SourceHashMismatch;
}

/// The scanner prefix is captured by the package traversal, never inferred
/// from a section-local paragraph number or a caller's display owner label.
pub const Binding = struct { element: usize, paragraph_base: usize };

pub fn locate(a: std.mem.Allocator, tree: *const Tree, target: Target, counters: *scanner.Report) !?usize {
    return if (try bind(a, tree, target, counters)) |binding| binding.element else null;
}

pub fn bind(a: std.mem.Allocator, tree: *const Tree, target: Target, counters: *scanner.Report) !?Binding {
    const paragraph_base = counters.paragraphs;
    const Context = struct {
        tree: *const Tree,
        target: Target,
        found: ?usize = null,
        fn event(raw: *anyopaque, value: scanner.Event) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            if (value != .paragraph_start) return;
            const boundary = value.paragraph_start;
            if (boundary.location.section_ordinal != self.target.section) return;
            if (self.target.physical_paragraph) |node| {
                if (node >= self.tree.elements.len) return error.SourceBindingMismatch;
                const candidate = try self.tree.startTagIndex(boundary.tag.raw);
                if (candidate != node) return;
            } else if (boundary.location.paragraph_ordinal != self.target.paragraph) return;
            if (self.found != null) return error.SourceBindingMismatch;
            self.found = try self.tree.startTagIndex(boundary.tag.raw);
        }
    };
    var context: Context = .{ .tree = tree, .target = target };
    try scanner.scanSource(a, tree.source, tree.section_ordinal orelse return error.InvalidSectionIndex, tree.item_index, .{}, counters, .{ .context = &context, .on_event = Context.event });
    return if (context.found) |element| .{ .element = element, .paragraph_base = paragraph_base } else null;
}

/// Conservative namespace: every unprefixed id and instid in supplied trees.
/// Callers supply header AND all sections, including inactive/nested objects.
pub fn nextIds(a: std.mem.Allocator, trees: []const Tree, count: usize) ![]u32 {
    if (count > 1024) return error.LimitExceeded;
    var used: std.AutoHashMapUnmanaged(u32, void) = .empty;
    defer used.deinit(a);
    for (trees) |*tree| for (tree.elements, 0..) |_, index| {
        for ([_][]const u8{ "id", "instid" }) |field| {
            const raw = (try tree.attributeValue(a, index, "", field)) orelse continue;
            const value = try raw.toUtf8(a, 4096);
            defer a.free(value);
            // Non-numeric resource IDs are a distinct vocabulary. A wide decimal
            // integer cannot collide with any u32 returned by this function.
            const id = @import("xml_values.zig").unsigned32(value) catch continue;
            try used.put(a, id, {});
        }
    };
    return allocateIds(a, &used, count);
}

/// Physical XML inventory includes orphan sections, master pages, inactive
/// branches and header/settings IDs. No manifest-selected-only blind spot.
pub fn nextPackageIds(a: std.mem.Allocator, doc: *const @import("package.zig").Document, count: usize, xml_limit: usize, total_limit: usize) ![]u32 {
    if (count > 1024) return error.LimitExceeded;
    const Context = struct {
        a: std.mem.Allocator,
        used: std.AutoHashMapUnmanaged(u32, void) = .empty,
        fn tag(raw: *anyopaque, value: @import("../xml/root.zig").tags.Tag, scope: *const @import("../xml/root.zig").namespaces.State, _: usize) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            if (value.kind == .end) return;
            const name = try scope.expandElement(value.name);
            if (std.mem.eql(u8, name.uri, "http://www.w3.org/2000/09/xmldsig#")) return error.SignedDocument;
            for ([_][]const u8{ "id", "instid" }) |field| {
                const text = (try @import("xml_attributes.zig").attribute(self.a, value, scope, field, 4096)) orelse continue;
                defer self.a.free(text);
                const id = @import("xml_values.zig").unsigned32(text) catch continue;
                try self.used.put(self.a, id, {});
            }
        }
    };
    var context: Context = .{ .a = a };
    defer context.used.deinit(a);
    var total: usize = 0;
    for (doc.archive.entries) |entry| {
        const ext = std.fs.path.extension(entry.name);
        if (!std.ascii.eqlIgnoreCase(ext, ".xml") and !std.ascii.eqlIgnoreCase(ext, ".hpf")) continue;
        const bytes = try doc.archive.decode(entry, @min(xml_limit, total_limit -| total));
        defer a.free(bytes);
        if (bytes.len > total_limit -| total) return error.LimitExceeded;
        total += bytes.len;
        _ = try names.visitBytes(a, bytes, xml_limit, .{}, .{ .context = &context, .on_tag = Context.tag });
    }
    return allocateIds(a, &context.used, count);
}

fn allocateIds(a: std.mem.Allocator, used: *const std.AutoHashMapUnmanaged(u32, void), count: usize) ![]u32 {
    const result = try a.alloc(u32, count);
    errdefer a.free(result);
    var candidate: u32 = 1;
    for (result, 0..) |*id, i| {
        while (used.contains(candidate)) candidate = std.math.add(u32, candidate, 1) catch return error.LimitExceeded;
        id.* = candidate;
        if (i + 1 < count) candidate = std.math.add(u32, candidate, 1) catch return error.LimitExceeded;
    }
    return result;
}

/// Plain paragraph in a verified body or table cell. No display-owner inference.
/// Reuses the established typed t-split serializer, including XML escaping,
/// UTF-16 scalar boundaries and paragraph-local line cache invalidation.
pub fn write(a: std.mem.Allocator, tree: *const Tree, paragraph: usize, target: Target, fragment: []const u8, limit: usize) ![]u8 {
    return writeBound(a, tree, .{ .element = paragraph, .paragraph_base = 0 }, target, fragment, limit);
}

/// Plain host profile shared by equation/chart. Preserve a leading section definition and column
/// declaration, but never accept other controls: those paragraphs take the anchored writer.
/// Returns the line cache of the paragraph.
pub fn plainHost(tree: *const Tree, paragraph: usize) !?usize {
    var lines: ?usize = null;
    var leading = true;
    var run = tree.elements[paragraph].first_child;
    while (run) |r| : (run = tree.elements[r].next_sibling) {
        const element = tree.elements[r];
        if (element.is(names.paragraph_uri, "linesegarray")) {
            if (lines != null) return error.UnsupportedInlineObjectOwner;
            lines = r;
            continue;
        }
        if (!element.is(names.paragraph_uri, "run")) return error.UnsupportedInlineObjectOwner;
        var child = element.first_child;
        while (child) |c| : (child = tree.elements[c].next_sibling) {
            const node = tree.elements[c];
            if (node.is(names.paragraph_uri, "t") and node.first_child == null) {
                leading = false;
                continue;
            }
            if (leading and node.is(names.paragraph_uri, "secPr")) continue;
            if (leading and node.is(names.paragraph_uri, "ctrl")) {
                const col = node.first_child orelse return error.UnsupportedInlineObjectOwner;
                if (tree.elements[col].is(names.paragraph_uri, "colPr") and tree.elements[col].next_sibling == null) continue;
            }
            return error.UnsupportedInlineObjectOwner;
        }
    }
    return lines;
}

pub fn writeBound(a: std.mem.Allocator, tree: *const Tree, binding: Binding, target: Target, fragment: []const u8, limit: usize) ![]u8 {
    const paragraph = binding.element;
    if (tree.part_kind != .section or tree.section_ordinal != target.section) return error.InvalidSectionIndex;
    if (tree.elements.len == 0 or tree.elements[0].name.local.encoding != .utf8) return error.UnsupportedEditEncoding;
    if (paragraph >= tree.elements.len or !tree.elements[paragraph].is(names.paragraph_uri, "p")) return error.InvalidParagraphIndex;
    try @import("inline_object_owner.zig").validateText(a, tree, paragraph);
    // Validate only the target's physical cache before choosing its deletion
    // span. The shared whole-section cache writer is deliberately not used.
    try @import("source_grid_line_cache.zig").validateText(a, tree, paragraph);
    if (target.expected_text.len > picture.max_text_bytes or fragment.len > limit) return error.LimitExceeded;
    _ = try picture.byteOffset(target.expected_text, target.unit);
    // The locator and caller-provided source node must agree.
    var counters: scanner.Report = .{ .paragraphs = binding.paragraph_base };
    const resolved = (try locate(a, tree, target, &counters)) orelse return error.InvalidParagraphIndex;
    if (resolved != paragraph) return error.SourceBindingMismatch;
    if (target.anchor_insertion) return @import("inline_object_anchor_insert.zig").write(a, tree, paragraph, target.unit, target.expected_text, fragment, limit);

    const lines = try plainHost(tree, paragraph);

    var sites = try @import("text_sites.zig").collect(a, tree, .{ .max_text_bytes = picture.max_text_bytes });
    defer sites.deinit(a);
    var actual: std.ArrayList(u8) = .empty;
    defer actual.deinit(a);
    var chosen: ?usize = null;
    var local_at: usize = 0;
    var previous: ?usize = null;
    const byte_at = try picture.byteOffset(target.expected_text, target.unit);
    for (sites.items, 0..) |site, index| {
        const r = tree.elements[site.element_index].parent orelse continue;
        if (tree.elements[r].parent != paragraph) continue;
        if (!tree.elements[site.element_index].is(names.paragraph_uri, "t") or site.missing_text) return error.UnsupportedInlineObjectOwner;
        // Separate CDATA/comment text events must never be silently dropped.
        if (previous == site.element_index) return error.UnsupportedInlineObjectTextSegments;
        previous = site.element_index;
        if (site.text.len > picture.max_text_bytes -| actual.items.len) return error.LimitExceeded;
        if (chosen == null and byte_at >= actual.items.len and byte_at - actual.items.len <= site.text.len) {
            chosen = index;
            local_at = byte_at - actual.items.len;
        }
        try actual.appendSlice(a, site.text);
    }
    if (!std.mem.eql(u8, actual.items, target.expected_text)) return error.InlineObjectTextMismatch;
    const site = sites.items[chosen orelse return error.UnsupportedInlineObjectOwner];
    const element = tree.elements[site.element_index];
    // The paragraph itself has no markers here, yet a field may pass through it.
    var spans = try @import("field_spans.zig").collect(a, tree, limit);
    defer spans.deinit(a);
    try spans.insertion(element.start_tag.start, element.end);
    const original_text = tree.sourceOf(site.element_index);
    if (std.mem.indexOf(u8, original_text, "<!--") != null or std.mem.indexOf(u8, original_text, "<?") != null)
        return error.UnsupportedInlineObjectTextSegments;
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, site.element_index);
    defer tag.deinit(a);
    for (tag.attributes) |attribute| {
        if (try @import("../xml/namespaces.zig").isDeclaration(attribute.name)) continue;
        if (!std.mem.eql(u8, attribute.name.raw, "xml:space")) return error.UnsupportedInlineObjectTextAttributes;
    }
    const raw_open = tree.source[element.start_tag.start..element.start_tag.end];
    const opening = if (element.end_tag == null) try std.fmt.allocPrint(a, "{s}>", .{raw_open[0 .. raw_open.len - 2]}) else try a.dupe(u8, raw_open);
    defer a.free(opening);
    const closing = try std.fmt.allocPrint(a, "</{s}>", .{tag.name.raw});
    defer a.free(closing);
    const prefix = @import("text_content_xml.zig").prefix(raw_open, 0);
    const left = try @import("text_content_xml.zig").encode(a, prefix, site.text[0..local_at], limit);
    defer a.free(left);
    const right = try @import("text_content_xml.zig").encode(a, prefix, site.text[local_at..], limit);
    defer a.free(right);
    const replacement = try std.fmt.allocPrint(a, "{s}{s}{s}{s}{s}{s}{s}", .{ opening, left, closing, fragment, opening, right, closing });
    defer a.free(replacement);
    var changes: [2]writer.Change = undefined;
    changes[0] = .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = replacement };
    var count: usize = 1;
    if (lines) |node| {
        changes[1] = .{ .start = tree.elements[node].start_tag.start, .end = tree.elements[node].end, .text = "", .serialized_xml = "" };
        count += 1;
        if (changes[1].start < changes[0].start) std.mem.swap(writer.Change, &changes[0], &changes[1]);
    }
    return writer.write(a, tree.source, changes[0..count], limit);
}
