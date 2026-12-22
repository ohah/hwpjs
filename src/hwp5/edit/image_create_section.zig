//! Existing own drawing splice/remap; no chart payload, layout bypass, or opaque template.
const std = @import("std");
const Request = @import("image_create_request.zig").Request;
const Version = @import("../version.zig").Version;
const model = @import("../../model/document.zig");
const rules = @import("../body/control_rules.zig");
const Tree = @import("../body/tree.zig").Tree;

fn requireRectangleBody(tree: Tree, component: usize, shape: usize) !void {
    const list = component + 1;
    const node = tree.nodes[list];
    if (node.record.value != .list_header or node.subtree_end != list + 1) return error.UnsupportedPictureInsertionControl;
    const header = node.record.value.list_header;
    const view = try header.view(.observed8);
    _ = try @import("../body/drawing_text_properties.zig").Properties.parse(view.extra);
    var paragraph = node.subtree_end;
    var count: usize = 0;
    while (paragraph < shape) {
        const owner = tree.nodes[paragraph];
        if (owner.parent != component or owner.record.value != .header or owner.subtree_end > shape)
            return error.UnsupportedPictureInsertionControl;
        var child = paragraph + 1;
        while (child < owner.subtree_end) : (child += 1) {
            const item = tree.nodes[child];
            if (item.subtree_end != child + 1) return error.UnsupportedPictureInsertionControl;
            switch (item.record.value) {
                .text, .char_runs, .line_segments => {},
                else => return error.UnsupportedPictureInsertionControl,
            }
        }
        count += 1;
        paragraph = owner.subtree_end;
    }
    if (count == 0 or count != header.count_raw) return error.UnsupportedPictureInsertionControl;
}

fn requireDrawingLeaf(tree: Tree, component: usize, identity: u32) !void {
    const owned = @import("../body/owned_record.zig");
    const picture_record = @import("../body/shape_picture.zig");
    const line_record = @import("../body/shape_line.zig");
    const rectangle_record = @import("../body/shape_rectangle.zig");
    const ellipse_record = @import("../body/shape_ellipse.zig");
    const arc_record = @import("../body/shape_arc.zig");
    const polygon_record = @import("../body/shape_polygon.zig");
    const curve_record = @import("../body/shape_curve.zig");
    const ole_record = @import("../body/ole.zig");
    const tag = switch (identity) {
        rules.id("$pic") => picture_record.tag,
        rules.id("$lin") => line_record.tag,
        rules.id("$rec") => rectangle_record.tag,
        rules.id("$ell") => ellipse_record.tag,
        rules.id("$arc") => arc_record.tag,
        rules.id("$pol") => polygon_record.tag,
        rules.id("$cur") => curve_record.tag,
        rules.id("$ole") => ole_record.tag,
        else => return error.UnsupportedPictureInsertionControl,
    };
    const child = (try owned.find(tree, component, tag)) orelse return error.UnsupportedPictureInsertionControl;
    // The original direct drawing subtree is copied unchanged by writeWith.
    if (tree.nodes[child].subtree_end != child + 1 or
        tree.nodes[component].subtree_end != child + 1)
        return error.UnsupportedPictureInsertionControl;
    if (child != component + 1) {
        if (identity != rules.id("$rec")) return error.UnsupportedPictureInsertionControl;
        try requireRectangleBody(tree, component, child);
    }
    const payload = tree.nodes[child].record.framing.payload;
    switch (identity) {
        rules.id("$pic") => _ = try picture_record.Picture.parse(payload, .interleaved, .base73),
        rules.id("$lin") => _ = try line_record.Line.parse(payload),
        rules.id("$rec") => _ = try rectangle_record.Rectangle.parse(payload, .observed_points),
        rules.id("$ell") => _ = try ellipse_record.Ellipse.parse(payload),
        rules.id("$arc") => {
            const arc = arc_record.Arc.parse(payload, .specified_u32) catch return error.UnsupportedPictureInsertionControl;
            if (arc.extra.len != 0) return error.UnsupportedPictureInsertionControl;
        },
        rules.id("$pol") => {
            // Exact framing distinguishes the specified 2-byte count from
            // the observed 4-byte count plus a 4-byte opaque suffix.
            const layout: polygon_record.Layout, const tail: usize = switch (payload.len % 8) {
                2 => .{ .specified_i16_axes, 0 },
                0 => .{ .observed_i32_points, 4 },
                else => return error.UnsupportedPictureInsertionControl,
            };
            const polygon = polygon_record.Polygon.parse(payload, layout) catch return error.UnsupportedPictureInsertionControl;
            if (polygon.points.count() < 3 or polygon.extra.len != tail) return error.UnsupportedPictureInsertionControl;
        },
        rules.id("$cur") => {
            // There is one segment byte per adjacent pair of points.
            const layout: curve_record.Layout, const tail: usize = switch (payload.len % 9) {
                1 => .{ .specified_i16_axes, 0 },
                7 => .{ .observed_i32_points, 4 },
                else => return error.UnsupportedPictureInsertionControl,
            };
            const curve = curve_record.Curve.parse(payload, layout) catch return error.UnsupportedPictureInsertionControl;
            if (curve.points.count() < 2 or curve.extra.len != tail) return error.UnsupportedPictureInsertionControl;
        },
        rules.id("$ole") => {
            const ole = try ole_record.Properties.parseKnown(payload);
            if (ole.layout != .spec24 or ole.hasMoniker() or ole.drawingAspect() != 1 or
                ole.bin_data_id == 0 or ole.extent_x <= 0 or ole.extent_y <= 0)
                return error.UnsupportedPictureInsertionControl;
        },
        else => unreachable,
    }
}

