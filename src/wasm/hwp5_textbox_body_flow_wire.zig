//! Optional v1, using the outer-margin current-owner witness lifecycle.
const std = @import("std");
const native = @import("../hwp5/edit/textbox_body_flow.zig");
const owner = @import("../hwp5/edit/object_outer_margins.zig");
const epoch = @import("../model/history_mutation_epoch.zig");
const margins_wire = @import("hwp5_object_outer_margins_wire.zig");

pub const version: u32 = 1;
pub const max_bytes = margins_wire.max_bytes;
pub const Flow = struct {
    textWrap: enum { SQUARE, TOP_AND_BOTTOM },
    textFlow: enum { BOTH_SIDES, LEFT_ONLY, RIGHT_ONLY, LARGEST_ONLY },

    fn from(raw_mode: native.Mode, raw_side: native.Side) Flow {
        return .{
            .textWrap = switch (raw_mode) {
                .square => .SQUARE,
                .top_and_bottom => .TOP_AND_BOTTOM,
            },
            .textFlow = switch (raw_side) {
                .both_sides => .BOTH_SIDES,
                .left_only => .LEFT_ONLY,
                .right_only => .RIGHT_ONLY,
                .largest_only => .LARGEST_ONLY,
            },
        };
    }
    fn mode(self: Flow) native.Mode {
        return switch (self.textWrap) {
            .SQUARE => .square,
            .TOP_AND_BOTTOM => .top_and_bottom,
        };
    }
    fn side(self: Flow) native.Side {
        return switch (self.textFlow) {
            .BOTH_SIDES => .both_sides,
            .LEFT_ONLY => .left_only,
            .RIGHT_ONLY => .right_only,
            .LARGEST_ONLY => .largest_only,
        };
    }
};

pub const Observation = struct {
    schemaVersion: u32,
    format: enum { hwp5 },
    selector: owner.Selector,
    owner: margins_wire.Owner,
    ticket: margins_wire.Ticket,
    viewEpoch: margins_wire.Words,
    historyRevision: u32,
    flags: u32,
    flow: ?Flow,
    editable: bool,
    reason: ?[]const u8,

    pub fn from(v: native.Observation, view: u64, revision: u32) Observation {
        const t = v.target;
        return .{
            .schemaVersion = version,
            .format = .hwp5,
            .selector = t.selector,
            .owner = .{
                .control_node = t.control_node,
                .component_node = t.component_node,
                .paragraph_node = t.paragraph_node,
                .paragraph = t.paragraph,
                .anchor_unit = t.anchor_unit,
                .instance_id = t.instance_id,
                .source_sha256 = t.source_sha256,
            },
            .ticket = margins_wire.Ticket.from(t.ticket),
            .viewEpoch = margins_wire.Words.from(view),
            .historyRevision = revision,
            .flags = v.flags,
            .flow = if (v.mode) |mode| Flow.from(mode, v.side) else null,
            .editable = v.editable,
            .reason = v.reason,
        };
    }

    fn target(v: Observation) owner.Target {
        const o = v.owner;
        return .{
            .selector = v.selector,
            .control_node = o.control_node,
            .component_node = o.component_node,
            .paragraph_node = o.paragraph_node,
            .paragraph = o.paragraph,
            .anchor_unit = o.anchor_unit,
            .instance_id = o.instance_id,
            .source_sha256 = o.source_sha256,
            .ticket = v.ticket.value(),
        };
    }
};

pub const Request = struct {
    schemaVersion: u32,
    witness: Observation,
    flow: Flow,

    pub fn validate(v: Request, ticket: epoch.Ticket, view: u64, revision: u32) !native.Request {
        if (v.schemaVersion != version or v.witness.schemaVersion != version) return error.UnsupportedTextboxBodyFlowWire;
        const supplied = v.witness.ticket.value();
        if (!std.meta.eql(supplied.binding, ticket.binding)) return error.SourceBindingMismatch;
        if (supplied.epoch != ticket.epoch) return error.StaleMutationEpoch;
        if (v.witness.viewEpoch.value() != view or v.witness.historyRevision != revision) return error.StaleCurrentReference;
        if (!v.witness.editable or v.witness.reason != null or v.witness.selector.kind != .textbox or v.witness.selector.node != v.witness.owner.component_node)
            return error.TextboxBodyFlowReadOnly;
        const before = v.witness.flow orelse return error.TextboxBodyFlowReadOnly;
        if ((v.witness.flags >> 21) & 7 != @backingInt(before.mode()) or (v.witness.flags >> 24) & 3 != @backingInt(before.side()))
            return error.StaleTextboxBodyFlow;
        if (before.side() != v.flow.side() and (before.mode() != .square or v.flow.mode() != .square))
            return error.UnsupportedTextboxBodyFlowSide;
        return .{ .target = v.witness.target(), .expected = before.mode(), .expected_side = before.side(), .mode = v.flow.mode(), .side = v.flow.side() };
    }
};

