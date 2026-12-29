//! In-memory traversal of the already validated OWPML parts. Each element and
//! attribute is indexed once. Mixed text/inline content keeps its source order.
const std = @import("std");
const xml = @import("../hwpx/document_xml.zig");
const part = @import("../hwpx/xml_part_tree.zig");
const Event = @import("../hwpx/xml_part_content.zig").OrderedEvent;
pub const Str = []const u8;
pub fn eq(a: Str, b: Str) bool {
    return std.mem.eql(u8, a, b);
}
const epub_uri = "http://www.idpf.org/2007/ops";
const Profile = @import("../hwpx/source_color_profile.zig").Profile;
const Field = struct { name: @import("../xml/text.zig").View, value: Str };
pub const Node = struct {
    element: ?*const part.Element = null,
    fields: []const Field = &.{},
    text: Str = "",
    chart_path: ?Str = null,
    chart_case: bool = false,
    authored_chart: bool = false,
    heading_case: bool = false,
    margin_case: bool = false,
    double_margins: bool = false,
    colors: ?*const Profile = null,
    child: ?*Node = null,
    tail: ?*Node = null,
    next: ?*Node = null,

    pub fn is(n: *const Node, name: Str) bool {
        const e = n.element orelse return false;
        if (!e.name.local.equals(name, false)) return false;
        // Legacy headers use EPUB wrappers, but their payload must still be OWPML.
        if (eq(e.name.uri, epub_uri)) return eq(name, "switch") or eq(name, "case") or eq(name, "default");
        return eq(e.name.uri, xml.head_uri) or eq(e.name.uri, xml.paragraph_uri) or eq(e.name.uri, xml.core_uri) or eq(e.name.uri, xml.section_uri);
    }
    pub fn config(n: *const Node, name: Str) bool {
        const e = n.element orelse return false;
        return e.name.local.equals(name, false) and eq(e.name.uri, @import("../hwpx/settings.zig").config_uri);
    }
    pub fn find(n: *const Node, name: Str) ?*const Node {
        var cur = n.child;
        while (cur) |it| : (cur = it.next) if (it.is(name)) return it;
        return null;
    }
    pub fn get(n: *const Node, name: Str) *const Node {
        return n.find(name) orelse &empty;
    }
    pub fn value(n: *const Node, name: Str, default: Str) Str {
        for (n.fields) |f| if (f.name.equals(name, false)) return f.value;
        return default;
    }
    pub fn has(n: *const Node, name: Str) bool {
        return n.find(name) != null;
    }
    pub fn int(n: *const Node, comptime T: type, name: Str, default: T) T {
        const s = n.value(name, "");
        if (s.len == 0) return default;
        return std.fmt.parseInt(T, s, 10) catch default;
    }
    pub fn flag(n: *const Node, name: Str) u32 {
        const s = n.value(name, "");
        return @intFromBool(eq(s, "1") or eq(s, "true"));
    }
    pub fn index(n: *const Node, name: Str, names: []const Str, default: u32) u32 {
        const s = n.value(name, "");
        for (names, 0..) |v, i| if (eq(s, v)) return @intCast(i);
        return default;
    }
    pub fn count(n: *const Node, name: Str) usize {
        var cur = n.child;
        var len: usize = 0;
        while (cur) |v| : (cur = v.next) if (v.is(name)) {
            len += 1;
        };
        return len;
    }
    fn link(n: *Node, c: *Node) void {
        if (n.tail) |last| last.next = c else n.child = c;
        n.tail = c;
    }
};
pub const empty = Node{};

