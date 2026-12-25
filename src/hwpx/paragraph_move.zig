//! Paragraphs of one text list trade places with the paragraph beside them. The list is the body, a
//! table cell, a box, or whatever else holds the paragraph.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;

pub const Request = struct {
    /// How many paragraphs of the list go along, the first one included.
    count: u32,
    down: bool,
    /// Written with the new order number of the first one.
    placed: *usize,
};

/// Neighbours in one list, from the first paragraph through the last one.
const Range = struct {
    first: usize,
    last: usize,
    fn start(self: Range, tree: *const Tree) usize {
        return tree.elements[self.first].start_tag.start;
    }
    fn end(self: Range, tree: *const Tree) usize {
        return tree.elements[self.last].end;
    }
    fn holds(self: Range, tree: *const Tree, node: usize) bool {
        const at = tree.elements[node].start_tag.start;
        return at >= self.start(tree) and at < self.end(tree);
    }
};

fn next(tree: *const Tree, node: usize) ?usize {
    const beside = tree.elements[node].next_sibling orelse return null;
    return if (tree.elements[beside].is(uri, "p")) beside else null;
}

fn previous(tree: *const Tree, node: usize) ?usize {
    var child = tree.elements[tree.elements[node].parent orelse return null].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        if (tree.elements[index].next_sibling == node) return if (tree.elements[index].is(uri, "p")) index else null;
    }
    return null;
}

/// Pairs whose two ends have to stay in this order.
const pairs = [_][2][]const u8{ .{ "insertBegin", "insertEnd" }, .{ "deleteBegin", "deleteEnd" }, .{ "markpenBegin", "markpenEnd" } };

fn numbers(tree: *const Tree, range: Range) bool {
    for (tree.elements, 0..) |element, node| if (range.holds(tree, node)) {
        for ([_][]const u8{ "footNote", "endNote", "autoNum", "newNum" }) |name| if (element.is(uri, name)) return true;
    };
    return false;
}

fn validate(a: std.mem.Allocator, tree: *const Tree, range: Range) !void {
    const list = tree.elements[range.first].parent;
    var open: [pairs.len]isize = @splat(0);
    var fields: std.ArrayList([]u8) = .empty;
    defer {
        for (fields.items) |id| a.free(id);
        fields.deinit(a);
    }
    for (tree.elements, 0..) |element, node| {
        if (!range.holds(tree, node)) continue;
        if (element.is(uri, "secPr")) return error.ParagraphHoldsSection;
        if (element.is(uri, "colPr")) {
            // Boxes and cells in the paragraph have columns of their own.
            const owner = try @import("paragraph_site_owner.zig").ancestor(tree, node);
            if (tree.elements[owner].parent == list) return error.ParagraphHoldsColumns;
        }
        for (pairs, &open) |pair, *depth| {
            if (element.is(uri, pair[0])) depth.* += 1;
            if (element.is(uri, pair[1])) depth.* -= 1;
            if (depth.* < 0) return error.ParagraphCutsField;
        }
        if (element.is(uri, "fieldBegin")) {
            const raw = try tree.attributeValue(a, node, "", "id") orelse return error.ParagraphCutsField;
            const id = try raw.toUtf8(a, 4096);
            errdefer a.free(id);
            try fields.append(a, id);
        } else if (element.is(uri, "fieldEnd")) {
            const raw = try tree.attributeValue(a, node, "", "beginIDRef") orelse return error.ParagraphCutsField;
            const id = try raw.toUtf8(a, 4096);
            defer a.free(id);
            const index = for (fields.items, 0..) |begun, index| {
                if (std.mem.eql(u8, begun, id)) break index;
            } else return error.ParagraphCutsField;
            a.free(fields.orderedRemove(index));
        }
    }
    if (fields.items.len != 0) return error.ParagraphCutsField;
    for (open) |depth| if (depth != 0) return error.ParagraphCutsField;
}

/// The source of these paragraphs without their stored lines, which name places on the page.
fn text(a: std.mem.Allocator, tree: *const Tree, range: Range) ![]u8 {
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    var cursor = range.start(tree);
    var paragraph: ?usize = range.first;
    while (paragraph) |node| : (paragraph = if (node == range.last) null else tree.elements[node].next_sibling) {
        var child = tree.elements[node].first_child;
        while (child) |index| : (child = tree.elements[index].next_sibling) {
            const element = tree.elements[index];
            if (!element.is(uri, "linesegarray")) continue;
            try out.appendSlice(a, tree.source[cursor..element.start_tag.start]);
            cursor = element.end;
        }
    }
    try out.appendSlice(a, tree.source[cursor..range.end(tree)]);
    return out.toOwnedSlice(a);
}

/// `written` is a document without pending edits. The result is the whole package in the new order.
pub fn write(written: *const editor.Session, section: usize, paragraph: usize, request: Request) ![]u8 {
    if (section >= written.sections.len) return error.InvalidSectionIndex;
    if (request.count == 0) return error.InvalidParagraphIndex;
    const a = written.allocator;
    const part = &written.sections[section];
    if (part.structure_values != null) return error.SourceBindingMismatch;
    if (paragraph < part.first_paragraph or paragraph > part.last_paragraph) return error.InvalidParagraphIndex;
    const tree = &part.tree;
    var view = try @import("display_current_paragraphs.zig").read(a, part, written.options);
    defer view.deinit(a);
    const row = view.paragraphs[paragraph - part.first_paragraph];
    if (!tree.elements[row.template_element].is(uri, "p") or row.pieces != null) return error.SourceBindingMismatch;
    var block: Range = .{ .first = row.template_element, .last = row.template_element };
    for (1..request.count) |_| block.last = next(tree, block.last) orelse return error.InvalidParagraphIndex;
    const other = (if (request.down) next(tree, block.last) else previous(tree, block.first)) orelse return error.NoParagraphBeside;
    const beside: Range = .{ .first = other, .last = other };
    try validate(a, tree, block);
    try validate(a, tree, beside);
    // Notes and labels keep the number of their order in the text.
    if (numbers(tree, block) and numbers(tree, beside)) return error.ParagraphMoveReordersNumbers;

    const upper, const lower = if (request.down) .{ block, beside } else .{ beside, block };
    const upper_text = try text(a, tree, upper);
    defer a.free(upper_text);
    const lower_text = try text(a, tree, lower);
    defer a.free(lower_text);
    const xml = try @import("xml_source_writer.zig").write(a, tree.source, &.{
        .{ .start = upper.start(tree), .end = upper.end(tree), .text = "", .serialized_xml = lower_text },
        .{ .start = lower.start(tree), .end = lower.end(tree), .text = "", .serialized_xml = upper_text },
    }, written.options.max_xml_bytes);
    defer a.free(xml);
    var passed: usize = 0;
    for (view.paragraphs) |item| passed += @intFromBool(beside.holds(tree, item.template_element));
    request.placed.* = if (request.down) paragraph + passed else paragraph - passed;
    return @import("../zip/replace_writer.zig").write(a, written.source, &.{.{ .entry_index = part.entry_index, .bytes = xml }}, .{ .max_output_bytes = written.options.max_output_bytes });
}
