//! Table parameters and the classic section presentation. The schemas for
//! direct owners stay in hwp5/edit. Never import an arbitrary parameter set.
const std = @import("std");
const body = @import("body.zig");
const src = @import("hwp5_source.zig");
const B = src.Buffer;
const N = src.Node;
const S = src.Str;
const Out = @import("xml_out.zig").Out;
const Document = @import("../hwp5/parameters/parser.zig").Document;
const Info = @import("hwp5_info.zig").Info;
const xml = @import("../hwpx/document_xml.zig");
pub const Owner = enum { table, section };

pub fn toXml(w: *body.Writer, owner: usize, kind: Owner) !void {
    const first = w.child(owner, 87) orelse return;
    const data = w.payload(first);
    var at = w.tree.nodes[first].subtree_end;
    while (at < w.tree.nodes[owner].subtree_end) : (at = w.tree.nodes[at].subtree_end)
        if (w.tree.nodes[at].record.framing.tag == 87) return w.shared.losses.add(.formatting);
    var doc = parse(w.shared.a, data) catch |err| {
        if (err == error.OutOfMemory) return err;
        return w.shared.losses.add(.formatting);
    };
    defer doc.deinit(w.shared.a);
    const ok = switch (kind) {
        .table => try tableXml(w.out, doc),
        .section => try presentationXml(w.out, doc, data),
    };
    if (!ok) return w.shared.losses.add(.formatting);
    if (kind == .section and doc.nodes[1].value.set.count == 6) {
        const section = w.shared.losses.section orelse return w.shared.losses.add(.formatting);
        if (section >= 1024) return w.shared.losses.add(.formatting);
        w.shared.presentation.expanded.set(section);
    }
}

pub fn parse(a: std.mem.Allocator, data: S) !Document {
    var options = body.parameter_options;
    options.max_depth = 4;
    options.max_nodes = 48;
    return Document.parse(a, data, options);
}

fn tableXml(out: *Out, doc: Document) !bool {
    const open = "<hp:parameterset cnt=\"1\" name=\"539\">";
    if (doc.nodes.len == 2) {
        const name = @import("../hwp5/edit/control_data_names.zig").name(doc, .table) catch return false;
        if (name.len == 0 or name.len > 2 * 32767) return false;
        try out.raw(open ++ "<hp:stringParam name=\"16384\">");
        try out.text(name);
        try out.raw("</hp:stringParam></hp:parameterset>");
        return true;
    }
    @import("../hwp5/edit/control_data_object_metadata.zig").validate(doc, .table) catch return false;
    try out.print(open ++ "<hp:listParam cnt=\"{d}\" name=\"578\">", .{doc.nodes.len - 2});
    for (doc.nodes[2..]) |v|
        try out.print("<hp:integerParam name=\"{d}\">{d}</hp:integerParam>", .{ v.item_id.?, @as(i32, @bitCast(v.value.integer)) });
    try out.raw("</hp:listParam></hp:parameterset>");
    return true;
}

pub fn scalar(n: *const N) ?S {
    const v = n.child orelse return null;
    if (v.element != null or v.next != null or v.text.len == 0) return null;
    return v.text;
}

fn tableData(b: *B, n: *const N) !bool {
    if (n.fields.len != 2 or !src.eq(n.value("cnt", ""), "1") or !src.eq(n.value("name", ""), "539")) return false;
    const item = n.child orelse return false;
    if (item.next != null) return false;
    if (item.element.?.is(xml.paragraph_uri, "stringParam")) {
        if (!src.eq(item.value("name", ""), "16384") or item.fields.len != 1) return false;
        const name = scalar(item) orelse return false;
        if (name.len > 3 * 32767 or (std.unicode.calcUtf16LeLen(name) catch return false) > 32767) return false;
        try b.add(try @import("../hwp5/edit/click_field_records.zig").nameData(b.a, name));
        return true;
    }
    if (!item.element.?.is(xml.paragraph_uri, "listParam") or item.fields.len != 2 or !src.eq(item.value("name", ""), "578")) return false;
    const count = item.int(u16, "cnt", 0);
    if (count != 11 and count != 13) return false;
    try header(b, 0x242, count);
    var cur = item.child;
    for (0..count) |_| {
        const child = cur orelse return false;
        if (!child.element.?.is(xml.paragraph_uri, "integerParam") or child.fields.len != 1) return false;
        const id = child.int(u16, "name", 0);
        const v = std.fmt.parseInt(i32, scalar(child) orelse return false, 10) catch return false;
        const small = count == 13 and id == 0x4008;
        if (small and std.math.cast(i8, v) == null) return false;
        try integer(b, id, if (small) 2 else 4, @bitCast(v));
        cur = child.next;
    }
    if (cur != null) return false;
    // Validate all IDs, uniqueness, wire types and reserved fields before emitting.
    var doc = try parse(b.a, b.bytes());
    defer doc.deinit(b.a);
    @import("../hwp5/edit/control_data_object_metadata.zig").validate(doc, .table) catch return false;
    return true;
}

