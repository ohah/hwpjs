//! Replace a selected range together with the objects, notes and whole fields in
//! it. One rewrite of the saved section removes the text and their elements, joins
//! the paragraphs and closes the number rows. Settings that show no character
//! (columns, headers, page and index marks) stay. Shared resources stay in the file.
const std = @import("std");
const editor = @import("editor_session.zig");
const history = @import("editor_history.zig");
const package = @import("package.zig");
const anchors = @import("run_anchor.zig");
const sites = @import("paragraph_site_owner.zig");
const positions = @import("paragraph_text_positions.zig");
const writer = @import("xml_source_writer.zig");
const content_xml = @import("text_content_xml.zig");
const Chain = @import("../model/number_chain.zig").Chain;
const Tree = @import("xml_part_tree.zig").Tree;
const uri = @import("document_xml.zig").paragraph_uri;

pub const Range = @import("../model/object_range.zig").Range;
const object_character = "\u{fffc}";

/// Whether the range needs more than a text edit: an object or a whole field.
pub fn holdsObject(a: std.mem.Allocator, session: *const editor.Session, range: Range) !bool {
    // Text that no plain edit can read needs this edit.
    const text = characters(session, range.section, range.paragraph) catch |err| return if (err == error.OutOfMemory) err else true;
    defer session.allocator.free(text);
    const units = try std.unicode.utf8ToUtf16LeAlloc(a, text);
    defer a.free(units);
    if (range.start > range.end or range.end > units.len) return error.InvalidTextPosition;
    if (std.mem.indexOfScalar(u16, units[range.start..range.end], 0xfffc) != null) return true;
    if (range.start == range.end) return false;
    const exterior = @import("field_source_outside_positions.zig").prepareAction(session, range.section, range.paragraph, range.start, range.end, .splice) catch |err| return switch (err) {
        error.ProtectedFieldRange, error.UnsupportedFieldLabelRange => true,
        error.OutOfMemory => err,
        // The ordinary edit reports its own refusal.
        else => false,
    };
    if (exterior) |segments| session.allocator.free(segments);
    return false;
}

/// Where the new text of such an edit starts. The number of a note stays before it.
pub fn caret(a: std.mem.Allocator, session: *const editor.Session, ranges: []const Range) !u32 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    var at = ranges[0].start;
    for (ranges) |range| {
        if (range.section >= session.sections.len) return error.InvalidSectionIndex;
        const host = hostOf(arena.allocator(), session, range.section, range.paragraph) catch |err| if (err == error.OutOfMemory) return err else continue;
        for (host.segments) |segment| {
            if (segment.kind == .anchor and segment.start_unit >= range.start and segment.end_unit <= range.end and
                ownNumber(&session.sections[range.section].tree, host.node, segment.index)) at += 1;
        }
    }
    return at;
}

fn ownNumber(tree: *const Tree, paragraph: usize, node: usize) bool {
    if (anchors.kind(tree, node) != .automatic_number) return false;
    return (@import("note_paragraph_context.zig").read(tree, paragraph) catch null) != null;
}

const Host = struct { node: usize, segments: []const positions.Segment };
const Place = struct {
    host: isize,
    unit: usize,

    fn order(self: Place, other: Place) std.math.Order {
        return if (self.host != other.host) std.math.order(self.host, other.host) else std.math.order(self.unit, other.unit);
    }
};

