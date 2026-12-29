//! 구역의 문단과 제어 문자를 HWPX의 문단으로 적는다.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const names = @import("names.zig");
const Losses = @import("losses.zig").Losses;
const Table = @import("doc_info.zig").Table;
const body = @import("../hwp5/body/reader.zig");
const Tree = @import("../hwp5/body/tree.zig").Tree;
const rules = @import("../hwp5/body/control_rules.zig");
const Reader = @import("../binary/reader.zig").Reader;
const fields = @import("fields.zig");
const id = rules.id;
const proof = @import("proofreading.zig");

pub const parameter_options: @import("../hwp5/parameters/parser.zig").Options = .{ .header_layout = .observed6, .null_layout = .observed_empty };

pub const Shared = struct {
    inline_shadows: @import("inline_shadow.zig").Index = .{},
    /// 변환이 끝날 때까지 사는 메모리.
    a: std.mem.Allocator,
    table: *Table,
    losses: *Losses,
    masters: std.ArrayList(Out) = .empty,
    /// 짝이 되는 끝을 기다리는 필드.
    open: std.ArrayList(Field) = .empty,
    note_number: u32 = 0,
    presentation: @import("document_settings.zig").PresentationLayouts = .{},
    memos: @import("memo_lists.zig").Index = .{},
    /// DocInfo의 바이너리 순번마다 꾸러미의 이름. 쓰인 OLE는 여기서 표시한다.
    ole: []bool,
    source: *const @import("../hwp5/text_source.zig").Source,
    /// OLE 안에 있던 차트의 XML. 이름은 순서대로 chart1.xml부터다.
    charts: std.ArrayList([]const u8) = .empty,
};
const Field = struct { id: u32, instance: u32, local: ?u32 = null, paragraph: ?u32 = null };

