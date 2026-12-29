//! Border and fill references of the current paragraph or character shapes. Source facts only:
//! which paragraphs share a frame and where it is drawn belong to the page view.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const head = @import("document_xml.zig").head_uri;
const borders = @import("border_fill_source.zig");
const values = @import("xml_values.zig");

pub const Shape = struct {
    id: u32,
    border_fill_id: u32,
    /// left, right, top, bottom in HWPUNIT.
    offsets: [4]i32 = @splat(0),
    connect: bool = false,
    ignore_margin: bool = false,
    style_index: usize,
};
pub const Report = struct {
    shapes: []Shape,
    styles: []borders.Source,
    pub fn deinit(self: *Report, a: std.mem.Allocator) void {
        for (self.styles) |*style| style.deinit();
        a.free(self.styles);
        a.free(self.shapes);
        self.* = undefined;
    }
};

fn text(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?[]u8 {
    const value = (try tree.attributeValue(a, node, "", name)) orelse return null;
    return try value.toUtf8(a, 4096);
}
fn offset(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !i32 {
    const raw = (try text(a, tree, node, name)) orelse return 0;
    defer a.free(raw);
    // Some writers store a negative length as an unsigned number.
    const number = std.fmt.parseInt(i64, std.mem.trim(u8, raw, " \t\r\n"), 10) catch return error.InvalidParagraphBorderOffset;
    if (number < std.math.minInt(i32) or number > std.math.maxInt(u32)) return error.InvalidParagraphBorderOffset;
    return @bitCast(@as(u32, @truncate(@as(u64, @bitCast(number)))));
}
fn flag(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !bool {
    const raw = (try text(a, tree, node, name)) orelse return false;
    defer a.free(raw);
    return values.boolean(raw);
}

pub const Owner = enum { paragraph, character };

pub fn collect(a: std.mem.Allocator, tree: *const Tree, owner_kind: Owner) !Report {
    var shapes: std.ArrayList(Shape) = .empty;
    defer shapes.deinit(a);
    var styles: std.ArrayList(borders.Source) = .empty;
    errdefer {
        for (styles.items) |*style| style.deinit();
        styles.deinit(a);
    }
    var known: std.AutoHashMapUnmanaged(u32, usize) = .empty;
    defer known.deinit(a);
    var index = borders.Index.init(a, tree);
    defer index.deinit();
    for (tree.elements, 0..) |element, node| {
        // A character shape names its border itself, and a paragraph shape in an element of its own.
        const own = owner_kind == .character;
        if (!element.is(head, if (own) "charPr" else "border")) continue;
        const shape_node = if (own) node else element.parent orelse continue;
        if (!own and !tree.elements[shape_node].is(head, "paraPr")) continue;
        const owner = tree.elements[shape_node].parent orelse continue;
        if (!tree.elements[owner].is(head, if (own) "charProperties" else "paraProperties")) continue;
        const fields = @import("table_xml_fields.zig");
        const id = (try fields.optionalUnsigned(a, tree, shape_node, "id", 4096)) orelse return error.InvalidParagraphShapeId;
        const reference = (try fields.optionalUnsigned(a, tree, node, "borderFillIDRef", 4096)) orelse continue;
        if (reference == 0) continue;
        const entry = try known.getOrPut(a, reference);
        if (!entry.found_existing) {
            if (styles.items.len >= 4096) return error.LimitExceeded;
            var style = try borders.readWithIndex(a, tree, reference, &index);
            errdefer style.deinit();
            entry.value_ptr.* = styles.items.len;
            try styles.append(a, style);
        }
        if (shapes.items.len >= 100_000) return error.LimitExceeded;
        try shapes.append(a, .{
            .id = id,
            .border_fill_id = reference,
            .offsets = .{
                try offset(a, tree, node, "offsetLeft"),
                try offset(a, tree, node, "offsetRight"),
                try offset(a, tree, node, "offsetTop"),
                try offset(a, tree, node, "offsetBottom"),
            },
            .connect = try flag(a, tree, node, "connect"),
            .ignore_margin = try flag(a, tree, node, "ignoreMargin"),
            .style_index = entry.value_ptr.*,
        });
    }
    const owned = try shapes.toOwnedSlice(a);
    errdefer a.free(owned);
    return .{ .shapes = owned, .styles = try styles.toOwnedSlice(a) };
}

pub fn read(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, owner_kind: Owner) !Report {
    const profile = try @import("document_provenance.zig").profile(session);
    var result = result: {
        const edited = session.paragraph_resources.entries.items.len != 0 or session.character_resources.entries.items.len != 0;
        // While the whole document is read, its header is parsed once for all of these reads.
        if (try @import("header_read_context.zig").lookup(session)) |context|
            break :result try collect(a, if (edited) try context.currentHeader(false) else try context.originalHeader(), owner_kind);
        if (edited) {
            const header = try @import("header_resource_save.zig").replacementWithCharacters(a, session.source, &session.paragraph_resources, &session.character_resources, session.options.max_xml_bytes);
            defer a.free(header.bytes);
            var tree = try @import("header_tree.zig").parse(a, header.bytes, 0, .{ .max_xml_bytes = session.options.max_xml_bytes });
            defer tree.deinit(a);
            break :result try collect(a, &tree, owner_kind);
        }
        var document = try @import("package.zig").inspectDocument(a, session.source, .{});
        defer document.deinit(a);
        var tree = try document.readHeaderTree(a, .{});
        defer tree.deinit(a);
        break :result try collect(a, &tree, owner_kind);
    };
    errdefer result.deinit(a);
    for (result.styles) |*style| try @import("source_color_projection.zig").enrich(style, profile);
    return result;
}

test "HWPX paragraph border sources keep offsets flags and one style per reference" {
    const a = std.testing.allocator;
    var tree = try @import("xml_part_tree.zig").parse(a, "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head'><h:refList><h:borderFills itemCnt='1'><h:borderFill id='3'><h:leftBorder type='SOLID' width='0.12 mm' color='#000000'/></h:borderFill></h:borderFills><h:paraProperties itemCnt='4'>" ++
        "<h:paraPr id='7'><h:border borderFillIDRef='3' offsetLeft='1' offsetRight='4294967295' offsetTop='1133' offsetBottom='-5' connect='1' ignoreMargin='0'/></h:paraPr>" ++
        "<h:paraPr id='8'><h:border borderFillIDRef='3' ignoreMargin='1'/></h:paraPr>" ++
        "<h:paraPr id='9'><h:border/></h:paraPr><h:paraPr id='10'/></h:paraProperties></h:refList></h:head>", .header, null, 0, .{});
    defer tree.deinit(a);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, input: *const Tree) !void {
            var report = try collect(allocator, input, .paragraph);
            defer report.deinit(allocator);
            try std.testing.expectEqual(@as(usize, 2), report.shapes.len);
            try std.testing.expectEqual(@as(usize, 1), report.styles.len);
            try std.testing.expectEqual(Shape{ .id = 7, .border_fill_id = 3, .offsets = .{ 1, -1, 1133, -5 }, .connect = true, .style_index = 0 }, report.shapes[0]);
            try std.testing.expectEqual(Shape{ .id = 8, .border_fill_id = 3, .ignore_margin = true, .style_index = 0 }, report.shapes[1]);
        }
    }.run, .{&tree});
}

