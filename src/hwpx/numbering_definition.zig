//! Adds a numbering definition to the header and numbers paragraphs with it, changes one that is
//! there, or lets numbers begin again. Every definition counts for itself, so the paragraphs behind
//! a new beginning go on with a copy of theirs, as saved files do.
const std = @import("std");
const editor = @import("editor_session.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const Change = @import("xml_source_writer.zig").Change;
const Replacement = @import("../zip/replace_writer.zig").Replacement;
const model = @import("../model/numbering_definition.zig");
const attributes = @import("xml_scalar_attributes_upsert.zig");
const fields = @import("table_xml_fields.zig");
const document_xml = @import("document_xml.zig");
const head_uri = document_xml.head_uri;

fn unsigned(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?u32 {
    return fields.optionalUnsigned(a, tree, node, name, 4096);
}

fn digits(a: std.mem.Allocator, value: u32) ![]const u8 {
    return std.fmt.allocPrint(a, "{d}", .{value});
}

fn tagName(tree: *const Tree, node: usize) []const u8 {
    const span = tree.elements[node].start_tag;
    const tag = tree.source[span.start + 1 .. span.end];
    return tag[0..std.mem.indexOfAny(u8, tag, " \t\r\n/>").?];
}

fn upperName(a: std.mem.Allocator, format: model.Format) ![]const u8 {
    return std.ascii.allocUpperString(a, @tagName(format));
}

fn replaceTag(a: std.mem.Allocator, changes: *std.ArrayList(Change), tree: *const Tree, node: usize, tag: []const u8) !void {
    const span = tree.elements[node].start_tag;
    try changes.append(a, .{ .start = span.start, .end = span.end, .text = "", .serialized_xml = tag });
}

fn written(a: std.mem.Allocator, source: []const u8, changes: []Change, limit: usize) ![]u8 {
    std.mem.sort(Change, changes, {}, struct {
        fn before(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.before);
    return @import("xml_source_writer.zig").write(a, source, changes, limit);
}

/// The element with these changes inside it.
fn copyOf(a: std.mem.Allocator, tree: *const Tree, node: usize, changes: []Change, limit: usize) ![]u8 {
    const element = tree.elements[node];
    for (changes) |*inside| {
        inside.start -= element.start_tag.start;
        inside.end -= element.start_tag.start;
    }
    return written(a, tree.source[element.start_tag.start..element.end], changes, limit);
}

/// A list of the header, its last member and the next free number.
/// The members of a list in the header.
pub const List = struct {
    node: ?usize = null,
    last: ?usize = null,
    count: u32 = 0,
    next: u32,

    pub fn read(a: std.mem.Allocator, header: *const Tree, list: []const u8, name: []const u8, first: u32) !List {
        var out: List = .{ .next = first };
        for (header.elements, 0..) |element, node| {
            if (element.is(head_uri, list)) out.node = node;
            if (out.node == null or element.parent != out.node or !element.is(head_uri, name)) continue;
            out.last = node;
            out.count += 1;
            out.next = @max(out.next, (try unsigned(a, header, node, "id") orelse return error.UnsupportedNumberingList) +| 1);
        }
        return out;
    }

    pub fn add(self: List, a: std.mem.Allocator, changes: *std.ArrayList(Change), header: *const Tree, xml: []const u8, added: u32, limit: usize) !void {
        const at = header.elements[self.last.?].end;
        try replaceTag(a, changes, header, self.node.?, try attributes.write(a, header, self.node.?, &.{"itemCnt"}, .{try digits(a, self.count + added)}, limit));
        try changes.append(a, .{ .start = at, .end = at, .text = "", .serialized_xml = xml });
    }
};

fn member(a: std.mem.Allocator, header: *const Tree, list: List, name: []const u8, id: u32) !?usize {
    for (header.elements, 0..) |element, node| {
        if (element.parent == list.node and element.is(head_uri, name) and try unsigned(a, header, node, "id") == id) return node;
    }
    return null;
}

/// `before` is the package that `current` was opened from, and `node` the element of the paragraph.
/// Paragraphs count from one through the document.
pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, paragraph: usize, node: usize, value: model.Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    var document = try @import("package.zig").inspectDocument(own, before, .{});
    const header = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
    if (value.picture) |file| {
        const made = try pictureBullet(a, own, &document, &header, file, value.id, options);
        if (value.id != null) return made.bytes;
        defer a.free(made.bytes);
        return applied(a, made.bytes, section, paragraph, value.paragraphs, .{ .id = made.id }, options);
    }
    if (value.ticked) |ticked| return tick(a, before, section, paragraph, value.paragraphs, ticked, options);
    if (value.check) {
        const made = try checkBullet(a, own, before, &document, &header, options);
        defer a.free(made.bytes);
        return applied(a, made.bytes, section, paragraph, value.paragraphs, .{ .id = made.id, .checked = false }, options);
    }
    const list = try List.read(own, &header, "numberings", "numbering", 1);
    var changes: std.ArrayList(Change) = .empty;
    var parts: std.ArrayList(Replacement) = .empty;
    if (value.restart) |first| {
        try restart(own, &header, list, current, section, node, first, &changes, &parts, limit);
    } else if (value.id) |id| {
        try change(own, &header, try member(own, &header, list, "numbering", id) orelse return error.UnknownNumberingDefinition, value.levels, &changes, limit);
    } else try define(own, &header, list, value.levels, &changes, limit);
    try parts.append(own, .{ .entry_index = document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml, .bytes = try written(own, header.source, changes.items, limit) });
    if (value.outline) {
        const tree = &current.sections[section].tree;
        const definition = for (tree.elements, 0..) |element, index| {
            if (element.is(document_xml.paragraph_uri, "secPr")) break index;
        } else return error.MissingSectionSettings;
        var moved: std.ArrayList(Change) = .empty;
        try replaceTag(own, &moved, tree, definition, try attributes.write(own, tree, definition, &.{"outlineShapeIDRef"}, .{try digits(own, list.next)}, limit));
        try parts.append(own, .{ .entry_index = current.sections[section].entry_index, .bytes = try written(own, tree.source, moved.items, limit) });
    }
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, parts.items, .{ .max_output_bytes = options.max_output_bytes });
    if (value.restart != null or value.id != null or value.outline) return bytes;
    defer a.free(bytes);
    return applied(a, bytes, section, paragraph, value.paragraphs, .{ .id = list.next, .kind = .number, .level = 0 }, options);
}

fn applied(a: std.mem.Allocator, bytes: []const u8, section: usize, paragraph: usize, count: usize, value: @import("../model/formatting_patch.zig").Bullet, options: editor.Options) ![]u8 {
    var session = try editor.open(a, bytes, options);
    defer session.deinit();
    for (0..count) |index| _ = try @import("paragraph_bullet_session.zig").apply(&session, section, paragraph + index, value);
    return session.save();
}

const Made = struct { bytes: []u8, id: u32 };

/// Ticks or empties the boxes before the paragraphs, each of which has one.
fn tick(a: std.mem.Allocator, bytes: []const u8, section: usize, paragraph: usize, count: usize, ticked: bool, options: editor.Options) ![]u8 {
    var session = try editor.open(a, bytes, options);
    defer session.deinit();
    const preflight = @import("formatting_preflight.zig");
    const bullets = @import("paragraph_bullet_patch.zig");
    for (0..count) |index| {
        var value = current: {
            var context = try preflight.Context.init(a, &session);
            defer context.deinit();
            const node = try preflight.node(a, &context.tree, "paraPr", try session.paragraphShapeId(section, paragraph + index));
            const found = try bullets.read(a, &context.tree, node);
            const id = found.id orelse return error.MissingCheckBullet;
            if (found.kind != .bullet or !try bullets.isCheckBox(a, &context.tree, id)) return error.MissingCheckBullet;
            break :current found;
        };
        value.checked = ticked;
        _ = try @import("paragraph_bullet_session.zig").apply(&session, section, paragraph + index, value);
    }
    return session.save();
}

const open_box = "\u{25a1}";
const ticked_box = "\u{2611}";
/// The package with a box to tick, which is there already or comes in as one more bullet.
fn checkBullet(a: std.mem.Allocator, own: std.mem.Allocator, before: []const u8, document: *const @import("package.zig").Document, header: *const Tree, options: editor.Options) !Made {
    const display = @import("paragraph_heading_display.zig");
    const boxes = try display.checkBoxes(own, header);
    for (header.elements, 0..) |_, node| {
        if (!display.isBulletDeclaration(header, node)) continue;
        const id = try unsigned(own, header, node, "id") orelse continue;
        if (!(boxes.get(id) orelse false)) continue;
        const letters = [_][]const u8{ "char", "checkedChar" };
        const same = for (letters, [_][]const u8{ open_box, ticked_box }) |name, wanted| {
            const raw = try header.attributeValue(own, node, "", name) orelse break false;
            if (!std.mem.eql(u8, try raw.toUtf8(own, 16), wanted)) break false;
        } else true;
        if (same) return .{ .bytes = try a.dupe(u8, before), .id = id };
    }
    const list = try List.read(own, header, "bullets", "bullet", 1);
    const bullet = try std.fmt.allocPrint(own, "<b:bullet xmlns:b=\"{s}\" id=\"{d}\" char=\"{s}\" checkedChar=\"{s}\" useImage=\"0\"><b:paraHead level=\"0\" align=\"LEFT\" useInstWidth=\"0\" autoIndent=\"1\" widthAdjust=\"0\" textOffsetType=\"PERCENT\" textOffset=\"50\" numFormat=\"DIGIT\" charPrIDRef=\"4294967295\" checkable=\"1\"/></b:bullet>", .{ head_uri, list.next, open_box, ticked_box });
    var changes: std.ArrayList(Change) = .empty;
    try addBullet(own, header, list, bullet, &changes, options.max_xml_bytes);
    const parts = [_]Replacement{.{ .entry_index = document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml, .bytes = try written(own, header.source, changes.items, options.max_xml_bytes) }};
    return .{ .bytes = try @import("../zip/replace_writer.zig").write(a, before, &parts, .{ .max_output_bytes = options.max_output_bytes }), .id = list.next };
}

fn addBullet(own: std.mem.Allocator, header: *const Tree, list: List, bullet: []const u8, changes: *std.ArrayList(Change), limit: usize) !void {
    if (list.last != null) return list.add(own, changes, header, bullet, 1, limit);
    const near = list.node orelse for (header.elements, 0..) |element, node| {
        if (element.is(head_uri, "paraProperties")) break node;
    } else return error.UnsupportedNumberingList;
    const at = header.elements[near];
    try changes.append(own, .{ .start = at.start_tag.start, .end = if (list.node == null) at.start_tag.start else at.end, .text = "", .serialized_xml = try std.fmt.allocPrint(own, "<l:bullets xmlns:l=\"{s}\" itemCnt=\"1\">{s}</l:bullets>", .{ head_uri, bullet }) });
}

/// The package with the file of a picture and a bullet that shows it: one more, or that of `known`.
fn pictureBullet(a: std.mem.Allocator, own: std.mem.Allocator, document: *const @import("package.zig").Document, header: *const Tree, file: []const u8, known: ?u32, options: editor.Options) !Made {
    const images = @import("package_image_add.zig");
    const added = try images.prepare(own, document, try @import("../model/page_border.zig").decodeFile(own, file));
    const list = try List.read(own, header, "bullets", "bullet", 1);
    // The letter is for programs that do not show the picture.
    const bullet = try std.fmt.allocPrint(own, "<b:bullet xmlns:b=\"{s}\" id=\"{d}\" char=\"\u{25cf}\" useImage=\"1\"><b:paraHead level=\"0\" align=\"LEFT\" useInstWidth=\"0\" autoIndent=\"1\" widthAdjust=\"0\" textOffsetType=\"PERCENT\" textOffset=\"50\" numFormat=\"DIGIT\" charPrIDRef=\"4294967295\" checkable=\"0\"/><c:img xmlns:c=\"{s}\" binaryItemIDRef=\"{s}\" bright=\"0\" contrast=\"0\" effect=\"REAL_PIC\" alpha=\"0\"/></b:bullet>", .{ head_uri, list.next, document_xml.core_uri, added.id });
    var changes: std.ArrayList(Change) = .empty;
    if (known) |id| {
        const node = try member(own, header, list, "bullet", id) orelse return error.UnknownNumberingDefinition;
        const image = for (header.elements, 0..) |element, index| {
            if (element.parent == node and element.is(document_xml.core_uri, "img")) break index;
        } else return error.UnsupportedBulletDeclaration;
        const raw = (try header.attributeValue(own, image, "", "binaryItemIDRef") orelse return error.UnsupportedBulletDeclaration).raw;
        const start = @intFromPtr(raw.ptr) - @intFromPtr(header.source.ptr);
        try changes.append(own, .{ .start = start, .end = start + raw.len, .text = "", .serialized_xml = try std.fmt.allocPrint(own, "\"{s}\"", .{added.id}) });
    } else try addBullet(own, header, list, bullet, &changes, options.max_xml_bytes);
    const entry = document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml;
    const parts = [_]images.Part{.{ .name = document.archive.entries[entry].name, .bytes = try written(own, header.source, changes.items, options.max_xml_bytes) }};
    return .{ .bytes = try images.write(a, own, document, &parts, added, options.max_output_bytes), .id = list.next };
}

fn define(a: std.mem.Allocator, header: *const Tree, list: List, levels: []const model.Level, changes: *std.ArrayList(Change), limit: usize) !void {
    const near = list.node orelse for (header.elements, 0..) |element, node| {
        if (element.is(head_uri, "tabProperties")) break node;
    } else return error.UnsupportedNumberingList;
    const tag = tagName(header, near);
    const prefix = if (std.mem.indexOfScalar(u8, tag, ':')) |at| tag[0 .. at + 1] else "";
    var xml: std.ArrayList(u8) = .empty;
    try xml.appendSlice(a, try std.fmt.allocPrint(a, "<{s}numbering id=\"{d}\" start=\"{d}\">", .{ prefix, list.next, levels[0].start }));
    for (levels, 1..) |level, number| {
        try xml.appendSlice(a, try std.fmt.allocPrint(a, "<{0s}paraHead start=\"{1d}\" level=\"{2d}\" align=\"LEFT\" useInstWidth=\"1\" autoIndent=\"1\" widthAdjust=\"0\" textOffsetType=\"PERCENT\" textOffset=\"50\" numFormat=\"{3s}\" charPrIDRef=\"4294967295\" checkable=\"0\">{4s}</{0s}paraHead>", .{ prefix, level.start, number, try upperName(a, level.format), try @import("../xml/text_writer.zig").encode(a, level.text, limit) }));
    }
    try xml.appendSlice(a, try std.fmt.allocPrint(a, "</{s}numbering>", .{prefix}));
    if (list.last != null) return list.add(a, changes, header, xml.items, 1, limit);
    // An empty list goes for one with this definition.
    const whole = try std.fmt.allocPrint(a, "<{0s}numberings itemCnt=\"1\">{1s}</{0s}numberings>", .{ prefix, xml.items });
    const element = header.elements[near];
    try changes.append(a, .{ .start = if (list.node != null) element.start_tag.start else element.end, .end = element.end, .text = "", .serialized_xml = whole });
}

/// Everything but the look and the first number of a level stays.
fn change(a: std.mem.Allocator, header: *const Tree, node: usize, levels: []const model.Level, changes: *std.ArrayList(Change), limit: usize) !void {
    var found: usize = 0;
    var child = header.elements[node].first_child;
    while (child) |head| : (child = header.elements[head].next_sibling) {
        if (!header.elements[head].is(head_uri, "paraHead")) continue;
        const number = try unsigned(a, header, head, "level") orelse return error.UnsupportedNumberingList;
        if (number == 0 or number > levels.len) continue;
        found += 1;
        const level = levels[number - 1];
        const tag = try attributes.write(a, header, head, &.{ "start", "numFormat" }, .{ try digits(a, level.start), try upperName(a, level.format) }, limit);
        const open = if (std.mem.endsWith(u8, tag, "/>")) tag[0 .. tag.len - 2] else tag[0 .. tag.len - 1];
        const element = header.elements[head];
        try changes.append(a, .{ .start = element.start_tag.start, .end = element.end, .text = "", .serialized_xml = try std.fmt.allocPrint(a, "{s}>{s}</{s}>", .{ open, try @import("../xml/text_writer.zig").encode(a, level.text, limit), tagName(header, head) }) });
    }
    if (found != levels.len) return error.UnsupportedNumberingList;
    // Zero leaves the first number to the levels.
    const start = try unsigned(a, header, node, "start") orelse 0;
    if (start != 0 and start != levels[0].start) try replaceTag(a, changes, header, node, try attributes.write(a, header, node, &.{"start"}, .{try digits(a, levels[0].start)}, limit));
}

/// Adds a tab definition with one stop, which the paragraph and those behind it take.
const tab_stop = @import("../model/tab_stop.zig");
pub fn writeTabStop(a: std.mem.Allocator, before: []const u8, section: usize, paragraph: usize, value: tab_stop.Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    var document = try @import("package.zig").inspectDocument(own, before, .{});
    const header = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
    const list = try List.read(own, &header, "tabProperties", "tabPr", 0);
    if (list.last == null) return error.UnsupportedNumberingList;
    const items = struct {
        fn write(allocator: std.mem.Allocator, stops: []const tab_stop.Stop, scale: u32, unit: []const u8) ![]const u8 {
            var out: std.ArrayList(u8) = .empty;
            for (stops) |stop| try out.appendSlice(allocator, try std.fmt.allocPrint(allocator, "<t:tabItem pos=\"{d}\" type=\"{s}\" leader=\"{s}\"{s}/>", .{ stop.position * scale, try std.ascii.allocUpperString(allocator, @tagName(stop.@"align")), try std.ascii.allocUpperString(allocator, @tagName(stop.leader)), unit }));
            return out.items;
        }
    }.write;
    var one: [1]tab_stop.Stop = undefined;
    const stops = value.list(&one);
    // Older programs count twice as many units.
    const inside = if (stops.len == 0) "" else try std.fmt.allocPrint(own, "<hp:switch xmlns:hp=\"{s}\"><hp:case hp:required-namespace=\"http://www.hancom.co.kr/hwpml/2016/HwpUnitChar\">{s}</hp:case><hp:default>{s}</hp:default></hp:switch>", .{ document_xml.paragraph_uri, try items(own, stops, 1, " unit=\"HWPUNIT\""), try items(own, stops, 2, "") });
    const xml = try std.fmt.allocPrint(own, "<t:tabPr xmlns:t=\"{s}\" id=\"{d}\" autoTabLeft=\"{d}\" autoTabRight=\"{d}\">{s}</t:tabPr>", .{ head_uri, list.next, @intFromBool(value.auto_left), @intFromBool(value.auto_right), inside });
    var changes: std.ArrayList(Change) = .empty;
    try list.add(own, &changes, &header, xml, 1, limit);
    const entry = document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml;
    const bytes = try @import("../zip/replace_writer.zig").write(own, before, &.{.{ .entry_index = entry, .bytes = try written(own, header.source, changes.items, limit) }}, .{ .max_output_bytes = options.max_output_bytes });
    var session = try editor.open(a, bytes, options);
    defer session.deinit();
    for (0..value.paragraphs) |index| _ = try @import("paragraph_alignment_session.zig").applyWithBullet(&session, section, paragraph + index, null, if (value.plain) .{ .indent = 0, .left = 0, .right = 0 } else .{}, null, .{ .tabs = list.next }, .{}, if (value.plain) .{ .id = null } else null);
    return session.save();
}

const Heading = struct { shape: usize, node: usize, id: u32, level: u32 };

fn headings(a: std.mem.Allocator, header: *const Tree, shapes: List) !std.AutoHashMapUnmanaged(u32, Heading) {
    var out: std.AutoHashMapUnmanaged(u32, Heading) = .empty;
    var shape: ?usize = null;
    for (header.elements, 0..) |element, node| {
        if (element.parent == shapes.node and element.is(head_uri, "paraPr")) shape = node;
        const owner = shape orelse continue;
        if (!element.is(head_uri, "heading") or element.start_tag.start >= header.elements[owner].end) continue;
        const kind = try header.attributeValue(a, node, "", "type") orelse continue;
        if (!std.mem.eql(u8, try kind.toUtf8(a, 64), "NUMBER")) continue;
        try out.put(a, try unsigned(a, header, owner, "id") orelse continue, .{ .shape = owner, .node = node, .id = try unsigned(a, header, node, "idRef") orelse continue, .level = try unsigned(a, header, node, "level") orelse 0 });
    }
    return out;
}

/// The list that counts a paragraph. The body and the cells of tables count together.
fn listOf(tree: *const Tree, paragraph: usize) ?usize {
    const parent = tree.elements[paragraph].parent orelse return null;
    if (!tree.elements[parent].is(document_xml.paragraph_uri, "subList")) return null;
    const holder = tree.elements[parent].parent orelse return null;
    return if (tree.elements[holder].is(document_xml.paragraph_uri, "tc")) null else parent;
}

fn restart(a: std.mem.Allocator, header: *const Tree, list: List, current: *const editor.Session, section: usize, node: usize, first: u32, changes: *std.ArrayList(Change), parts: *std.ArrayList(Replacement), limit: usize) !void {
    const shapes = try List.read(a, header, "paraProperties", "paraPr", 0);
    const numbered = try headings(a, header, shapes);
    const target = &current.sections[section].tree;
    const old = numbered.get(try unsigned(a, target, node, "paraPrIDRef") orelse return error.ParagraphNotNumbered) orelse return error.ParagraphNotNumbered;
    const source = try member(a, header, list, "numbering", old.id) orelse return error.UnknownNumberingDefinition;

    var inside: std.ArrayList(Change) = .empty;
    try replaceTag(a, &inside, header, source, if (old.level == 0 and (try unsigned(a, header, source, "start") orelse 0) != 0)
        try attributes.write(a, header, source, &.{ "id", "start" }, .{ try digits(a, list.next), try digits(a, first) }, limit)
    else
        try attributes.write(a, header, source, &.{"id"}, .{try digits(a, list.next)}, limit));
    var child = header.elements[source].first_child;
    var begun = false;
    while (child) |head| : (child = header.elements[head].next_sibling) {
        if (!header.elements[head].is(head_uri, "paraHead") or try unsigned(a, header, head, "level") != old.level + 1) continue;
        begun = true;
        try replaceTag(a, &inside, header, head, try attributes.write(a, header, head, &.{"start"}, .{try digits(a, first)}, limit));
    }
    if (!begun) return error.UnsupportedNumberingList;
    try list.add(a, changes, header, try copyOf(a, header, source, inside.items, limit), 1, limit);

    // Every paragraph shape with the old numbering that is in use gets a twin with the new one.
    var twins: std.AutoHashMapUnmanaged(u32, u32) = .empty;
    var copies: std.ArrayList(u8) = .empty;
    const key = listOf(target, node);
    pass: for (current.sections[section..], section..) |*part, index| {
        const tree = &part.tree;
        var moved: std.ArrayList(Change) = .empty;
        var done = index != section and key != null;
        for (tree.elements, 0..) |element, paragraph| {
            if (done) break;
            if (index == section and paragraph < node or !element.is(document_xml.paragraph_uri, "p") or listOf(tree, paragraph) != key) continue;
            const shape = try unsigned(a, tree, paragraph, "paraPrIDRef") orelse continue;
            const heading = numbered.get(shape) orelse continue;
            if (heading.id != old.id) continue;
            // A number of a higher level goes on, and this level begins anew below it anyway.
            if (heading.level < old.level) {
                done = true;
                break;
            }
            const twin = try twins.getOrPut(a, shape);
            if (!twin.found_existing) {
                twin.value_ptr.* = shapes.next + twins.count() - 1;
                var renamed: std.ArrayList(Change) = .empty;
                try replaceTag(a, &renamed, header, heading.shape, try attributes.write(a, header, heading.shape, &.{"id"}, .{try digits(a, twin.value_ptr.*)}, limit));
                try replaceTag(a, &renamed, header, heading.node, try attributes.write(a, header, heading.node, &.{"idRef"}, .{try digits(a, list.next)}, limit));
                try copies.appendSlice(a, try copyOf(a, header, heading.shape, renamed.items, limit));
            }
            try replaceTag(a, &moved, tree, paragraph, try attributes.write(a, tree, paragraph, &.{"paraPrIDRef"}, .{try digits(a, twin.value_ptr.*)}, limit));
            // Its lines were measured beside the old number.
            var cache = element.first_child;
            while (cache) |lines| : (cache = tree.elements[lines].next_sibling) if (fields.childIs(tree, lines, "linesegarray")) try moved.append(a, .{ .start = tree.elements[lines].start_tag.start, .end = tree.elements[lines].end, .text = "", .serialized_xml = "" });
        }
        if (moved.items.len != 0) try parts.append(a, .{ .entry_index = part.entry_index, .bytes = try written(a, tree.source, moved.items, limit) });
        if (done) break :pass;
    }
    try shapes.add(a, changes, header, copies.items, twins.count(), limit);
}