pub const Writer = struct {
    shared: *Shared,
    out: *Out,
    tree: *const Tree,
    in_memo: bool = false,
    field_base: usize = 0,

    pub fn section(shared: *Shared, out: *Out, tree: *const Tree) !void {
        var self: Writer = .{ .shared = shared, .out = out, .tree = tree };
        shared.open.clearRetainingCapacity();
        try out.raw(@import("package.zig").declaration ++ "<hs:sec" ++ @import("package.zig").name_spaces ++ ">");
        var node: usize = 0;
        var paragraph: u32 = 0;
        while (node < tree.nodes.len) : (node = tree.nodes[node].subtree_end) {
            if (tree.nodes[node].record.value != .header) continue;
            shared.losses.paragraph = paragraph;
            try self.paragraphAt(node);
            paragraph += 1;
        }
        try self.finishFields();
        shared.losses.paragraph = null;
        try out.raw("</hs:sec>");
    }

    fn finishFields(self: *Writer) !void {
        // Keep a start without inventing a range. In particular, the last
        // field in a table cell cannot be closed by a mark in the body.
        for (self.shared.open.items[self.field_base..]) |field| {
            if (field.id == id("%clk")) {
                const saved = self.shared.losses.paragraph;
                defer self.shared.losses.paragraph = saved;
                self.shared.losses.paragraph = field.paragraph;
                self.shared.losses.unclosed_click_count += 1;
                try self.lose(.unknown_field);
            }
        }
    }

    pub fn lose(self: *Writer, kind: @import("losses.zig").Kind) !void {
        try self.shared.losses.add(kind);
    }

    /// `parent` 아래에서 `list` 뒤에 이어지는 문단들.
    pub fn list(self: *Writer, parent: usize, header: usize, element: List) anyerror!void {
        const view = try self.tree.nodes[header].record.value.list_header.view(.observed8);
        const bits = view.attributes;
        const lists = names;
        try self.out.print("<hp:subList id=\"\" textDirection=\"{s}\" lineWrap=\"{s}\" vertAlign=\"{s}\" linkListIDRef=\"0\" linkListNextIDRef=\"0\" textWidth=\"{d}\" textHeight=\"{d}\" hasTextRef=\"{d}\" hasNumRef=\"{d}\">", .{
            lists.at(&names.directions, bits & 7), lists.at(&names.line_wraps, bits >> 3 & 3), lists.at(&names.list_aligns, bits >> 5 & 3), element.width, element.height, @intFromBool(element.text_reference), @intFromBool(element.number_reference),
        });
        const outer = self.field_base;
        self.field_base = self.shared.open.items.len;
        defer {
            self.shared.open.shrinkRetainingCapacity(self.field_base);
            self.field_base = outer;
        }
        var node = self.tree.nodes[header].subtree_end;
        var count: usize = 0;
        while (node < self.tree.nodes[parent].subtree_end) : (node = self.tree.nodes[node].subtree_end) switch (self.tree.nodes[node].record.value) {
            .header => {
                try self.paragraphAt(node);
                count += 1;
            },
            .list_header, .memo_list, .table => break,
            else => if (count != 0) break,
        };
        try self.finishFields();
        try self.out.raw("</hp:subList>");
    }
    pub const List = struct { width: u32 = 0, height: u32 = 0, text_reference: bool = false, number_reference: bool = false };

    /// 바로 아래 자식들 가운데 다음 목록.
    pub fn nextList(self: *const Writer, parent: usize, after: usize) ?usize {
        var node = after;
        while (node < self.tree.nodes[parent].subtree_end) : (node = self.tree.nodes[node].subtree_end)
            if (self.tree.nodes[node].record.value == .list_header) return node;
        return null;
    }
    pub fn child(self: *const Writer, parent: usize, tag: u10) ?usize {
        var node = parent + 1;
        while (node < self.tree.nodes[parent].subtree_end) : (node = self.tree.nodes[node].subtree_end)
            if (self.tree.nodes[node].record.framing.tag == tag) return node;
        return null;
    }
    pub fn payload(self: *const Writer, node: usize) []const u8 {
        return self.tree.nodes[node].record.framing.payload;
    }

    fn paragraphAt(self: *Writer, node: usize) anyerror!void {
        const out = self.out;
        const header = self.tree.nodes[node].record.value.header;
        try out.print("<hp:p id=\"{d}\" paraPrIDRef=\"{d}\" styleIDRef=\"{d}\" pageBreak=\"{d}\" columnBreak=\"{d}\" merged=\"0\">", .{
            header.instance_id, header.para_shape_id, header.style_id, header.break_flags >> 2 & 1, header.break_flags >> 3 & 1,
        });
        var runs: Runs = .{ .writer = self };
        var segments: ?body.Segments = null;
        var text: ?body.Text = null;
        var controls: std.ArrayList(usize) = .empty;
        var at = node + 1;
        while (at < self.tree.nodes[node].subtree_end) : (at = self.tree.nodes[at].subtree_end) switch (self.tree.nodes[at].record.value) {
            .text => |value| text = value,
            .char_runs => |value| runs.shapes = value,
            .line_segments => |value| segments = value,
            .range_tags => |value| runs.ranges = value,
            .control_header => try controls.append(self.shared.a, at),
            else => {},
        };
        if (text) |value| {
            var tokens = value.tokens();
            var next: usize = 0;
            while (try tokens.next()) |token| {
                const unit: u32 = @intCast(token.start_unit);
                switch (token.value) {
                    .text => |bytes| try runs.text(unit, bytes),
                    .control => |mark| switch (mark.kind) {
                        .extended => {
                            const index = self.match(controls.items, next, mark.data) orelse {
                                try runs.at(unit);
                                try self.lose(.unknown_control);
                                continue;
                            };
                            next = index + 1;
                            const control_node = controls.items[index];
                            const header_record = self.tree.nodes[control_node].record.value.control_header;
                            const alias = if (mark.code == 3 and self.tree.nodes[control_node].subtree_end == control_node + 1)
                                proof.fromBinary(value.raw[token.start_unit * 2 ..], header_record.id, header_record.properties)
                            else
                                null;
                            try self.extended(&runs, unit, mark.code, control_node, alias);
                        },
                        else => try self.simple(&runs, unit, mark),
                    },
                }
            }
        }
        try runs.finish(header.characterUnits());
        if (segments) |value| if (value.count() != 0) {
            try out.raw("<hp:linesegarray>");
            for (0..value.count()) |index| {
                const line = value.get(index).?;
                try out.print("<hp:lineseg textpos=\"{d}\" vertpos=\"{d}\" vertsize=\"{d}\" textheight=\"{d}\" baseline=\"{d}\" spacing=\"{d}\" horzpos=\"{d}\" horzsize=\"{d}\" flags=\"{d}\"/>", .{ line.start, line.y, line.height, line.text_height, line.baseline, line.spacing, line.x, line.width, line.flags });
            }
            try out.raw("</hp:linesegarray>");
        };
        try out.raw("</hp:p>");
    }

    /// 글자가 가리키는 제어는 순서대로 있다. 이름이 다르면 뒤에서 찾는다.
    fn match(self: *const Writer, controls: []const usize, next: usize, data: []const u8) ?usize {
        const wanted = if (data.len >= 4) std.mem.readInt(u32, data[0..4], .little) else 0;
        for (controls[next..], next..) |node, index| {
            const header = self.tree.nodes[node].record.value.control_header;
            if (header.id == wanted) return index;
            if (index == next and proof.supported(wanted) and header.id == id("%unk")) return index;
        }
        return if (next < controls.len) next else null;
    }

    fn simple(self: *Writer, runs: *Runs, unit: u32, mark: body.text.control.Control) !void {
        const out = self.out;
        switch (mark.code) {
            13 => {},
            4 => {
                try runs.at(unit);
                try runs.controlPen(unit);
                try self.fieldEnd(runs, mark.data);
            },
            8 => {
                try runs.inside(unit);
                const kind = std.mem.readInt(u32, mark.data[0..4], .little);
                try out.print("<hp:titleMark ignore=\"{d}\"/>", .{@intFromBool(kind == id("Mign"))});
            },
            9 => {
                try runs.inside(unit);
                try out.print("<hp:tab width=\"{d}\" leader=\"{d}\" type=\"{d}\"/>", .{ std.mem.readInt(u32, mark.data[0..4], .little), mark.data[4], mark.data[5] });
            },
            10 => {
                try runs.inside(unit);
                try out.raw("<hp:lineBreak/>");
            },
            24 => {
                try runs.inside(unit);
                // Hancom uses the model spelling for control 24.
                try out.raw("<hp:hypen/>");
            },
            30 => {
                try runs.inside(unit);
                try out.raw("<hp:nbSpace/>");
            },
            31 => {
                try runs.inside(unit);
                try out.raw("<hp:fwSpace/>");
            },
            else => try runs.at(unit),
        }
    }

    fn fieldEnd(self: *Writer, runs: *Runs, data: []const u8) !void {
        const kind = std.mem.readInt(u32, data[0..4], .little);
        const open = &self.shared.open;
        var index = open.items.len;
        while (index > self.field_base) {
            index -= 1;
            const same = open.items[index].id == kind;
            if (!same and index > self.field_base) continue;
            const field = if (same) open.orderedRemove(index) else open.pop().?;
            try runs.bare();
            return self.out.print("<hp:ctrl><hp:fieldEnd beginIDRef=\"{d}\" fieldid=\"{d}\"/></hp:ctrl>", .{ field.instance, field.local orelse field.id });
        }
        try self.lose(.unknown_field);
    }

    fn extended(self: *Writer, runs: *Runs, unit: u32, code: u16, node: usize, alias: ?proof.Mark) anyerror!void {
        try runs.at(unit);
        try runs.controlPen(unit);
        const header = self.tree.nodes[node].record.value.control_header;
        const start = self.out.list.items.len;
        const depth = self.shared.open.items.len;
        const state = runs.*;
        self.control(runs, code, node, header.id, header.properties, alias) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => {
                // 읽지 못한 제어는 절반만 적지 않는다.
                self.out.list.shrinkRetainingCapacity(start);
                self.shared.open.shrinkRetainingCapacity(@min(depth, self.shared.open.items.len));
                runs.* = state;
                try self.lose(if (code == 11) .damaged_object else .damaged_control);
            },
        };
    }

    fn control(self: *Writer, runs: *Runs, code: u16, node: usize, kind: u32, properties: []const u8, alias: ?proof.Mark) anyerror!void {
        const out = self.out;
        if (runs.settings and kind != rules.section_id and kind != rules.column_id) try runs.closeRun();
        switch (kind) {
            rules.section_id => {
                try runs.bare();
                try @import("section.zig").write(self, node, properties);
                runs.settings = true;
                return;
            },
            rules.column_id => {
                try runs.bare();
                try out.raw("<hp:ctrl>");
                try @import("section.zig").columns(out, properties);
                return out.raw("</hp:ctrl>");
            },
            rules.table_id, rules.drawing_id, rules.equation_id, rules.form_id => {
                try runs.bare();
                return @import("objects.zig").write(self, node, kind);
            },
            id("tcps") => {
                try runs.bare();
                return overlap(out, properties);
            },
            id("tdut") => {
                try runs.bare();
                const value = try @import("../hwp5/body/ruby.zig").Properties.parse(properties);
                try out.print("<hp:dutmal posType=\"{s}\" szRatio=\"{d}\" option=\"{d}\" styleIDRef=\"{d}\" align=\"{s}\"><hp:mainText>", .{ names.at(&names.ruby_places, value.position), value.size_ratio, value.option, value.style_number, names.at(&names.aligns, value.alignment) });
                try out.text(value.main_text);
                try out.raw("</hp:mainText><hp:subText>");
                try out.text(value.sub_text);
                return out.raw("</hp:subText></hp:dutmal>");
            },
            else => {},
        }
        if (code == 3) {
            try runs.bare();
            return self.fieldBegin(node, if (alias) |m| m.kind else kind, properties, if (alias) |m| m.order else null);
        }
        try runs.bare();
        const start = out.list.items.len;
        try out.raw("<hp:ctrl>");
        const inside = out.list.items.len;
        switch (kind) {
            id("head"), id("foot") => {
                const value = try @import("../hwp5/body/header_footer.zig").Properties.parse(properties);
                const name: []const u8 = if (kind == id("head")) "header" else "footer";
                const pages = [_][]const u8{ "BOTH", "EVEN", "ODD" };
                try out.print("<hp:{s} id=\"{d}\" applyPageType=\"{s}\">", .{ name, value.observedInstanceId() orelse 0, names.at(&pages, value.pageKind()) });
                if (self.nextList(node, node + 1)) |list_node| {
                    const view = try self.tree.nodes[list_node].record.value.list_header.view(.observed8);
                    const area = @import("../hwp5/body/header_footer.zig").Area.parse(view.extra) catch null;
                    try self.list(node, list_node, if (area) |size| .{ .width = size.width, .height = size.height, .text_reference = size.text_references != 0, .number_reference = size.number_references != 0 } else .{});
                }
                try out.print("</hp:{s}>", .{name});
            },
            id("fn  "), id("en  ") => {
                const name: []const u8 = if (kind == id("fn  ")) "footNote" else "endNote";
                const layout: @import("../hwp5/body/note_control.zig").Layout = if (properties.len >= 16) .observed16 else if (properties.len >= 12) .observed12 else .spec8;
                const value = try @import("../hwp5/body/note_control.zig").Properties.parse(properties, layout);
                try out.print("<hp:{s}", .{name});
                if (value.observed) |note| {
                    try out.print(" number=\"{d}\"", .{note.number});
                    if (note.prefix != 0) try out.print(" prefixChar=\"{d}\"", .{note.prefix});
                    if (note.suffix != 0) try out.print(" suffixChar=\"{d}\"", .{note.suffix});
                    if (note.instance_id) |instance| try out.print(" instId=\"{d}\"", .{instance});
                }
                try out.raw(">");
                if (self.nextList(node, node + 1)) |list_node| try self.list(node, list_node, .{});
                try out.print("</hp:{s}>", .{name});
            },
            id("atno") => {
                const value = try @import("../hwp5/body/number_control.zig").Auto.parse(properties);
                try out.print("<hp:autoNum num=\"{d}\" numType=\"{s}\">", .{ value.header.number, names.at(&names.auto_numbers, value.header.kind()) });
                try numberFormat(out, value.shape(), value.symbol, value.prefix, value.suffix, value.superscript());
                try out.raw("</hp:autoNum>");
            },
            id("nwno") => {
                const value = try @import("../hwp5/body/number_control.zig").Restart.parse(properties);
                try out.print("<hp:newNum num=\"{d}\" numType=\"{s}\"/>", .{ value.header.number, names.at(&names.auto_numbers, value.header.kind()) });
            },
            id("pgnp") => {
                const value = try @import("../hwp5/body/page_number.zig").Properties.parse(properties);
                try out.print("<hp:pageNum pos=\"{s}\" formatType=\"{s}\" sideChar=\"", .{ names.at(&names.page_positions, value.position()), names.number(value.shape()) });
                try out.unit(value.dash);
                try out.raw("\"/>");
            },
            id("pghd") => {
                const value = try @import("../hwp5/body/page_visibility.zig").Hide.parse(properties, if (properties.len >= 4) .observed32 else .spec16);
                try out.print("<hp:pageHiding hideHeader=\"{d}\" hideFooter=\"{d}\" hideMasterPage=\"{d}\" hideBorder=\"{d}\" hideFill=\"{d}\" hidePageNum=\"{d}\"/>", .{
                    value.attributes & 1, value.attributes >> 1 & 1, value.attributes >> 2 & 1, value.attributes >> 3 & 1, value.attributes >> 4 & 1, value.attributes >> 5 & 1,
                });
            },
            id("pgct") => {
                const value = try @import("../hwp5/body/page_visibility.zig").Parity.parse(properties);
                const sides = [_][]const u8{ "BOTH", "EVEN", "ODD" };
                try out.print("<hp:pageNumCtrl pageStartsOn=\"{s}\"/>", .{names.at(&sides, value.kind())});
            },
            id("bokm") => {
                try out.raw("<hp:bookmark name=\"");
                if (try self.dataName(node)) |name| try out.text(name);
                try out.raw("\"/>");
            },
            id("idxm") => {
                const value = try @import("../hwp5/body/index_mark.zig").Properties.parse(properties);
                try out.raw("<hp:indexmark><hp:firstKey>");
                try out.text(value.first);
                try out.raw("</hp:firstKey>");
                if (value.second.len != 0) {
                    try out.raw("<hp:secondKey>");
                    try out.text(value.second);
                    try out.raw("</hp:secondKey>");
                }
                try out.raw("</hp:indexmark>");
            },
            id("tcmt") => {
                try out.raw("<hp:hiddenComment id=\"\">");
                if (self.nextList(node, node + 1)) |list_node| try self.list(node, list_node, .{});
                try out.raw("</hp:hiddenComment>");
            },
            else => try self.lose(.unknown_control),
        }
        if (out.list.items.len == inside) return out.list.shrinkRetainingCapacity(start);
        try out.raw("</hp:ctrl>");
    }

    fn overlap(out: *Out, properties: []const u8) !void {
        const parsed = @import("../hwp5/body/char_overlap.zig").Properties;
        const value = parsed.parse(properties, .full) catch try parsed.parse(properties, .text_only);
        const attributes = value.attributes;
        const count = if (attributes) |found| found.shapes.count() else 0;
        try out.print("<hp:compose circleType=\"{s}\" charSz=\"{d}\" composeType=\"{s}\" charPrCnt=\"{d}\" composeText=\"", .{
            if (attributes) |found| names.at(&names.overlap_frames, found.border) else "CHAR", if (attributes) |found| found.inner_size else 0, if (attributes) |found| names.at(&names.overlap_kinds, found.expansion) else "OVERLAP", count,
        });
        try out.text(value.text);
        try out.raw("\">");
        for (0..count) |index| try out.print("<hp:charPr prIDRef=\"{d}\"/>", .{attributes.?.shapes.get(index).?.id});
        try out.raw("</hp:compose>");
    }

    /// 제어에 딸린 매개변수 묶음이 가진 이름.
    pub fn dataName(self: *Writer, node: usize) !?[]const u8 {
        const data = self.child(node, 87) orelse return null;
        const document = @import("../hwp5/parameters/parser.zig").Document.parse(self.shared.a, self.payload(data), parameter_options) catch return null;
        const found = @import("../hwp5/parameters/field_name.zig").fromDocument(document) catch return null;
        return found.field_name_utf16;
    }

    fn fieldBegin(self: *Writer, node: usize, kind: u32, properties: []const u8, order: ?u32) anyerror!void {
        const out = self.out;
        const value = try @import("../hwp5/body/field_start.zig").Properties.parse(properties);
        const memo = try @import("../hwp5/body/memo_field.zig").fromField(kind, value);
        // A MEMO without its subList is unsafe to hand to a reader.
        // Keep the raw command as an unknown field when unresolved.
        const target = if (memo != null and !self.in_memo and memo.?.index != null)
            try self.shared.memos.find(self.shared.losses.a, self.shared.source, self.shared.losses.section.?, self.tree, memo.?.index.?)
        else
            null;
        const field_name: ?[]const u8 = if (memo == null) names.field(kind) else if (target != null) "MEMO" else null;
        const name = field_name orelse {
            try self.shared.open.append(self.shared.a, .{ .id = kind, .instance = value.instance_id });
            try self.lose(.unknown_field);
            return self.unknownField(kind, value);
        };
        const stored = if (memo != null) id("%%me") else kind;
        const extras = @import("field_extras.zig");
        const extra: extras.Extra = blk: {
            if (kind != id("%clk") and kind != id("%xrf")) break :blk .none;
            const data = self.child(node, 87) orelse break :blk .none;
            var doc = @import("../hwp5/parameters/parser.zig").Document.parse(self.shared.a, self.payload(data), parameter_options) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => break :blk .none,
            };
            defer doc.deinit(self.shared.a);
            break :blk try extras.read(self.shared.a, doc, kind, value.instance_id);
        };
        const local = if (extra == .local) extra.local else null;
        try self.shared.open.append(self.shared.a, .{ .id = stored, .instance = value.instance_id, .local = local, .paragraph = self.shared.losses.paragraph });
        try out.print("<hp:ctrl><hp:fieldBegin id=\"{d}\" type=\"{s}\" name=\"", .{ value.instance_id, name });
        if (try self.dataName(node)) |label| try out.text(label);
        const index: i64 = if (memo) |reference| reference.index orelse -1 else if (order) |n| n else -1;
        try out.print("\" editable=\"{d}\" dirty=\"{d}\" zorder=\"{d}\" fieldid=\"{d}\"{s}>", .{ value.attributes & 1, @intFromBool(value.modified()), index, local orelse stored, if (extra == .tag and extra.tag.empty_attribute) " metaTag=\"\"" else "" });
        if (memo == null) {
            try fields.parameters(self.shared.a, out, kind, value, if (extra == .fixed) extra.fixed else null);
            if (extra == .tag) {
                try out.raw("<hp:metaTag>");
                try out.text(extra.tag.text);
                try out.raw("</hp:metaTag>");
            }
        } else {
            try fields.memo(self.shared.a, out, value, @intCast(index));
            const row = target.?;
            // A nested memo must never evict the tree currently being read.
            // Isolate the list's field stack from its anchor in the body.
            const outer = self.shared.open;
            self.shared.open = .empty;
            defer self.shared.open = outer;
            var inner: Writer = .{ .shared = self.shared, .out = out, .tree = row.tree, .in_memo = true };
            try inner.list(row.parent, row.list, .{});
        }
        try out.raw("</hp:fieldBegin></hp:ctrl>");
    }
    /// 이름을 모르는 필드는 자리와 명령만 옮긴다.
    fn unknownField(self: *Writer, kind: u32, value: @import("../hwp5/body/field_start.zig").Properties) !void {
        try self.out.print("<hp:ctrl><hp:fieldBegin id=\"{d}\" type=\"UNKNOWN\" name=\"\" editable=\"{d}\" dirty=\"{d}\" zorder=\"-1\" fieldid=\"{d}\">", .{ value.instance_id, value.attributes & 1, @intFromBool(value.modified()), kind });
        try fields.parameters(self.shared.a, self.out, kind, value, null);
        try self.out.raw("</hp:fieldBegin></hp:ctrl>");
    }
};

