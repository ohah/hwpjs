//! Extra proof for a live picture in a resolved physical cell. Never inferred
//! from the paragraph ordinal of a body or independent file transformation.
const std = @import("std");
const editor = @import("editor_session.zig");
const part = @import("xml_part_tree.zig");
const insertion = @import("inline_object_insert.zig");
const fields = @import("table_xml_fields.zig");
const owners = @import("table_display_owner.zig");
const cache = @import("source_grid_line_cache.zig");
const lists = @import("text_list_owner.zig");

const split = @import("image_insert_cell_split.zig");
const peer = @import("image_insert_cell_peer.zig");

pub const Plan = struct {
    // All indices and spans below belong to this exact materialized section.
    source: []const u8,
    paragraph: usize,
    owner: owners.Owner,
    host: usize,
    limits: Limits,
    bare_run: bool,
    squeeze: bool,
    host_cache: ?part.Span,
    members: Members,
    pending_split: ?split.Pending,
    retained: peer.Summary,
    originals: peer.Cursor,

    pub fn write(self: Plan, a: std.mem.Allocator, tree: *const part.Tree, binding: insertion.Binding, target: insertion.Target, fragment: []const u8, limit: usize) ![]u8 {
        // The shared splice invalidates the selected cell paragraph's cache.
        // A change inside the table also invalidates the enclosing body's line.
        if (!std.mem.eql(u8, self.source, tree.source)) return error.SourceBindingMismatch;
        const changed = try insertion.writeBound(a, tree, binding, target, fragment, limit);
        const element = tree.elements[self.paragraph];
        if (!std.mem.startsWith(u8, changed, self.source[0..element.start_tag.start]) or
            !std.mem.endsWith(u8, changed, self.source[element.end..]))
        {
            a.free(changed);
            return error.SourceBindingMismatch;
        }
        // Following members store vertical positions relative to the cell.
        // Their validated caches and the enclosing table line may now be stale.
        // The unchanged suffix above lets us translate only these exact spans.
        const outer = try outerCaches(a, tree, self.host);
        defer a.free(outer);
        if (self.host_cache == null and element.next_sibling == null and outer.len == 0) return changed;
        defer a.free(changed);
        const writer = @import("xml_source_writer.zig");
        var changes: std.ArrayList(writer.Change) = .empty;
        defer changes.deinit(a);
        var next = element.next_sibling;
        while (next) |node| : (next = tree.elements[node].next_sibling) {
            if (try trailingCache(a, tree, node)) |span|
                try changes.append(a, try self.removeCache(changed, element.end, span));
        }
        if (self.host_cache) |span|
            try changes.append(a, try self.removeCache(changed, element.end, span));
        for (outer) |span| try changes.append(a, try self.removeCache(changed, element.end, span));
        return writer.write(a, changed, changes.items, limit);
    }

    fn removeCache(self: Plan, changed: []const u8, suffix: usize, span: part.Span) !@import("xml_source_writer.zig").Change {
        if (span.start < suffix or span.start >= span.end or span.end > self.source.len)
            return error.SourceBindingMismatch;
        return .{
            .start = changed.len - (self.source.len - span.start),
            .end = changed.len - (self.source.len - span.end),
            .text = "",
            .serialized_xml = "",
        };
    }

    /// Check the actual reopened candidate before History can adopt it. All
    /// cache removals and the inserted subtree follow the paragraph start.
    pub fn verify(self: Plan, candidate: *const editor.Session, target: insertion.Target, instance: u32) !void {
        if (target.section >= candidate.sections.len) return error.SourceBindingMismatch;
        const a = candidate.allocator;
        const section = &candidate.sections[target.section];
        const tree = &section.tree;
        const p = try @import("paragraph_site_owner.zig").resolve(tree, &section.sites, section.locations, target.paragraph);
        if (p != self.paragraph or !std.meta.eql(self.owner, (try owners.resolve(a, tree, p)) orelse return error.SourceBindingMismatch) or
            try hostOf(tree, self.owner) != self.host or try trailingCache(a, tree, p) != null or try trailingCache(a, tree, self.host) != null)
            return error.SourceBindingMismatch;
        const outer = try outerCaches(a, tree, self.host);
        defer a.free(outer);
        if (outer.len != 0) return error.SourceBindingMismatch;
        var next = tree.elements[p].next_sibling;
        var remaining = self.members.count - self.members.index - 1;
        while (next) |node| : (next = tree.elements[node].next_sibling) {
            if (remaining == 0 or !fields.childIs(tree, node, "p") or try trailingCache(a, tree, node) != null)
                return error.SourceBindingMismatch;
            remaining -= 1;
        }
        if (remaining != 0) return error.SourceBindingMismatch;
        if (self.members.siblings.count != 0 and !peer.sameSiblings(self.originals, .init(tree, p), true))
            return error.PictureInsertionVerificationFailed;
        const segments = try @import("anchor_paragraph_edit.zig").segments(a, tree, &section.sites, section.locations, target.paragraph);
        defer a.free(segments);
        var seen = false;
        var breaks: usize = 0;
        var originals = self.originals;
        var offset: usize = 0;
        for (segments) |segment| {
            if (segment.kind == .anchor) {
                if (segment.end_unit != segment.start_unit + 1 or
                    !peer.retainedAnchor(tree, segment.index))
                    return error.PictureInsertionVerificationFailed;
                if (segment.start_unit == target.unit) {
                    if (seen or !fields.childIs(tree, segment.index, "pic") or try fields.optionalUnsigned(a, tree, segment.index, "instid", 4096) != instance)
                        return error.PictureInsertionVerificationFailed;
                    seen = true;
                    continue;
                }
                const original = originals.next() orelse return error.PictureInsertionVerificationFailed;
                if (!std.mem.eql(u8, original, tree.sourceOf(segment.index))) return error.PictureInsertionVerificationFailed;
            } else if (segment.kind == .line_break) {
                try @import("paragraph_text_positions.zig").validateInlineUnit(tree, segment);
                breaks += 1;
            } else if (segment.kind != .text) return error.SourceBindingMismatch;
            const text = @import("paragraph_text_positions.zig").segmentText(&section.sites, segment);
            if (!std.mem.startsWith(u8, target.expected_text[offset..], text)) return error.SourceBindingMismatch;
            offset += text.len;
        }
        if (breaks != std.mem.count(u8, target.expected_text, "\n")) return error.SourceBindingMismatch;
        if (!seen or originals.next() != null or offset != target.expected_text.len) return error.PictureInsertionVerificationFailed;
    }
};

