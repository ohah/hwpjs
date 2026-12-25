//! Couples each stored reference number with its direct body auto-number.
const std = @import("std");
const note = @import("../body/note_control.zig");
const shapes = @import("../body/note_shape_attributes.zig");
const rules = @import("../body/control_rules.zig");
const groups_mod = @import("../body/list_groups.zig");
const note_shapes = @import("note_shape_sources.zig");
const Version = @import("../version.zig").Version;

pub const Scope = union(enum) { document_start, independent_section, continued: u32 };

pub fn sectionRestarts(policy: note_shapes.Source) bool {
    return shapes.numberingRaw(policy.flags) == 1;
}

pub const Decorations = struct {
    prefix: u16 = 0,
    suffix: u16 = ')',
};

fn printableOrEmpty(value: u16) bool {
    return value == 0 or (value >= 0x20 and !(value >= 0x7f and value <= 0x9f) and !(value >= 0xd800 and value <= 0xdfff));
}

fn fromPolicy(policy: note_shapes.Source) !Decorations {
    if (!printableOrEmpty(policy.prefix) or !printableOrEmpty(policy.suffix))
        return error.UnsupportedNoteCreationNumbering;
    return .{ .prefix = policy.prefix, .suffix = policy.suffix };
}

pub fn decorations(a: std.mem.Allocator, raw: []const u8, version: Version, kind: note.Kind) !Decorations {
    const policies = try note_shapes.read(a, raw, version);
    return fromPolicy(policies[if (kind == .footnote) 0 else 1]);
}

const NumberPair = struct { control: usize, automatic: usize, number: u16 };

/// Called on private section bytes after insertion. Checks the prior stored
/// sequence while skipping the new reference, then writes both number fields.
pub fn renumber(a: std.mem.Allocator, raw: []u8, version: Version, kind: note.Kind, inserted: u32, scope: Scope) !Rewritten {
    return rewrite(a, raw, raw, version, kind, .{ .insert = inserted }, .{ .local = scope });
}

pub fn remove(a: std.mem.Allocator, raw: []u8, version: Version, kind: note.Kind, removed: u32, scope: Scope) !Rewritten {
    return rewrite(a, raw, raw, version, kind, .{ .remove = removed }, .{ .local = scope });
}

pub const Sequence = struct { before: u32, after: u32 };

/// Renumber a private downstream section and return the numbers that would
/// start the next continued section. Empty sections pass the sequence through.
pub fn continueSequence(a: std.mem.Allocator, raw: []u8, version: Version, kind: note.Kind, start: Sequence) !Sequence {
    if (start.before == 0 or start.after == 0) return error.UnsupportedNoteCreationNumbering;
    return (try rewrite(a, raw, raw, version, kind, .carry, .{ .continued = start })).next;
}

pub fn nextStored(a: std.mem.Allocator, raw: []const u8, version: Version, kind: note.Kind, scope: Scope) !u32 {
    return (try rewrite(a, raw, null, version, kind, .carry, .{ .local = scope })).next.before;
}

const Edit = union(enum) { insert: u32, remove: u32, carry };
const Origin = union(enum) { local: Scope, continued: Sequence };
pub const Rewritten = struct { assigned: ?u16, next: Sequence };

