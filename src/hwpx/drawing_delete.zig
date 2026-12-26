//! Remove a standalone original body drawing.
const std = @import("std");
const editor = @import("editor_session.zig");
const package = @import("package.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const xml = @import("document_xml.zig");
const protection = @import("object_geometry_owner.zig");
const security = @import("file_transform_security.zig");
const fields = @import("table_xml_fields.zig");
const publication = @import("original_object_delete_package.zig");
const unsupported = error.UnsupportedDrawingDeleteOwner;
const ambiguous = error.AmbiguousDrawingDeleteOwner;
const stale = error.StaleDrawingDeleteCapture;

pub const Binding = struct {
    scope: u64,
    section: u32,
    drawing_node: u32,
    revision: u32,
    serial: u64,
    source_sha256: [32]u8,
    package_sha256: [32]u8,
};

const Shape = enum { rect, line, ellipse, polygon, curve, container, pic };
const Owner = struct { paragraph: usize, id: []const u8, shape: Shape, group_root: ?usize = null, instance: ?u32 = null };
const Saved = struct { node: usize, paragraph: ?usize, entry: usize };

fn digest(bytes: []const u8) [32]u8 {
    var hash: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &hash, .{});
    return hash;
}

fn namedIn(element: @import("xml_part_tree.zig").Element, uri: []const u8, names: []const []const u8) bool {
    for (names) |name| if (element.is(uri, name)) return true;
    return false;
}

pub fn validateUnlinkedDrawingText(a: std.mem.Allocator, tree: *const Tree, text: usize) !void {
    const gaps = @import("element_whitespace_gaps.zig");
    if (!gaps.empty(tree, text)) return unsupported;
    var list: ?usize = null;
    var margin = false;
    var next = tree.elements[text].first_child;
    while (next) |node| : (next = tree.elements[node].next_sibling) {
        const element = tree.elements[node];
        if (element.is(xml.paragraph_uri, "textMargin") and !margin and element.first_child == null) {
            margin = true;
        } else if (element.is(xml.paragraph_uri, "subList") and list == null) {
            list = node;
        } else return unsupported;
    }
    try validatePlainList(a, tree, text, list orelse return unsupported, null);
}

pub fn validatePlainList(a: std.mem.Allocator, tree: *const Tree, text: usize, owner: usize, number_type: ?[]const u8) !void {
    const gaps = @import("element_whitespace_gaps.zig");
    if (!gaps.empty(tree, owner)) return unsupported;
    if (try tree.attributeValue(a, owner, "", "id")) |raw| {
        const id = try raw.toUtf8(a, 4096);
        defer a.free(id);
        if (id.len != 0) return unsupported;
    }
    for ([_][]const u8{ "linkListIDRef", "linkListNextIDRef", "hasTextRef", "hasNumRef" }) |key| {
        if (((try fields.optionalUnsigned(a, tree, owner, key, 4096)) orelse 0) != 0) return unsupported;
    }
    var has_label = false;
    var paragraphs = tree.elements[owner].first_child;
    while (paragraphs) |paragraph| : (paragraphs = tree.elements[paragraph].next_sibling) {
        if (!namedIn(tree.elements[paragraph], xml.paragraph_uri, &.{"p"}) or !gaps.empty(tree, paragraph)) return unsupported;
        var children = tree.elements[paragraph].first_child;
        while (children) |child| : (children = tree.elements[child].next_sibling) {
            if (namedIn(tree.elements[child], xml.paragraph_uri, &.{"linesegarray"})) {
                if (!gaps.empty(tree, child)) return unsupported;
                var segments = tree.elements[child].first_child;
                while (segments) |segment| : (segments = tree.elements[segment].next_sibling) {
                    if (!tree.elements[segment].is(xml.paragraph_uri, "lineseg") or tree.elements[segment].first_child != null or !gaps.empty(tree, segment)) return unsupported;
                }
                continue;
            }
            if (!namedIn(tree.elements[child], xml.paragraph_uri, &.{"run"}) or !gaps.empty(tree, child)) return unsupported;
            var runs = tree.elements[child].first_child;
            while (runs) |run_child| : (runs = tree.elements[run_child].next_sibling) {
                if (number_type != null and !has_label and @import("run_anchor.zig").kind(tree, run_child) == .automatic_number) {
                    try validateCaptionNumber(a, tree, run_child, number_type.?);
                    has_label = true;
                    continue;
                }
                if (!namedIn(tree.elements[run_child], xml.paragraph_uri, &.{"t"}) or tree.elements[run_child].first_child != null) return unsupported;
            }
        }
    }
    const end = tree.elements[text].end;
    for (tree.elements[text..], text..) |element, node| {
        if (element.start_tag.start >= end) break;
        for ([_][]const u8{ "lock", "protect" }) |key| {
            if (try tree.attributeValue(a, node, "", key)) |raw| {
                if (try fields.boolean(a, raw, 4096)) return error.ProtectedDrawingDeleteOwner;
            }
        }
    }
}