fn requireGroupDrawing(tree: Tree, root: usize) !void {
    const component_record = @import("../body/shape_component.zig");
    const validation = @import("../body/shape_validation.zig");
    var report: @import("../body/group_validation.zig").Report = .{};
    for (root..tree.nodes[root].subtree_end) |index| {
        const node = tree.nodes[index];
        if (node.record.framing.tag != component_record.tag) continue;
        const component = try component_record.Component.parse(node.record.framing.payload, try validation.componentLayout(tree, index));
        if (component.id != rules.id("$con")) {
            try requireDrawingLeaf(tree, index, component.id);
            continue;
        }
        try report.add(tree, index, component);
        var child = index + 1;
        while (child < node.subtree_end) : (child = tree.nodes[child].subtree_end) {
            if (tree.nodes[child].record.framing.tag != component_record.tag)
                return error.UnsupportedPictureInsertionControl;
        }
    }
    if (report.empty_groups != 0) return error.UnsupportedPictureInsertionControl;
}

fn requireDirectDrawings(a: std.mem.Allocator, tree: Tree, owner: usize, expected: usize) !void {
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    const owned = @import("../body/owned_record.zig");
    const component_record = @import("../body/shape_component.zig");
    var count: usize = 0;
    for (links.items) |link| {
        if (link.paragraph_node != owner or link.code != 11 or link.id != rules.drawing_id) continue;
        if (link.identity != .exact) return error.UnsupportedPictureInsertionControl;
        const root = link.control_node;
        const component = (try owned.find(tree, root, component_record.tag)) orelse return error.UnsupportedPictureInsertionControl;
        if (component != root + 1 or tree.nodes[root].subtree_end != tree.nodes[component].subtree_end)
            return error.UnsupportedPictureInsertionControl;
        const identity = try component_record.identity(tree.nodes[component].record.framing.payload);
        if (identity == rules.id("$con")) {
            try requireGroupDrawing(tree, component);
        } else {
            try requireDrawingLeaf(tree, component, identity);
        }
        count += 1;
    }
    if (count != expected) return error.UnsupportedPictureInsertionControl;
}

/// The host text keeps every other character and control as it is. Only the
/// records of one new drawing are added between them.
fn retainedControl(code: u16, data: []const u8) bool {
    return switch (code) {
        // Tab, line break, hyphen and fixed spaces have no record.
        9, 10, 24, 30, 31 => true,
        11 => id: {
            const value = std.mem.readInt(u32, data[0..4], .little);
            break :id value == rules.table_id or value == rules.equation_id;
        },
        // Hidden comment, header or footer, note, numbers, page controls,
        // bookmark and ruby text.
        15, 16, 17, 18, 21, 22, 23 => true,
        else => false,
    };
}

fn requireExactLinks(a: std.mem.Allocator, tree: Tree, owner: usize) !void {
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    for (links.items) |link| if (link.paragraph_node == owner and link.identity != .exact) return error.UnsupportedPictureInsertionControl;
}