// Only the complete authored switch proves distinct physical IDs and
// supplies matching dimensions for the fallback that omits hc:extent.
fn authoredSwitch(a: std.mem.Allocator, tree: *const part.Tree, wrapper: *const Node, chart: *const Node, ole: *const Node) !bool {
    if (!eq(ole.value("objectType", ""), "EMBEDDED")) return false;
    const size = chart.get("sz");
    const canonical = @import("../hwpx/chart_create_host.zig").physicalXml(a, .{
        .width = size.int(u32, "width", 0),
        .height = size.int(u32, "height", 0),
    }, chart.int(u32, "id", 0), ole.int(u32, "id", 0), ole.int(u32, "instid", 0), chart.value("chartIDRef", ""), ole.value("binaryItemIDRef", "")) catch |err| {
        if (err == error.OutOfMemory) return err;
        return false;
    };
    defer a.free(canonical);
    const element = wrapper.element.?;
    return eq(canonical, tree.source[element.start_tag.start..element.end]);
}
const Builder = struct {
    a: std.mem.Allocator,
    tree: *const part.Tree,
    nodes: []Node,
    colors: *const Profile,
    fn on(raw: *anyopaque, event: Event) anyerror!void {
        const b: *Builder = @ptrCast(@alignCast(raw));
        const i = switch (event) {
            .end_element => return,
            .start_element, .empty_element => |idx| idx,
            .content => |c| {
                const parent = &b.nodes[c.parent_index];
                if (!parent.is("t") and !parent.is("script") and !parent.is("paraHead") and !parent.is("shapeComment") and
                    !parent.is("forbiddenWord") and !parent.is("text") and !parent.is("firstKey") and !parent.is("secondKey") and !parent.is("mainText") and !parent.is("subText") and
                    !parent.config("config-item") and !parent.is("metaTag") and !parent.is("booleanParam") and !parent.is("stringParam") and !parent.is("integerParam") and !parent.is("unsignedintegerParam")) return;
                const t = try b.a.create(Node);
                t.* = .{ .text = try c.value.toUtf8(b.a, 16 * 1024 * 1024) };
                parent.link(t);
                return;
            },
        };
        const node = &b.nodes[i];
        const el = &b.tree.elements[i];
        var tag = try @import("../hwpx/xml_part_attributes.zig").parseStartTag(b.a, b.tree, i);
        defer tag.deinit(b.a);
        const fields = try b.a.alloc(Field, tag.attributes.len);
        for (tag.attributes, fields) |field, *dest| dest.* = .{ .name = field.name, .value = field.value.borrowedNormalizedUtf8() orelse try field.value.toUtf8(b.a, 1024 * 1024) };
        node.* = .{ .element = el, .fields = fields, .colors = b.colors };
        if (el.parent) |p| b.nodes[p].link(node);
    }
};
/// Select the legacy-unit alternative, including its paragraph margins. Do not
/// combine different alternatives of the same switch.
pub fn root(a: std.mem.Allocator, tree: *const part.Tree, colors: *const Profile) !*const Node {
    return headerRoot(a, tree, colors, "");
}

const distance_keys = [_]Str{ "left", "right", "intent", "prev", "next" };

fn distances(margin: *const Node) ?[distance_keys.len]i32 {
    var values: [distance_keys.len]i32 = undefined;
    for (distance_keys, 0..) |key, i| {
        if (margin.count(key) != 1) return null;
        const field = margin.get(key);
        if (!eq(field.element.?.name.uri, xml.core_uri) or !eq(field.value("unit", ""), "HWPUNIT")) return null;
        values[i] = std.fmt.parseInt(i32, field.value("value", ""), 10) catch return null;
    }
    return values;
}

fn doubled(margin: *const Node) ?[distance_keys.len]i32 {
    var values = distances(margin) orelse return null;
    for (&values) |*v| v.* = std.math.mul(i32, v.*, 2) catch return null;
    return values;
}

// XML 1.2 consumes a verified pair as stored values. In XML 1.5 the
// HwpUnitChar distances win even if the fallback is stale. They must
// be converted from HWPUNIT to the half-unit used by the HWP record.
// Only accept the observed pair of margins with matching percent spacing.
// Never halve a standalone value, a character ratio or a foreign switch.
fn pairedMargins(modern: *const Node, fallback: *const Node, double: bool) bool {
    const x = modern.get("margin");
    const y = fallback.get("margin");
    for ([_]*const Node{ modern, fallback }) |branch| {
        const spacing = branch.get("lineSpacing");
        if (branch.child != branch.find("margin") or branch.get("margin").next != spacing or
            spacing.next != null or !eq(spacing.value("type", ""), "PERCENT")) return false;
    }
    if (!eq(modern.get("lineSpacing").value("value", ""), fallback.get("lineSpacing").value("value", ""))) return false;
    const scaled = doubled(x) orelse return false;
    const legacy = distances(y) orelse return false;
    return double or std.mem.eql(i32, &scaled, &legacy);
}