const Draft = struct {
    a: std.mem.Allocator,
    session: *const editor.Session,
    index: usize,
    hosts: []const Host,
    ranges: []const Range,
    removed: std.ArrayList(Removed) = .empty,
    texts: std.ArrayList(Text) = .empty,
    kept_fields: std.ArrayList([2]usize) = .empty,

    /// A cut out part of the source, with the XML that takes its place.
    const Removed = struct { start: usize, end: usize, xml: []const u8 = "" };
    const Text = struct { site: usize, text: []u8 };

    fn tree(self: *const Draft) *const Tree {
        return &self.session.sections[self.index].tree;
    }
    fn drop(self: *Draft, node: usize) !void {
        const element = self.tree().elements[node];
        try self.remove(element.start_tag.start, element.end);
    }
    fn remove(self: *Draft, start: usize, end: usize) !void {
        if (self.gone(start)) return;
        var i: usize = 0;
        while (i < self.removed.items.len) {
            const inner = self.removed.items[i];
            if (inner.start >= start and inner.end <= end) _ = self.removed.orderedRemove(i) else i += 1;
        }
        try self.removed.append(self.a, .{ .start = start, .end = end });
    }
    fn gone(self: *const Draft, offset: usize) bool {
        for (self.removed.items) |part| if (offset >= part.start and offset < part.end) return true;
        return false;
    }

    fn objects(self: *Draft) !void {
        const t = self.tree();
        for (self.hosts, self.ranges) |host, range| for (host.segments) |segment| {
            if (segment.kind != .anchor or segment.start_unit < range.start or segment.end_unit > range.end) continue;
            // The number of a note stays with the note.
            if (ownNumber(t, host.node, segment.index)) continue;
            if ((try @import("object_geometry_owner.zig").protection(self.a, t, segment.index)).locked) return error.RangeHoldsLockedObject;
            try self.drop(segment.index);
        };
    }

    /// A field goes when both of its ends are selected. A selection inside one
    /// field keeps it, and one that crosses an end is refused.
    fn fields(self: *Draft) !void {
        var analysis = try @import("source_field_analysis.zig").leaseForExterior(self.session);
        defer analysis.deinit(self.session.allocator);
        const markers = analysis.source.report.markers;
        const first: Place = .{ .host = 0, .unit = self.ranges[0].start };
        const last: Place = .{ .host = @intCast(self.hosts.len - 1), .unit = self.ranges[self.ranges.len - 1].end };
        for (markers) |marker| {
            if (marker.section_ordinal != self.index or marker.kind != .begin or marker.matched_marker_index != null) continue;
            const place = try self.placeOf(marker.element_index) orelse continue;
            if (place.order(first) != .lt and place.order(last) == .lt) return error.RangeCrossesField;
        }
        for (analysis.source.fields) |field| {
            if (field.section != self.index) continue;
            const begin = markers[field.begin_marker].element_index;
            const end = markers[field.end_marker].element_index;
            const from = try self.placeOf(begin) orelse continue;
            const to = try self.placeOf(end) orelse return error.RangeCrossesField;
            if (to.order(first) != .gt or from.order(last) != .lt) {
                try self.kept_fields.append(self.a, .{ field.content_start, field.content_end });
                continue;
            }
            if (from.order(first) == .lt or to.order(last) == .gt) {
                if (from.order(first) == .gt or to.order(last) == .lt) return error.RangeCrossesField;
                continue;
            }
            try self.drop(wrapper(self.tree(), begin));
            try self.drop(wrapper(self.tree(), end));
        }
    }
    /// Where a marker lies next to the selected characters. Null: another text list.
    fn placeOf(self: *const Draft, node: usize) !?Place {
        const t = self.tree();
        const paragraph = try sites.optionalAncestor(t, node) orelse return null;
        if (t.elements[paragraph].parent != t.elements[self.hosts[0].node].parent) return null;
        const offset = t.elements[node].start_tag.start;
        for (self.hosts, 0..) |host, i| {
            if (host.node != paragraph) continue;
            return .{ .host = @intCast(i), .unit = unitAt(host, offset) };
        }
        return .{ .host = if (offset < t.elements[self.hosts[0].node].start_tag.start) -1 else @intCast(self.hosts.len), .unit = 0 };
    }

    /// Column settings of a later paragraph cannot stand inside the joined one.
    fn settings(self: *Draft) !void {
        const t = self.tree();
        for (self.hosts[1..], self.ranges[1..]) |host, range| {
            var run = t.elements[host.node].first_child;
            while (run) |parent| : (run = t.elements[parent].next_sibling) {
                var child = t.elements[parent].first_child;
                while (child) |node| : (child = t.elements[node].next_sibling) {
                    if (t.elements[node].is(uri, "secPr")) return error.UnsupportedSectionAnchorRelocation;
                    if (!t.elements[node].is(uri, "ctrl")) continue;
                    const setting = t.elements[node].first_child orelse continue;
                    if (!t.elements[setting].is(uri, "colPr")) continue;
                    const place = try self.placeOf(node) orelse return error.SourceBindingMismatch;
                    if (place.unit >= range.end) return error.UnsupportedColumnAnchorRelocation;
                    try self.drop(node);
                }
            }
        }
    }

    /// Removes the selected characters. The new text takes the place, and so the
    /// run, of the first of them. Text of several lines comes after the settings
    /// that stay, so that they keep to its first line.
    fn content(self: *Draft, inserted: []const u8, several_lines: bool) !void {
        const items = self.session.sections[self.index].sites.items;
        var typed = inserted;
        if (several_lines and typed.len != 0) if (self.lastSetting()) |setting| {
            try self.typeAfter(setting, try self.styleRun(), typed);
            typed = "";
        };
        for (self.hosts, self.ranges, 0..) |host, range, i| {
            for (host.segments) |segment| {
                const from = @max(segment.start_unit, range.start);
                const to = @min(segment.end_unit, range.end);
                if (from >= to) continue;
                if (segment.kind == .text) {
                    const text = items[segment.index].text;
                    const left = try unitOffset(text, from - segment.start_unit);
                    const right = try unitOffset(text, to - segment.start_unit);
                    try self.retext(segment.index, &.{ text[0..left], typed, text[right..] });
                } else {
                    const element = self.tree().elements[segment.index];
                    if (segment.kind == .anchor) {
                        if (!self.gone(element.start_tag.start)) continue;
                        if (typed.len != 0) try self.fill(element.start_tag.start, try self.textElement(segment.index, typed));
                    } else {
                        try self.remove(element.start_tag.start, element.end);
                        if (typed.len != 0) try self.fill(element.start_tag.start, try content_xml.encode(self.a, content_xml.prefix(self.tree().source, element.start_tag.start), typed, self.limit()));
                    }
                }
                typed = "";
            }
            if (i == 0 and typed.len != 0) {
                try self.typeAt(host, range.end, typed);
                typed = "";
            }
        }
    }
    /// The first selected character that goes, as a source offset.
    fn firstRemoved(self: *const Draft) ?usize {
        for (self.hosts, self.ranges) |host, range| for (host.segments) |segment| {
            if (@max(segment.start_unit, range.start) >= @min(segment.end_unit, range.end)) continue;
            if (segment.kind != .anchor or self.gone(self.tree().elements[segment.index].start_tag.start)) return segment.source_start;
        };
        return null;
    }
    /// The last header, page or index mark after the first removed character.
    fn lastSetting(self: *const Draft) ?usize {
        const t = self.tree();
        const after = self.firstRemoved() orelse return null;
        var last: ?usize = null;
        for (self.hosts, self.ranges, 0..) |host, range, i| {
            var run = t.elements[host.node].first_child;
            while (run) |parent| : (run = t.elements[parent].next_sibling) {
                var child = t.elements[parent].first_child;
                while (child) |node| : (child = t.elements[node].next_sibling) {
                    const start = t.elements[node].start_tag.start;
                    if (!t.elements[node].is(uri, "ctrl") or start < after or self.gone(start) or anchors.kind(t, node) != null) continue;
                    const setting = t.elements[t.elements[node].first_child orelse continue];
                    if (setting.is(uri, "fieldBegin") or setting.is(uri, "fieldEnd")) continue;
                    if (i + 1 == self.hosts.len and unitAt(host, start) >= range.end) continue;
                    last = node;
                }
            }
        }
        return last;
    }
    /// The run whose style the new text takes.
    fn styleRun(self: *const Draft) !usize {
        const t = self.tree();
        const offset = self.firstRemoved() orelse return error.SourceBindingMismatch;
        for (self.hosts) |host| {
            var run = t.elements[host.node].first_child;
            while (run) |node| : (run = t.elements[node].next_sibling) {
                if (t.elements[node].is(uri, "run") and offset >= t.elements[node].start_tag.start and offset < t.elements[node].end) return node;
            }
        }
        return error.SourceBindingMismatch;
    }
    fn typeAfter(self: *Draft, setting: usize, style: usize, text: []const u8) !void {
        const t = self.tree();
        const run = t.elements[setting].parent orelse return error.SourceBindingMismatch;
        const at = t.elements[setting].end;
        const typed = try self.textElement(setting, text);
        const own = try self.styleId(run);
        const xml = if (std.mem.eql(u8, own, try self.styleId(style))) typed else other: {
            // The rest of the split run keeps its own style.
            const name = t.elements[run].start_tag;
            const closing = try std.fmt.allocPrint(self.a, "</{s}run>", .{content_xml.prefix(t.source, name.start)});
            break :other try std.mem.concat(self.a, u8, &.{ closing, t.source[t.elements[style].start_tag.start..t.elements[style].start_tag.end], typed, closing, t.source[name.start..name.end] });
        };
        for (self.removed.items) |*part| if (part.start == at) {
            part.xml = xml;
            return;
        };
        try self.removed.append(self.a, .{ .start = at, .end = at, .xml = xml });
    }
    fn styleId(self: *const Draft, run: usize) ![]const u8 {
        const raw = try self.tree().attributeValue(self.a, run, "", "charPrIDRef") orelse return "";
        return raw.toUtf8(self.a, 4096);
    }
    fn limit(self: *const Draft) usize {
        return self.session.options.max_xml_bytes;
    }
    fn retext(self: *Draft, site: usize, parts: []const []const u8) !void {
        try self.texts.append(self.a, .{ .site = site, .text = try std.mem.concat(self.a, u8, parts) });
    }
    fn fill(self: *Draft, start: usize, xml: []const u8) !void {
        for (self.removed.items) |*part| if (part.start == start) {
            part.xml = xml;
            return;
        };
        return error.SourceBindingMismatch;
    }
    /// An hp:t in the namespace of this child of a run.
    fn textElement(self: *const Draft, child: usize, text: []const u8) ![]const u8 {
        const t = self.tree();
        const run = t.elements[child].parent orelse return error.SourceBindingMismatch;
        const prefix = content_xml.prefix(t.source, t.elements[run].start_tag.start);
        const encoded = try content_xml.encode(self.a, prefix, text, self.limit());
        return std.fmt.allocPrint(self.a, "<{s}t>{s}</{s}t>", .{ prefix, encoded, prefix });
    }
    /// The range starts where nothing goes: the text before it takes the new text.
    fn typeAt(self: *Draft, host: Host, unit: usize, text: []const u8) !void {
        const items = self.session.sections[self.index].sites.items;
        var found: ?positions.Segment = null;
        for (host.segments) |segment| {
            if (segment.kind != .text or unit < segment.start_unit or unit > segment.end_unit or self.inField(segment.source_start)) continue;
            if (found == null or segment.start_unit < unit) found = segment;
        }
        if (found) |segment| {
            const old = items[segment.index].text;
            const offset = try unitOffset(old, unit - segment.start_unit);
            return self.retext(segment.index, &.{ old[0..offset], text, old[offset..] });
        }
        const t = self.tree();
        var run = t.elements[host.node].first_child;
        while (run) |parent| : (run = t.elements[parent].next_sibling) {
            if (!t.elements[parent].is(uri, "run")) continue;
            var child = t.elements[parent].first_child;
            while (child) |node| : (child = t.elements[node].next_sibling) {
                const element = t.elements[node];
                if (unit == 0 and !element.is(uri, "secPr") and !element.is(uri, "ctrl"))
                    return self.removed.append(self.a, .{ .start = element.start_tag.start, .end = element.start_tag.start, .xml = try self.textElement(node, text) });
                if (unit == 0 or self.inField(element.end) or unitAt(host, element.end) != unit) continue;
                return self.removed.append(self.a, .{ .start = element.end, .end = element.end, .xml = try self.textElement(node, text) });
            }
        }
        return error.MissingTextSite;
    }
    fn inField(self: *const Draft, offset: usize) bool {
        for (self.kept_fields.items) |field| if (offset >= field[0] and offset <= field[1]) return true;
        return false;
    }

    /// The characters of the joined paragraph.
    fn expected(self: *const Draft, texts: []const []const u16, inserted: []const u8) ![]const u16 {
        var out: std.ArrayList(u16) = .empty;
        var typed: []const u16 = try std.unicode.utf8ToUtf16LeAlloc(self.a, inserted);
        try out.appendSlice(self.a, texts[0][0..self.ranges[0].start]);
        for (self.hosts, self.ranges, texts, 0..) |host, range, units, i| {
            for (host.segments) |segment| {
                const from = @max(segment.start_unit, range.start);
                const to = @min(segment.end_unit, range.end);
                if (from >= to) continue;
                if (segment.kind == .anchor and !self.gone(self.tree().elements[segment.index].start_tag.start)) {
                    try out.appendSlice(self.a, units[from..to]);
                } else {
                    try out.appendSlice(self.a, typed);
                    typed = &.{};
                }
            }
            if (i == 0) try out.appendSlice(self.a, typed);
            typed = &.{};
        }
        try out.appendSlice(self.a, texts[texts.len - 1][self.ranges[self.ranges.len - 1].end..]);
        return out.items;
    }

    /// The runs of every paragraph go into the first one.
    fn join(self: *Draft) !void {
        const t = self.tree();
        for (self.hosts[1..], self.hosts[0 .. self.hosts.len - 1]) |right, left| {
            var end: ?usize = null;
            var child = t.elements[left.node].first_child;
            while (child) |node| : (child = t.elements[node].next_sibling) {
                if (t.elements[node].is(uri, "run")) end = t.elements[node].end;
            }
            if (t.elements[left.node].end_tag == null or t.elements[right.node].end_tag == null) return error.MissingTextSite;
            try self.remove(end orelse return error.MissingTextSite, t.elements[right.node].start_tag.end);
        }
    }
    /// A run that lost its last content goes too. One run keeps the paragraph style.
    fn emptyRuns(self: *Draft) !void {
        const t = self.tree();
        var empty: std.ArrayList(usize) = .empty;
        var filled = false;
        for (self.hosts, self.ranges) |host, range| {
            var child = t.elements[host.node].first_child;
            while (child) |run| : (child = t.elements[run].next_sibling) {
                if (!t.elements[run].is(uri, "run")) continue;
                if (self.vacant(host, range, run)) try empty.append(self.a, run) else filled = true;
            }
        }
        for (empty.items, 0..) |run, i| if (filled or i != 0) try self.drop(run);
    }
    fn vacant(self: *const Draft, host: Host, range: Range, run: usize) bool {
        const t = self.tree();
        const items = self.session.sections[self.index].sites.items;
        const from = t.elements[run].start_tag.start;
        const to = t.elements[run].end;
        for (self.removed.items) |part| if (part.xml.len != 0 and part.start >= from and part.start <= to) return false;
        var child = t.elements[run].first_child;
        while (child) |node| : (child = t.elements[node].next_sibling) {
            if (self.gone(t.elements[node].start_tag.start)) continue;
            if (!t.elements[node].is(uri, "t")) return false;
            var part = t.elements[node].first_child;
            while (part) |inner| : (part = t.elements[inner].next_sibling) if (!self.gone(t.elements[inner].start_tag.start)) return false;
        }
        var touched = false;
        for (host.segments) |segment| {
            if (segment.source_start < from or segment.source_start >= to) continue;
            if (segment.kind == .text) {
                const text = for (self.texts.items) |text| {
                    if (text.site == segment.index) break text.text;
                } else items[segment.index].text;
                if (text.len != 0) return false;
            }
            touched = touched or (segment.start_unit >= range.start and segment.end_unit <= range.end and (self.hosts.len > 1 or segment.end_unit > segment.start_unit));
        }
        if (touched) return true;
        // A run that held only the ends of removed fields.
        for (self.removed.items) |part| if (part.start >= from and part.end <= to) return true;
        return false;
    }

    /// The removed characters no longer match the stored lines, also not those
    /// of the paragraph that holds the table of a cell.
    fn lines(self: *Draft) !void {
        const t = self.tree();
        for (self.hosts) |host| try self.dropLines(host.node);
        const parent = t.elements[self.hosts[0].node].parent orelse return;
        if (try sites.optionalAncestor(t, parent)) |outer| try self.dropLines(outer);
    }
    fn dropLines(self: *Draft, paragraph: usize) !void {
        const t = self.tree();
        var child = t.elements[paragraph].first_child;
        while (child) |node| : (child = t.elements[node].next_sibling) {
            if (t.elements[node].is(uri, "linesegarray")) try self.drop(node);
        }
    }

    /// A connector that stays must not point at a removed shape.
    fn connectors(self: *const Draft) !void {
        const t = self.tree();
        for (t.elements, 0..) |element, node| {
            if (!element.is(uri, "startPt") and !element.is(uri, "endPt")) continue;
            if (self.gone(element.start_tag.start)) continue;
            const parent = element.parent orelse continue;
            if (!t.elements[parent].is(uri, "connectLine")) continue;
            const subject = try self.identity(node, "subjectIDRef") orelse continue;
            for (t.elements, 0..) |other, candidate| {
                if (!self.gone(other.start_tag.start)) continue;
                for ([_][]const u8{ "id", "instid" }) |name| {
                    const id = try self.identity(candidate, name) orelse continue;
                    if (id == subject) return error.ReferencedDrawingDeleteOwner;
                }
            }
        }
    }
    fn identity(self: *const Draft, node: usize, name: []const u8) !?u32 {
        const raw = try self.tree().attributeValue(self.a, node, "", name) orelse return null;
        const value = std.fmt.parseInt(u32, try raw.toUtf8(self.a, 4096), 10) catch return null;
        return if (value == 0) null else value;
    }
};

