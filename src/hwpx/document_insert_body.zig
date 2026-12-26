//! The paragraphs of another HWPX document for the text of this one. Page and column settings,
//! headers, footers, page numbers and memos stay behind.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const resources = @import("document_insert_resources.zig");
const Edit = resources.Edit;
const hp = @import("document_xml.zig").paragraph_uri;

const settings = [_][]const u8{ "colPr", "header", "footer", "pageNum", "pageNumCtrl", "newNum", "pageHiding" };

pub fn isSetting(tree: *const Tree, node: usize) bool {
    for (settings) |name| if (tree.elements[node].is(hp, name)) return true;
    return false;
}

/// Numbers of objects and fields. One that this document uses gets a free one.
pub const Identities = struct {
    used: std.AutoHashMapUnmanaged(u32, void) = .empty,
    map: std.AutoHashMapUnmanaged(u32, u32) = .empty,
    next: u32 = 1,

    pub fn read(self: *Identities, a: std.mem.Allocator, tree: *const Tree) !void {
        for (tree.elements, 0..) |element, node| {
            const raw = tree.source[element.start_tag.start..element.start_tag.end];
            if (std.mem.indexOf(u8, raw, "nst") == null and !named(tree, node, raw)) continue;
            for ([_][]const u8{ "id", "instid", "instId" }) |name| {
                const value = resources.number(try resources.attribute(a, tree, node, name) orelse continue) orelse continue;
                try self.used.put(a, value, {});
            }
        }
    }

    fn of(self: *Identities, a: std.mem.Allocator, raw: []const u8) !?[]const u8 {
        const value = resources.number(raw) orelse return null;
        if (value == 0) return null;
        const place = try self.map.getOrPut(a, value);
        if (!place.found_existing) {
            place.value_ptr.* = if (self.used.contains(value)) free: {
                while (self.used.contains(self.next)) self.next = std.math.add(u32, self.next, 1) catch return error.LimitExceeded;
                break :free self.next;
            } else value;
            try self.used.put(a, place.value_ptr.*, {});
        }
        return if (place.value_ptr.* == value) null else try std.fmt.allocPrint(a, "{d}", .{place.value_ptr.*});
    }
};

/// Objects and fields go by their id. Paragraphs and lists do not.
fn named(tree: *const Tree, node: usize, raw: []const u8) bool {
    return tree.elements[node].is(hp, "fieldBegin") or std.mem.indexOf(u8, raw, " zOrder=") != null;
}

pub const Place = struct {
    /// The text goes into a cell or a box, which has no pages of its own.
    nested: bool,
    /// Notes stand in the body and in cells.
    notes: bool,
    /// The settings of the section that stood in front of the caret, as a run.
    settings: []const u8,
};

/// Memory belongs to the arena of `merge`. Counts the paragraphs that stand in the text itself.
pub fn write(merge: *resources.Merge, trees: []const Tree, identities: *Identities, place: Place, out: *std.ArrayList(u8)) !usize {
    const a = merge.a;
    var memos: std.StringHashMapUnmanaged(void) = .empty;
    for (trees) |*tree| for (tree.elements, 0..) |element, node| {
        if (!element.is(hp, "fieldBegin")) continue;
        const way = try resources.attribute(a, tree, node, "type") orelse continue;
        if (std.mem.eql(u8, way, "MEMO")) try memos.put(a, try resources.attribute(a, tree, node, "id") orelse continue, {});
    };
    var count: usize = 0;
    for (trees, 0..) |*tree, index| {
        if (tree.elements[0].name.local.encoding != .utf8) return error.UnsupportedInsertEncoding;
        var copy: Copy = .{ .merge = merge, .tree = tree, .identities = identities, .memos = &memos, .place = place, .out = out };
        var child = tree.elements[0].first_child;
        while (child) |node| : (child = tree.elements[node].next_sibling) {
            if (!tree.elements[node].is(hp, "p")) return error.UnsupportedInsertBody;
            try copy.paragraph(node, index != 0 and node == tree.elements[0].first_child.?, count == 0);
            count += 1;
        }
    }
    return count;
}

/// One object of a paragraph without the text around it.
pub fn single(merge: *resources.Merge, tree: *const Tree, identities: *Identities, place: Place, node: usize, out: *std.ArrayList(u8)) !void {
    if (tree.elements[0].name.local.encoding != .utf8) return error.UnsupportedInsertEncoding;
    const memos: std.StringHashMapUnmanaged(void) = .empty;
    var copy: Copy = .{ .merge = merge, .tree = tree, .identities = identities, .memos = &memos, .place = place, .out = out };
    var edits: std.ArrayList(Edit) = .empty;
    try copy.elements(node, false, &edits);
}