fn rewrite(a: std.mem.Allocator, raw: []const u8, output: ?[]u8, version: Version, kind: note.Kind, edit: Edit, origin: Origin) !Rewritten {
    const policies = try note_shapes.read(a, raw, version);
    const policy = policies[if (kind == .footnote) 0 else 1];
    const shape_kind: shapes.Kind = if (kind == .footnote) .footnote else .endnote;
    const format = try shapes.decode(policy.flags, shape_kind);
    const numbering_supported = switch (origin) {
        .local => |scope| switch (scope) {
            .document_start => format.numbering == .continue_previous or format.numbering == .restart_section,
            .independent_section => format.numbering == .restart_section,
            .continued => format.numbering == .continue_previous,
        },
        .continued => format.numbering == .continue_previous,
    };
    if (!numbering_supported or format.number_kind_raw != 0 or format.number_superscript == true or
        format.uninterpreted_flags != 0 or policy.user_char != 0 or policy.start_number == 0 or policy.extra_nonzero)
        return error.UnsupportedNoteCreationNumbering;

    const adornments = try fromPolicy(policy);

    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var groups = try groups_mod.Groups.build(a, tree);
    defer groups.deinit(a);
    var links = try @import("../body/control_links.zig").Links.build(a, tree);
    defer links.deinit(a);
    var pairs: std.ArrayList(NumberPair) = .empty;
    defer pairs.deinit(a);
    var owners: groups_mod.OwnerCursor = .{ .groups = groups.items };
    const number_kind: u4 = if (kind == .footnote) 1 else 2;
    const start: Sequence = switch (origin) {
        .local => |scope| blk: {
            const first = if (scope == .continued) scope.continued else policy.start_number;
            break :blk .{ .before = first, .after = first };
        },
        .continued => |sequence| sequence,
    };
    var prior = start.before;
    var next = start.after;
    var assigned: ?u16 = null;
    for (tree.nodes, 0..) |node, index| {
        if (node.record.value != .control_header) continue;
        const control = node.record.value.control_header;
        if (control.id == rules.id("nwno")) {
            const restart = try @import("../body/number_control.zig").Restart.parse(control.properties);
            if (restart.header.kind() == number_kind) return error.UnsupportedNoteCreationNumbering;
        }
        if (note.kind(control.id) != kind) continue;
        const parent = node.parent orelse return error.UnsupportedNoteCreationNumbering;
        if (tree.nodes[parent].parent != null) return error.UnsupportedNoteCreationNumbering;
        const profile = note.Profile.of(version) orelse return error.UnsupportedNoteCreationNumbering;
        if (control.properties.len + 4 != profile.control_size) return error.UnsupportedNoteCreationNumbering;
        const stored = (try note.Properties.parse(control.properties, profile.layout)).observed.?;
        if (stored.prefix != adornments.prefix or stored.suffix != adornments.suffix or stored.number_shape != 0) return error.UnsupportedNoteCreationNumbering;
        const owned = owners.take(index);
        if (owned.len != 1 or owned[0].paragraph_count == 0) return error.UnsupportedNoteCreationNumbering;
        const group = owned[0];
        var automatic: ?usize = null;
        var paragraph = group.begin;
        while (paragraph < group.end) : (paragraph = tree.nodes[paragraph].subtree_end) {
            const body = tree.nodes[paragraph];
            if (body.record.value != .header or body.parent != index or body.subtree_end > group.end)
                return error.UnsupportedNoteCreationNumbering;
            var child = paragraph + 1;
            while (child < body.subtree_end) : (child = tree.nodes[child].subtree_end) {
                const record = tree.nodes[child].record;
                if (record.value != .control_header or record.value.control_header.id != rules.id("atno")) continue;
                if (automatic != null) return error.UnsupportedNoteCreationNumbering;
                const value = try @import("../body/number_control.zig").Auto.parse(record.value.control_header.properties);
                if (value.extra.len != 0 or value.header.attributes != number_kind or value.header.number != stored.number or
                    value.symbol != 0 or value.prefix != adornments.prefix or value.suffix != adornments.suffix) return error.UnsupportedNoteCreationNumbering;
                automatic = record.framing.offset + record.framing.raw.len - record.framing.payload.len + 8;
            }
        }
        const auto_offset = automatic orelse return error.UnsupportedNoteCreationNumbering;
        if (edit != .insert or index != edit.insert) {
            if (stored.number != prior) return error.UnsupportedNoteCreationNumbering;
            prior += 1;
        }
        if (edit == .remove and index == edit.remove) {
            assigned = @intCast(stored.number);
            continue;
        }
        const number = std.math.cast(u16, next) orelse return error.NoteNumberExhausted;
        if (edit == .insert and index == edit.insert) assigned = number;
        if (output != null) try pairs.append(a, .{
            .control = node.record.framing.offset + node.record.framing.raw.len - node.record.framing.payload.len + 4,
            .automatic = auto_offset,
            .number = number,
        });
        next += 1;
    }
    if (edit != .carry and assigned == null) return error.InvalidCreatedNote;
    if (output) |bytes| for (pairs.items) |pair| {
        std.mem.writeInt(u32, bytes[pair.control..][0..4], pair.number, .little);
        std.mem.writeInt(u16, bytes[pair.automatic..][0..2], pair.number, .little);
    };
    return .{ .assigned = assigned, .next = .{ .before = prior, .after = next } };
}
