//! The paragraphs of a donor document as records for the body of this one.
//! Page and column settings, headers, footers, page numbers and memos stay behind.
const std = @import("std");
const Tree = @import("../body/tree.zig").Tree;
const Header = @import("../body/paragraph_header.zig").Header;
const rules = @import("../body/control_rules.zig");
const Merge = @import("document_insert_docinfo.zig").Merge;
const append = @import("../record_writer.zig").append;

const settings = [_]u32{ rules.section_id, rules.column_id, rules.id("head"), rules.id("foot"), rules.id("pgnp"), rules.id("pghd"), rules.id("pgct"), rules.id("nwno") };
const memo = rules.id("%%me");
const last_of_list = 0x80000000;
const Run = struct { at: u32, id: u32 };
const Cut = struct { at: u32, units: u32 };

/// An object by the paragraph that holds it, counted in the body or in the whole section, and its place in the text.
pub const Selector = struct { section: usize, paragraph: usize, body: bool, unit: u32 };
pub const Object = struct { raw: []u8, marker: [16]u8, count: u32 };

/// Where the text goes. A cell or a box has no pages of its own, and only cells and the body hold notes.
pub const Host = struct { nested: bool = false, notes: bool = true };

pub const Written = struct {
    raw: []u8,
    /// Paragraphs that stand in the text itself, not in its tables or boxes.
    top_level: usize,
};

/// Memory belongs to the arena of `merge`.
pub fn write(merge: *Merge, instance: *u32, host: Host, limit: usize) !Written {
    var out: std.ArrayList(u8) = .empty;
    var top_level: usize = 0;
    for (0..merge.source.section_count) |index| {
        const raw = try merge.source.decodeSection(merge.a, index);
        const tree = try @import("source_tree.zig").parse(merge.a, raw, merge.source.header.version(), .{});
        var copy: Copy = .{ .merge = merge, .tree = tree, .out = &out, .instance = instance, .limit = limit, .host = host };
        var fields: std.ArrayList(bool) = .empty;
        var node: usize = 0;
        while (node < tree.nodes.len) : (node = tree.nodes[node].subtree_end) {
            if (tree.nodes[node].record.value != .header) return error.UnsupportedInsertRecord;
            try copy.paragraph(node, &fields, .{ .new_page = index != 0 and node == 0 and !host.nested });
            top_level += 1;
        }
        // A field that began in this text has to end in it.
        if (fields.items.len != 0) return error.UnsupportedInsertField;
    }
    return .{ .raw = out.items, .top_level = top_level };
}

/// One table, drawing or equation with everything in it, as deep as the controls of its new paragraph.
/// Memory belongs to the arena of `merge`.
pub fn object(merge: *Merge, instance: *u32, host: Host, selector: Selector, level: u10, z_order: i32, limit: usize) !Object {
    if (selector.section >= merge.source.section_count) return error.InvalidSection;
    const raw = try merge.source.decodeSection(merge.a, selector.section);
    const tree = try @import("source_tree.zig").parse(merge.a, raw, merge.source.header.version(), .{});
    var count: usize = 0;
    const owner = for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .header or (selector.body and node.parent != null)) continue;
        if (count == selector.paragraph) break index;
        count += 1;
    } else return error.InvalidParagraph;
    const links = try @import("../body/control_links.zig").Links.build(merge.a, tree);
    const link = for (links.items) |link| {
        if (link.paragraph_node == owner and link.start_unit == selector.unit and link.identity == .exact) break link;
    } else return error.MissingPasteObject;
    if (link.code != 11 or !@import("../body/object_common.zig").supports(link.id)) return error.UnsupportedPasteObject;
    var out: std.ArrayList(u8) = .empty;
    var copy: Copy = .{ .merge = merge, .tree = tree, .out = &out, .instance = instance, .limit = limit, .host = host };
    try copy.record(link.control_node);
    var result: Object = .{ .raw = out.items, .marker = tree.nodes[link.text_node].record.framing.payload[link.start_unit * 2 ..][0..16].*, .count = 0 };
    const from = tree.nodes[link.control_node].record.framing.level;
    var items = @import("../record.zig").Iterator.init(out.items, .{});
    while (try items.next()) |item| {
        const head = std.mem.readInt(u32, result.raw[item.offset..][0..4], .little);
        const own = std.math.cast(u10, @as(u32, item.level) - from + level) orelse return error.LimitExceeded;
        std.mem.writeInt(u32, result.raw[item.offset..][0..4], (head & ~(@as(u32, 0x3ff) << 10)) | (@as(u32, own) << 10), .little);
        if (result.count == 0) {
            if (item.payload.len < 28) return error.UnexpectedEnd;
            const payload = result.raw[item.offset + item.raw.len - item.payload.len ..];
            // A box or a header has no page to place an object on.
            if (host.nested and !host.notes) payload[4] |= 1;
            std.mem.writeInt(i32, payload[24..28], z_order, .little);
        }
        result.count += 1;
    }
    return result;
}

