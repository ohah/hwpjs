//! Creation fragment placement on the existing anchored text position SSOT.
//! The common writer owns source digest, physical owner, fields and cache checks.
//! Only a text event or an explicit zero-width insertion boundary is changed;
//! existing controls/anchors and their payloads are never rewritten or removed.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const sites_mod = @import("text_sites.zig");
const positions = @import("paragraph_text_positions.zig");
const writer = @import("xml_source_writer.zig");
const uri = @import("document_xml.zig").paragraph_uri;

fn textTag(a: std.mem.Allocator, tree: *const Tree, node: usize) !struct { opening: []u8, closing: []u8 } {
    if (!tree.elements[node].is(uri, "t")) return error.UnsupportedInlineObjectOwner;
    // Preserve the existing conservative attribute/comment boundary. XML CDATA
    // is a typed text event whose complete raw span is owned by text_sites.
    const raw_text = tree.sourceOf(node);
    if (std.mem.indexOf(u8, raw_text, "<!--") != null or std.mem.indexOf(u8, raw_text, "<?") != null) return error.UnsupportedInlineObjectTextSegments;
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, node);
    defer tag.deinit(a);
    for (tag.attributes) |attribute| {
        if (try @import("../xml/namespaces.zig").isDeclaration(attribute.name)) continue;
        if (!std.mem.eql(u8, attribute.name.raw, "xml:space")) return error.UnsupportedInlineObjectTextAttributes;
    }
    const element = tree.elements[node];
    const raw = tree.source[element.start_tag.start..element.start_tag.end];
    const opening = if (element.end_tag == null) try std.fmt.allocPrint(a, "{s}>", .{raw[0 .. raw.len - 2]}) else try a.dupe(u8, raw);
    errdefer a.free(opening);
    return .{ .opening = opening, .closing = try std.fmt.allocPrint(a, "</{s}>", .{tag.name.raw}) };
}

fn segmentStart(sites: *const sites_mod.Sites, tree: *const Tree, segment: positions.Segment) usize {
    return if (segment.kind == .text) sites.items[segment.index].start else tree.elements[segment.index].start_tag.start;
}

const Edge = struct { node: usize, at: usize };
/// No text stands beside the field at this position. The object then goes into
/// the run right before the begin marker or right after the end marker.
fn fieldEdge(tree: *const Tree, paragraph: usize, fields: @import("field_spans.zig").Spans, sites: *const sites_mod.Sites, segments: []const positions.Segment, inside: usize, unit: u32, within: ?usize) !Edge {
    var span = fields.innermost(inside, inside + 1) orelse return error.SourceBindingMismatch;
    // Every step leaves one field, so nested fields end the loop.
    for (fields.items) |_| {
        var first: usize = std.math.maxInt(usize);
        var last: usize = 0;
        for (segments) |segment| {
            const at = segmentStart(sites, tree, segment);
            if (at < span.start or at >= span.end) continue;
            first = @min(first, segment.start_unit);
            last = @max(last, segment.end_unit);
        }
        const trailing = unit == last;
        if (!trailing and unit != first) return error.ProtectedFieldRange;
        const marker = (if (trailing) span.finish else span.begin) orelse return error.ProtectedFieldRange;
        const node = try runChild(tree, paragraph, marker);
        const at = if (trailing) tree.elements[node].end else tree.elements[node].start_tag.start;
        if (fields.directly(at, at, within)) return .{ .node = node, .at = at };
        span = fields.innermost(at, at) orelse return error.ProtectedFieldRange;
    }
    return error.ProtectedFieldRange;
}

fn runChild(tree: *const Tree, paragraph: usize, marker: usize) !usize {
    var node = marker;
    while (tree.elements[node].parent) |parent| : (node = parent) {
        if (!tree.elements[parent].is(uri, "run")) continue;
        // The field continues from or into another paragraph.
        return if (tree.elements[parent].parent == paragraph) node else error.ProtectedFieldRange;
    }
    return error.ProtectedFieldRange;
}

