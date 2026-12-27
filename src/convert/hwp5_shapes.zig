//! Shape components use a double ID at a paragraph anchor and a single ID
//! inside a container. Keep the group's member list in emitted record order.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const S = src.Str;
const B = src.Buffer;
const Info = @import("hwp5_info.zig").Info;
const color = @import("hwp5_info.zig").color;
const body = @import("hwp5_body.zig");
const names = @import("names.zig");
const id = @import("../hwp5/body/control_rules.zig").id;
const object = @import("hwp5_objects.zig");
const types = [_]S{ "line", "rect", "ellipse", "arc", "polygon", "curve", "container", "pic", "connectLine" };
const ids = [_]u32{ id("$lin"), id("$rec"), id("$ell"), id("$arc"), id("$pol"), id("$cur"), id("$con"), id("$pic"), id("$col") };
fn index(n: *const N) ?usize {
    for (types, 0..) |name, k| if (n.is(name)) return k;
    return null;
}
pub fn supported(n: *const N) bool {
    return index(n) != null;
}
fn matrix(b: *B, n: *const N) !void {
    for ([_]S{ "e1", "e2", "e3", "e4", "e5", "e6" }, 0..) |k, i| {
        const s = n.value(k, if (i == 0 or i == 4) "1" else "0");
        if (s.len > 64) return error.InvalidMatrix;
        const v = try std.fmt.parseFloat(f64, s);
        if (!std.math.isFinite(v)) return error.InvalidMatrix;
        try b.put(u64, @bitCast(v));
    }
}
fn frame(b: *B, n: *const N, depth: u16, kind: u32) !void {
    try b.long(kind);
    if (depth == 0) try b.long(kind);
    const off = n.get("offset");
    try b.long(object.offset(off, "x"));
    try b.long(object.offset(off, "y"));
    try b.word(n.int(u16, "groupLevel", depth));
    try b.word(1);
    const size = n.get("sz");
    const org = n.get("orgSz");
    const cur = n.get("curSz");
    const width = org.int(u32, "width", size.int(u32, "width", 0));
    const height = org.int(u32, "height", size.int(u32, "height", 0));
    try b.long(width);
    try b.long(height);
    try b.long(if (cur.int(u32, "width", 0) == 0) width else cur.int(u32, "width", 0));
    try b.long(if (cur.int(u32, "height", 0) == 0) height else cur.int(u32, "height", 0));
    const rot = n.get("rotationInfo");
    // A drawing with a text list declares it on the owning component.
    // The list must agree with bit 24 even inside a group.
    const text_list = !n.is("pic") and !n.is("container") and !n.is("ole") and n.has("drawText");
    try b.long(n.get("flip").flag("horizontal") | n.get("flip").flag("vertical") << 1 | rot.flag("rotateimage") << 19 | @as(u32, @intFromBool(text_list)) << 24);
    try b.put(i16, rot.int(i16, "angle", 0));
    try b.long(object.offset(rot, "centerX"));
    try b.long(object.offset(rot, "centerY"));
    const rendering = n.get("renderingInfo");
    const pairs = rendering.count("scaMatrix");
    if (pairs > 128 or pairs != rendering.count("rotMatrix")) return error.InvalidMatrix;
    try b.word(@intCast(pairs));
    try matrix(b, rendering.get("transMatrix"));
    var child = rendering.child;
    while (child) |m| : (child = m.next) if (m.is("scaMatrix") or m.is("rotMatrix")) try matrix(b, m);
}
fn arrow(n: *const N, k: S) u32 {
    const name = n.value(k, "NORMAL");
    for (0..7) |v| if (src.eq(name, names.arrow(v, false)) or src.eq(name, names.arrow(v, true))) return @intCast(v);
    return 0;
}
fn lineShape(b: *B, line: *const N) !void {
    try b.long(color(line, "color", 0));
    try b.long(line.int(u32, "width", 0));
    try b.long(line.index("style", &names.lines, 0) | line.index("endCap", &names.caps, 0) << 6 | arrow(line, "headStyle") << 10 | arrow(line, "tailStyle") << 16 |
        line.index("headSz", &names.arrow_sizes, 4) << 22 | line.index("tailSz", &names.arrow_sizes, 4) << 26 | line.flag("headfill") << 30 | line.flag("tailfill") << 31);
}
fn drawing(b: *B, info: *Info, n: *const N, instance: u32) !void {
    const line = n.get("lineShape");
    try lineShape(b, line);
    try b.put(u8, @intCast(line.index("outlineStyle", &names.outline_styles, 0)));
    try info.fill(b, n.get("fillBrush"));
    const shadow = n.get("shadow");
    try b.long(shadow.index("type", &names.shape_shadows, 0));
    try b.long(color(shadow, "color", 0));
    try b.long(object.offset(shadow, "offsetX"));
    try b.long(object.offset(shadow, "offsetY"));
    try b.long(instance);
    try b.put(u8, shadow.int(u8, "alpha", 0));
    try b.put(u8, line.int(u8, "alpha", 0));
}
fn point(b: *B, p: *const N) !void {
    try b.long(object.offset(p, "x"));
    try b.long(object.offset(p, "y"));
}
fn geometry(b: *B, n: *const N) !void {
    if (n.is("rect")) {
        try b.put(u8, n.int(u8, "ratio", 0));
        for ([_]S{ "pt0", "pt1", "pt2", "pt3" }) |k| try point(b, n.get(k));
    } else if (n.is("connectLine")) {
        const endpoints = [_]*const N{ n.get("startPt"), n.get("endPt") };
        for (endpoints) |endpoint| try point(b, endpoint);
        try b.long(n.index("type", &names.connectors, 0));
        for (endpoints) |endpoint| {
            try b.long(endpoint.int(u32, "subjectIDRef", 0));
            try b.long(endpoint.int(u32, "subjectIdx", 0));
        }
        const points = n.get("controlPoints");
        try b.long(@intCast(points.count("point")));
        var next = points.child;
        while (next) |p| : (next = p.next) {
            if (!p.is("point")) continue;
            try point(b, p);
            try b.word(p.int(u16, "type", 0));
        }
    } else if (n.is("line")) {
        try point(b, n.get("startPt"));
        try point(b, n.get("endPt"));
        try b.word(@intCast(n.flag("isReverseHV")));
    } else if (n.is("ellipse") or n.is("arc")) {
        if (n.is("ellipse")) try b.long(n.flag("intervalDirty") | n.flag("hasArcPr") << 1 | n.index("arcType", &names.arcs, 0) << 2) else try b.long(n.index("type", &names.arcs, 0));
        for ([_]S{ "center", "ax1", "ax2" }) |k| try point(b, n.get(k));
        if (n.is("ellipse")) for ([_]S{ "start1", "end1", "start2", "end2" }) |k| try point(b, n.get(k));
    } else if (n.is("polygon")) {
        try b.long(@intCast(n.count("pt")));
        var cur = n.child;
        while (cur) |p| : (cur = p.next) if (p.is("pt")) try point(b, p);
    } else {
        const first = n.find("seg") orelse return error.InvalidCurve;
        try b.long(@intCast(n.count("seg") + 1));
        try b.long(object.offset(first, "x1"));
        try b.long(object.offset(first, "y1"));
        var cur = n.child;
        while (cur) |p| : (cur = p.next) if (p.is("seg")) {
            try b.long(object.offset(p, "x2"));
            try b.long(object.offset(p, "y2"));
        };
        cur = n.child;
        while (cur) |p| : (cur = p.next) if (p.is("seg")) try b.put(u8, @intFromBool(src.eq(p.value("type", ""), "CURVE")));
    }
}
pub fn ole(out: *B, n: *const N, level: u10, ordinal: u16) !void {
    var b = B{ .a = out.a };
    try frame(&b, n, 0, id("$ole"));
    try out.record(76, level, b.bytes());
    b.data.clearRetainingCapacity();
    if (n.chart_path != null) {
        try b.word(1);
    } else {
        const kind: u32 = if (src.eq(n.value("objectType", ""), "EQUATION")) 4 else 3;
        try b.long(1 | n.int(u32, "eqBaseLine", 0) << 9 | kind << 16);
    }
    try b.long(object.offset(n.get("extent"), "x"));
    try b.long(object.offset(n.get("extent"), "y"));
    try b.word(ordinal);
    try lineShape(&b, n.get("lineShape"));
    try out.record(84, level + 1, b.bytes());
}
fn picture(out: *B, info: *Info, n: *const N, level: u10, instance: u32) !void {
    var b = B{ .a = out.a };
    const image = n.get("img");
    const clip = n.get("imgClip");
    const dim = n.get("imgDim");
    const line = n.get("lineShape");
    try lineShape(&b, line);
    for ([_]S{ "pt0", "pt1", "pt2", "pt3" }) |k| try point(&b, n.get("imgRect").get(k));
    try b.long(object.offset(clip, "left"));
    try b.long(object.offset(clip, "top"));
    try b.long(clip.int(u32, "right", dim.int(u32, "dimwidth", 0)));
    try b.long(clip.int(u32, "bottom", dim.int(u32, "dimheight", 0)));
    try object.margins(&b, n.get("inMargin"));
    const ref = image.value("binaryItemIDRef", "");
    const ordinal = info.images.get(ref) orelse blk: {
        try info.losses.add(if (info.links.contains(ref)) .linked_picture else .missing_binary);
        break :blk try info.media.blank();
    };
    try @import("hwp5_info.zig").writePicture(&b, image, ordinal);
    try b.put(u8, line.int(u8, "alpha", 0));
    try b.long(instance);
    try @import("hwp5_effects.zig").write(&b, n.get("effects"), info.losses);
    const alpha = std.fmt.parseInt(u8, image.value("alpha", "0"), 10) catch blk: {
        try info.losses.add(.picture_effect);
        break :blk 0;
    };
    // Table 116 follows the effect block. Transparency is a raw byte.
    // The 5.1.0.1 profile uses the same nine-byte suffix throughout.
    // A pair of zero dimensions denotes an unstated intrinsic size.
    try b.long(dim.int(u32, "dimwidth", 0));
    try b.long(dim.int(u32, "dimheight", 0));
    try b.put(u8, alpha);
    try out.record(85, level, b.bytes());
}
pub fn write(out: *B, info: *Info, n: *const N, level: u10, depth: u16) anyerror!void {
    if (depth > 16 or level > 34) return error.LimitExceeded;
    const kind = index(n) orelse return error.UnsupportedShape;
    if (n.is("connectLine") and (!n.has("startPt") or !n.has("endPt") or n.index("type", &names.connectors, 255) == 255)) try info.losses.add(.damaged_object);
    var b = B{ .a = out.a };
    try frame(&b, n, depth, ids[kind]);
    const instance = n.int(u32, "instid", n.int(u32, "id", 0));
    if (n.is("container")) {
        var members = B{ .a = out.a };
        var children = B{ .a = out.a };
        var cur = n.child;
        while (cur) |c| : (cur = c.next) {
            if (index(c)) |k| {
                if (c.is("pic") and !c.has("img")) {
                    try info.losses.add(.missing_binary);
                    continue;
                }
                try members.long(ids[k]);
                try write(&children, info, c, level + 1, depth + 1);
            } else if (c.is("ole") or c.is("video") or c.is("chart")) try info.losses.add(.unknown_object);
        }
        if (members.bytes().len > 65535 * 4) return error.LimitExceeded;
        try b.word(@intCast(members.bytes().len / 4));
        try b.add(members.bytes());
        try b.long(instance);
        try out.record(76, level, b.bytes());
        return out.add(children.bytes());
    }
    if (n.is("pic")) {
        try out.record(76, level, b.bytes());
        return picture(out, info, n, level + 1, instance);
    }
    try drawing(&b, info, n, instance);
    try out.record(76, level, b.bytes());
    if (n.find("drawText")) |box| {
        b.data.clearRetainingCapacity();
        const list = box.get("subList");
        try body.listHeader(&b, list, box.flag("editable") << 19);
        try object.margins(&b, box.get("textMargin"));
        try b.long(box.int(u32, "lastWidth", 0));
        try b.add(&@as([13]u8, @splat(0)));
        try out.record(72, level + 1, b.bytes());
        try body.paragraphs(out, info, list, level + 1);
    }
    b.data.clearRetainingCapacity();
    try geometry(&b, n);
    try out.record(if (n.is("connectLine")) 78 else @intCast(78 + kind), level + 1, b.bytes());
}
