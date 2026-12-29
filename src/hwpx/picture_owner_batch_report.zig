const std = @import("std");
const owners = @import("picture_owner.zig");
pub const Row = struct { picture_node: usize, owner: ?owners.Owner = null, failure: ?[]const u8 = null };
pub fn read(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, section: usize) ![]Row {
    if (section >= session.sections.len) return error.InvalidSectionIndex;
    var nodes: std.ArrayList(usize) = .empty;
    defer nodes.deinit(a);
    for (session.sections[section].tree.elements, 0..) |element, index| if (element.is(@import("document_xml.zig").paragraph_uri, "pic")) {
        if (nodes.items.len == owners.max_pictures) return error.LimitExceeded;
        try nodes.append(a, index);
    };
    const results = try owners.readMany(a, session, section, nodes.items);
    defer a.free(results);
    const rows = try a.alloc(Row, results.len);
    for (nodes.items, results, rows) |node, result, *row| {
        row.* = .{ .picture_node = node };
        switch (result) {
            .owner => |value| row.owner = value,
            .failure => |err| row.failure = @errorName(err),
        }
    }
    return rows;
}

const image_source = @import("picture_image_source.zig");
const trees = @import("xml_part_tree.zig");

// Bound optional metadata separately from the existing owner report. Rows
// whose image metadata exceeds the budget still retain their owner identity.
const image_source_budget = 8 * 1024 * 1024;

pub fn encode(a: std.mem.Allocator, session: *const @import("editor_session.zig").Session, section: usize) ![]u8 {
    const rows = try read(a, session, section);
    defer a.free(rows);
    return encodeRows(a, &session.sections[section].tree, rows, image_source_budget, session.source);
}

fn encodeRows(a: std.mem.Allocator, tree: *const trees.Tree, rows: []const Row, budget: usize, source: []const u8) ![]u8 {
    var output: std.Io.Writer.Allocating = .init(a);
    defer output.deinit();
    var json: std.json.Stringify = .{ .writer = &output.writer };
    var remaining = budget;
    var colors: Colors = .{ .source = source };
    try json.beginArray();
    for (rows) |row| {
        if (row.owner == null) {
            try json.write(row);
            continue;
        }
        try json.beginObject();
        try json.objectField("picture_node");
        try json.write(row.picture_node);
        try json.objectField("owner");
        try json.write(row.owner);
        try json.objectField("failure");
        try json.write(row.failure);
        try json.objectField("image_source");
        try writeImageSource(a, tree, row.picture_node, &remaining, &json, &colors);
        try json.endObject();
    }
    try json.endArray();
    return output.toOwnedSlice();
}

const policy = @import("source_color_profile.zig");
const Colors = struct {
    source: []const u8,
    profile: ?policy.Profile = null,
    attempted: bool = false,

    fn decode(self: *Colors, a: std.mem.Allocator, raw: u32) !?u32 {
        // Only inspect the producer once and only where byte order matters.
        if (raw == @import("../model/rgb_color.zig").hwp5(raw)) return raw;
        if (!self.attempted) {
            self.attempted = true;
            self.profile = @import("border_fill_profile.zig").read(a, self.source) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => null,
            };
        }
        return try policy.decodeNumber(self.profile orelse return null, .line_color, raw);
    }
};

fn writeImageSource(a: std.mem.Allocator, tree: *const trees.Tree, node: usize, remaining: *usize, json: *std.json.Stringify, colors: *Colors) !void {
    const budget_error = .{ .state = "unsupported", .reason = "PictureImageSourceBudgetExceeded" };
    if (remaining.* == 0) return json.write(budget_error);

    var scratch = std.heap.ArenaAllocator.init(a);
    defer scratch.deinit();
    const temporary = scratch.allocator();
    var observed = image_source.observe(temporary, tree, node) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return json.write(.{ .state = "unsupported", .reason = @errorName(err) }),
    };
    if (observed.hairline_rgb) |raw| {
        observed.hairline_rgb = try colors.decode(temporary, raw);
        if (observed.hairline_rgb == null) observed.border_state = .unsupported;
    }
    const encoded = try std.json.Stringify.valueAlloc(temporary, observed, .{});
    if (encoded.len > remaining.*) {
        remaining.* = 0;
        return json.write(budget_error);
    }
    remaining.* -= encoded.len;
    try json.print("{s}", .{encoded});
}

test "picture owner report retains owner and failure rows across image source refusal" {
    const a = std.testing.allocator;
    const source =
        \\<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core"><hp:p>
        \\  <hp:pic><hc:img binaryItemIDRef="image1"/></hp:pic>
        \\  <hp:pic/>
        \\  <hp:pic/>
        \\</hp:p></hs:sec>
    ;
    var tree = try trees.parse(a, source, .section, 0, 0, .{});
    defer tree.deinit(a);
    const owner: owners.Owner = .{ .paragraph = 1, .anchor_node = 2, .anchor_unit = 1 };
    const rows: []const Row = &.{
        .{ .picture_node = 2, .owner = owner },
        .{ .picture_node = 4, .owner = owner },
        .{ .picture_node = 5, .failure = "TestOwnerFailure" },
    };
    for ([_]usize{ image_source_budget, 0 }) |budget| {
        const bytes = try encodeRows(a, &tree, rows, budget, "");
        defer a.free(bytes);
        const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{});
        defer parsed.deinit();
        const items = parsed.value.array.items;
        try std.testing.expectEqual(@as(usize, 3), items.len);
        try std.testing.expectEqual(@as(i64, 1), items[0].object.get("owner").?.object.get("anchor_unit").?.integer);
        const metadata = items[0].object.get("image_source").?.object;
        if (budget != 0) {
            try std.testing.expectEqualStrings("image1", metadata.get("resource_id").?.string);
            try std.testing.expectEqualStrings("MissingPictureImage", items[1].object.get("image_source").?.object.get("reason").?.string);
        } else {
            try std.testing.expectEqualStrings("PictureImageSourceBudgetExceeded", metadata.get("reason").?.string);
        }
        try std.testing.expectEqualStrings("TestOwnerFailure", items[2].object.get("failure").?.string);
        try std.testing.expect(items[2].object.get("image_source") == null);
    }
}

test "picture hairline color respects producer profile and never guesses on profile failure" {
    const a = std.testing.allocator;
    var colors: Colors = .{ .source = "" };
    try std.testing.expectEqual(@as(?u32, 0xcccccc), try colors.decode(a, 0xcccccc));
    try std.testing.expect(!colors.attempted);
    try std.testing.expectEqual(@as(?u32, null), try colors.decode(a, 0x010203));
    try std.testing.expect(colors.attempted);
    colors.profile = .{ .encoding = .colorref24 };
    try std.testing.expectEqual(@as(?u32, 0x030201), try colors.decode(a, 0x010203));
    colors.profile = .{};
    try std.testing.expectEqual(@as(?u32, 0x010203), try colors.decode(a, 0x010203));
}
