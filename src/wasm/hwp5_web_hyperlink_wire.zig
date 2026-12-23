//! Bounded optional web-link wire using the existing current-reference epoch.
const std = @import("std");
const reference = @import("hwp5_current_reference.zig");
const edit = @import("../hwp5/edit/style_preservation.zig");
const retarget = @import("../hwp5/edit/hyperlink_retarget.zig");
pub const version: u32 = 1;
pub const max_bytes: usize = 16384;
pub const Words = @import("hwp5_object_outer_margins_wire.zig").Words;

pub const Observation = struct {
    schemaVersion: u32 = version,
    format: enum { hwp5 } = .hwp5,
    section: u32,
    controlNode: u32,
    address: []const u8,
    viewEpoch: Words,
    historyRevision: u32,
};

pub const Selection = struct {
    schemaVersion: u32,
    reference: reference.Wire,
    startUnit: u32,
    endUnit: u32,

    pub fn resolve(self: Selection, epoch: u64) !reference.Reference {
        if (self.schemaVersion != version) return error.UnsupportedWebHyperlinkWire;
        return reference.resolve(self.reference, epoch);
    }
};

pub const Retarget = struct {
    schemaVersion: u32,
    witness: Observation,
    address: []const u8,

    pub fn command(self: Retarget, ticket: retarget.Ticket, epoch: u64, revision: u32) !edit.Command {
        if (self.schemaVersion != version or self.witness.schemaVersion != version) return error.UnsupportedWebHyperlinkWire;
        if (self.witness.viewEpoch.value() != epoch or self.witness.historyRevision != revision) return error.StaleCurrentReference;
        try validateAddress(self.address);
        return .{ .retarget_web_hyperlink = .{
            .selector = .{ .section = self.witness.section, .control_node = self.witness.controlNode },
            .ticket = ticket,
            .before = self.witness.address,
            .address = self.address,
        } };
    }
};

pub const Insert = struct {
    schemaVersion: u32,
    reference: reference.Wire,
    startUnit: u32,
    endUnit: u32,
    label: []const u8,
    address: []const u8,

    pub fn command(self: Insert, ticket: retarget.Ticket, epoch: u64, _: u32) !edit.Command {
        if (self.schemaVersion != version) return error.UnsupportedWebHyperlinkWire;
        const ref = try reference.resolve(self.reference, epoch);
        if (ref != .source) return error.UnsupportedWebHyperlinkReference;
        if (self.label.len == 0 or self.label.len > 4096 or self.startUnit > self.endUnit) return error.InvalidHyperlinkLabel;
        try validateAddress(self.address);
        return .{ .insert_web_hyperlink = .{
            .section = ref.source.section,
            .ticket = ticket,
            .start = .{ .host = ref.source.host, .unit = self.startUnit },
            .end_unit = self.endUnit,
            .label = self.label,
            .address = self.address,
        } };
    }

    /// The look of the new link text. Runs after `command`, in the same edit.
    pub fn style(self: Insert, a: std.mem.Allocator, section: usize, paragraph: usize) !edit.Command {
        const text = try @import("../hwp5/edit/plain_text.zig").inserted(a, self.label);
        defer a.free(text);
        // The field start mark takes eight units before the text.
        const start = std.math.add(u32, self.startUnit, 8) catch return error.InvalidTextPosition;
        return .{ .set_character_properties = .{
            .section = section,
            .paragraph = paragraph,
            .start_unit = start,
            .end_unit = std.math.add(u32, start, @intCast(text.len / 2)) catch return error.InvalidTextPosition,
            .properties = @import("../model/web_hyperlink_style.zig").patch,
        } };
    }
};

fn validateAddress(address: []const u8) !void {
    @import("../model/web_hyperlink_url.zig").validate(address, 2048) catch return error.InvalidHyperlinkAddress;
}

pub fn parse(comptime T: type, a: std.mem.Allocator, bytes: []const u8) !std.json.Parsed(T) {
    if (bytes.len == 0 or bytes.len > max_bytes) return error.LimitExceeded;
    return std.json.parseFromSlice(T, a, bytes, .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" });
}
