//! EQEDIT 원문 조회. 반환 배열만 소유하며 문자열은 입력 Section 바이트를 빌린다.
const std = @import("std");
const equation = @import("../body/equation.zig");
const rules = @import("../body/control_rules.zig");
const Version = @import("../version.zig").Version;

pub const Options = struct {
    records: @import("../record.zig").Options = .{},
    max_equations: usize = 10_000,
    max_script_bytes: usize = 1024 * 1024,
};

pub const Source = struct {
    control_node: usize,
    equation_node: usize,
    attributes: u32,
    /// UTF16LE 원문이다. NUL과 짝 없는 서로게이트도 변형하지 않는다.
    script: []const u8,
    font_size: u32,
    color: u32,
    baseline: i16,
    unknown: u16,
    version_info: []const u8,
    font_name: ?[]const u8,
    extra: []const u8,
};

const RecordSite = struct { control_node: usize, equation_node: usize };
pub const Site = struct {
    control_node: usize,
    equation_node: usize,
    paragraph_node: usize,
    paragraph: usize,
    source_unit: usize,
    current_unit: u32,
};

fn collect(a: std.mem.Allocator, tree: @import("../body/tree.zig").Tree, options: Options) ![]RecordSite {
    const counts = try a.alloc(u8, tree.nodes.len);
    defer a.free(counts);
    @memset(counts, 0);
    var out: std.ArrayList(RecordSite) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |node, index| {
        if (node.record.framing.tag != equation.tag) continue;
        const parent = node.parent orelse return error.OrphanEquation;
        const owner = tree.nodes[parent].record.value;
        if (owner != .control_header or owner.control_header.id != rules.equation_id) return error.OrphanEquation;
        if (counts[parent] != 0) return error.DuplicateEquation;
        counts[parent] = 1;
        if (out.items.len >= options.max_equations) return error.LimitExceeded;
        try out.append(a, .{ .control_node = parent, .equation_node = index });
    }
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value == .control_header and node.record.value.control_header.id == rules.equation_id and counts[index] == 0)
            return error.MissingEquation;
    }
    return out.toOwnedSlice(a);
}

fn decode(tree: @import("../body/tree.zig").Tree, site: RecordSite, layout: equation.Layout) !Source {
    const p = try equation.Properties.parse(tree.nodes[site.equation_node].record.framing.payload, layout);
    return .{
        .control_node = site.control_node,
        .equation_node = site.equation_node,
        .attributes = p.attributes,
        .script = p.script,
        .font_size = p.font_size,
        .color = p.color,
        .baseline = p.baseline,
        .unknown = p.unknown,
        .version_info = p.version_info,
        .font_name = p.font_name,
        .extra = p.extra,
    };
}

/// layout은 호출자가 확정한다. 버전이나 길이로 폰트 필드를 추측하지 않는다.
/// raw가 유효한 동안만 반환 문자열을 사용할 수 있다. 배열은 a.free로 해제한다.
pub fn read(a: std.mem.Allocator, raw: []const u8, version: Version, layout: equation.Layout, options: Options) ![]Source {
    var tree = try @import("source_tree.zig").parse(a, raw, version, options.records);
    defer tree.deinit(a);
    const records = try collect(a, tree, options);
    defer a.free(records);
    var out: std.ArrayList(Source) = .empty;
    errdefer out.deinit(a);
    var script_bytes: usize = 0;
    for (records) |site| {
        const p = try decode(tree, site, layout);
        if (p.script.len > options.max_script_bytes - script_bytes) return error.LimitExceeded;
        script_bytes += p.script.len;
        try out.append(a, p);
    }
    return out.toOwnedSlice(a);
}

/// 선택한 레코드만 디코딩한다. 다른 수식의 불명 배치를 추측하지 않는다.
pub fn readSelected(a: std.mem.Allocator, raw: []const u8, version: Version, equation_node: usize, layout: equation.Layout, options: Options) !Source {
    var tree = try @import("source_tree.zig").parse(a, raw, version, options.records);
    defer tree.deinit(a);
    const records = try collect(a, tree, options);
    defer a.free(records);
    for (records) |site| {
        if (site.equation_node != equation_node) continue;
        const result = try decode(tree, site, layout);
        if (result.script.len > options.max_script_bytes) return error.LimitExceeded;
        return result;
    }
    return error.InvalidEquationNode;
}

