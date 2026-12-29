//! Preserve the observed drawing ParameterSets, including the distinction
//! between a control's mirrored metadata and each nested component's data.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const xml = @import("../hwpx/document_xml.zig");
const controls = @import("control_parameters.zig");
const metadata = @import("../hwp5/edit/control_data_object_metadata.zig");
const Info = @import("hwp5_info.zig").Info;
const Writer = @import("body.zig").Writer;

fn allowed(value: S) bool {
    if (value.len < 9 or value.len > 4096) return false;
    const target = value[0 .. value.len - 7];
    const mode = value[value.len - 7 ..];
    if (src.eq(mode, ";0;0;0;") and target[0] == '?') {
        for (target[1..]) |c| if (c < 32 or c == 127 or std.mem.indexOfScalar(u8, ":;\\/?", c) != null) return false;
        return std.unicode.utf8ValidateSlice(target);
    }
    if (!src.eq(mode, ";1;0;0;")) return false;
    const prefix: usize = if (std.mem.startsWith(u8, target, "http\\://")) 8 else if (std.mem.startsWith(u8, target, "https\\://")) 9 else return false;
    if (target.len <= prefix or !std.ascii.isAlphanumeric(target[prefix])) return false;
    for (target[prefix..]) |c| if (!std.ascii.isAlphanumeric(c) and std.mem.indexOfScalar(u8, ".-_/~", c) == null) return false;
    return true;
}

fn direct(w: *Writer, owner: usize) !?S {
    const first = w.child(owner, 87) orelse return null;
    var at = w.tree.nodes[first].subtree_end;
    while (at < w.tree.nodes[owner].subtree_end) : (at = w.tree.nodes[at].subtree_end)
        if (w.tree.nodes[at].record.framing.tag == 87) return error.AmbiguousParameterSet;
    return w.payload(first);
}

pub fn toXml(w: *Writer, control: ?usize, node: usize) !void {
    const a = w.shared.a;
    const top = if (control) |owner| direct(w, owner) catch return w.shared.losses.add(.formatting) else null;
    const component = direct(w, node) catch return w.shared.losses.add(.formatting);
    const data = component orelse {
        if (top != null) try w.shared.losses.add(.formatting);
        return;
    };
    if (top) |mirror| if (!src.eq(mirror, data)) return w.shared.losses.add(.formatting);
    var doc = controls.parse(a, data) catch |err| {
        if (err == error.OutOfMemory) return err;
        return w.shared.losses.add(.formatting);
    };
    defer doc.deinit(a);
    const open = "<hp:parameterset cnt=\"1\" name=\"539\">";
    const close = "</hp:listParam></hp:parameterset>";
    const out = w.out;
    if (metadata.isShapeMetadata(doc)) {
        metadata.validate(doc, .shape) catch return w.shared.losses.add(.formatting);
        if (control != null and top == null) return w.shared.losses.add(.formatting);
        try out.print(open ++ "<hp:listParam cnt=\"1\" name=\"12291\"><hp:unsignedintegerParam name=\"28673\">{d}</hp:unsignedintegerParam>" ++ close, .{doc.nodes[2].value.integer});
        return;
    }
    if (@import("../hwp5/edit/control_data_shape_envelope.zig").classify(doc)) |kind| {
        if (kind == .empty_set) {
            if (control != null and top == null) return w.shared.losses.add(.formatting);
            return out.raw(open ++ "<hp:listParam cnt=\"0\" name=\"623\"/></hp:parameterset>");
        }
    } else _ = @import("../hwp5/edit/control_data_names.zig").name(doc, .shape) catch return w.shared.losses.add(.formatting);
    if (top != null) return w.shared.losses.add(.formatting);
    const bytes = doc.nodes[2].value.string;
    if (bytes.len > 8192) return w.shared.losses.add(.formatting);
    const units = try a.alloc(u16, bytes.len / 2);
    defer a.free(units);
    @memcpy(std.mem.sliceAsBytes(units), bytes);
    const text = std.unicode.utf16LeToUtf8Alloc(a, units) catch |err| {
        if (err == error.OutOfMemory) return err;
        return w.shared.losses.add(.formatting);
    };
    defer a.free(text);
    if (!allowed(text)) return w.shared.losses.add(.formatting);
    try out.print(open ++ "<hp:listParam cnt=\"{d}\" name=\"623\">", .{doc.nodes.len - 2});
    for (doc.nodes[2..]) |entry| {
        try out.print("<hp:stringParam name=\"{d}\">", .{entry.item_id.?});
        try out.text(entry.value.string);
        try out.raw("</hp:stringParam>");
    }
    try out.raw(close);
}

fn read(b: *B, owner: *const N) !?bool {
    const n = owner.find("parameterset") orelse return null;
    if (owner.count("parameterset") != 1 or !n.element.?.is(xml.paragraph_uri, "parameterset") or n.fields.len != 2 or n.int(u16, "cnt", 0) != 1 or n.int(u16, "name", 0) != 539) return null;
    const list = n.child orelse return null;
    if (list.next != null or !list.element.?.is(xml.paragraph_uri, "listParam") or list.fields.len != 2) return null;
    const count = list.int(u16, "cnt", 3);
    const key = list.int(u16, "name", 0);
    if (key == 0x3003 and count == 1) {
        const item = list.child orelse return null;
        if (item.next != null or !item.element.?.is(xml.paragraph_uri, "unsignedintegerParam") or item.fields.len != 1 or item.int(u16, "name", 0) != 0x7001) return null;
        const val = std.fmt.parseInt(u32, controls.scalar(item) orelse return null, 10) catch return null;
        try controls.header(b, key, 1);
        try controls.integer(b, 0x7001, 9, val);
        return true;
    }
    if (key != 0x26f or count > 2) return null;
    try controls.header(b, key, count);
    var cur = list.child;
    var name: ?S = null;
    var first_id: u16 = 0;
    for (0..count) |_| {
        const item = cur orelse return null;
        const id = item.int(u16, "name", 0);
        if (id == first_id or (id != 613 and !(count == 2 and id == 24677)) or !item.element.?.is(xml.paragraph_uri, "stringParam") or item.fields.len != 1) return null;
        const value = controls.scalar(item) orelse return null;
        if (!allowed(value) or (name != null and !src.eq(name.?, value))) return null;
        name = value;
        first_id = id;
        try b.word(id);
        try b.word(1);
        try b.string(value);
        cur = item.next;
    }
    if (cur != null) return null;
    return count == 0;
}

// Only top-level empty sets and numeric metadata have a separate copy on
// their control header. Reject malformed input once, at the component.
pub fn toHwp(out: *B, info: *Info, n: *const N, level: u10, header_copy: bool) !void {
    if (!n.has("parameterset")) return;
    var b = B{ .a = out.a };
    const mirror = try read(&b, n) orelse {
        if (!header_copy) try info.losses.add(.formatting);
        return;
    };
    if (mirror or !header_copy) try out.record(87, level, b.bytes());
}