pub fn parse(a: std.mem.Allocator, bytes: []const u8) !std.json.Parsed(Request) {
    if (bytes.len == 0 or bytes.len > max_bytes) return error.LimitExceeded;
    return std.json.parseFromSlice(Request, a, bytes, .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" });
}

const test_ticket: epoch.Ticket = .{ .binding = .{ .document = 0x100000001, .generation = 2, .owner = 3 }, .epoch = 0x200000006 };
fn testWitness(mode: ?native.Mode, side: native.Side, flags: u32) Observation {
    return Observation.from(.{
        .target = .{
            .selector = .{ .section = 0, .kind = .textbox, .node = 12 },
            .control_node = 11,
            .component_node = 12,
            .paragraph_node = 0,
            .paragraph = 0,
            .anchor_unit = 0,
            .instance_id = 4,
            .source_sha256 = @splat(5),
            .ticket = test_ticket,
        },
        .flags = flags,
        .mode = mode,
        .side = side,
        .editable = mode != null,
        .reason = if (mode == null) "UnsupportedTextboxBodyFlowMode" else null,
    }, 0x300000007, 8);
}

test "H5 textbox body flow wire exact ticket words and Square direction" {
    const a = std.testing.allocator;
    const request: Request = .{
        .schemaVersion = version,
        .witness = testWitness(.square, .both_sides, 0),
        .flow = .{ .textWrap = .SQUARE, .textFlow = .LARGEST_ONLY },
    };
    const bytes = try std.json.Stringify.valueAlloc(a, request, .{});
    defer a.free(bytes);
    var parsed = try parse(a, bytes);
    defer parsed.deinit();
    const native_request = try parsed.value.validate(test_ticket, 0x300000007, 8);
    try std.testing.expectEqualDeep(test_ticket, native_request.target.ticket);
    try std.testing.expectEqual(native.Side.both_sides, native_request.expected_side);
    try std.testing.expectEqual(native.Side.largest_only, native_request.side);
    try std.testing.expectError(error.StaleCurrentReference, parsed.value.validate(test_ticket, 7, 8));
    try std.testing.expectError(error.StaleCurrentReference, parsed.value.validate(test_ticket, 0x300000007, 9));
    var stale = test_ticket;
    stale.epoch += 1;
    try std.testing.expectError(error.StaleMutationEpoch, parsed.value.validate(stale, 0x300000007, 8));
    stale = test_ticket;
    stale.binding.document += 1;
    try std.testing.expectError(error.SourceBindingMismatch, parsed.value.validate(stale, 0x300000007, 8));
}

test "H5 textbox body flow wire preserves dormant side and rejects raw1" {
    var request: Request = .{
        .schemaVersion = version,
        .witness = testWitness(.square, .right_only, 2 << 24),
        .flow = .{ .textWrap = .TOP_AND_BOTTOM, .textFlow = .BOTH_SIDES },
    };
    try std.testing.expectError(error.UnsupportedTextboxBodyFlowSide, request.validate(test_ticket, 0x300000007, 8));
    request.flow.textFlow = .RIGHT_ONLY;
    const changed = try request.validate(test_ticket, 0x300000007, 8);
    try std.testing.expectEqual(native.Mode.top_and_bottom, changed.mode);
    try std.testing.expectEqual(changed.expected_side, changed.side);
    request.witness.flags ^= 1 << 21;
    try std.testing.expectError(error.StaleTextboxBodyFlow, request.validate(test_ticket, 0x300000007, 8));
    request.witness = testWitness(null, .both_sides, 1 << 21);
    try std.testing.expectError(error.TextboxBodyFlowReadOnly, request.validate(test_ticket, 0x300000007, 8));
}