fn validateCaptionNumber(a: std.mem.Allocator, tree: *const Tree, control: usize, number_type: []const u8) !void {
    var tag = try @import("xml_part_attributes.zig").parseStartTag(a, tree, control);
    defer tag.deinit(a);
    for (tag.attributes) |attribute| {
        if (!try @import("../xml/root.zig").namespaces.isDeclaration(attribute.name)) return unsupported;
    }
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const number = @import("number_controls.zig").retainedAutoAt(a, arena.allocator(), tree, tree.elements[control].first_child.?) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return unsupported,
    };
    if (number.values.other_attributes != 0 or number.format.other_attributes != 0 or
        (number.values.num orelse 0) <= 0 or !std.mem.eql(u8, number.values.get(.num_type) orelse "", number_type) or
        !std.mem.eql(u8, number.format.get(.type) orelse "", "DIGIT") or
        number.format.get(.prefix_char) == null or number.format.get(.suffix_char) == null or
        number.format.supscript == null) return unsupported;
}

fn hasCaptionNumber(tree: *const Tree, node: usize) bool {
    const end = tree.elements[node].end;
    for (tree.elements[node + 1 ..]) |element| {
        if (element.start_tag.start >= end) break;
        if (element.is(xml.paragraph_uri, "autoNum")) return true;
    }
    return false;
}

fn rejectCrossReferences(a: std.mem.Allocator, tree: *const Tree) !void {
    for (tree.elements, 0..) |element, node| {
        if (!element.is(xml.paragraph_uri, "fieldBegin")) continue;
        const raw = try tree.attributeValue(a, node, "", "type") orelse continue;
        const value = try raw.toUtf8(a, 4096);
        defer a.free(value);
        if (std.ascii.eqlIgnoreCase(std.mem.trim(u8, value, " \t\r\n"), "CROSSREF"))
            return error.ReferencedDrawingDeleteOwner;
    }
}

pub fn validateNumberedDrawingReferences(a: std.mem.Allocator, session: *const editor.Session, document: *const package.Document) !void {
    // HWPX renders the stored label and does not resolve CROSSREF targets.
    // A cross-reference elsewhere could target the numbered object.
    for (session.sections) |part| try rejectCrossReferences(a, &part.tree);
    if (session.original_header) |*header| try rejectCrossReferences(a, header);
    for (document.manifest.items, 0..) |item, index| {
        if (!@import("masterpage_parts.zig").isPartHref(item.href)) continue;
        const entry = item.entry_index orelse return error.ReferencedDrawingDeleteOwner;
        const bytes = try document.archive.decode(document.archive.entries[entry], session.options.max_xml_bytes);
        defer a.free(bytes);
        var tree = try @import("xml_part_tree.zig").parse(a, bytes, .master_page, null, index, .{ .max_xml_bytes = session.options.max_xml_bytes });
        defer tree.deinit(a);
        try rejectCrossReferences(a, &tree);
    }
}