pub fn numberFormat(out: *Out, shape: u8, symbol: u16, prefix: u16, suffix: u16, superscript: bool) !void {
    try out.print("<hp:autoNumFormat type=\"{s}\" userChar=\"", .{names.number(shape)});
    try out.unit(symbol);
    try out.raw("\" prefixChar=\"");
    try out.unit(prefix);
    try out.raw("\" suffixChar=\"");
    try out.unit(suffix);
    try out.print("\" supscript=\"{d}\"/>", .{@intFromBool(superscript)});
}

/// 글자 모양과 형광펜이 바뀌는 자리마다 글을 나눈다.
const Runs = struct {
    writer: *Writer,
    shapes: ?body.Runs = null,
    ranges: ?body.Ranges = null,
    index: usize = 0,
    run: bool = false,
    inner: bool = false,
    control: bool = false,
    /// 구역 설정이 있는 런은 글과 나눈다.
    settings: bool = false,
    pen: ?u32 = null,

    fn shape(self: *const Runs, index: usize) u32 {
        const shapes = self.shapes orelse return 0;
        return if (shapes.get(index)) |row| row.char_shape_id else 0;
    }
    fn boundary(self: *const Runs) u32 {
        const shapes = self.shapes orelse return std.math.maxInt(u32);
        return if (shapes.get(self.index + 1)) |row| row.start else std.math.maxInt(u32);
    }
    fn openRun(self: *Runs) !void {
        if (self.run) return;
        try self.writer.out.print("<hp:run charPrIDRef=\"{d}\">", .{self.shape(self.index)});
        self.run = true;
    }
    fn closeText(self: *Runs) !void {
        if (!self.inner) return;
        try self.writer.out.raw("</hp:t>");
        self.inner = false;
    }
    fn closeRun(self: *Runs) !void {
        if (!self.run) return;
        try self.closeText();
        if (self.control and !self.settings) try self.writer.out.raw("<hp:t/>");
        try self.writer.out.raw("</hp:run>");
        self.run = false;
        self.control = false;
        self.settings = false;
    }
    /// `unit`에 맞는 글자 모양의 런을 연다.
    fn at(self: *Runs, unit: u32) !void {
        while (self.boundary() <= unit) {
            // A single highlight can span several character styles.
            if (self.run and self.pen != null and self.penColor(self.boundary()) != self.pen) try self.penEnd();
            try self.closeRun();
            self.index += 1;
        }
    }
    fn bare(self: *Runs) !void {
        try self.openRun();
        try self.closeText();
        self.control = true;
    }
    fn inside(self: *Runs, unit: u32) !void {
        try self.at(unit);
        if (self.settings) try self.closeRun();
        try self.openRun();
        if (!self.inner) try self.writer.out.raw("<hp:t>");
        self.inner = true;
        self.control = false;
        try self.penAt(unit);
    }
    fn penEnd(self: *Runs) !void {
        if (self.pen == null) return;
        if (!self.inner) try self.writer.out.raw("<hp:t>");
        self.inner = true;
        try self.writer.out.raw("<hp:markpenEnd/>");
        self.pen = null;
    }
    // A range may start on the control token itself, before any hp:t.
    // Keep that marker as a sibling of the table or field.
    fn controlPen(self: *Runs, unit: u32) !void {
        const wanted = self.penColor(unit);
        if (wanted == self.pen) return;
        try self.openRun();
        try self.penEnd();
        try self.closeText();
        if (wanted) |color| try self.penBegin(color);
    }
    fn penAt(self: *Runs, unit: u32) !void {
        const wanted = self.penColor(unit);
        if (wanted == self.pen) return;
        try self.penEnd();
        if (wanted) |color| try self.penBegin(color);
    }
    fn penBegin(self: *Runs, color: u32) !void {
        try self.writer.out.raw("<hp:markpenBegin color=\"");
        try self.writer.out.color(color);
        try self.writer.out.raw("\"/>");
        self.pen = color;
    }
    fn penColor(self: *const Runs, unit: u32) ?u32 {
        const ranges = self.ranges orelse return null;
        for (0..ranges.count()) |index| {
            const range = ranges.get(index).?;
            if (range.kind() == 2 and range.start <= unit and unit < range.end) return range.data();
        }
        return null;
    }
    fn penBoundary(self: *const Runs, unit: u32) u32 {
        const ranges = self.ranges orelse return std.math.maxInt(u32);
        var next: u32 = std.math.maxInt(u32);
        for (0..ranges.count()) |index| {
            const range = ranges.get(index).?;
            if (range.kind() != 2) continue;
            if (range.start > unit) next = @min(next, range.start);
            if (range.end > unit) next = @min(next, range.end);
        }
        return next;
    }
    fn text(self: *Runs, start: u32, bytes: []const u8) !void {
        var unit = start;
        const end = start + @as(u32, @intCast(bytes.len / 2));
        while (unit < end) {
            try self.inside(unit);
            const stop = @max(@min(end, self.boundary(), self.penBoundary(unit)), unit + 1);
            try self.writer.out.text(bytes[(unit - start) * 2 .. (stop - start) * 2]);
            unit = stop;
        }
    }
    fn finish(self: *Runs, units: u32) !void {
        const mark = units -| 1;
        if (self.pen != null) try self.openRun();
        try self.penEnd();
        if (self.settings) try self.closeRun();
        try self.at(mark);
        if (!self.run and units == 1) {
            if (self.ranges) |ranges| if (ranges.count() == 1) {
                const markpen = ranges.get(0).?;
                if (markpen.kind() == 2 and markpen.start == 0 and markpen.end == 0) {
                    try self.inside(0);
                    try self.penBegin(markpen.data());
                    try self.penEnd();
                }
            };
        }
        if (!self.run) {
            // 빈 문단이나 문단 끝에서 바뀐 글자 모양도 줄 높이를 정한다.
            try self.writer.out.print("<hp:run charPrIDRef=\"{d}\"/>", .{self.shape(self.index)});
            return;
        }
        try self.closeRun();
    }
};
