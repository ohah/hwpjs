//! Own generated-cell boundary. No original table/list address is accepted.
const std = @import("std");
const values = @import("../model/created_cell_properties_values.zig");
const Ticket = @import("../model/history_mutation_epoch.zig").Ticket;
pub const max_request_bytes = 16 * 1024;
const Witness = struct { document: []const u8, generation: []const u8, owner: []const u8, epoch: []const u8 };
const Wire = struct {
    section: u32,
    identity: []const u8,
    row: u32,
    column: u32,
    expected: values.Frame,
    witness: Witness,
    vertical_alignment: ?u8 = null,
    size: values.Size = .{},
    appearance: @import("../model/border_fill_patch.zig").Patch = .{},
    insets: ?std.json.Value = null,
};
fn decimal(text: []const u8) !u64 {
    if (text.len == 0 or text.len > 20 or (text.len > 1 and text[0] == '0')) return error.InvalidCreatedCellWitness;
    for (text) |c| if (c < '0' or c > '9') return error.InvalidCreatedCellWitness;
    return std.fmt.parseInt(u64, text, 10) catch error.InvalidCreatedCellWitness;
}
pub fn decode(a: std.mem.Allocator, bytes: []const u8) !values.Request {
    return decodeRequest(a, bytes, false);
}

pub fn decodeInsets(a: std.mem.Allocator, bytes: []const u8) !values.Request {
    return decodeRequest(a, bytes, true);
}

fn readInsets(value: std.json.Value) !@import("../model/created_cell_insets.zig").Edit {
    const invalid = error.InvalidCreatedCellInsetsRequest;
    if (value != .object or value.object.count() != 2) return invalid;
    const expected = value.object.get("expected") orelse return invalid;
    const patch = value.object.get("patch") orelse return invalid;
    if (expected != .object or expected.object.count() != 2) return invalid;
    const use_cell = expected.object.get("use_cell") orelse return invalid;
    const cell = expected.object.get("cell") orelse return invalid;
    if (use_cell != .bool or cell != .array or cell.array.items.len != 4) return invalid;
    var axes: [4]u32 = undefined;
    for (cell.array.items, &axes) |axis, *out| {
        if (axis != .integer) return invalid;
        out.* = std.math.cast(u32, axis.integer) orelse return invalid;
    }
    return .{ .expected = .{ .use_cell = use_cell.bool, .cell = axes }, .patch = try @import("original_cell_insets_wire.zig").decodePatch(patch) };
}

fn decodeRequest(a: std.mem.Allocator, bytes: []const u8, insets_only: bool) !values.Request {
    if (bytes.len > max_request_bytes) return error.LimitExceeded;
    var parsed = try std.json.parseFromSlice(Wire, a, bytes, .{});
    defer parsed.deinit();
    const w = parsed.value;
    // Optional means absent, never an explicit JSON null. Keep strict numeric0..2.
    var raw = try std.json.parseFromSlice(std.json.Value, a, bytes, .{});
    defer raw.deinit();
    var alignment: ?@import("../model/cell_vertical_alignment.zig").Alignment = null;
    if (raw.value.object.get("vertical_alignment")) |value| {
        if (value != .integer or value.integer < 0 or value.integer > 2) return error.InvalidCreatedCellVerticalAlignment;
        alignment = @import("../model/cell_vertical_alignment.zig").fromRaw(@intCast(value.integer)).?;
    }
    const insets = if (insets_only)
        try readInsets(raw.value.object.get("insets") orelse return error.InvalidCreatedCellInsetsRequest)
    else if (raw.value.object.contains("insets"))
        return error.InvalidCreatedCellInsetsRequest
    else
        null;
    const identity = try decimal(w.identity);
    if (identity == 0) return error.InvalidCreatedTableIdentity;
    return .{ .address = .{ .section = w.section, .identity = identity, .row = w.row, .column = w.column }, .expected_ticket = .{ .binding = .{ .document = try decimal(w.witness.document), .generation = try decimal(w.witness.generation), .owner = try decimal(w.witness.owner) }, .epoch = try decimal(w.witness.epoch) }, .expected = w.expected, .vertical_alignment = alignment, .size = w.size, .appearance = w.appearance, .insets = insets };
}
pub fn decodeInsetsAddress(a: std.mem.Allocator, bytes: []const u8) !values.Address {
    if (bytes.len > max_request_bytes) return error.LimitExceeded;
    const parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer parsed.deinit();
    const root = parsed.value;
    const invalid = error.InvalidCreatedCellInsetsRequest;
    if (root != .object or root.object.count() != 4) return invalid;
    const identity_text = root.object.get("identity") orelse return invalid;
    if (identity_text != .string) return invalid;
    const identity = try decimal(identity_text.string);
    if (identity == 0) return error.InvalidCreatedTableIdentity;
    var indices: [3]u32 = undefined;
    for ([_][]const u8{ "section", "row", "column" }, &indices) |key, *index| {
        const raw = root.object.get(key) orelse return invalid;
        if (raw != .integer) return invalid;
        index.* = std.math.cast(u32, raw.integer) orelse return invalid;
    }
    return .{ .section = indices[0], .identity = identity, .row = indices[1], .column = indices[2] };
}

fn witness(ticket: Ticket, buffers: *[4][20]u8) !Witness {
    return .{
        .document = try std.fmt.bufPrint(&buffers[0], "{d}", .{ticket.binding.document}),
        .generation = try std.fmt.bufPrint(&buffers[1], "{d}", .{ticket.binding.generation}),
        .owner = try std.fmt.bufPrint(&buffers[2], "{d}", .{ticket.binding.owner}),
        .epoch = try std.fmt.bufPrint(&buffers[3], "{d}", .{ticket.epoch}),
    };
}

pub fn ticketJSON(a: std.mem.Allocator, ticket: Ticket) ![]u8 {
    var buffers: [4][20]u8 = undefined;
    return std.json.Stringify.valueAlloc(a, try witness(ticket, &buffers), .{});
}

pub fn insetsObservation(a: std.mem.Allocator, result: anytype) ![]u8 {
    var buffers: [4][20]u8 = undefined;
    const defaults: ?[4]u32 = if (@hasField(@TypeOf(result), "table_defaults")) result.table_defaults else null;
    return std.json.Stringify.valueAlloc(a, .{
        .witness = try witness(result.ticket, &buffers),
        .frame = result.frame,
        .source = result.source,
        .effective = result.effective,
        .table_defaults = defaults,
    }, .{ .emit_null_optional_fields = false });
}