fn hostOf(tree: *const part.Tree, owner: owners.Owner) !usize {
    if (@import("run_anchor.zig").kind(tree, owner.table_node) != .table) return error.UnsupportedPictureInsertionHost;
    const run = tree.elements[owner.table_node].parent.?;
    const host = tree.elements[run].parent.?;
    if (!lists.inKnownLists(tree, host) or !tree.elements[0].is(@import("document_xml.zig").section_uri, "sec"))
        return error.UnsupportedPictureInsertionHost;
    return host;
}

/// The stored lines that a taller table moves outside its own cell: what follows it in
/// the cell around it and the line that this outer table stands in, at every depth. A
/// text box and a header keep their size, so nothing outside of them moves.
fn outerCaches(a: std.mem.Allocator, tree: *const part.Tree, host: usize) ![]part.Span {
    var spans: std.ArrayList(part.Span) = .empty;
    errdefer spans.deinit(a);
    var at = host;
    while (lists.find(tree, at)) |owner| : (at = owner.host) {
        var next = tree.elements[at].next_sibling;
        while (next) |node| : (next = tree.elements[node].next_sibling) {
            if (!fields.childIs(tree, node, "p")) continue;
            if (try trailingCache(a, tree, node)) |span| try spans.append(a, span);
        }
        if (owner.kind != .table) break;
        if (try trailingCache(a, tree, owner.host)) |span| try spans.append(a, span);
    }
    return spans.toOwnedSlice(a);
}

