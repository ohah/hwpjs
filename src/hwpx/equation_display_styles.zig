//! Source display attributes, with the frame that a script edit gave.
const std = @import("std");
const editor = @import("editor_session.zig");
const fields = @import("equation_fields.zig");
pub const Row = struct {
    node: usize,
    font: ?[]const u8 = null,
    base_unit: ?[]const u8 = null,
    base_line: ?[]const u8 = null,
    text_color: ?[]const u8 = null,
    line_mode: ?[]const u8 = null,
    error_name: ?[]const u8 = null,
    source_size: ?@import("equation_source_size.zig").Size = null,
    inline_margins: ?[2]u16 = null,
    affect_line_spacing: ?bool = null,
    empty_version: ?bool = null,
    size_error: ?[]const u8 = null,
};
pub const Report = struct {
    arena: std.heap.ArenaAllocator,
    rows: []Row,
    pub fn deinit(self: *Report) void {
        self.arena.deinit();
        self.* = undefined;
    }
};
pub fn read(a: std.mem.Allocator, session: *const editor.Session, section: usize) !Report {
    const sites = try @import("equation_script_sources.zig").read(a, session, section);
    defer a.free(sites);
    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    const rows = try owned.alloc(Row, sites.len);
    var budget: fields.Budget = .{ .max = session.options.max_text_bytes };
    for (sites, rows) |site, *row| {
        row.* = .{ .node = site.node };
        const values = fields.read(a, owned, &session.sections[section].tree, site.node, editor.siteOptions(session.options).max_attribute_bytes, &budget) catch |err| switch (err) {
            error.OutOfMemory, error.LimitExceeded => return err,
            else => {
                row.error_name = @errorName(err);
                continue;
            },
        };
        row.font = values.get(.font);
        row.base_unit = values.get(.base_unit);
        row.base_line = values.get(.base_line);
        row.text_color = values.get(.text_color);
        row.line_mode = values.get(.line_mode);
        row.source_size = @import("equation_source_size.zig").read(a, owned, &session.sections[section].tree, site.node, editor.siteOptions(session.options).max_attribute_bytes, &budget) catch |err| switch (err) {
            error.OutOfMemory, error.LimitExceeded => return err,
            else => blk: {
                row.size_error = @errorName(err);
                break :blk null;
            },
        };
        if (row.source_size != null) {
            const frame = @import("equation_display_sites.zig").inlineFrame(a, &session.sections[section].tree, site.node) catch |err| switch (err) {
                error.OutOfMemory => return err,
                else => null,
            };
            if (frame) |inline_frame| {
                row.inline_margins = inline_frame.margins;
                if (values.get(.version)) |version| row.empty_version = version.len == 0;
                row.affect_line_spacing = inline_frame.affect_line_spacing;
            }
        }
        const box = session.sections[section].equation_scripts.boxOf(site.node) orelse continue;
        row.base_line = try std.fmt.allocPrint(owned, "{d}", .{box.base_line});
        if (row.source_size) |*size| {
            size.width = try std.fmt.allocPrint(owned, "{d}", .{box.width});
            size.height = try std.fmt.allocPrint(owned, "{d}", .{box.height});
        }
    }
    return .{ .arena = arena, .rows = rows };
}
