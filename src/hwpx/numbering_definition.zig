//! Adds a numbering definition to the header and numbers paragraphs with it.
const std = @import("std");
const editor = @import("editor_session.zig");
const Change = @import("xml_source_writer.zig").Change;
const model = @import("../model/numbering_definition.zig");
const head_uri = @import("document_xml.zig").head_uri;

/// `before` is the package that `paragraph` belongs to. Paragraphs count from one through the document.
pub fn write(a: std.mem.Allocator, before: []const u8, section: usize, paragraph: usize, value: model.Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const limit = options.max_xml_bytes;
    var document = try @import("package.zig").inspectDocument(own, before, .{});
    const header = try document.readHeaderTree(own, .{ .tree = .{ .max_xml_bytes = limit } });
    var list: ?usize = null;
    var tabs: ?usize = null;
    var last: ?usize = null;
    var count: u32 = 0;
    var id: u32 = 1;
    for (header.elements, 0..) |element, node| {
        if (element.is(head_uri, "tabProperties")) tabs = node;
        if (element.is(head_uri, "numberings")) list = node;
        if (list == null or element.parent != list or !element.is(head_uri, "numbering")) continue;
        last = node;
        count += 1;
        id = @max(id, (try @import("table_xml_fields.zig").optionalUnsigned(own, &header, node, "id", 4096) orelse return error.UnsupportedNumberingList) +| 1);
    }
    const near = header.elements[list orelse tabs orelse return error.UnsupportedNumberingList];
    const tag = header.source[near.start_tag.start + 1 .. near.start_tag.end];
    const prefix = if (std.mem.indexOfScalar(u8, tag[0..std.mem.indexOfAny(u8, tag, " \t\r\n/>").?], ':')) |at| tag[0 .. at + 1] else "";
    var xml: std.ArrayList(u8) = .empty;
    try xml.appendSlice(own, try std.fmt.allocPrint(own, "<{s}numbering id=\"{d}\" start=\"1\">", .{ prefix, id }));
    for (value.levels, 1..) |level, number| {
        var format: [32]u8 = undefined;
        try xml.appendSlice(own, try std.fmt.allocPrint(own, "<{0s}paraHead start=\"1\" level=\"{1d}\" align=\"LEFT\" useInstWidth=\"1\" autoIndent=\"1\" widthAdjust=\"0\" textOffsetType=\"PERCENT\" textOffset=\"50\" numFormat=\"{2s}\" charPrIDRef=\"4294967295\" checkable=\"0\">{3s}</{0s}paraHead>", .{ prefix, number, std.ascii.upperString(&format, @tagName(level.format)), try @import("../xml/text_writer.zig").encode(own, level.text, limit) }));
    }
    try xml.appendSlice(own, try std.fmt.allocPrint(own, "</{s}numbering>", .{prefix}));
    var changes: std.ArrayList(Change) = .empty;
    if (last) |node| {
        const element = header.elements[list.?];
        try changes.append(own, .{ .start = element.start_tag.start, .end = element.start_tag.end, .text = "", .serialized_xml = try @import("xml_scalar_attributes_upsert.zig").write(own, &header, list.?, &.{"itemCnt"}, .{try std.fmt.allocPrint(own, "{d}", .{count + 1})}, limit) });
        try changes.append(own, .{ .start = header.elements[node].end, .end = header.elements[node].end, .text = "", .serialized_xml = xml.items });
    } else {
        // An empty list goes for one with this definition.
        const whole = try std.fmt.allocPrint(own, "<{0s}numberings itemCnt=\"1\">{1s}</{0s}numberings>", .{ prefix, xml.items });
        try changes.append(own, .{ .start = if (list != null) near.start_tag.start else near.end, .end = near.end, .text = "", .serialized_xml = whole });
    }
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = document.manifest.items[header.item_index].entry_index orelse return error.ExternalHeaderXml, .bytes = try @import("xml_source_writer.zig").write(own, header.source, changes.items, limit) }}, .{ .max_output_bytes = options.max_output_bytes });
    defer a.free(bytes);
    var session = try editor.open(a, bytes, options);
    defer session.deinit();
    for (0..value.paragraphs) |index| _ = try @import("paragraph_bullet_session.zig").apply(&session, section, paragraph + index, .{ .id = id, .kind = .number, .level = 0 });
    return session.save();
}