/// The `ctrl` element that holds only this marker, or the marker itself.
fn wrapper(tree: *const Tree, node: usize) usize {
    const parent = tree.elements[node].parent orelse return node;
    const element = tree.elements[parent];
    return if (element.is(uri, "ctrl") and element.first_child == node and tree.elements[node].next_sibling == null) parent else node;
}

/// Caller owns the candidate. `text` replaces the range; `following` runs after it.
pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, ranges: []const Range, text: []const u8, following: []const history.Command, limit: usize) !editor.Session {
    if (ranges.len == 0) return error.InvalidTextPosition;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    try @import("file_transform_security.zig").validate(a, &document, session.options.max_xml_bytes);
    var saved = try editor.open(a, before, session.options);
    defer saved.deinit();
    const index = ranges[0].section;
    if (index >= saved.sections.len or saved.sections.len != session.sections.len) return error.InvalidSectionIndex;
    const hosts = try scratch.alloc(Host, ranges.len);
    const texts = try scratch.alloc([]const u16, ranges.len);
    for (ranges, hosts, texts, 0..) |range, *host, *units, i| {
        if (range.section != index) return error.InvalidTextPosition;
        host.* = try hostOf(scratch, &saved, index, range.paragraph);
        units.* = try hostUnits(scratch, &saved.sections[index], host.*);
        // The saved file numbers its paragraphs like the session.
        if (saved.sections[index].last_paragraph != session.sections[index].last_paragraph) return error.SourceBindingMismatch;
        if (try anchorUnits(scratch, session, index, range.paragraph)) |current| if (!std.mem.eql(u16, units.*, current)) return error.SourceBindingMismatch;
        if (range.start > range.end or range.end > units.len) return error.InvalidTextPosition;
        if ((i != 0 and range.start != 0) or (i + 1 != ranges.len and range.end != units.len)) return error.InvalidTextPosition;
        if (i != 0 and nextParagraph(&saved.sections[index].tree, hosts[i - 1].node) != host.node) return error.ParagraphOwnerMismatch;
    }
    var draft: Draft = .{ .a = scratch, .session = &saved, .index = index, .hosts = hosts, .ranges = ranges };
    try draft.objects();
    try draft.fields();
    try draft.connectors();
    try draft.settings();
    const several_lines = for (following) |command| {
        if (command.kind == .split or command.kind == .split_anchored) break true;
    } else false;
    try draft.content(text, several_lines);
    try draft.emptyRuns();
    try draft.join();
    try draft.lines();
    const bytes = try write(scratch, &saved, &draft, before);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len) return error.SourceBindingMismatch;
    const result = try hostUnits(scratch, &candidate.sections[index], try hostOf(scratch, &candidate, index, ranges[0].paragraph));
    if (!std.mem.eql(u16, result, try draft.expected(texts, text))) return error.SourceBindingMismatch;
    if (following.len == 0) return candidate;
    {
        var batch: @import("formatting_batch_context.zig").Context = .{};
        if (session.formatting_batch != null) try candidate.beginFormattingBatch(&batch);
        defer candidate.endFormattingBatch(&batch);
        _ = try history.History.applyCommandsUnchecked(&candidate, following, limit);
    }
    const edited = try candidate.save();
    defer a.free(edited);
    const reopened = try editor.open(a, edited, session.options);
    candidate.deinit();
    return reopened;
}

