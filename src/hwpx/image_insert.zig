//! One owned inline picture candidate, committed only by existing parked History.
const std = @import("std");
const editor = @import("editor_session.zig");
const cell = @import("image_insert_cell.zig");
const insertion = @import("../image/image_insertion.zig");
pub const Request = struct {
    expected_source_sha256: [32]u8,
    target: @import("inline_object_insert.zig").Target,
    width: u32,
    height: u32,
    /// Borrowed until synchronous History.apply returns. Candidate ZIP owns a copy.
    image: []const u8,
};
pub fn validate(request: Request) !void {
    const owner = request.target.owner orelse return error.InlineObjectOwnerRequired;
    switch (owner.kind) {
        .body => {},
        .sourceCell => if (owner.table_node == null or owner.list_node == null or owner.identity != null or owner.row != null or owner.column != null)
            return error.InvalidInlineObjectOwner,
        .createdCell => if (request.target.paragraph != 0 or owner.table_node != null or owner.list_node != null or
            owner.identity == null or owner.row == null or owner.column == null) return error.UnsupportedPictureInsertionHost,
    }
    if (request.target.physical_paragraph != null or request.target.anchor_insertion) return error.InvalidImageInsertRequest;
    _ = try insertion.size(.{ .expected_source_sha256 = request.expected_source_sha256, .target = .{ .section = 0, .paragraph = 1, .unit = 0 }, .expected_text = "", .width = request.width, .height = request.height });
    _ = try insertion.picture_input.inspectImage(request.image, insertion.picture_input.max_image_bytes);
    _ = try insertion.byteOffset(request.target.expected_text, request.target.unit);
}
const transfer = @import("inline_object_table_transfer.zig");

/// A created table's default grid and custom cell borders can receive new
/// header IDs during save. Derive those IDs from live state, never from the
/// claimed cell or from the table XML we are about to validate.
pub fn verifyCreatedTables(live: *const editor.Session, saved: *const editor.Session, placements: *const @import("created_table_placement_receipts.zig").Receipts) !transfer.Proof {
    const styles = @import("created_cell_properties_resources.zig");
    if (!styles.has(live.sections)) return transfer.verify(live, saved, placements);
    const a = live.allocator;
    const limit = live.options.max_xml_bytes;
    const header = if (live.cell_backgrounds.items.len != 0) block: {
        const current = try @import("table_cell_background_save.zig").currentHeader(live);
        defer a.free(current.ids);
        defer a.free(current.offsets);
        defer a.free(current.indices);
        break :block current.replacement;
    } else try @import("header_resource_save.zig").replacementWithFonts(a, live.source, &live.paragraph_resources, &live.character_resources, &live.font_resources, limit);
    defer a.free(header.bytes);
    var resolved = try styles.prepare(a, header.bytes, live.sections, limit, try @import("table_cell_background_session.zig").profile(live));
    defer resolved.deinit(a);
    {
        var package = try @import("package.zig").inspectDocument(a, saved.source, .{});
        defer package.deinit(a);
        var actual = try package.readHeaderTree(a, .{ .tree = .{ .max_xml_bytes = limit } });
        defer actual.deinit(a);
        if (!std.mem.eql(u8, actual.source, resolved.bytes)) return error.SourceBindingMismatch;
    }
    var rendering = live.*;
    rendering.sections = try a.dupe(editor.Section, live.sections);
    defer a.free(rendering.sections);
    for (rendering.sections, resolved.tables) |*section, tables| section.created_tables = tables;
    // Only value-type ownership and placement records leave this scope.
    return transfer.verify(&rendering, saved, placements);
}

pub fn prepareCandidate(live: *const editor.Session, saved: *const editor.Session, before: []const u8, request: Request, physical: @import("inline_object_insert.zig").Target, owners: *const @import("inline_object_table_transfer.zig").Proof) !editor.Session {
    const a = live.allocator;
    try validate(request);
    if (physical.owner != null or physical.physical_paragraph == null or !physical.anchor_insertion) return error.SourceBindingMismatch;
    const wire: insertion.Request = .{
        .expected_source_sha256 = request.expected_source_sha256,
        .target = .{ .section = std.math.cast(u32, physical.section) orelse return error.LimitExceeded, .paragraph = std.math.cast(u32, physical.paragraph) orelse return error.LimitExceeded, .unit = physical.unit },
        .expected_text = physical.expected_text,
        .width = request.width,
        .height = request.height,
    };
    const plan: ?cell.Plan = switch (request.target.owner.?.kind) {
        .body => null,
        .sourceCell => try cell.prove(live, saved, request.target, physical, request.width, request.height),
        .createdCell => try cell.proveCreated(live, saved, owners, request.target, physical, request.width, request.height),
    };
    var prepared = try @import("image_insertion_file.zig").prepareCurrent(a, before, request.image, wire, physical, plan);
    defer prepared.deinit(a);
    var candidate = try editor.open(a, prepared.bytes, live.options);
    errdefer candidate.deinit();
    if (plan) |proof| try proof.verify(&candidate, physical, prepared.instance_id);
    return candidate;
}