// Ephemeral author-only context. The file version is from the current source,
// never an ABI/client field and never retained by History.
const DrawingRequest = struct {
    target: @import("equation_create_request.zig").Target,
    expected_text_utf16le: []const u8,
    box: @import("equation_create_request.zig").Box,
    image: []const u8,
    version: Version,
    ordinal: u16,
    fn plain(self: DrawingRequest) Request {
        return .{ .target = self.target, .expected_text_utf16le = self.expected_text_utf16le, .box = self.box, .image = self.image };
    }
};

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, index: usize, req: Request, id: u32, ordinal: u16, char_count: usize, limit: usize) !@import("../chart/create_section.zig").Result {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (index >= current.paragraphs.len) return error.InvalidParagraph;
    const p = current.paragraphs[index];
    // The shared splice requires the image author's physical cell proof below.
    if (p.range_tags) |ranges| if (ranges.len != 0) return error.UnsupportedRangeSemantics;
    const text = try @import("plain_text_content.zig").editableTextBytes(a, p);
    defer a.free(text);
    try @import("control_boundaries.zig").validate(text, req.target.anchor.unit, req.target.anchor.unit);
    var it = try @import("../body/text.zig").Iterator.init(text);
    var prefix: usize = 0;
    var drawings: usize = 0;
    var retained = false;
    while (try it.next()) |token| {
        if (token.value != .control) continue;
        const control = token.value.control;
        if (control.code == 13 and token.start_unit + 1 == text.len / 2) continue;
        if (control.code == 2 and token.start_unit == prefix) {
            const control_id = std.mem.readInt(u32, control.data[0..4], .little);
            if (control_id == rules.section_id or control_id == rules.column_id) {
                prefix = token.start_unit + 8;
                continue;
            }
        }
        if (control.code == 11 and std.mem.readInt(u32, control.data[0..4], .little) == rules.drawing_id) {
            drawings += 1;
            continue;
        }
        if (retainedControl(control.code, control.data)) {
            retained = true;
            continue;
        }
        return error.UnsupportedPictureInsertionControl;
    }
    if (retained) try requireExactLinks(a, tree, try p.originalNode());
    if (drawings != 0) try requireDirectDrawings(a, tree, try p.originalNode(), drawings);
    if (req.target.anchor.unit < prefix) return error.InvalidPictureInsertionPosition;
    const drawing: DrawingRequest = .{ .target = req.target, .expected_text_utf16le = req.expected_text_utf16le, .box = req.box, .image = req.image, .version = version, .ordinal = ordinal };
    return @import("../chart/create_section.zig").writeWith(a, raw, version, current, index, drawing, id, ordinal, char_count, limit, Author);
}
const Author = struct {
    pub const verifyCell = @import("image_cell_host.zig").verify;
    pub fn checkCell(a: std.mem.Allocator, tree: Tree, raw: []const u8, _: Version, current: model.Section, index: usize, req: DrawingRequest, _: u32, _: u16, limit: usize) !void {
        try @import("image_cell_host.zig").inspectPicture(a, tree, raw, current, index, req.plain(), limit);
    }
    pub fn create(a: std.mem.Allocator, req: DrawingRequest, id: u32, level: u10, ordinal: u16, limit: usize) !@import("equation_create_records.zig").Fragment {
        try @import("image_create_request.zig").validate(req.plain());
        const raster = try @import("../../image/picture_input.zig").inspectRaster(req.image, 8 * 1024 * 1024);
        const payloads = try @import("image_insertion_records.zig").create(req.version, .{ .width = req.box.width, .height = req.box.height }, raster.pixels, ordinal, id);
        return .{ .allocator = a, .anchor = payloads.text_control, .records = try @import("image_insertion_records.zig").encode(a, &payloads, level, limit) };
    }
    pub fn verify(a: std.mem.Allocator, raw: []const u8, version: Version, id: u32, ordinal: u16, req: DrawingRequest) !void {
        try verifyDrawing(a, raw, version, id, ordinal, req.plain(), null);
    }
};
/// Base-prefix inventory preserves unrelated legacy tails; inspect the new site's exact prefix.
pub fn verifyDrawing(a: std.mem.Allocator, raw: []const u8, version: Version, id: u32, ordinal: u16, req: Request, anchor: ?u32) !void {
    const sites = try @import("picture_sources.zig").read(a, raw, version, .base73);
    defer a.free(sites);
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var found: usize = 0;
    for (sites) |site| if (site.bin_data_id == ordinal) {
        const picture = try @import("../body/shape_picture.zig").Picture.parse(tree.nodes[site.picture_node].record.framing.payload, .interleaved, .with_instance78);
        const common = try @import("../body/object_common.zig").parseControl(tree.nodes[site.owner_node].record.value.control_header);
        const raster = try @import("../../image/picture_input.zig").inspectRaster(req.image, 8 * 1024 * 1024);
        const source_size = try @import("image_insertion_profile.zig").sourceSize(raster.pixels);
        if (!std.meta.eql(picture.crop, [4]i32{ 0, 0, @intCast(source_size.width), @intCast(source_size.height) })) return error.PictureInsertionVerificationFailed;
        const profile = try @import("image_insertion_profile.zig").layout(version);
        const selected: ?@import("../body/picture_additional.zig").Layout = switch (profile) {
            .effects_only => null,
            .dimensions8 => .dimensions8,
            .with_alpha9 => .with_alpha9,
        };
        var tail_reader: @import("../../binary/reader.zig").Reader = .{ .bytes = picture.extra };
        const tail = try @import("../body/picture_tail.zig").Tail.read(&tail_reader, selected);
        if (tail.effects.flags != 0 or tail_reader.offset != picture.extra.len) return error.PictureInsertionVerificationFailed;
        if (tail.properties) |properties| if (properties.width != source_size.width or properties.height != source_size.height or (properties.alpha orelse 0) != 0) return error.PictureInsertionVerificationFailed;

        if (picture.instance_id != id or common.instance_id != id or common.width != req.box.width or common.height != req.box.height or common.flags & 1 == 0) return error.PictureInsertionVerificationFailed;
        if (anchor) |expected| {
            var matched: usize = 0;
            for (links.items) |link| if (link.control_node == site.owner_node and link.start_unit == expected) {
                matched += 1;
            };
            if (matched != 1) return error.PictureInsertionVerificationFailed;
        }
        found += 1;
    };
    if (found != 1) return error.PictureInsertionVerificationFailed;
}