fn validateOwnedCaption(a: std.mem.Allocator, tree: *const Tree, owner: usize, caption: usize) !void {
    var missing: usize = 0;
    var duplicate: usize = 0;
    const direct = fields.uniqueChild(tree, owner, "caption", &missing, &duplicate);
    if (duplicate != 0) return error.DuplicateTableCaptionChild;
    const list = tree.elements[caption].first_child orelse return unsupported;
    if (direct != caption or !tree.elements[list].is(xml.paragraph_uri, "subList") or
        tree.elements[list].next_sibling != null or !@import("element_whitespace_gaps.zig").empty(tree, caption) or
        tree.elements[list].first_child == null) return unsupported;
    try validatePlainList(a, tree, caption, list, "PICTURE");
}

fn corePoints(shape: Shape) []const []const u8 {
    return switch (shape) {
        .rect => &.{ "pt0", "pt1", "pt2", "pt3" },
        .line => &.{ "startPt", "endPt" },
        .polygon => &.{ "pt", "center", "ax1", "ax2" },
        .ellipse => &.{ "center", "ax1", "ax2", "start1", "end1", "start2", "end2" },
        .curve, .container, .pic => &.{},
    };
}

fn ellipseFull(a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    const ellipse = @import("ellipse_geometry_values.zig");
    var geometry = try ellipse.read(a, tree, node);
    defer geometry.deinit();
    if (!std.mem.eql(u8, geometry.arc_type orelse "NORMAL", "NORMAL") or
        !std.mem.eql(u8, geometry.has_arc_properties orelse "0", "0") or
        !std.mem.eql(u8, geometry.interval_dirty orelse "0", "0")) return unsupported;
    for ([_]ellipse.PointKind{ .start1, .end1, .start2, .end2 }) |kind| {
        if (geometry.point(kind)) |val| if (val.x != 0 or val.y != 0) return unsupported;
    }
    var points: [3][2]i64 = undefined;
    for ([_]ellipse.PointKind{ .center, .ax1, .ax2 }, &points) |kind, *point| {
        const val = geometry.point(kind) orelse return unsupported;
        point.* = .{ val.x orelse return unsupported, val.y orelse return unsupported };
    }
    // Ellipse coordinates use signedOrUnsigned32. Each difference is under 2^33.
    const dx1: i128 = @as(i128, points[1][0]) - points[0][0];
    const dy1: i128 = @as(i128, points[1][1]) - points[0][1];
    const dx2: i128 = @as(i128, points[2][0]) - points[0][0];
    const dy2: i128 = @as(i128, points[2][1]) - points[0][1];
    if (dx1 * dy2 == dy1 * dx2) return unsupported;
}

fn normalizedSubjectId(raw: []const u8) ?[]const u8 {
    const zero = @import("xml_values.zig").nonNegative(raw) catch return null;
    if (zero) return "0";
    return std.mem.trimStart(u8, std.mem.trim(u8, raw, " \t\r\n"), "+0");
}

pub fn validateConnectorSubjects(a: std.mem.Allocator, tree: *const Tree, node: usize, id: []const u8) !void {
    const instance = if (try tree.attributeValue(a, node, "", "instid")) |raw| try raw.toUtf8(a, 4096) else null;
    defer if (instance) |value| a.free(value);
    const selected = normalizedSubjectId(id);
    const selected_instance = if (instance) |value| normalizedSubjectId(value) else null;
    for (tree.elements, 0..) |element, endpoint| {
        if (!namedIn(element, xml.paragraph_uri, &.{ "startPt", "endPt" })) continue;
        const parent = element.parent orelse continue;
        if (!tree.elements[parent].is(xml.paragraph_uri, "connectLine")) continue;
        const raw = try tree.attributeValue(a, endpoint, "", "subjectIDRef") orelse continue;
        const value = try raw.toUtf8(a, 4096);
        defer a.free(value);
        const subject = normalizedSubjectId(value) orelse continue;
        if ((selected != null and std.mem.eql(u8, selected.?, subject)) or
            (selected_instance != null and std.mem.eql(u8, selected_instance.?, subject)))
            return error.ReferencedDrawingDeleteOwner;
    }
}