pub fn header(b: *B, id: u16, count: u16) !void {
    for ([_]u16{ 0x021b, 1, 0, id, 0x8000, id, count, 0 }) |word| try b.word(word);
}
pub fn integer(b: *B, id: u16, kind: u16, val: u32) !void {
    try b.word(id);
    try b.word(kind);
    try b.long(val);
}

pub fn toHwp(out: *B, info: *Info, node: *const N, level: u10, kind: Owner) !void {
    const tag: S = if (kind == .table) "parameterset" else "presentation";
    const n = node.find(tag) orelse return;
    if (node.count(tag) != 1 or !n.element.?.is(xml.paragraph_uri, tag)) return info.losses.add(.formatting);
    var b = B{ .a = out.a };
    const ok = switch (kind) {
        .table => try tableData(&b, n),
        .section => try presentationData(&b, n, if (info.losses.section) |k| k < 1024 and info.settings.presentation.expanded.isSet(k) else false),
    };
    if (!ok) return info.losses.add(.formatting);
    try out.record(87, level, b.bytes());
}

// Observed classic two-stop linear fill, without sound or transition.
// The remaining presentation fields have no general mapping. Require a
// byte-exact reconstruction before claiming that an HWP record fits it.
const Gradient = struct {
    colors: [2]u32,
    angle: u32,
    x: u32,
    y: u32,
    step: u32,
    center: u32,

    fn valid(g: Gradient) bool {
        return g.angle <= 360 and g.x <= 100 and g.y <= 100 and g.step <= 255 and g.center <= 100 and
            g.colors[0] <= 0xffffff and g.colors[1] <= 0xffffff;
    }
    // Newer producers reverse the fill items and leave the implicit
    // two-stop positions empty. Only accept this complete default envelope.
    fn expanded(g: Gradient, b: *B) !void {
        try header(b, 0x219, 6);
        try integer(b, 0x4004, 9, 0);
        try integer(b, 0x4005, 9, 0);
        try integer(b, 0x4003, 5, 0);
        try integer(b, 0x4002, 5, 1);
        try integer(b, 0x4000, 9, 0);
        for ([_]u16{ 0x266, 0x8000, 0x266, 14, 0 }) |word| try b.word(word);
        try integer(b, 0x400b, 6, 0);
        try integer(b, 0x400a, 6, g.center);
        try g.array(b, 0x4009, true);
        try g.array(b, 0x4008, true);
        try integer(b, 0x4007, 5, 2);
        try integer(b, 0x4006, 5, g.step);
        try integer(b, 0x4005, 5, g.y);
        try integer(b, 0x4004, 5, g.x);
        try integer(b, 0x4003, 5, g.angle);
        try integer(b, 0x4002, 5, 1);
        try integer(b, 0x4001, 9, 4);
        try integer(b, 0x402f, 6, 0);
        try integer(b, 0x4031, 6, 0);
        try integer(b, 0x4030, 6, 1);
    }
    fn array(g: Gradient, b: *B, id: u16, implicit: bool) !void {
        for ([_]u16{ id, 0x8001, 10, 0 }) |word| try b.word(word);
        for (0..10) |i| {
            try b.word(5);
            const position: u32 = if (!implicit and i == 1) 100 else 0;
            try b.long(if (id == 0x4008 and i < 2) g.colors[i] else position);
        }
    }
    fn encode(g: Gradient, b: *B) !void {
        try header(b, 0x219, 3);
        for ([_]u16{ 0x266, 0x8000, 0x266, 15, 0 }) |word| try b.word(word);
        try integer(b, 0x4001, 9, 4);
        try integer(b, 0x4002, 5, 1);
        try integer(b, 0x4004, 5, g.x);
        try integer(b, 0x4005, 5, g.y);
        try integer(b, 0x4003, 5, g.angle);
        try integer(b, 0x4006, 5, g.step);
        try integer(b, 0x4007, 5, 2);
        try integer(b, 0x400a, 6, g.center);
        try g.array(b, 0x4008, false);
        try g.array(b, 0x4009, false);
        for ([_]u16{ 0x401e, 0x8002, 0 }) |word| try b.word(word);
        try integer(b, 0x4024, 5, 5);
        try integer(b, 0x4020, 5, 0);
        try integer(b, 0x4022, 2, 0);
        try integer(b, 0x4021, 2, 0);
        try integer(b, 0x4000, 9, 0);
        try integer(b, 0x4002, 9, 1);
    }
};