/// 원문 control_links와 현재 모델의 연장 제어 순서를 한 번씩 대조한다.
/// 목록에서는 EQEDIT 스크립트 파서를 호출하지 않는다.
pub fn sites(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const @import("../../model/document.zig").Paragraph, options: Options) ![]Site {
    return boundSites(a, raw, version, paragraphs, options, .all);
}

/// Sorted physical EQEDIT nodes with an observed inline print owner.
pub fn inlinePrintNodes(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const @import("../../model/document.zig").Paragraph, options: Options) ![]u32 {
    const bound = try boundSites(a, raw, version, paragraphs, options, .inline_print);
    defer a.free(bound);
    const nodes = try a.alloc(u32, bound.len);
    errdefer a.free(nodes);
    for (bound, nodes) |site, *node| node.* = std.math.cast(u32, site.equation_node) orelse return error.LimitExceeded;
    std.mem.sort(u32, nodes, {}, std.sort.asc(u32));
    return nodes;
}

pub const FloatingPrintSource = struct {
    node: u32,
    width: u32,
    height: u32,
    margins: [4]u32,
};

pub fn floatingPrintSources(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const @import("../../model/document.zig").Paragraph, options: Options) ![]FloatingPrintSource {
    const rows = try boundSites(a, raw, version, paragraphs, options, .floating_print);
    std.mem.sort(FloatingPrintSource, rows, {}, struct {
        fn less(_: void, lhs: FloatingPrintSource, rhs: FloatingPrintSource) bool {
            return lhs.node < rhs.node;
        }
    }.less);
    return rows;
}

/// The size that the object of an equation keeps, where it is given in absolute units.
pub const Box = struct {
    node: u32,
    width: u32,
    height: u32,
    place: ?Place = null,
    inline_margins: ?[2]u16 = null,
    affect_line_spacing: ?bool = null,
};

fn inlineMargins(object: @import("../body/object_common.zig").Properties) ?[2]u16 {
    const m = object.margins;
    if (object.flags & 1 == 0 or object.hasCaption() or m[0] < 0 or m[1] < 0 or m[2] != 0 or m[3] != 0) return null;
    return .{ @intCast(m[0]), @intCast(m[1]) };
}

/// Where the body holds a formula beside its text (0), between two lines (1), behind the text (2) or in
/// front of it (3). The relations tell what the
/// distances are measured from and the sides they go to: down, across, and the two alignments.
pub const Place = struct { margins: [4]u32, x: i32, y: i32, relations: [4]u32, wrap: u32, order: i32 };
fn place(tree: @import("../body/tree.zig").Tree, control: usize, object: @import("../body/object_common.zig").Properties) ?Place {
    const host = tree.nodes[control].parent orelse return null;
    const wrap = (object.flags >> 21) & 7;
    if (tree.nodes[host].parent != null or object.flags & 1 != 0 or wrap > 3) return null;
    var result: Place = .{ .margins = undefined, .x = object.offset_x, .y = object.offset_y, .relations = .{ (object.flags >> 3) & 3, (object.flags >> 8) & 3, (object.flags >> 5) & 7, (object.flags >> 10) & 7 }, .wrap = wrap, .order = object.z_order };
    for (object.margins, &result.margins) |margin, *value| value.* = std.math.cast(u32, margin) orelse 0;
    return result;
}

pub fn boxes(a: std.mem.Allocator, raw: []const u8, version: Version, options: Options) ![]Box {
    var tree = try @import("source_tree.zig").parse(a, raw, version, options.records);
    defer tree.deinit(a);
    const records = try collect(a, tree, options);
    defer a.free(records);
    var out: std.ArrayList(Box) = .empty;
    errdefer out.deinit(a);
    for (records) |site| {
        const object = @import("../body/object_common.zig").parseControl(tree.nodes[site.control_node].record.value.control_header) catch continue;
        const absolute = @import("../body/object_common.zig").hasAbsoluteDimensions(object.flags);
        if (!absolute or object.width == 0 or object.height == 0) continue;
        const margins = inlineMargins(object);
        try out.append(a, .{
            .node = std.math.cast(u32, site.equation_node) orelse return error.LimitExceeded,
            .width = object.width,
            .height = object.height,
            .place = place(tree, site.control_node, object),
            .inline_margins = margins,
            .affect_line_spacing = if (margins != null) object.flags & (1 << 2) != 0 else null,
        });
    }
    return out.toOwnedSlice(a);
}