fn validateCurve(a: std.mem.Allocator, tree: *const Tree, node: usize) !void {
    var path = try @import("curve_geometry_values.zig").read(a, tree, node, .{});
    defer path.deinit();
    if (path.segments.len == 0) return unsupported;

    var spline = true;
    var continuous = true;
    var previous: ?[2]i64 = null;
    var first: [2]i64 = undefined;
    for (path.segments) |segment| {
        const kind = segment.kind orelse return unsupported;
        if (std.mem.eql(u8, kind, "LINE")) {
            spline = false;
        } else if (!std.mem.eql(u8, kind, "CURVE")) return unsupported;
        const from = [2]i64{ segment.x1 orelse return unsupported, segment.y1 orelse return unsupported };
        const to = [2]i64{ segment.x2 orelse return unsupported, segment.y2 orelse return unsupported };
        if (previous) |point| {
            continuous = continuous and std.meta.eql(point, from);
        } else {
            first = from;
        }
        previous = to;
    }
    // Mixed LINE/CURVE paths can start separate sampled subpaths. The renderer
    // interprets an all-CURVE source as one continuous Catmull-Rom path.
    if (spline and (!continuous or (std.meta.eql(first, previous.?) and path.segments.len < 3)))
        return unsupported;
}

fn groupMember(element: @import("xml_part_tree.zig").Element) ?Shape {
    if (element.is(xml.paragraph_uri, "rect")) return .rect;
    if (element.is(xml.paragraph_uri, "pic")) return .pic;
    if (element.is(xml.paragraph_uri, "line")) return .line;
    if (element.is(xml.paragraph_uri, "ellipse")) return .ellipse;
    if (element.is(xml.paragraph_uri, "polygon") or element.is(xml.paragraph_uri, "arc")) return .polygon;
    if (element.is(xml.paragraph_uri, "curve")) return .curve;
    if (element.is(xml.paragraph_uri, "container")) return .container;
    return null;
}

fn validateGroupSubjects(a: std.mem.Allocator, tree: *const Tree, root: usize) !void {
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const allocator = arena.allocator();
    var removed: std.StringHashMapUnmanaged(void) = .empty;
    const group = tree.elements[root];
    for (tree.elements[root..], root..) |element, node| {
        if (element.start_tag.start >= group.end) break;
        if (groupMember(element) == null) continue;
        for ([_][]const u8{ "id", "instid" }) |key| {
            const raw = try tree.attributeValue(allocator, node, "", key) orelse return unsupported;
            const value = try raw.toUtf8(allocator, 4096);
            const id = normalizedSubjectId(value) orelse return unsupported;
            try removed.put(allocator, id, {});
        }
    }
    for (tree.elements, 0..) |element, endpoint| {
        if (element.start_tag.start >= group.start_tag.start and element.start_tag.start < group.end) continue;
        if (!namedIn(element, xml.paragraph_uri, &.{ "startPt", "endPt" })) continue;
        const parent = element.parent orelse continue;
        if (!tree.elements[parent].is(xml.paragraph_uri, "connectLine")) continue;
        const raw = try tree.attributeValue(a, endpoint, "", "subjectIDRef") orelse continue;
        const value = try raw.toUtf8(a, 4096);
        defer a.free(value);
        const subject = normalizedSubjectId(value) orelse continue;
        if (removed.contains(subject)) return error.ReferencedDrawingDeleteOwner;
    }
}