pub const Guard = struct {
    context: *anyopaque,
    check: *const fn (*anyopaque, usize, usize, usize) anyerror!void,
};
pub fn write(a: std.mem.Allocator, tree: *const Tree, paragraph: usize, unit: u32, witness: []const u8, fragment: []const u8, limit: usize) ![]u8 {
    return writeChecked(a, tree, paragraph, unit, witness, fragment, limit, null, null);
}
/// `within` is the beginning mark of the field that takes the fragment. An object goes into none.
pub fn writeChecked(a: std.mem.Allocator, tree: *const Tree, paragraph: usize, unit: u32, witness: []const u8, fragment: []const u8, limit: usize, guard: ?Guard, within: ?usize) ![]u8 {
    const options: sites_mod.Options = .{ .materialize_tab_boundaries = true, .materialize_anchor_boundaries = true, .max_text_bytes = @import("../image/image_insertion.zig").max_text_bytes };
    var sites = try sites_mod.collect(a, tree, options);
    defer sites.deinit(a);
    const locations = try @import("text_site_locations.zig").build(a, tree, &sites, options);
    defer a.free(locations);
    const owners = try a.alloc(?usize, tree.elements.len);
    defer a.free(owners);
    for (tree.elements, 0..) |element, node| {
        if (element.parent) |parent| if (parent >= node) return error.SourceBindingMismatch;
        owners[node] = if (element.is(uri, "p")) node else if (element.parent) |parent| owners[parent] else null;
    }
    var ordinal: ?usize = null;
    for (sites.items, locations) |site, location| {
        if (site.element_index >= owners.len) return error.SourceBindingMismatch;
        if (owners[site.element_index] != paragraph) continue;
        if (ordinal != null and ordinal.? != location.paragraph_ordinal) return error.SourceBindingMismatch;
        ordinal = location.paragraph_ordinal;
    }
    // Field markers keep their place and take no text unit.
    const number = ordinal orelse return error.MissingTextSite;
    try @import("plain_paragraph_policy.zig").validateForFieldText(tree, &sites, locations, number);
    const segments = try @import("anchor_text_positions.zig").buildForFieldText(a, tree, &sites, locations, number);
    defer a.free(segments);
    try positions.validateBoundary(&sites, segments, unit);
    var actual: std.ArrayList(u8) = .empty;
    defer actual.deinit(a);
    var fields = try @import("field_spans.zig").collect(a, tree, limit);
    defer fields.deinit(a);
    var selected: ?positions.Segment = null;
    var boundary: ?positions.Segment = null;
    var enclosed: ?positions.Segment = null;
    for (segments) |segment| {
        if (segment.kind == .anchor and @import("run_anchor.zig").kind(tree, segment.index) == .unknown_object) return error.UnsupportedInlineObjectOwner;
        const text = positions.segmentText(&sites, segment);
        if (text.len > options.max_text_bytes -| actual.items.len) return error.LimitExceeded;
        try actual.appendSlice(a, text);
        if (segment.kind == .text) {
            if (unit < segment.start_unit or unit > segment.end_unit) continue;
            const site = sites.items[segment.index];
            // A field shares its edge with the text beside it. That text takes the object.
            if (!fields.directly(site.start, site.end, within)) {
                if (enclosed == null) enclosed = segment;
            } else if (selected == null) selected = segment;
        } else if (unit == segment.start_unit or unit == segment.end_unit) {
            const at = if (unit == segment.start_unit) tree.elements[segment.index].start_tag.start else tree.elements[segment.index].end;
            if (!fields.directly(at, at, within)) {
                if (enclosed == null) enclosed = segment;
            } else if (boundary == null) boundary = segment;
        }
    }
    if (!std.mem.eql(u8, actual.items, witness)) return error.InlineObjectTextMismatch;
    var start: usize = undefined;
    var end: usize = undefined;
    var replacement: []u8 = undefined;
    var actual_node: usize = undefined;
    if (selected) |segment| {
        const site = sites.items[segment.index];
        actual_node = site.element_index;
        start = site.start;
        end = site.end;
        if (site.missing_text) {
            const run = tree.elements[site.element_index];
            if (!run.is(uri, "run") or run.parent != paragraph) return error.SourceBindingMismatch;
            if (site.empty_element) {
                const raw = tree.source[run.start_tag.start..run.start_tag.end];
                var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, site.element_index);
                defer tag.deinit(a);
                replacement = try std.fmt.allocPrint(a, "{s}>{s}</{s}>", .{ raw[0 .. raw.len - 2], fragment, tag.name.raw });
            } else {
                // A metadata-only run has no text unit. Insert after retained
                // section metadata; anchor-boundary sites keep their exact side.
                if (!site.anchor_boundary) start = (run.end_tag orelse return error.SourceBindingMismatch).start;
                end = start;
                replacement = try a.dupe(u8, fragment);
            }
        } else {
            const tag = try textTag(a, tree, site.element_index);
            defer {
                a.free(tag.opening);
                a.free(tag.closing);
            }
            const local = std.math.cast(u32, unit - segment.start_unit) orelse return error.LimitExceeded;
            const byte = try @import("text_site_edit.zig").bytePosition(site.text, local);
            const prefix = @import("text_content_xml.zig").prefix(tag.opening, 0);
            const left = try @import("text_content_xml.zig").encode(a, prefix, site.text[0..byte], limit);
            defer a.free(left);
            const right = try @import("text_content_xml.zig").encode(a, prefix, site.text[byte..], limit);
            defer a.free(right);
            // A regular event span includes the entire CDATA wrapper when any;
            // it never includes adjacent inline units or another text event.
            replacement = if (site.empty_element)
                try std.fmt.allocPrint(a, "{s}{s}{s}{s}{s}{s}{s}", .{ tag.opening, left, tag.closing, fragment, tag.opening, right, tag.closing })
            else
                try std.fmt.allocPrint(a, "{s}{s}{s}{s}{s}", .{ left, tag.closing, fragment, tag.opening, right });
        }
    } else if (boundary) |segment| {
        actual_node = segment.index;
        const element = tree.elements[segment.index];
        start = if (unit == segment.start_unit) element.start_tag.start else element.end;
        end = start;
        if (segment.kind == .anchor) {
            replacement = try a.dupe(u8, fragment);
        } else {
            try positions.validateInlineUnit(tree, segment);
            const owner = element.parent orelse return error.SourceBindingMismatch;
            const tag = try textTag(a, tree, owner);
            defer {
                a.free(tag.opening);
                a.free(tag.closing);
            }
            replacement = try std.fmt.allocPrint(a, "{s}{s}{s}", .{ tag.closing, fragment, tag.opening });
        }
    } else if (enclosed) |segment| {
        const at = segmentStart(&sites, tree, segment);
        const edge = try fieldEdge(tree, paragraph, fields, &sites, segments, at, unit, within);
        actual_node = edge.node;
        start = edge.at;
        end = start;
        replacement = try a.dupe(u8, fragment);
    } else return error.UnsupportedInlineObjectOwner;
    defer a.free(replacement);
    if (guard) |g| try g.check(g.context, actual_node, start, end);
    var changes: [2]writer.Change = undefined;
    changes[0] = .{ .start = start, .end = end, .text = "", .serialized_xml = replacement };
    var count: usize = 1;
    var child = tree.elements[paragraph].first_child;
    while (child) |node| : (child = tree.elements[node].next_sibling) {
        if (!tree.elements[node].is(uri, "linesegarray")) continue;
        // The common physical cache validator has already rejected duplicates,
        // unknown attributes and unsafe arrays before this serializer is called.
        if (count != 1) return error.UnsupportedSourceLineCache;
        changes[1] = .{ .start = tree.elements[node].start_tag.start, .end = tree.elements[node].end, .text = "", .serialized_xml = "" };
        count = 2;
    }
    if (count == 2 and changes[1].start < changes[0].start) std.mem.swap(writer.Change, &changes[0], &changes[1]);
    return writer.write(a, tree.source, changes[0..count], limit);
}