fn trailingCache(a: std.mem.Allocator, tree: *const part.Tree, p: usize) !?part.Span {
    try cache.validate(a, tree, p);
    var next = tree.elements[p].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) {
        if (!fields.childIs(tree, node, "linesegarray")) continue;
        const array = tree.elements[node];
        if (array.next_sibling != null) return error.UnsupportedSourceLineCache;
        return .{ .start = array.start_tag.start, .end = array.end };
    }
    return null;
}

fn onlyChild(tree: *const part.Tree, parent: usize, name: []const u8) !usize {
    var missing: usize = 0;
    var duplicate: usize = 0;
    const child = fields.uniqueChild(tree, parent, name, &missing, &duplicate);
    if (duplicate != 0) return error.UnsupportedPictureInsertionHost;
    return child orelse error.UnsupportedPictureInsertionHost;
}

const Limits = struct { width: u32, height: u32 };

// An HWPX row can grow past its stored height. The image itself is
// indivisible, so even a fresh sheet must fit it and both active insets.
fn bodyHeight(a: std.mem.Allocator, tree: *const part.Tree) !u32 {
    const unsupported = error.UnsupportedPictureInsertionHost;
    var section = tree.*;
    section.section_ordinal = 0;
    var pages = try @import("page_geometry.zig").inspect(a, &.{section}, .{ .max_pages = 2 });
    defer pages.deinit(a);
    if (pages.pages.len != 1) return unsupported;
    const page = pages.pages[0];
    if (page.duplicate_margins != 0) return unsupported;
    const height = switch (page.orientation orelse return unsupported) {
        .widely => page.height orelse return unsupported,
        .narrowly => page.width orelse return unsupported,
    };
    const margin = page.margin orelse return unsupported;
    const gutter = switch (page.gutter_type orelse return unsupported) {
        .top_bottom => margin.gutter orelse return unsupported,
        .left_only, .left_right => @as(u32, 0),
    };
    const used = @as(u64, gutter) + (margin.header orelse return unsupported) + (margin.footer orelse return unsupported) +
        (margin.top orelse return unsupported) + (margin.bottom orelse return unsupported);
    if (used >= height) return unsupported;
    return @intCast(height - used);
}

// The cell override selector is explicit. Dormant cell margins cannot
// substitute for missing table defaults or increase the available width.
fn imageLimits(a: std.mem.Allocator, tree: *const part.Tree, owner: owners.Owner) !Limits {
    const cell = try @import("table_cell_margin_values.zig").read(a, tree, owner.cell_node);
    const table = try onlyChild(tree, owner.table_node, "inMargin");
    var defaults: [4]?i64 = @splat(null);
    for (fields.margin_names, 0..) |name, i| {
        const raw = try tree.attributeValue(a, table, "", name) orelse return error.UnknownCellInsets;
        defaults[i] = try fields.margin(a, raw, 4096);
    }
    const width = owner.cell.width orelse return error.UnknownCellInsets;
    // The stored height is a minimum. Hangul stores just the vertical margins for a new row,
    // and the lines and pictures supply the content height when the table is laid out.
    if (owner.cell.height == null) return error.UnknownCellInsets;
    const body = try bodyHeight(a, tree);
    const insets = try @import("../model/original_cell_insets.zig").effective(.{
        .use_cell = cell.has_margin,
        .cell = cell.margin orelse return error.UnknownCellInsets,
        .table = defaults,
    }, .{ .width = width, .height = body });
    if (insets[2] + insets[3] >= body) return error.InvalidCellInsetsInnerBox;
    return .{
        .width = width - insets[0] - insets[1],
        .height = body - insets[2] - insets[3],
    };
}