/// The characters of a paragraph, also of one with the marks of a field.
pub fn characters(session: *const editor.Session, section: usize, paragraph: usize) ![]u8 {
    return session.anchorText(section, paragraph) catch |err| switch (err) {
        error.UnsupportedParagraphControl, error.UnsupportedStructuralFieldEdit => @import("field_label_display_text.zig").read(session, section, paragraph),
        else => err,
    };
}

/// Null: the session has no reader for this text.
fn anchorUnits(a: std.mem.Allocator, session: *const editor.Session, section: usize, paragraph: usize) !?[]const u16 {
    const text = characters(session, section, paragraph) catch |err| return if (err == error.OutOfMemory) err else null;
    defer session.allocator.free(text);
    return try std.unicode.utf8ToUtf16LeAlloc(a, text);
}

fn hostUnits(a: std.mem.Allocator, section: *const editor.Section, host: Host) ![]const u16 {
    var out: std.ArrayList(u16) = .empty;
    for (host.segments) |segment| try out.appendSlice(a, try std.unicode.utf8ToUtf16LeAlloc(a, positions.segmentText(&section.sites, segment)));
    return out.items;
}

pub fn hostOf(a: std.mem.Allocator, session: *const editor.Session, index: usize, paragraph: usize) !Host {
    const section = &session.sections[index];
    const source = try section.sourceParagraph(paragraph);
    return .{
        .node = try sites.resolve(&section.tree, &section.sites, section.locations, source),
        .segments = try @import("anchor_text_positions.zig").buildForFieldText(a, &section.tree, &section.sites, section.locations, source),
    };
}