const Copy = struct {
    merge: *resources.Merge,
    tree: *const Tree,
    identities: *Identities,
    memos: *const std.StringHashMapUnmanaged(void),
    place: Place,
    out: *std.ArrayList(u8),
    removed: std.AutoHashMapUnmanaged(usize, void) = .empty,

    fn paragraph(self: *Copy, node: usize, new_page: bool, first: bool) !void {
        const a = self.merge.a;
        const tree = self.tree;
        var edits: std.ArrayList(Edit) = .empty;
        const whole = tree.elements[node];
        if (first and self.place.settings.len != 0) {
            if (whole.end_tag == null) return error.UnsupportedInsertBody;
            try edits.append(a, .{ .start = whole.start_tag.end, .end = whole.start_tag.end, .text = self.place.settings });
        }
        try self.elements(node, new_page, &edits);
    }

    /// Writes an element with everything in it.
    fn elements(self: *Copy, node: usize, new_page: bool, edits: *std.ArrayList(Edit)) !void {
        const a = self.merge.a;
        const tree = self.tree;
        const whole = tree.elements[node];
        // Everything up to here is gone, or belongs to a paragraph inside of this one.
        var gone: usize = 0;
        var inside: usize = 0;
        for (tree.elements[node..], node..) |element, index| {
            if (element.start_tag.start >= whole.end) break;
            if (element.start_tag.start < gone) continue;
            if (element.is(hp, "p")) {
                if (index == node) try self.breaks(node, new_page, edits) else inside = @max(inside, element.end);
            }
            const nested = element.start_tag.start < inside;
            if (try self.staysBehind(index, nested)) {
                try edits.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "" });
                gone = element.end;
                continue;
            }
            for ([_][]const u8{ "insertBegin", "insertEnd", "deleteBegin", "deleteEnd" }) |name| {
                if (element.is(hp, name)) return error.UnsupportedInsertTrackChange;
            }
            if (element.is(hp, "video")) return error.UnsupportedInsertObject;
            if (!self.place.notes and (element.is(hp, "footNote") or element.is(hp, "endNote"))) return error.UnsupportedInsertNote;
            // A box or a header has no page to place an object on. A cell keeps them.
            if (self.place.nested and !self.place.notes and !nested and element.is(hp, "pos")) if (try resources.attribute(a, tree, index, "treatAsChar")) |raw| {
                var edit = resources.span(tree, raw);
                edit.text = "1";
                try edits.append(a, edit);
            };
            try self.attributes(index, edits);
        }
        try resources.append(a, self.out, try resources.compose(a, tree.source, whole.start_tag.start, whole.end, edits.items, self.merge.limit), self.merge.limit);
    }

    fn breaks(self: *Copy, node: usize, new_page: bool, edits: *std.ArrayList(Edit)) !void {
        if (!self.place.nested and !new_page) return;
        const a = self.merge.a;
        for ([_][]const u8{ "pageBreak", "columnBreak" }) |name| {
            const on = !self.place.nested and std.mem.eql(u8, name, "pageBreak");
            if (!self.place.nested and !on) continue;
            if (try resources.attribute(a, self.tree, node, name)) |raw| {
                var edit = resources.span(self.tree, raw);
                edit.text = if (on) "1" else "0";
                try edits.append(a, edit);
            } else if (on) {
                const at = self.tree.elements[node].start_tag.start + std.mem.indexOfAny(u8, self.tree.sourceOf(node), " \t\r\n/>").?;
                try edits.append(a, .{ .start = at, .end = at, .text = " pageBreak=\"1\"" });
            }
        }
    }

    /// Lines name places on the page. Cells keep theirs, as their width stays.
    fn staysBehind(self: *Copy, node: usize, nested: bool) !bool {
        const tree = self.tree;
        if (self.removed.contains(node)) return true;
        const element = tree.elements[node];
        if (!nested and (element.is(hp, "secPr") or element.is(hp, "linesegarray"))) return true;
        if (!element.is(hp, "ctrl")) return false;
        var kept = false;
        var child = element.first_child;
        while (child) |inner| : (child = tree.elements[inner].next_sibling) {
            if (!((!nested and isSetting(tree, inner)) or try self.isMemo(inner))) kept = true;
        }
        if (!kept) return element.first_child != null;
        child = element.first_child;
        while (child) |inner| : (child = tree.elements[inner].next_sibling) {
            // The others stay in it. Nothing inside of these is looked at again.
            if ((!nested and isSetting(tree, inner)) or try self.isMemo(inner)) try self.removed.put(self.merge.a, inner, {});
        }
        return false;
    }

    fn isMemo(self: *Copy, node: usize) !bool {
        const element = self.tree.elements[node];
        const name = if (element.is(hp, "fieldBegin")) "id" else if (element.is(hp, "fieldEnd")) "beginIDRef" else return false;
        return self.memos.contains(try resources.attribute(self.merge.a, self.tree, node, name) orelse return false);
    }

    fn attributes(self: *Copy, node: usize, edits: *std.ArrayList(Edit)) !void {
        const a = self.merge.a;
        const tree = self.tree;
        const raw = tree.source[tree.elements[node].start_tag.start..tree.elements[node].start_tag.end];
        const object = named(tree, node, raw);
        if (!object and !self.merge.other_colors and std.mem.indexOf(u8, raw, "IDRef") == null and std.mem.indexOf(u8, raw, "nst") == null) return;
        var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, node);
        defer tag.deinit(a);
        for (tag.attributes) |item| {
            const name = try resources.local(item.name) orelse continue;
            const value = item.value.text.raw;
            const own = std.mem.eql(u8, name, "instid") or std.mem.eql(u8, name, "instId") or (object and std.mem.eql(u8, name, "id"));
            var edit = resources.span(tree, value);
            edit.text = (if (own or std.mem.eql(u8, name, "beginIDRef") or std.mem.eql(u8, name, "subjectIDRef") or
                std.mem.eql(u8, name, "startSubjectIDRef") or std.mem.eql(u8, name, "endSubjectIDRef"))
                try self.identities.of(a, value)
            else
                try self.merge.reference(tree, node, name, value)) orelse continue;
            try edits.append(a, edit);
        }
    }
};