// BREAK paragraphs may retain inline pictures, equations and paired charts. Their
// XML and embedded images are verified on reopen. A sibling is copied
// verbatim except for its line cache, so a single trailing style-only run
// can also follow its text. Unknown attributes and extra runs still fail.
fn cellRuns(a: std.mem.Allocator, tree: *const part.Tree, p: usize, target: ?insertion.Target, squeeze: bool, retained: *peer.Summary) !bool {
    const selected = target != null;
    const line = if (target) |at| line: {
        const byte = try @import("../image/image_insertion.zig").byteOffset(at.expected_text, at.unit);
        break :line std.mem.count(u8, at.expected_text[0..byte], "\n");
    } else null;
    var breaks: usize = 0;
    const gaps = @import("element_whitespace_gaps.zig").empty;
    var runs = tree.elements[p].first_child;
    var has_content = false;
    var bare_run = false;
    while (runs) |run| : (runs = tree.elements[run].next_sibling) {
        if (fields.childIs(tree, run, "linesegarray")) continue;
        if (!fields.childIs(tree, run, "run") or !gaps(tree, run) or bare_run)
            return error.UnsupportedPictureInsertionHost;
        if (tree.elements[run].first_child == null) {
            if (has_content and selected) return error.UnsupportedPictureInsertionHost;
            var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, run);
            defer tag.deinit(a);
            for (tag.attributes) |attribute| {
                if (try @import("../xml/namespaces.zig").isDeclaration(attribute.name)) continue;
                if (!attribute.name.equals("charPrIDRef", false)) return error.UnsupportedPictureInsertionHost;
            }
            _ = (try fields.optionalUnsigned(a, tree, run, "charPrIDRef", 4096)) orelse return error.UnsupportedPictureInsertionHost;
            bare_run = true;
            continue;
        }
        var children = tree.elements[run].first_child;
        while (children) |child| : (children = tree.elements[child].next_sibling) {
            if (fields.childIs(tree, child, "pic")) {
                try peer.addPicture(retained, a, tree, child);
            } else if (!squeeze and peer.retainedAnchor(tree, child)) {
                try peer.addInline(retained, a, tree, p, child);
            } else {
                if (!fields.childIs(tree, child, "t")) return error.UnsupportedPictureInsertionHost;
                var unit = tree.elements[child].first_child;
                while (unit) |node| : (unit = tree.elements[node].next_sibling) {
                    if (@import("retained_inline_unit.zig").kind(tree, node) != .line_break)
                        return error.UnsupportedPictureInsertionHost;
                    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, node);
                    defer tag.deinit(a);
                    for (tag.attributes) |attr| {
                        if (!try @import("../xml/namespaces.zig").isDeclaration(attr.name))
                            return error.UnsupportedPictureInsertionHost;
                    }
                    try retained.finish(line == breaks);
                    breaks += 1;
                }
            }
            has_content = true;
        }
    }
    if (!has_content and !bare_run) return error.UnsupportedPictureInsertionHost;
    if (target) |at| {
        if (breaks != std.mem.count(u8, at.expected_text, "\n")) return error.UnsupportedPictureInsertionHost;
    }
    try retained.finish(line == breaks);
    return bare_run and !has_content;
}

const Members = struct {
    count: usize,
    index: usize,
    // Inline objects in different paragraphs consume separate lines. Keep the
    // widest peer paragraph and add the minimum heights of all peer lines.
    siblings: peer.Summary = .{},
};