fn nextParagraph(tree: *const Tree, node: usize) ?usize {
    var next = tree.elements[node].next_sibling;
    while (next) |index| : (next = tree.elements[index].next_sibling) if (tree.elements[index].is(uri, "p")) return index;
    return null;
}

fn unitOffset(text: []const u8, unit: usize) !usize {
    return @import("text_site_edit.zig").bytePosition(text, std.math.cast(u32, unit) orelse return error.LimitExceeded);
}

/// The units before this source offset.
fn unitAt(host: Host, offset: usize) usize {
    var unit: usize = 0;
    for (host.segments) |segment| if (segment.source_start < offset) {
        unit = segment.end_unit;
    };
    return unit;
}

const number_types = [_][]const u8{ "FOOTNOTE", "ENDNOTE", "PICTURE", "TABLE", "EQUATION" };

fn write(a: std.mem.Allocator, session: *const editor.Session, draft: *const Draft, before: []const u8) ![]u8 {
    var chains: [number_types.len]Chain = @splat(.{});
    var replacements: std.ArrayList(@import("../zip/replace_writer.zig").Replacement) = .empty;
    for (session.sections, 0..) |*section, ordinal| {
        var changes: std.ArrayList(writer.Change) = .empty;
        if (ordinal == draft.index) {
            for (draft.removed.items) |part| try changes.append(a, .{ .start = part.start, .end = part.end, .text = "", .serialized_xml = part.xml });
            for (draft.texts.items) |text| {
                const site = section.sites.items[text.site];
                if (draft.gone(site.start)) continue;
                var after = site;
                after.text = text.text;
                try changes.append(a, try @import("text_sites_save.zig").siteChange(&section.tree, site, after) orelse continue);
            }
        }
        try renumber(a, &section.tree, if (ordinal == draft.index) draft else null, &chains, &changes, session.options.max_xml_bytes);
        if (changes.items.len == 0) continue;
        std.mem.sort(writer.Change, changes.items, {}, struct {
            fn less(_: void, left: writer.Change, right: writer.Change) bool {
                return left.start < right.start;
            }
        }.less);
        try replacements.append(a, .{ .entry_index = section.entry_index, .bytes = try writer.write(a, section.tree.source, changes.items, session.options.max_xml_bytes) });
    }
    if (replacements.items.len == 0) return a.dupe(u8, before);
    return @import("../zip/replace_writer.zig").write(a, before, replacements.items, .{ .max_output_bytes = session.options.max_output_bytes });
}