const BindingScope = enum { all, inline_print, floating_print };

fn standalonePrintObject(tree: @import("../body/tree.zig").Tree, site: RecordSite, host: usize) ?@import("../body/object_common.zig").Properties {
    const control = tree.nodes[site.control_node];
    const leaf = tree.nodes[site.equation_node];
    if (tree.nodes[host].parent != null or tree.nodes[host].record.value != .header or
        control.parent != host or site.equation_node != site.control_node + 1 or
        leaf.parent != site.control_node or control.subtree_end != site.equation_node + 1 or
        leaf.subtree_end != site.equation_node + 1 or
        control.record.framing.level != @as(usize, tree.nodes[host].record.framing.level) + 1 or
        leaf.record.framing.level != @as(usize, control.record.framing.level) + 1) return null;
    return @import("../body/object_common.zig").parseControl(control.record.value.control_header) catch null;
}

fn hasInlinePrintOwner(tree: @import("../body/tree.zig").Tree, site: RecordSite, host: usize) bool {
    const size = tree.nodes[site.control_node].record.framing.payload.len;
    if (size != 46 and size != 58) return false;
    const object = standalonePrintObject(tree, site, host) orelse return false;
    const description = object.description_utf16 orelse return false;
    if (object.width == 0 or object.height == 0 or
        object.width > std.math.maxInt(i32) or object.height > std.math.maxInt(i32) or
        object.offset_x != 0 or object.offset_y != 0 or object.instance_id == 0 or
        object.prevent_page_break != 0 or object.extra.len != 0) return false;

    // Both flag words specify absolute width and height. Each has its own margin profile.
    const inline_flags = 1 | (1 << 2) | (2 << 3) | (3 << 8) | (4 << 15) | (2 << 18);
    switch (object.flags) {
        inline_flags => if (description.len != 0 or !std.mem.eql(i16, &object.margins, &.{ 0, 0, 0, 0 })) return false,
        0x0c2a2311 => {
            // latex.hwp retains an empty or exact Table 69 description.
            // standalonePrintObject still excludes every other child, including captions.
            const label = comptime std.unicode.utf8ToUtf16LeStringLiteral("수식입니다.");
            if (!std.mem.eql(i16, &object.margins, &.{ 56, 56, 0, 0 }) or
                (description.len != 0 and !std.mem.eql(u8, description, std.mem.sliceAsBytes(label[0..label.len])))) return false;
        },
        else => return false,
    }
    return hasPrintEquationProperties(tree, site);
}

fn hasPrintEquationProperties(tree: @import("../body/tree.zig").Tree, site: RecordSite) bool {
    const properties = equation.Properties.parse(tree.nodes[site.equation_node].record.framing.payload, .version_only) catch return false;
    return properties.attributes == 0 and properties.font_size > 0 and properties.script.len > 0;
}

fn floatingPrintOwner(tree: @import("../body/tree.zig").Tree, site: RecordSite, host: usize) ?FloatingPrintSource {
    if (tree.nodes[site.control_node].record.framing.payload.len != 60) return null;
    const object = standalonePrintObject(tree, site, host) orelse return null;
    // Observed front-wrapped top/left paragraph frame, with zero offsets and
    // no caption. The description is retained and has no equation paint role.
    const margins = [4]u32{ 56, 56, 0, 0 };
    if (object.flags != 0x0c6a2310 or object.width != 5910 or object.height != 5445 or
        object.offset_x != 0 or object.offset_y != 0 or object.instance_id == 0 or
        object.prevent_page_break != 0 or !std.mem.eql(i16, &object.margins, &.{ 56, 56, 0, 0 }) or
        object.description_utf16 == null or object.description_utf16.?.len != 12 or
        object.extraU16() != 0 or !hasPrintEquationProperties(tree, site)) return null;
    return .{
        .node = std.math.cast(u32, site.equation_node) orelse return null,
        .width = object.width,
        .height = object.height,
        .margins = margins,
    };
}