/// Resolve the selected physical paragraph within a contiguous, unlinked list.
/// A sibling with a field, unknown control or opaque cache cannot be relocated safely.
fn listMembers(a: std.mem.Allocator, tree: *const part.Tree, list: usize, selected: usize, current: []const @import("paragraph_structure_values.zig").Paragraph, at: usize) !Members {
    const unsupported = error.UnsupportedPictureInsertionHost;
    const first = tree.elements[list].first_child orelse return unsupported;
    if (first == selected and tree.elements[first].next_sibling == null) return .{ .count = 1, .index = 0 };
    const gaps = @import("element_whitespace_gaps.zig").empty;
    var index: ?usize = null;
    var count: usize = 0;
    var member: ?usize = first;
    var siblings: peer.Summary = .{};
    while (member) |p| : (member = tree.elements[p].next_sibling) {
        if (!fields.childIs(tree, p, "p") or !gaps(tree, p)) return unsupported;
        for ([_][]const u8{ "merged", "pageBreak", "columnBreak" }) |key| {
            if (try fields.optionalUnsigned(a, tree, p, key, 4096) != 0) return unsupported;
        }
        if (p == selected) index = count;
        count += 1;
        if (p == selected) continue;
        _ = try trailingCache(a, tree, p);
        _ = try cellRuns(a, tree, p, null, false, &siblings);
    }
    const ordinal = index orelse return unsupported;
    if (at < ordinal or count > current.len - (at - ordinal)) return unsupported;
    member = first;
    for (current[at - ordinal ..][0..count]) |row| {
        const node = member orelse return unsupported;
        if (row.template_element != node or row.source_ordinal == null or row.generated_id != null or row.pieces != null)
            return unsupported;
        member = tree.elements[node].next_sibling;
    }
    return .{ .count = count, .index = ordinal, .siblings = siblings };
}

fn inspect(session: *const editor.Session, target: insertion.Target) !Plan {
    if (target.section >= session.sections.len) return error.InvalidSectionIndex;
    const a = session.allocator;
    const section = &session.sections[target.section];
    try section.validateSourceBasis();
    const tree = &section.tree;
    var view = try @import("display_current_paragraphs.zig").read(a, section, session.options);
    defer view.deinit(a);
    if (target.paragraph < section.first_paragraph or target.paragraph - section.first_paragraph >= view.paragraphs.len)
        return error.InvalidParagraphIndex;
    const current = view.paragraphs[target.paragraph - section.first_paragraph];
    const p = current.template_element;
    const group = try split.pending(view.paragraphs, target.paragraph - section.first_paragraph, target.expected_text);
    if ((group == null and (current.source_ordinal == null or current.generated_id != null)) or current.pieces != null or p >= tree.elements.len)
        return error.UnsupportedPictureInsertionHost;
    try @import("inline_object_owner.zig").validate(a, tree, p);
    const owner = (try owners.resolve(a, tree, p)) orelse return error.UnsupportedPictureInsertionHost;
    const host = try hostOf(tree, owner);
    const list = owner.list_node;
    const members = try listMembers(a, tree, list, p, view.paragraphs, target.paragraph - section.first_paragraph);
    // Check every occupied slot, even for an unmerged target next to a
    // spanning cell. The size and margins belong to the physical cell.
    _ = try @import("source_table_grid.zig").coveredCellCount(a, tree, owner.table_node, owner.rows, owner.columns, 4096);
    const size = try onlyChild(tree, owner.table_node, "sz");
    for ([_]usize{ owner.table_node, owner.cell_node, size }, [_][]const u8{ "lock", "protect", "protect" }) |node, name| {
        const raw = try tree.attributeValue(a, node, "", name) orelse return error.UnsupportedPictureInsertionHost;
        if (try fields.boolean(a, raw, 4096)) return error.ProtectedInlineObjectOwner;
    }
    var attrs = try @import("para_list_attributes.zig").readTree(a, tree, list, 4096);
    defer attrs.deinit(a);
    const wrap = attrs.get(.line_wrap) orelse return error.UnsupportedPictureInsertionHost;
    const squeeze = std.mem.eql(u8, wrap, "SQUEEZE");
    // Trailing pictures are indivisible. Only the preceding text participates
    // in the single-line spacing calculation.
    if (squeeze and (members.count != 1 or target.unit != try @import("text_site_edit.zig").utf16Length(target.expected_text) or
        std.mem.indexOfAny(u8, target.expected_text, "\t\r\n") != null))
        return error.UnsupportedPictureInsertionHost;
    if (!std.mem.eql(u8, attrs.get(.text_direction) orelse return error.UnsupportedPictureInsertionHost, "HORIZONTAL") or
        (!squeeze and !std.mem.eql(u8, wrap, "BREAK")) or
        attrs.unknown_enums != 0 or attrs.other_attributes != 0 or attrs.get(.metatag) != null or
        (attrs.get(.id) orelse return error.UnsupportedPictureInsertionHost).len != 0) return error.UnsupportedPictureInsertionHost;
    inline for (.{ .link_list_id_ref, .link_list_next_id_ref, .has_text_ref, .has_num_ref }) |field| {
        if (!std.mem.eql(u8, attrs.get(field) orelse return error.UnsupportedPictureInsertionHost, "0"))
            return error.UnsupportedPictureInsertionHost;
    }
    const gaps = @import("element_whitespace_gaps.zig").empty;
    var member = tree.elements[owner.cell_node].first_child;
    while (member) |node| : (member = tree.elements[node].next_sibling) {
        if (node == list) continue;
        for (fields.cell_child_names) |name| {
            if (fields.childIs(tree, node, name)) break;
        } else return error.UnsupportedPictureInsertionHost;
        if (tree.elements[node].first_child != null or !gaps(tree, node)) return error.UnsupportedPictureInsertionHost;
    }
    if (!gaps(tree, owner.cell_node) or !gaps(tree, list) or !gaps(tree, p) or try fields.optionalUnsigned(a, tree, p, "merged", 4096) != 0)
        return error.UnsupportedPictureInsertionHost;
    var retained: peer.Summary = .{};
    const bare_run = try cellRuns(a, tree, p, target, squeeze, &retained);
    const marker = "\xef\xbf\xbc";
    if (retained.count != 0 or squeeze) {
        if (std.mem.count(u8, target.expected_text, marker) != retained.count) return error.SourceBindingMismatch;
        if (squeeze and retained.count != 0) {
            // With the exact marker count, the first offset proves the
            // entire suffix contains only consecutive picture markers.
            const start = target.expected_text.len - marker.len * retained.count;
            if (std.mem.indexOf(u8, target.expected_text, marker) != start) return error.UnsupportedPictureInsertionHost;
        }
    }
    if (bare_run and (target.unit != 0 or target.expected_text.len != 0)) return error.UnsupportedPictureInsertionHost;
    _ = try trailingCache(a, tree, p);
    return .{ .source = tree.source, .paragraph = p, .owner = owner, .host = host, .limits = try imageLimits(a, tree, owner), .members = members, .pending_split = group, .retained = retained, .originals = .init(tree, p), .bare_run = bare_run, .squeeze = squeeze, .host_cache = try trailingCache(a, tree, host) };
}