const Copy = struct {
    merge: *Merge,
    tree: Tree,
    out: *std.ArrayList(u8),
    instance: *u32,
    limit: usize,
    host: Host,

    fn paragraph(self: *Copy, node: usize, fields: *std.ArrayList(bool), place: struct { nested: bool = false, new_page: bool = false }) anyerror!void {
        const a = self.merge.a;
        const nodes = self.tree.nodes;
        const level = nodes[node].record.framing.level;
        var controls: std.ArrayList(usize) = .empty;
        var text: ?[]const u8 = null;
        var runs: std.ArrayList(Run) = .empty;
        var ranges: ?[]u8 = null;
        var others: std.ArrayList(usize) = .empty;
        var child = node + 1;
        while (child < nodes[node].subtree_end) : (child = nodes[child].subtree_end) {
            const own = nodes[child].record.framing;
            switch (own.tag) {
                67 => text = own.payload,
                68 => {
                    if (own.payload.len % 8 != 0) return error.UnsupportedInsertRecord;
                    var at: usize = 0;
                    while (at < own.payload.len) : (at += 8) try runs.append(a, .{ .at = std.mem.readInt(u32, own.payload[at..][0..4], .little), .id = std.mem.readInt(u32, own.payload[at + 4 ..][0..4], .little) });
                },
                // Lines name places on the page. Cells keep theirs, as their width stays.
                69 => if (place.nested) try others.append(a, child),
                70 => ranges = try a.dupe(u8, own.payload),
                71 => try controls.append(a, child),
                93 => {}, // Memos stay behind.
                else => try others.append(a, child),
            }
        }
        var kept: std.ArrayList(usize) = .empty;
        var cuts: std.ArrayList(Cut) = .empty;
        var words: std.ArrayList(u8) = .empty;
        var present: u32 = 0;
        var next: usize = 0;
        if (text) |bytes| {
            var at: usize = 0;
            while (at + 2 <= bytes.len) {
                const code = std.mem.readInt(u16, bytes[at..][0..2], .little);
                const size: usize = switch (code) {
                    1...9, 11, 12, 14...23 => 16,
                    else => 2,
                };
                if (size > bytes.len - at) return error.UnexpectedEnd;
                var cut = false;
                switch (code) {
                    1...3, 11, 12, 14...18, 21...23 => {
                        if (next == controls.items.len) return error.UnsupportedInsertRecord;
                        const control = controls.items[next];
                        next += 1;
                        const id = nodes[control].record.value.control_header.id;
                        if (id != std.mem.readInt(u32, bytes[at + 2 ..][0..4], .little)) return error.UnsupportedInsertRecord;
                        if (id == rules.form_id) return error.UnsupportedInsertForm;
                        if (!self.host.notes and @import("../body/note_control.zig").kind(id) != null) return error.UnsupportedInsertNote;
                        // A cell or a box may set columns of its own.
                        cut = id == memo or (!place.nested and std.mem.indexOfScalar(u32, &settings, id) != null);
                        if (code == 3) try fields.append(a, cut);
                        if (!cut) try kept.append(a, control);
                    },
                    4 => cut = fields.pop() orelse return error.UnsupportedInsertField,
                    else => {},
                }
                if (cut) {
                    try cuts.append(a, .{ .at = @intCast(at / 2), .units = 8 });
                } else {
                    if (code < 32 and code != 13) present |= @as(u32, 1) << @intCast(code);
                    try words.appendSlice(a, bytes[at..][0..size]);
                }
                at += size;
            }
        }
        if (next != controls.items.len) return error.UnsupportedInsertRecord;

        const stored = nodes[node].record.framing.payload;
        const plain = Header.instance_id_offset + 4;
        if (stored.len < plain) return error.UnexpectedEnd;
        // Later versions end the header with a mark for merged changes.
        const head = try a.alloc(u8, if (self.merge.version.raw < 0x05000302) plain else @max(stored.len, plain + 2));
        @memset(head, 0);
        @memcpy(head[0..@min(head.len, stored.len)], stored[0..@min(head.len, stored.len)]);
        const count = std.mem.readInt(u32, head[Header.character_count_offset..][0..4], .little);
        var units = count & ~@as(u32, last_of_list);
        for (cuts.items) |cut| units = std.math.sub(u32, units, cut.units) catch return error.UnsupportedInsertRecord;
        std.mem.writeInt(u32, head[Header.character_count_offset..][0..4], units | if (place.nested) count & last_of_list else 0, .little);
        if (cuts.items.len != 0) {
            const mask = std.mem.readInt(u32, head[Header.control_mask_offset..][0..4], .little);
            std.mem.writeInt(u32, head[Header.control_mask_offset..][0..4], mask & present, .little);
        }
        try self.number(head, Header.para_shape_id_offset, u16, Merge.paragraph);
        head[Header.style_id_offset] = try self.merge.style(head[Header.style_id_offset]);
        if (!place.nested) {
            // The page and the columns are those of this document.
            head[Header.break_flags_offset] &= if (self.host.nested) 0 else ~@as(u8, 3);
            if (place.new_page) head[Header.break_flags_offset] |= 4;
            std.mem.writeInt(u16, head[Header.line_segment_count_offset..][0..2], 0, .little);
        }
        var shapes: std.ArrayList(u8) = .empty;
        for (runs.items, 0..) |run, index| {
            const at = moved(cuts.items, run.at);
            // Only the last of the runs that now begin at one place shows.
            if (index + 1 < runs.items.len and moved(cuts.items, runs.items[index + 1].at) == at) continue;
            var bytes: [8]u8 = undefined;
            std.mem.writeInt(u32, bytes[0..4], at, .little);
            std.mem.writeInt(u32, bytes[4..8], try self.merge.character(run.id), .little);
            try shapes.appendSlice(a, &bytes);
        }
        std.mem.writeInt(u16, head[Header.char_shape_count_offset..][0..2], std.math.cast(u16, shapes.items.len / 8) orelse return error.LimitExceeded, .little);
        if (ranges) |bytes| {
            if (bytes.len % 12 != 0) return error.UnsupportedInsertRecord;
            var at: usize = 0;
            while (at < bytes.len) : (at += 12) for ([_]usize{ 0, 4 }) |edge| {
                const place_of = bytes[at + edge ..][0..4];
                std.mem.writeInt(u32, place_of, moved(cuts.items, std.mem.readInt(u32, place_of, .little)), .little);
            };
        }

        try append(a, self.out, 66, level, head, self.limit);
        // A paragraph without text has no record for it.
        if (words.items.len > 2 or (words.items.len != 0 and cuts.items.len == 0)) try append(a, self.out, 67, level + 1, words.items, self.limit);
        if (shapes.items.len != 0) try append(a, self.out, 68, level + 1, shapes.items, self.limit);
        for (others.items) |other| if (nodes[other].record.framing.tag == 69) try self.raw(nodes[other].record.framing.raw);
        if (ranges) |bytes| try append(a, self.out, 70, level + 1, bytes, self.limit);
        for (kept.items) |control| try self.record(control);
        for (others.items) |other| if (nodes[other].record.framing.tag != 69) try self.record(other);
    }

    fn raw(self: *Copy, bytes: []const u8) !void {
        if (bytes.len > self.limit -| self.out.items.len) return error.LimitExceeded;
        try self.out.appendSlice(self.merge.a, bytes);
    }

    fn number(self: *Copy, payload: []u8, at: usize, comptime T: type, comptime map: anytype) !void {
        if (at + @sizeOf(T) > payload.len) return error.UnexpectedEnd;
        const wire = payload[at..][0..@sizeOf(T)];
        std.mem.writeInt(T, wire, try map(self.merge, std.mem.readInt(T, wire, .little)), .little);
    }

    /// Any record but a paragraph, with everything under it.
    fn record(self: *Copy, node: usize) anyerror!void {
        const a = self.merge.a;
        const nodes = self.tree.nodes;
        const framing = nodes[node].record.framing;
        var payload = try a.dupe(u8, framing.payload);
        try self.resources(node, payload);
        payload = try self.ending(node, payload);
        try append(a, self.out, framing.tag, framing.level, payload, self.limit);
        var fields: std.ArrayList(bool) = .empty;
        var child = node + 1;
        while (child < nodes[node].subtree_end) : (child = nodes[child].subtree_end) {
            if (nodes[child].record.value == .header) {
                try self.paragraph(child, &fields, .{ .nested = true });
                continue;
            }
            // Each list holds a text of its own.
            if (nodes[child].record.framing.tag == 72) {
                if (fields.items.len != 0) return error.UnsupportedInsertField;
            }
            try self.record(child);
        }
        if (fields.items.len != 0) return error.UnsupportedInsertField;
    }

    fn ending(self: *Copy, node: usize, payload: []u8) ![]u8 {
        const from = self.merge.source.header.version();
        const tail = @import("document_insert_tail.zig");
        const result = switch (self.tree.nodes[node].record.framing.tag) {
            76 => try tail.drawing(self.merge.a, payload, (try self.style(node, payload) orelse return payload).fill, from, self.merge.version, self.instance.*),
            85 => try tail.picture(self.merge.a, payload, from, self.merge.version, self.instance.*),
            71, 72 => return self.noteEnding(node, payload),
            else => return payload,
        };
        if (result.len > payload.len) self.instance.* = std.math.add(u32, self.instance.*, 1) catch return error.LimitExceeded;
        return result;
    }

    fn noteEnding(self: *Copy, node: usize, payload: []u8) ![]u8 {
        const note = @import("../body/note_control.zig");
        const nodes = self.tree.nodes;
        const list = nodes[node].record.framing.tag == 72;
        const control = nodes[if (list) nodes[node].parent orelse return payload else node].record.value;
        if (control != .control_header or note.kind(control.control_header.id) == null) return payload;
        const profile = note.Profile.of(self.merge.version) orelse return payload;
        return @import("document_insert_notes.zig").fit(self.merge.a, payload, if (list) profile.list_size else profile.control_size);
    }

    /// The line and the fill of a drawing. Pictures and groups have none.
    fn style(self: *Copy, node: usize, payload: []const u8) !?@import("../body/drawing_style.zig").Style {
        const component = try @import("../body/shape_component.zig").Component.parse(payload, try @import("../body/shape_validation.zig").componentLayout(self.tree, node));
        if (!@import("../body/drawing_style_validation.zig").supports(component.id)) return null;
        return try @import("../body/drawing_style.zig").Style.parseWithTail(component.extra, .observed13, .fill_only);
    }

    fn resources(self: *Copy, node: usize, payload: []u8) !void {
        const nodes = self.tree.nodes;
        switch (nodes[node].record.framing.tag) {
            71 => {
                const id = nodes[node].record.value.control_header.id;
                if (@import("../body/object_common.zig").supports(id)) {
                    if (self.host.nested and !self.host.notes and nodes[nodes[node].parent.?].parent == null) {
                        // A box or a header has no page to place an object on. A cell keeps them.
                        if (payload.len < 8) return error.UnexpectedEnd;
                        payload[4] |= 1;
                    }
                    try self.identity(payload, 36);
                } else if (@import("../body/field_start.zig").supports(id)) {
                    const command = (try @import("../body/field_start.zig").Properties.parse(payload[4..])).command;
                    try self.identity(payload, 11 + command.len);
                } else if (id == rules.id("tcps")) {
                    const parsed = try @import("../body/char_overlap.zig").Properties.parse(payload[4..], .full);
                    const shapes = payload[payload.len - parsed.extra.len - parsed.attributes.?.shapes.count() * 4 ..];
                    for (0..parsed.attributes.?.shapes.count()) |index| {
                        const wire = shapes[index * 4 ..][0..4];
                        const shape = std.mem.readInt(u32, wire, .little);
                        if (shape != 0xffffffff) std.mem.writeInt(u32, wire, try self.merge.character(shape), .little);
                    }
                } else if (id == rules.id("tdut")) {
                    const parsed = try @import("../body/ruby.zig").Properties.parse(payload[4..]);
                    const wire = payload[payload.len - parsed.extra.len - 8 ..][0..4];
                    const own = std.mem.readInt(u32, wire, .little);
                    if (own < 256) std.mem.writeInt(u32, wire, try self.merge.style(@intCast(own)), .little);
                }
            },
            72 => {
                const owner = nodes[node].parent orelse return;
                const table = nodes[owner].record.value;
                if (table != .control_header or table.control_header.id != rules.table_id) return;
                // Lists before the table record are captions.
                for (nodes[owner + 1 .. node]) |before| {
                    if (before.parent == owner and before.record.framing.tag == 77) return self.number(payload, 32, u16, Merge.border);
                }
            },
            76 => {
                const parsed = try self.style(node, payload) orelse return;
                if (try @import("document_insert_docinfo.zig").fillImage(payload, parsed.fill)) |at| try self.number(payload, at, u16, Merge.binary);
            },
            77 => {
                if (payload.len < 18) return error.UnexpectedEnd;
                const rows = std.mem.readInt(u16, payload[4..6], .little);
                const at = 18 + @as(usize, rows) * 2;
                try self.number(payload, at, u16, Merge.border);
                if (payload.len < at + 4) return;
                const zones = std.mem.readInt(u16, payload[at + 2 ..][0..2], .little);
                for (0..zones) |zone| try self.number(payload, at + 4 + zone * 10 + 8, u16, Merge.border);
            },
            84 => try self.number(payload, if (payload.len == 24) 10 else 12, u16, Merge.binary),
            85 => try self.number(payload, 71, u16, Merge.binary),
            91, 98 => return error.UnsupportedInsertObject,
            else => {},
        }
    }

    /// Objects and fields that go by a number take one that is free here.
    fn identity(self: *Copy, payload: []u8, at: usize) !void {
        if (at + 4 > payload.len) return error.UnexpectedEnd;
        const wire = payload[at..][0..4];
        if (std.mem.readInt(u32, wire, .little) == 0) return;
        std.mem.writeInt(u32, wire, self.instance.*, .little);
        self.instance.* = std.math.add(u32, self.instance.*, 1) catch return error.LimitExceeded;
    }
};

fn moved(cuts: []const Cut, at: u32) u32 {
    var result = at;
    for (cuts) |cut| if (cut.at < at) {
        result -= @min(cut.units, at - cut.at);
    };
    return result;
}

/// The first number above those of the objects and fields in these sections.
pub fn nextInstance(decoded: []const []u8) !u32 {
    var maximum: u32 = 0;
    for (decoded) |raw| {
        var records = @import("../record.zig").Iterator.init(raw, .{});
        while (try records.next()) |item| {
            if (item.tag != 71) continue;
            const header = @import("../body/control_header.zig").Header.parse(item.payload) catch continue;
            if (@import("../body/object_common.zig").supports(header.id)) {
                if (item.payload.len >= 40) maximum = @max(maximum, std.mem.readInt(u32, item.payload[36..40], .little));
            } else if (@import("../body/field_start.zig").supports(header.id)) {
                maximum = @max(maximum, (@import("../body/field_start.zig").Properties.parse(header.properties) catch continue).instance_id);
            }
        }
    }
    return std.math.add(u32, maximum, 1) catch error.LimitExceeded;
}