fn validatePayload(a: std.mem.Allocator, tree: *const Tree, node: usize, shape: Shape, depth: u32, allow_rect_caption: bool) anyerror!void {
    const gaps = @import("element_whitespace_gaps.zig");
    if (depth > 16) return unsupported;
    if (depth != 0 and ((try fields.optionalUnsigned(a, tree, node, "groupLevel", 4096)) orelse return unsupported) != depth) return unsupported;
    if (shape == .container or depth != 0) {
        if (!gaps.empty(tree, node)) return unsupported;
        const flags = try protection.protection(a, tree, node);
        if (flags.locked or flags.size) return error.ProtectedDrawingDeleteOwner;
    }
    var members: usize = 0;
    var images: usize = 0;
    var text: ?usize = null;
    var next = tree.elements[node].first_child;
    while (next) |child| : (next = tree.elements[child].next_sibling) {
        const element = tree.elements[child];
        if (element.is(xml.paragraph_uri, "caption") and
            (shape == .container or (shape == .rect and depth == 0 and allow_rect_caption)))
        {
            try validateOwnedCaption(a, tree, node, child);
            continue;
        }
        if (shape == .container) {
            if (groupMember(element)) |kind| {
                try validatePayload(a, tree, child, kind, depth + 1, false);
                members += 1;
                continue;
            }
        }
        if (namedIn(tree.elements[child], xml.paragraph_uri, &.{"drawText"})) {
            if ((shape != .rect and shape != .curve) or text != null) return unsupported;
            text = child;
            try validateUnlinkedDrawingText(a, tree, child);
            continue;
        }
        const fill = (shape == .rect or shape == .ellipse or shape == .polygon or shape == .curve) and element.is(xml.core_uri, "fillBrush");
        const curve_segment = shape == .curve and element.is(xml.paragraph_uri, "seg");
        const rendering = element.is(xml.paragraph_uri, "renderingInfo");
        const image_rect = shape == .pic and element.is(xml.paragraph_uri, "imgRect");
        const picture_leaf = shape == .pic and (element.is(xml.core_uri, "img") or namedIn(element, xml.paragraph_uri, &.{ "imgClip", "inMargin", "effects" }));
        if (shape == .pic and element.is(xml.core_uri, "img")) {
            const link = try tree.attributeValue(a, child, "", "binaryItemIDRef") orelse return unsupported;
            const value = try link.toUtf8(a, 4096);
            defer a.free(value);
            if (value.len == 0) return unsupported;
            images += 1;
        }
        if (!fill and !curve_segment and !rendering and !image_rect and !picture_leaf and !namedIn(element, xml.core_uri, corePoints(shape)) and !namedIn(element, xml.paragraph_uri, &.{ "offset", "orgSz", "curSz", "flip", "rotationInfo", "lineShape", "shadow", "sz", "pos", "outMargin" })) return unsupported;
        if (!@import("element_whitespace_gaps.zig").empty(tree, child)) return unsupported;
        for (tree.elements[child + 1 ..], child + 1..) |descendant, index| {
            if (descendant.start_tag.start >= element.end) break;
            const color = descendant.is(xml.core_uri, "color");
            if (color and fill and tree.elements[descendant.parent.?].is(xml.core_uri, "gradation")) {
                if (descendant.first_child != null) return unsupported;
                continue;
            }
            if (!@import("element_whitespace_gaps.zig").empty(tree, index) or descendant.parent != child) return unsupported;
            if (image_rect and namedIn(descendant, xml.core_uri, &.{ "pt0", "pt1", "pt2", "pt3" }) and descendant.first_child == null) continue;
            if (rendering and (descendant.is(xml.core_uri, "transMatrix") or descendant.is(xml.core_uri, "scaMatrix") or descendant.is(xml.core_uri, "rotMatrix")) and descendant.first_child == null) continue;
            if (fill and (descendant.is(xml.core_uri, "gradation") or (descendant.is(xml.core_uri, "winBrush") and descendant.first_child == null))) continue;
            return unsupported;
        }
    }
    switch (shape) {
        .rect => {},
        .container => if (members == 0) return unsupported,
        .pic => if (images != 1) return unsupported,
        .line => {
            const endpoints = try @import("line_rendering_endpoints.zig").read(a, tree, node, 64);
            if (std.meta.eql(endpoints[0], endpoints[1])) return unsupported;
        },
        .ellipse => try ellipseFull(a, tree, node),
        .curve => try validateCurve(a, tree, node),
        .polygon => {
            const points = try @import("polygon_geometry_values.zig").read(a, tree, node, 4096);
            defer a.free(points);
            if (points.len < 3) return unsupported;
            for (points) |point| if (point.x == null or point.y == null) return unsupported;
            // An open contour already proves a nonzero edge by its distinct endpoints.
            // Child paint is separate from ownership of the selected complete group.
            if (depth != 0 and points.len < 4 and std.meta.eql(points[0], points[points.len - 1]))
                return unsupported;
        },
    }
}