fn BoundSite(comptime scope: BindingScope) type {
    return if (scope == .floating_print) FloatingPrintSource else Site;
}

fn boundSites(a: std.mem.Allocator, raw: []const u8, version: Version, paragraphs: []const @import("../../model/document.zig").Paragraph, options: Options, comptime scope: BindingScope) ![]BoundSite(scope) {
    var tree = try @import("source_tree.zig").parse(a, raw, version, options.records);
    defer tree.deinit(a);
    const records = try collect(a, tree, options);
    defer a.free(records);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var owners = try @import("current_paragraph_sources.zig").build(a, paragraphs);
    defer owners.deinit(a);
    var by_control: std.AutoHashMapUnmanaged(usize, RecordSite) = .empty;
    defer by_control.deinit(a);
    for (records) |site| try by_control.put(a, site.control_node, site);
    var spans: std.AutoHashMapUnmanaged(usize, struct { start: usize, end: usize }) = .empty;
    defer spans.deinit(a);
    for (links.items, 0..) |link, index| {
        const entry = try spans.getOrPut(a, link.paragraph_node);
        if (!entry.found_existing) entry.value_ptr.* = .{ .start = index, .end = index };
        entry.value_ptr.end = index + 1;
    }
    var out: std.ArrayList(BoundSite(scope)) = .empty;
    errdefer out.deinit(a);
    var bound_count: usize = 0;
    for (paragraphs, 0..) |paragraph, current_index| {
        const source = paragraph.source_node orelse continue;
        const span = spans.get(source) orelse continue;
        const current_parent: ?usize = if (paragraph.parent_node) |node| node else null;
        if (owners.get(source) != current_index or current_parent != tree.nodes[source].parent) return error.SourceBindingMismatch;
        var next = span.start;
        for (paragraph.tokens) |token| {
            if (token.encoding != .utf16le) return error.SourceBindingMismatch;
            var iterator = try @import("../body/text.zig").Iterator.init(token.raw);
            while (try iterator.next()) |part| {
                if (part.value != .control or part.value.control.kind != .extended) continue;
                if (next >= span.end) return error.MissingControlHeader;
                const link = links.items[next];
                next += 1;
                var reader: @import("../../binary/reader.zig").Reader = .{ .bytes = part.value.control.data };
                if (part.value.control.code != link.code or try reader.readInt(u32) != link.id) return error.SourceBindingMismatch;
                if (by_control.get(link.control_node)) |site| {
                    if (link.code != 11 or link.header_id != rules.equation_id) return error.UnsupportedEquationAnchor;
                    bound_count += 1;
                    const floating = if (scope == .floating_print)
                        floatingPrintOwner(tree, site, source) orelse continue
                    else {};
                    if (scope != .all) {
                        if (scope == .inline_print and !hasInlinePrintOwner(tree, site, source)) continue;
                        const marker = try @import("../body/object_anchor_write.zig").create(rules.equation_id);
                        const text = tree.nodes[link.text_node].record.framing.payload;
                        const offset = try std.math.mul(usize, link.start_unit, 2);
                        if (link.identity != .exact or !std.mem.eql(u8, part.raw, &marker) or
                            offset > text.len or text.len - offset < marker.len or
                            !std.mem.eql(u8, text[offset..][0..marker.len], &marker))
                            return error.SourceBindingMismatch;
                    }
                    if (scope == .floating_print) {
                        try out.append(a, floating);
                    } else {
                        const unit = try std.math.add(usize, token.start_unit, part.start_unit);
                        try out.append(a, .{
                            .control_node = site.control_node,
                            .equation_node = site.equation_node,
                            .paragraph_node = source,
                            .paragraph = current_index,
                            .source_unit = link.start_unit,
                            .current_unit = std.math.cast(u32, unit) orelse return error.LimitExceeded,
                        });
                    }
                }
            }
        }
        if (next != span.end) return error.MissingCurrentControlAnchor;
    }
    if (bound_count != records.len) return error.MissingCurrentEquationAnchor;
    return out.toOwnedSlice(a);
}
