//! Native-only Table 70 candidate for fixed floating rectangle textboxes.
//! Hancom HWP 5.0 rev1.3 defines raw0 as Square and raw3 as TopAndBottom.
//! Keep this outside the public ABI until the raw3 renderer conflict is resolved.
const std = @import("std");
const Section = @import("../../model/document.zig").Section;
const Version = @import("../version.zig").Version;
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const owner = @import("object_outer_margins.zig");

pub const Mode = enum(u3) { square = 0, top_and_bottom = 3 };
pub const Side = enum(u2) { both_sides = 0, left_only = 1, right_only = 2, largest_only = 3 };
pub const Observation = struct { target: owner.Target, flags: u32, mode: ?Mode, side: Side, editable: bool, reason: ?[]const u8 };
pub const Request = struct { target: owner.Target, expected: Mode, expected_side: Side, mode: Mode, side: Side };
const wrap_shift = 21;
const wrap_mask: u32 = 7 << wrap_shift;
const side_shift = 24;
const side_mask: u32 = 3 << side_shift;

pub fn read(a: std.mem.Allocator, raw: []const u8, version: Version, current: Section, selector: owner.Selector, ticket: Ticket, read_only: bool) !Observation {
    const observed = try owner.readForTextboxBodyFlow(a, raw, version, current, selector, ticket, read_only);
    const mode: ?Mode = switch (observed.wrap_ordinal) {
        0 => .square,
        3 => .top_and_bottom,
        else => null,
    };
    // Position admission applies independently of flow and side.
    const positioning_mask: u32 = (3 << 3) | (7 << 5) | (3 << 8) | (7 << 10) | (1 << 13) | (1 << 14);
    const paragraph_top_left: u32 = (2 << 3) | (3 << 8);
    const side: Side = @fromBackingInt(@intCast(@as(u2, @truncate(observed.flags >> side_shift))));
    const reason: ?[]const u8 = observed.reason orelse if (observed.flags & positioning_mask != paragraph_top_left)
        "UnsupportedTextboxBodyFlowPosition"
    else
        null;
    return .{ .target = observed.target, .flags = observed.flags, .mode = mode, .side = side, .editable = reason == null, .reason = reason };
}

pub fn validate(observed: Observation, request: Request) !bool {
    if (!std.meta.eql(observed.target, request.target)) return error.StaleTextboxBodyFlow;
    if (!observed.editable) return error.TextboxBodyFlowReadOnly;
    if (observed.mode != request.expected or observed.side != request.expected_side) return error.StaleTextboxBodyFlow;
    const change_side = request.expected_side != request.side;
    // Direction is dormant in TopAndBottom. A wrap transition carries the
    // saved side unchanged, including on the way back to Square.
    if (change_side and (request.expected != .square or request.mode != .square))
        return error.UnsupportedTextboxBodyFlowSide;
    return request.expected != request.mode or change_side;
}

pub fn write(a: std.mem.Allocator, raw: []const u8, version: Version, current: Section, request: Request, ticket: Ticket, read_only: bool) !?[]u8 {
    const observed = try read(a, raw, version, current, request.target.selector, ticket, read_only);
    if (!try validate(observed, request)) return null;
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const record = tree.nodes[observed.target.control_node].record.framing;
    // The first word is the control ID; the common-property flags follow it.
    if (record.payload.len < 8) return error.InvalidTextboxBodyFlowTarget;
    const offset = record.offset + record.raw.len - record.payload.len + 4;
    if (offset > raw.len or raw.len - offset < 4 or std.mem.readInt(u32, raw[offset..][0..4], .little) != observed.flags)
        return error.InvalidTextboxBodyFlowTarget;
    const flags = (observed.flags & ~(wrap_mask | side_mask)) |
        (@as(u32, @backingInt(request.mode)) << wrap_shift) |
        (@as(u32, @backingInt(request.side)) << side_shift);
    const output = try a.dupe(u8, raw);
    std.mem.writeInt(u32, output[offset..][0..4], flags, .little);
    return output;
}