pub fn validateStandaloneGeometryPayload(a: std.mem.Allocator, tree: *const Tree, node: usize, anchor: @import("run_anchor.zig").Kind) !void {
    const shape: Shape = switch (anchor) {
        .rectangle => .rect,
        .line => .line,
        .ellipse => .ellipse,
        .polygon => if (tree.elements[node].is(xml.paragraph_uri, "curve")) .curve else .polygon,
        else => return unsupported,
    };
    try validatePayload(a, tree, node, shape, 0, false);
}

fn validateGroupedRectangle(a: std.mem.Allocator, tree: *const Tree, node: usize, root: usize, parent: usize) !Owner {
    const flow = try @import("picture_flow_values.zig").readContainer(a, tree, root);
    const frame = try @import("picture_geometry_values.zig").readContainer(a, tree, root);
    if (flow.text_wrap != 3 or frame.treat_as_character != false or frame.width_relative != 4 or
        frame.height_relative != 2 or (frame.width orelse 0) == 0 or (frame.height orelse 0) == 0) return unsupported;
    const host = try validateOwner(a, tree, root);
    defer a.free(host.id);
    const nested = parent != root;
    var peers: usize = 0;
    var child = tree.elements[parent].first_child;
    while (child) |member| : (child = tree.elements[member].next_sibling) {
        if (member != node and groupMember(tree.elements[member]) != null) peers += 1;
    }
    if (peers == 0) return unsupported;
    const instance: ?u32 = if (nested) block: {
        const text = (try @import("drawing_text_values.zig").read(a, tree, node)) orelse return unsupported;
        if (!try @import("drawing_text_snapshot.zig").plainUnlinkedGroupText(a, tree, node, root, text)) return unsupported;
        const value = (try fields.optionalUnsigned(a, tree, node, "instid", 4096)) orelse return unsupported;
        if (value == 0 or try findRectangleInstance(a, tree, value) != node) return ambiguous;
        break :block value;
    } else block: {
        child = tree.elements[node].first_child;
        while (child) |member| : (child = tree.elements[member].next_sibling) {
            if (tree.elements[member].is(xml.paragraph_uri, "drawText")) return unsupported;
        }
        break :block null;
    };
    const raw = try tree.attributeValue(a, node, "", "id") orelse return unsupported;
    const id = try raw.toUtf8(a, 4096);
    errdefer a.free(id);
    if (id.len == 0 or (instance == null and (try findIdentity(a, tree, .rect, id)) != node)) return ambiguous;
    try validateConnectorSubjects(a, tree, node, id);
    return .{ .paragraph = host.paragraph, .id = id, .shape = .rect, .group_root = root, .instance = instance };
}