test "HWPX character shapes name their borders themselves" {
    const a = std.testing.allocator;
    var tree = try @import("xml_part_tree.zig").parse(a, "<h:head xmlns:h='http://www.hancom.co.kr/hwpml/2011/head'><h:refList><h:borderFills itemCnt='1'><h:borderFill id='3'><h:leftBorder type='SOLID' width='0.12 mm' color='#000000'/></h:borderFill></h:borderFills>" ++
        "<h:charProperties itemCnt='2'><h:charPr id='4' height='1000' borderFillIDRef='3'/><h:charPr id='5' height='1000'/></h:charProperties>" ++
        "<h:paraProperties itemCnt='1'><h:paraPr id='7'><h:border borderFillIDRef='3'/></h:paraPr></h:paraProperties></h:refList></h:head>", .header, null, 0, .{});
    defer tree.deinit(a);
    var report = try collect(a, &tree, .character);
    defer report.deinit(a);
    try std.testing.expectEqualSlices(Shape, &.{.{ .id = 4, .border_fill_id = 3, .style_index = 0 }}, report.shapes);
}

test "HWPX paragraph border sources read a real document without changing it" {
    const a = std.testing.allocator;
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/parashape.hwpx", a, .limited(4_000_000));
    defer a.free(bytes);
    var session = try @import("editor_session.zig").open(a, bytes, .{});
    defer session.deinit();
    var report = try read(a, &session, .paragraph);
    defer report.deinit(a);
    try std.testing.expect(report.shapes.len != 0);
    for (report.shapes) |shape| try std.testing.expectEqual(shape.border_fill_id, report.styles[shape.style_index].id);
    const saved = try session.save();
    defer a.free(saved);
    try std.testing.expectEqualSlices(u8, bytes, saved);
}