fn renumber(a: std.mem.Allocator, tree: *const Tree, draft: ?*const Draft, chains: *[number_types.len]Chain, changes: *std.ArrayList(writer.Change), limit: usize) !void {
    for (tree.elements, 0..) |element, node| {
        const restart = element.is(uri, "newNum");
        if (!restart and !element.is(uri, "autoNum")) continue;
        const gone = if (draft) |value| value.gone(element.start_tag.start) else false;
        const raw = try tree.attributeValue(a, node, "", "numType") orelse continue;
        const name = try raw.toUtf8(a, 4096);
        const kind = for (number_types, 0..) |candidate, i| {
            if (std.mem.eql(u8, candidate, name)) break i;
        } else continue;
        if (restart) {
            if (!gone) chains[kind].restart();
            continue;
        }
        const old = try number(a, tree, node, "num") orelse continue;
        const new = chains[kind].next(old, gone) orelse continue;
        try setNumber(a, tree, node, "num", new, changes, limit);
        // The note that owns this number can store it as well.
        const paragraph = try sites.optionalAncestor(tree, node) orelse continue;
        const note = (try @import("note_paragraph_context.zig").read(tree, paragraph) orelse continue).note_node;
        if (try number(a, tree, note, "number") == old) try setNumber(a, tree, note, "number", new, changes, limit);
    }
}

fn number(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?u32 {
    const raw = try tree.attributeValue(a, node, "", name) orelse return null;
    return std.fmt.parseInt(u32, try raw.toUtf8(a, 4096), 10) catch null;
}

fn setNumber(a: std.mem.Allocator, tree: *const Tree, node: usize, comptime name: []const u8, value: u32, changes: *std.ArrayList(writer.Change), limit: usize) !void {
    const tag = try @import("xml_unsigned_attributes_write.zig").write(a, tree, node, &.{name}, .{value}, limit);
    const span = tree.elements[node].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .start_tag = tag });
}
