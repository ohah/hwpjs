//! Stage fixed-width number changes in following sections before history publication.
const std = @import("std");
const model = @import("../../model/document.zig");
const Basis = @import("../../model/section_source_basis.zig").Basis;
const Version = @import("../version.zig").Version;
const Kind = @import("../body/note_control.zig").Kind;
const numbering = @import("note_create_numbering.zig");

fn restarts(a: std.mem.Allocator, raw: []const u8, version: Version, kind: Kind) !bool {
    const policies = try @import("note_shape_sources.zig").read(a, raw, version);
    return numbering.sectionRestarts(policies[if (kind == .footnote) 0 else 1]);
}

pub fn scopeAt(a: std.mem.Allocator, preceding: []const []u8, target: []const u8, version: Version, kind: Kind) !numbering.Scope {
    if (preceding.len == 0) return .document_start;
    if (try restarts(a, target, version, kind)) return .independent_section;

    var first = preceding.len - 1;
    while (first > 0 and !(try restarts(a, preceding[first], version, kind))) first -= 1;
    var next = try numbering.nextStored(a, preceding[first], version, kind, if (first == 0) .document_start else .independent_section);
    for (preceding[first + 1 ..]) |raw| {
        next = try numbering.nextStored(a, raw, version, kind, .{ .continued = next });
    }
    return .{ .continued = next };
}

const Change = struct { relative: usize, basis: Basis };

pub const Prepared = struct {
    changes: std.ArrayList(Change) = .empty,

    pub fn deinit(self: *Prepared, a: std.mem.Allocator) void {
        for (self.changes.items) |*change| change.basis.deinit(a);
        self.changes.deinit(a);
    }

    pub fn publish(self: *Prepared, following: []model.Section) void {
        var retained: usize = 0;
        for (self.changes.items) |change| {
            const target = &following[change.relative].rebased_source;
            const prior = target.*;
            target.* = change.basis;
            if (prior) |basis| {
                self.changes.items[retained] = .{ .relative = change.relative, .basis = basis };
                retained += 1;
            }
        }
        self.changes.shrinkRetainingCapacity(retained);
    }
};

/// Carry the open number rows of a deletion into the sections after it.
pub fn prepareChains(a: std.mem.Allocator, decoded: []const []u8, sections: []const model.Section, first: usize, version: Version, chains: *@import("object_range_delete.zig").Chains, style_count: usize) !Prepared {
    const ranges = @import("object_range_delete.zig");
    var prepared: Prepared = .{};
    errdefer prepared.deinit(a);
    for (decoded[first..], sections[first..], 0..) |raw, section, relative| {
        if (!ranges.pendingNumbers(chains)) break;
        const bytes = try ranges.continueNumbers(a, raw, version, chains) orelse continue;
        errdefer a.free(bytes);
        const offsets = try @import("equation_create_session.zig").styleOffsets(a, bytes, version, section, style_count);
        errdefer a.free(offsets);
        try prepared.changes.append(a, .{
            .relative = relative,
            .basis = .{
                .bytes = bytes,
                .style_offsets = offsets,
                .original_record_count = if (section.rebased_source) |basis| basis.original_record_count else section.source_record_count,
            },
        });
    }
    return prepared;
}

pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, sections: []const model.Section, first: usize, version: Version, kind: Kind, start: numbering.Sequence, style_count: usize) !Prepared {
    var prepared: Prepared = .{};
    errdefer prepared.deinit(a);
    var sequence = start;
    for (decoded[first..], sections[first..], 0..) |raw, section, relative| {
        if (try restarts(a, raw, version, kind)) break;
        const bytes = try a.dupe(u8, raw);
        errdefer a.free(bytes);
        const next = try numbering.continueSequence(a, bytes, version, kind, sequence);
        if (next.before == sequence.before) {
            a.free(bytes);
            continue;
        }
        sequence = next;
        // Fixed-width control patches leave all current paragraph and object
        // bindings intact, including pending intents in the live section.
        const offsets = try @import("equation_create_session.zig").styleOffsets(a, bytes, version, section, style_count);
        errdefer a.free(offsets);
        try prepared.changes.append(a, .{
            .relative = relative,
            .basis = .{
                .bytes = bytes,
                .style_offsets = offsets,
                .original_record_count = if (section.rebased_source) |basis| basis.original_record_count else section.source_record_count,
            },
        });
    }
    return prepared;
}