/// The common resolver has proved current text, original table occurrence and
/// typed placement. Never redirect a source-cell cursor into a pending table.
pub fn prove(live: *const editor.Session, saved: *const editor.Session, target: insertion.Target, physical: insertion.Target, width: u32, height: u32) !Plan {
    const claim = target.owner orelse return error.InlineObjectOwnerRequired;
    if (try @import("../model/formatting_binding.zig").decimal(claim.binding.serial) != live.mutation_serial) return error.StaleInlineObjectOwner;
    if (claim.kind != .sourceCell or target.section != physical.section or target.unit != physical.unit or target.affinity != physical.affinity or
        !std.mem.eql(u8, target.expected_text, physical.expected_text)) return error.SourceBindingMismatch;
    const before = try inspect(live, target);
    const after = try inspect(saved, physical);
    const source_tree = &live.sections[target.section].tree;
    const saved_tree = &saved.sections[target.section].tree;
    var path_member = after.paragraph;
    if (before.pending_split) |group| {
        if (before.members.count != 1 or after.members.count != group.count or after.members.index != group.index or
            before.squeeze or after.members.siblings.count != 0 or before.retained.count != 0) return error.UnsupportedPictureInsertionHost;
        path_member = try split.verify(live.allocator, group, &live.sections[target.section], before.paragraph, &saved.sections[physical.section], after.owner.list_node, after.paragraph);
    } else if (!std.meta.eql(before.members, after.members)) return error.SourceBindingMismatch;
    if (before.squeeze != after.squeeze or before.bare_run != after.bare_run or (after.bare_run and !physical.anchor_insertion)) return error.SourceBindingMismatch;
    const from = before.owner;
    const to = after.owner;
    if (from.rows != to.rows or from.columns != to.columns or
        from.cell.row != to.cell.row or from.cell.column != to.cell.column or
        from.cell.row_span != to.cell.row_span or from.cell.column_span != to.cell.column_span or
        from.cell.width != to.cell.width or from.cell.height != to.cell.height or
        !std.meta.eql(before.limits, after.limits)) return error.SourceBindingMismatch;
    if (!std.meta.eql(before.retained, after.retained) or !peer.sameOriginals(before.originals, after.originals, after.retained.count)) return error.SourceBindingMismatch;
    const siblings = after.members.siblings;
    if (siblings.count != 0 and !peer.sameSiblings(before.originals, after.originals, false)) return error.SourceBindingMismatch;
    try checkSize(after, physical, width, height);
    if (before.owner.table_node != claim.table_node or before.owner.list_node != claim.list_node or
        after.paragraph != physical.physical_paragraph) return error.SourceBindingMismatch;
    try @import("source_table_grid_owner_path.zig").verify(source_tree, before.paragraph, saved_tree, path_member);
    return protectedPlan(saved, physical.section, after);
}