pub fn headerRoot(a: std.mem.Allocator, tree: *const part.Tree, colors: *const Profile, version: Str) !*const Node {
    const double = eq(version, "1.5");
    if (tree.elements.len == 0 or tree.elements.len > 600000) return error.LimitExceeded;
    var builder: Builder = .{ .a = a, .tree = tree, .colors = colors, .nodes = try a.alloc(Node, tree.elements.len) };
    try tree.visitOrdered(a, .{ .context = &builder, .on_event = Builder.on });
    var i = builder.nodes.len;
    while (i > 0) {
        i -= 1;
        const n = &builder.nodes[i];
        if (n.is("case") and n.has("chart")) {
            if (try tree.attributeValue(a, i, xml.paragraph_uri, "required-namespace")) |value|
                n.chart_case = eq(value.borrowedNormalizedUtf8() orelse "", "http://www.hancom.co.kr/hwpml/2016/ooxmlchart");
        }
        if ((double or eq(version, "1.2")) and n.is("case") and n.has("margin")) {
            if (try tree.attributeValue(a, i, xml.paragraph_uri, "required-namespace")) |value|
                n.margin_case = eq(value.borrowedNormalizedUtf8() orelse "", "http://www.hancom.co.kr/hwpml/2016/HwpUnitChar");
        }
        if (n.is("case") and n.has("heading")) {
            const uri = if (eq(n.element.?.name.uri, epub_uri)) epub_uri else xml.paragraph_uri;
            if (try tree.attributeValue(a, i, uri, "required-namespace")) |value|
                n.heading_case = eq(value.borrowedNormalizedUtf8() orelse "", "http://www.hancom.co.kr/hwpml/2016/paragraph");
        }
        // XML 1.4 also uses plain HWPUNIT distances when no switch is
        // present. Check before splicing branches so a fallback is never
        // mistaken for an unpaired margin.
        const direct = eq(version, "1.4") and n.is("paraPr") and !n.has("switch") and
            n.count("margin") == 1 and n.count("lineSpacing") == 1 and
            eq(n.get("lineSpacing").value("type", ""), "PERCENT");
        var link = &n.child;
        while (link.*) |c| {
            if (direct and c.is("margin") and doubled(c) != null) c.double_margins = true;
            if (c.is("switch")) {
                var branch = c.find("default") orelse c.get("case");
                // Later numbering levels have no equivalent in the fallback.
                // Select just the 2016 heading case, never unrelated margins.
                const modern = c.get("case");
                if (n.is("paraPr") and c.count("case") == 1 and modern.heading_case and
                    modern.child == modern.find("heading") and modern.get("heading").next == null) branch = modern;
                if (modern.margin_case and n.is("paraPr") and c.count("case") == 1 and c.count("default") == 1 and
                    pairedMargins(modern, branch, double))
                {
                    branch = modern;
                    // Attach the unit only to this branch's own margin.
                    modern.child.?.double_margins = double;
                }
                // Pair only the identified chart fallback. The default still
                // owns all geometry, placement and caption paragraphs.
                if (branch.is("default") and c.count("case") == 1 and c.count("default") == 1) {
                    const alt = c.get("case");
                    const chart = alt.get("chart");
                    if (branch.child) |ole| {
                        // HWP charts can have an explicit instance ID of zero.
                        // Neither a missing ID nor a failed parse counts as zero.
                        const instance = ole.value("id", "");
                        if (ole.is("ole") and ole.next == null and chart.is("chart") and alt.child == chart and chart.next == null and
                            alt.chart_case)
                        {
                            ole.authored_chart = try authoredSwitch(a, tree, c, chart, ole);
                            if (ole.authored_chart or ((ole.int(u32, "id", 0) != 0 or eq(instance, "0")) and eq(instance, chart.value("id", ""))))
                                ole.chart_path = chart.value("chartIDRef", "");
                        }
                    }
                }
                if (branch.tail) |last| {
                    last.next = c.next;
                    link.* = branch.child;
                    link = &last.next;
                } else link.* = c.next;
            } else link = &c.next;
        }
    }
    return &builder.nodes[0];
}
pub const Buffer = struct {
    a: std.mem.Allocator,
    data: std.ArrayList(u8) = .empty,
    pub fn bytes(b: *const Buffer) Str {
        return b.data.items;
    }
    pub fn add(b: *Buffer, raw: Str) !void {
        if (raw.len > 256 * 1024 * 1024 -| b.data.items.len) return error.LimitExceeded;
        try b.data.appendSlice(b.a, raw);
    }
    pub fn put(b: *Buffer, comptime T: type, v: T) !void {
        var tmp: [@sizeOf(T)]u8 = undefined;
        std.mem.writeInt(T, &tmp, v, .little);
        try b.add(&tmp);
    }
    pub fn word(b: *Buffer, v: u16) !void {
        try b.put(u16, v);
    }
    pub fn long(b: *Buffer, v: u32) !void {
        try b.put(u32, v);
    }
    pub fn string(b: *Buffer, s: Str) !void {
        const units = try std.unicode.utf8ToUtf16LeAlloc(b.a, s);
        if (units.len > 65535) return error.LimitExceeded;
        try b.word(@intCast(units.len));
        try b.add(std.mem.sliceAsBytes(units));
    }
    pub fn record(b: *Buffer, tag: u10, level: u10, raw: Str) !void {
        try @import("../hwp5/record_writer.zig").append(b.a, &b.data, tag, level, raw, 256 * 1024 * 1024);
    }
};