fn validateOwner(a: std.mem.Allocator, tree: *const Tree, node: usize) anyerror!Owner {
    if (node < tree.elements.len and tree.elements[node].is(xml.paragraph_uri, "rect")) {
        if (try @import("grouped_shape_context.zig").read(tree, node)) |group| {
            if (group.depth != 1 and group.depth != 2) return unsupported;
            if ((group.depth == 1) != (group.parent_container == group.root_anchor)) return unsupported;
            return validateGroupedRectangle(a, tree, node, group.root_anchor, group.parent_container);
        }
    }
    const shape: Shape = switch (@import("run_anchor.zig").kind(tree, node) orelse return unsupported) {
        .rectangle => .rect,
        .line => .line,
        .ellipse => .ellipse,
        .polygon => if (tree.elements[node].is(xml.paragraph_uri, "curve")) .curve else .polygon,
        .container => .container,
        else => return unsupported,
    };
    const run = tree.elements[node].parent.?;
    const paragraph = tree.elements[run].parent.?;
    const section = tree.elements[paragraph].parent orelse return unsupported;
    if (!tree.elements[section].is(xml.section_uri, "sec") or tree.elements[section].parent != null) return unsupported;
    if (((try fields.optionalUnsigned(a, tree, node, "groupLevel", 4096)) orelse 0) != 0) return unsupported;
    const flags = try protection.protection(a, tree, node);
    if (flags.locked or flags.size) return error.ProtectedDrawingDeleteOwner;
    for ([_]usize{ run, paragraph, section }) |ancestor| {
        if ((try protection.protection(a, tree, ancestor)).locked) return error.ProtectedDrawingDeleteOwner;
    }
    try validatePayload(a, tree, node, shape, 0, true);
    const raw = try tree.attributeValue(a, node, "", "id") orelse return unsupported;
    const id = try raw.toUtf8(a, 4096);
    errdefer a.free(id);
    if (id.len == 0) return unsupported;
    if ((try findIdentity(a, tree, shape, id)) != node) return ambiguous;
    switch (shape) {
        .container => try validateGroupSubjects(a, tree, node),
        .ellipse, .line, .polygon, .curve => try validateConnectorSubjects(a, tree, node, id),
        .rect => {
            var missing: usize = 0;
            var duplicate: usize = 0;
            if (fields.uniqueChild(tree, node, "caption", &missing, &duplicate) != null)
                try validateConnectorSubjects(a, tree, node, id);
        },
        .pic => unreachable,
    }
    try @import("source_grid_line_cache.zig").validate(a, tree, paragraph);
    return .{ .paragraph = paragraph, .id = id, .shape = shape };
}

fn validateLive(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: u32) !Owner {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    for (session.sections) |part| {
        if (part.created_tables.entries.items.len != 0) return error.UnsupportedInsertPendingTable;
    }
    var document = try package.inspectDocument(a, session.source, .{});
    defer document.deinit(a);
    try security.validate(a, &document, session.options.max_xml_bytes);
    if (session.original_header) |*header| try security.validateTree(header);
    for (session.sections) |part| try security.validateTree(&part.tree);
    const tree = &session.sections[section].tree;
    const owner = try validateOwner(a, tree, node);
    errdefer a.free(owner.id);
    if ((owner.shape == .container or owner.shape == .rect) and hasCaptionNumber(tree, node))
        try validateNumberedDrawingReferences(a, session, &document);
    const anchor = if (owner.group_root) |root| try shapeHost(a, session, section, std.math.cast(u32, root) orelse return error.LimitExceeded, .container) else switch (owner.shape) {
        .rect => try @import("rectangle_display_host.zig").read(a, session, section, node),
        .line => blk: {
            const line = try @import("line_display_snapshot.zig").read(a, session, section, node);
            break :blk @import("rectangle_display_host.zig").Host{ .paragraph = line.paragraph, .anchor_unit = line.anchor_unit, .anchor_node = line.anchor_node };
        },
        .ellipse, .polygon, .curve, .container => try shapeHost(a, session, section, node, owner.shape),
        .pic => unreachable,
    };
    if (anchor.anchor_node != (owner.group_root orelse node)) return unsupported;
    const unit = std.math.cast(u32, anchor.anchor_unit) orelse return error.LimitExceeded;
    const positions = try @import("field_source_outside_positions.zig").prepareAction(session, section, anchor.paragraph, unit, try std.math.add(u32, unit, 1), .splice);
    if (positions) |segments| session.allocator.free(segments);
    return owner;
}

fn shapeHost(a: std.mem.Allocator, session: *const editor.Session, section: u32, node: u32, shape: Shape) !@import("rectangle_display_host.zig").Host {
    const part = &session.sections[section];
    const source = @import("drawing_display_host.zig");
    const policy: source.Policy = .{ .local = if (part.tree.elements[node].is(xml.paragraph_uri, "arc")) "arc" else @tagName(shape), .kind = switch (shape) {
        .ellipse => .ellipse,
        .polygon, .curve => .polygon,
        .container => .container,
        else => unreachable,
    }, .invalid_node = unsupported, .switch_host = unsupported, .missing_paragraph = unsupported, .unsupported_anchor = unsupported };
    var current = try @import("display_current_paragraphs.zig").read(a, part, session.options);
    defer current.deinit(a);
    const paragraph = try source.currentOrdinal(&part.tree, current.paragraphs, part.first_paragraph, node, policy);
    return .{
        .paragraph = paragraph,
        .anchor_node = try source.sourceAnchor(&part.tree, node, policy),
        .anchor_unit = try source.anchorUnit(a, &part.tree, &current.paragraphs[paragraph - part.first_paragraph], node, policy),
    };
}