/// A new cell has no live XML path. The transaction already mapped its typed
/// identity and paragraph id through the exact pending-table serializer. Join
/// that table to the complete cell and host inspected in the saved tree.
pub fn proveCreated(live: *const editor.Session, saved: *const editor.Session, owners_proof: *const @import("inline_object_table_transfer.zig").Proof, target: insertion.Target, physical: insertion.Target, width: u32, height: u32) !Plan {
    const claim = target.owner orelse return error.InlineObjectOwnerRequired;
    const decimal = @import("../model/formatting_binding.zig").decimal;
    if (try decimal(claim.binding.serial) != live.mutation_serial) return error.StaleInlineObjectOwner;
    if (claim.kind != .createdCell or target.section != physical.section or target.unit != physical.unit or
        target.affinity != physical.affinity or !std.mem.eql(u8, target.expected_text, physical.expected_text)) return error.SourceBindingMismatch;
    const identity = try decimal(claim.identity orelse return error.InvalidInlineObjectOwner);
    const mapped = owners_proof.owners.get(identity) orelse return error.InvalidCreatedTableIdentity;
    const after = try inspect(saved, physical);
    if (mapped.section != physical.section or mapped.table != after.owner.table_node or
        after.owner.cell.row != claim.row or after.owner.cell.column != claim.column or
        after.paragraph != physical.physical_paragraph or after.members.count != 1 or
        after.pending_split != null or after.retained.count != 0) return error.SourceBindingMismatch;
    try checkSize(after, physical, width, height);
    return protectedPlan(saved, physical.section, after);
}

fn checkSize(after: Plan, physical: insertion.Target, width: u32, height: u32) !void {
    const siblings = after.members.siblings;
    const selected = after.retained.selected orelse return error.SourceBindingMismatch;
    try siblings.check(after.limits.width, after.limits.height, 0, 0);
    try after.retained.check(after.limits.width, after.limits.height - siblings.others.height, width, height);
    if (after.squeeze and physical.unit > after.retained.count and width == after.limits.width - selected.width)
        return error.InvalidPictureInsertionSize;
}

fn protectedPlan(saved: *const editor.Session, section: usize, after: Plan) !Plan {
    // Resolve inherited locks and style resources against the serialized
    // document. The package splice also retains the field-free section gate.
    var protection = try @import("note_source_protection.zig").Context.init(saved);
    defer protection.deinit();
    const host_array = if (after.host_cache != null) saved.sections[section].tree.elements[after.host].last_child else null;
    for ([_]?usize{ after.paragraph, host_array }) |root| {
        protection.removedSubtree(section, root orelse continue) catch |err| switch (err) {
            error.NoteDeleteReadOnly, error.UnresolvedNoteProtectionResource => return error.ProtectedInlineObjectOwner,
            else => return err,
        };
    }
    return after;
}