fn presentationXml(out: *Out, doc: Document, data: S) !bool {
    @import("../hwp5/edit/control_data_presentation.zig").validate(doc) catch return false;
    const expanded = doc.nodes[1].value.set.count == 6;
    const missing = std.math.maxInt(u32);
    var g = Gradient{ .colors = @splat(missing), .angle = missing, .x = missing, .y = missing, .step = missing, .center = missing };
    for (doc.nodes, 0..) |v, i| {
        const parent = v.parent orelse continue;
        if (doc.nodes[parent].item_id != 0x0266) continue;
        switch (v.item_id.?) {
            0x4003 => g.angle = v.value.integer,
            0x4004 => g.x = v.value.integer,
            0x4005 => g.y = v.value.integer,
            0x4006 => g.step = v.value.integer,
            0x400a => g.center = v.value.integer,
            0x4008 => g.colors = .{ doc.nodes[i + 1].value.integer, doc.nodes[i + 2].value.integer },
            else => {},
        }
    }
    if (!g.valid()) return false;
    var b = B{ .a = out.a };
    defer b.data.deinit(b.a);
    if (expanded) try g.expanded(&b) else try g.encode(&b);
    if (!src.eq(b.bytes(), data)) return false;
    try out.print("<hp:presentation effect=\"none\" soundIDRef=\"\" invertText=\"1\" autoshow=\"0\" showtime=\"0\" applyto=\"WholeDoc\"><hc:fillBrush><hc:gradation type=\"LINEAR\" angle=\"{d}\" centerX=\"{d}\" centerY=\"{d}\" step=\"{d}\" colorNum=\"2\" stepCenter=\"{d}\" alpha=\"0\">", .{ g.angle, g.x, g.y, g.step, g.center });
    for (g.colors) |c| {
        try out.raw("<hc:color value=\"");
        try out.color(c);
        try out.raw("\"/>");
    }
    try out.raw("</hc:gradation></hc:fillBrush></hp:presentation>");
    return true;
}
fn singleCore(node: *const N, tag: S) ?*const N {
    const c = node.child orelse return null;
    if (c.next != null or !c.element.?.is(xml.core_uri, tag)) return null;
    return c;
}
fn presentationData(b: *B, n: *const N, expanded: bool) !bool {
    if (n.fields.len != 6 or !src.eq(n.value("effect", ""), "none") or !src.eq(n.value("soundIDRef", "?"), "") or
        !src.eq(n.value("invertText", ""), "1") or !src.eq(n.value("autoshow", ""), "0") or !src.eq(n.value("showtime", ""), "0") or !src.eq(n.value("applyto", ""), "WholeDoc")) return false;
    const brush = singleCore(n, "fillBrush") orelse return false;
    const grad = singleCore(brush, "gradation") orelse return false;
    if (brush.fields.len != 0 or grad.fields.len != 8 or !src.eq(grad.value("type", ""), "LINEAR") or !src.eq(grad.value("colorNum", ""), "2") or !src.eq(grad.value("alpha", ""), "0")) return false;
    const missing = std.math.maxInt(u32);
    var g = Gradient{ .colors = undefined, .angle = grad.int(u32, "angle", missing), .x = grad.int(u32, "centerX", missing), .y = grad.int(u32, "centerY", missing), .step = grad.int(u32, "step", missing), .center = grad.int(u32, "stepCenter", missing) };
    var cur = grad.child;
    for (&g.colors) |*c| {
        const v = cur orelse return false;
        if (!v.element.?.is(xml.core_uri, "color") or v.fields.len != 1 or v.child != null) return false;
        c.* = @import("hwp5_info.zig").color(v, "value", missing);
        cur = v.next;
    }
    if (cur != null or !g.valid()) return false;
    if (expanded) try g.expanded(b) else try g.encode(b);
    return true;
}