fn findIdentity(a: std.mem.Allocator, tree: *const Tree, shape: Shape, id: []const u8) !?usize {
    var node: ?usize = null;
    for (tree.elements, 0..) |element, i| {
        if (groupMember(element) != shape) continue;
        const raw = try tree.attributeValue(a, i, "", "id") orelse continue;
        const text = try raw.toUtf8(a, 4096);
        defer a.free(text);
        if (shape == .container) {
            const requested = normalizedSubjectId(id) orelse return unsupported;
            const candidate = normalizedSubjectId(text) orelse continue;
            if (!std.mem.eql(u8, candidate, requested)) continue;
        } else if (!std.mem.eql(u8, text, id)) continue;
        if (node != null) return ambiguous;
        node = i;
    }
    return node;
}

fn findRectangleInstance(a: std.mem.Allocator, tree: *const Tree, instance: u32) !?usize {
    var result: ?usize = null;
    for (tree.elements, 0..) |element, i| {
        if (!element.is(xml.paragraph_uri, "rect")) continue;
        if ((try fields.optionalUnsigned(a, tree, i, "instid", 4096)) != instance) continue;
        if (result != null) return ambiguous;
        result = i;
    }
    return result;
}

fn savedOwner(a: std.mem.Allocator, document: *const package.Document, source: *const Tree, original: usize, owner: Owner, saved: *const Tree) !Saved {
    const entry = try publication.sectionEntry(document, saved, ambiguous);
    const chosen = (if (owner.instance) |instance|
        try findRectangleInstance(a, saved, instance)
    else
        try findIdentity(a, saved, owner.shape, owner.id)) orelse return stale;
    if (!std.mem.eql(u8, source.sourceOf(original), saved.sourceOf(chosen))) return stale;
    const facts = try validateOwner(a, saved, chosen);
    defer a.free(facts.id);
    return .{ .node = chosen, .paragraph = if (facts.group_root == null) facts.paragraph else null, .entry = entry };
}

pub fn observe(a: std.mem.Allocator, session: *const editor.Session, scope: u64, revision: u32, section: u32, node: u32) !Binding {
    const owner = try validateLive(a, session, section, node);
    defer a.free(owner.id);
    const before = try session.save();
    defer session.allocator.free(before);
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, section, .{});
    defer saved.deinit(a);
    const source = &session.sections[section].tree;
    _ = try savedOwner(a, &document, source, node, owner, &saved);
    return .{
        .scope = scope,
        .section = section,
        .drawing_node = node,
        .revision = revision,
        .serial = session.mutation_serial,
        .source_sha256 = digest(source.source),
        .package_sha256 = digest(before),
    };
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, binding: Binding) !editor.Session {
    if (session.mutation_serial != binding.serial or !std.mem.eql(u8, &digest(before), &binding.package_sha256)) return stale;
    const owner = try validateLive(a, session, binding.section, binding.drawing_node);
    defer a.free(owner.id);
    const source = &session.sections[binding.section].tree;
    if (!std.mem.eql(u8, &digest(source.source), &binding.source_sha256)) return stale;
    var document = try package.inspectDocument(a, before, .{});
    defer document.deinit(a);
    var saved = try document.readSectionTree(a, binding.section, .{});
    defer saved.deinit(a);
    const target = try savedOwner(a, &document, source, binding.drawing_node, owner, &saved);
    return publication.remove(a, session, before, binding.section, target.entry, &saved, target.paragraph, target.node, error.InvalidDrawingDeleteResult);
}
