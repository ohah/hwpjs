//! Physical field ownership and byte-preserving destination replacement.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const web = @import("hyperlink_web.zig");
const bindings = @import("field_bindings.zig");
pub const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
pub const Selector = struct { section: usize, control_node: u32 };
pub const Request = struct { selector: Selector, ticket: Ticket, before: []const u8, address: []const u8 };

fn selected(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, control: u32) !bindings.Binding {
    const items = try bindings.collectReadable(a, raw, version, section);
    defer a.free(items);
    for (items) |item| {
        if (item.source_node == control and item.span.field_id == web.id) return item;
    }
    return error.SourceBindingMismatch;
}

pub fn read(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, control: u32) ![]u8 {
    return web.address(a, (try selected(a, raw, version, section, control)).properties.command);
}

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, section: model.Section, request: Request, limit: usize) !?[]u8 {
    const control = request.selector.control_node;
    const binding = try selected(a, raw, version, section, control);
    const current = try web.address(a, binding.properties.command);
    defer a.free(current);
    if (!std.mem.eql(u8, current, request.before)) return error.SourceBindingMismatch;
    if (std.mem.eql(u8, current, request.address)) return null;
    const command = try web.command(a, request.address);
    defer a.free(command);
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const node = tree.nodes[control];
    if (node.record.framing.tag != 71 or node.subtree_end != @as(usize, control) + 1) return error.UnsupportedHyperlinkCommand;
    const head = try @import("../body/control_header.zig").Header.parse(node.record.framing.payload);
    if (head.id != web.id) return error.SourceBindingMismatch;
    const updated = try web.payload(a, binding.properties, command);
    defer a.free(updated);
    const record = node.record.framing;
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    if (raw.len > limit) return error.LimitExceeded;
    try out.appendSlice(a, raw[0..record.offset]);
    try @import("../record_writer.zig").append(a, &out, record.tag, record.level, updated, limit);
    const tail = raw[record.offset + record.raw.len ..];
    if (tail.len > limit - out.items.len) return error.LimitExceeded;
    try out.appendSlice(a, tail);
    return try out.toOwnedSlice(a);
}
