const std = @import("std");
const Request = @import("image_create_request.zig").Request;
pub const Prepared = @import("../chart/create_session.zig").Prepared;
pub const validate = @import("image_create_request.zig").validate;
pub const checkCellSource = @import("image_cell_host.zig").checkSource;
pub const write = @import("image_create_section.zig").write;
pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const @import("../../model/document.zig").Document, pending: []const @import("created_table_values.zig").Values, backgrounds: @import("cell_background_values.zig").Values, version: @import("../version.zig").Version, request: Request, ordinal: u16, resources: @import("created_table_records.zig").Resources, limits: @import("created_table_records.zig").Limits) !Prepared {
    return @import("../chart/create_session.zig").prepareWith(a, decoded, document, pending, backgrounds, version, request, ordinal, resources, limits, @This());
}
pub fn verify(a: std.mem.Allocator, raw: []const u8, version: @import("../version.zig").Version, id: u32, ordinal: u16, request: Request, _: @import("../../model/document.zig").Section, _: usize, check_anchor: bool) !void {
    try @import("image_create_section.zig").verifyDrawing(a, raw, version, id, ordinal, request, if (check_anchor) request.target.anchor.unit else null);
}
pub fn verifyFile(a: std.mem.Allocator, bytes: []const u8, request: Request, ordinal: u16, entry: @import("../chart/created_resources.zig").Entry, original: *const @import("../text_source.zig").Source, before: @import("../../model/document.zig").Section, prepared: *const Prepared, exact: bool) !void {
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    var resources = try @import("binary_resource_index.zig").Index.init(a, &source);
    defer resources.deinit(a);
    if (ordinal == 0 or ordinal > resources.records.len) return error.PictureInsertionVerificationFailed;
    const resource = resources.records[ordinal - 1];
    if (resource.data != .embedding or resource.data.embedding.id != entry.physical or try resource.isCompressed(source.header.has(.compressed))) return error.PictureInsertionVerificationFailed;
    const index = try source.file.findExact(entry.path) orelse return error.MissingHwpEntry;
    if (!std.mem.eql(u8, source.file.entries[index].content, request.image) or !std.mem.eql(u8, entry.bytes, request.image)) return error.PictureInsertionVerificationFailed;
    const raw = try source.decodeSection(a, request.target.section);
    defer a.free(raw);
    // Check the prospective CFB, including the effect of deferred save writers,
    // against the exact section whose physical cell and splice were verified.
    // Unsaved tables add records, so the caller repeats this without them.
    const target = try @import("created_table_anchor.zig").resolve(a, &before, request.target.anchor);
    if (exact and before.paragraphs[target].parent_node != null) {
        const basis = prepared.section.rebased_source orelse return error.SourceBindingMismatch;
        // The live basis keeps every node. The file omits new empty cell
        // breaks, including those beside this picture after a cell split.
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const expected = try @import("empty_paragraph_save.zig").prepare(arena.allocator(), original, request.target.section, basis.bytes);
        if (!std.mem.eql(u8, raw, expected)) return error.PictureInsertionVerificationFailed;
    }
    const sites = try @import("picture_sources.zig").read(a, raw, source.header.version(), .base73);
    defer a.free(sites);
    var found: usize = 0;
    for (sites) |site| if (site.bin_data_id == ordinal) {
        found += 1;
    };
    if (found != 1) return error.PictureInsertionVerificationFailed;
    // Inventory uses base73 to preserve unrelated old tails. Read the newly
    // authored site's explicit prefix for its instance, never the absent field
    // of that conservative inventory view.
    var tree = try @import("source_tree.zig").parse(a, raw, source.header.version(), .{});
    defer tree.deinit(a);
    for (sites) |site| if (site.bin_data_id == ordinal) {
        const payload = tree.nodes[site.picture_node].record.framing.payload;
        const picture = try @import("../body/shape_picture.zig").Picture.parse(payload, .interleaved, if (payload.len == 73) .base73 else .with_instance78);
        const id = picture_id: {
            // An older picture has no number of its own. Its drawing keeps the one given to both.
            if (picture.instance_id) |value| break :picture_id value;
            break :picture_id (try @import("../body/object_common.zig").parseControl(tree.nodes[site.owner_node].record.value.control_header)).instance_id;
        };
        try @import("image_create_section.zig").verifyDrawing(a, raw, source.header.version(), id, ordinal, request, null);
    };
}
