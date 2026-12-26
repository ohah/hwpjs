//! Scoped edits of a currently owned EQEDIT. No font/layout guessing.
const std = @import("std");
const model = @import("../../model/document.zig");
const query = @import("equation_sources.zig");
const Version = @import("../version.zig").Version;
const Ticket = @import("../../model/history_mutation_epoch.zig").Ticket;
const rgb = @import("../../model/rgb_color.zig");
pub const Selector = struct { section: usize, equation_node: usize, layout: @import("../body/equation.zig").Layout };
pub const Witness = struct {
    selector: Selector,
    binding: Ticket,
    site: query.Site,
    section_sha256: [32]u8,
    payload_sha256: [32]u8,
    control_sha256: [32]u8,
    /// The control without its size, and the tail without its baseline, which a new frame changes.
    control_rest_sha256: [32]u8,
    tail_rest_sha256: [32]u8,
    attributes: u32,
    color: u32,
    tail_sha256: [32]u8,
};
/// The frame that the text of an equation makes. The baseline is a percentage of the height.
pub const Box = struct { width: u32, height: u32, base_line: i16 };
/// Without a box the frame stays.
pub const Request = struct { before: Witness, script: []const u8, box: ?Box = null };
pub const ColorRequest = struct { before: Witness, expected_color_rgb: u32, color_rgb: u32 };
pub const Mutation = union(enum) {
    script: Request,
    color: ColorRequest,

    pub fn witness(self: Mutation) Witness {
        return switch (self) {
            inline else => |request| request.before,
        };
    }
};

pub fn colorRgb(before: Witness) !u32 {
    try rgb.validate(before.color);
    return rgb.hwp5(before.color);
}
pub fn digest(bytes: []const u8) [32]u8 {
    var value: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &value, .{});
    return value;
}
// Offsets in the payload of the control, and behind the text of the equation.
const control_size = 16;
const tail_baseline = 8;
fn restDigest(bytes: []const u8, start: usize, length: usize) ![32]u8 {
    if (bytes.len < start + length) return error.SourceBindingMismatch;
    var hash = std.crypto.hash.sha2.Sha256.init(.{});
    hash.update(bytes[0..start]);
    hash.update(bytes[start + length ..]);
    return hash.finalResult();
}
fn selected(a: std.mem.Allocator, raw: []const u8, version: Version, current: model.Section, node: usize) !query.Site {
    const sites = try query.sites(a, raw, version, current.paragraphs, .{});
    defer a.free(sites);
    var found: ?query.Site = null;
    for (sites) |site| if (site.equation_node == node) {
        if (found != null) return error.SourceBindingMismatch;
        found = site;
    };
    return found orelse error.InvalidEquationNode;
}
/// Ownership/protection is checked again at apply; a display node is no lease.
pub fn observe(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, version: Version, selector: Selector, binding: Ticket) !Witness {
    return observeScoped(a, decoded, document, version, selector, binding, false);
}

pub fn observeColor(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, version: Version, selector: Selector, binding: Ticket) !Witness {
    return observeScoped(a, decoded, document, version, selector, binding, true);
}

fn observeScoped(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, version: Version, selector: Selector, binding: Ticket, check_object_protection: bool) !Witness {
    if (selector.section >= document.sections.len) return error.InvalidSection;
    if (decoded.len != document.sections.len) return error.SourceBindingMismatch;
    const current = document.sections[selector.section];
    const raw = decoded[selector.section];
    const site = try selected(a, raw, version, current, selector.equation_node);
    const cell = current.paragraphs[site.paragraph].parent_node != null;
    if (cell and !try @import("equation_cell_owner.zig").admits(a, raw, version, current, selector.equation_node)) return error.UnsupportedEquationHost;
    var protection = try @import("text_source_protection.zig").read(a, decoded, version, selector.section, current);
    defer protection.deinit(a);
    if (cell and protection.mode != .strict) return error.UnsupportedEquationProtectedHost;
    if (site.paragraph >= protection.protected_paragraphs.len) return error.SourceBindingMismatch;
    if (protection.protected_paragraphs[site.paragraph]) return error.UnsupportedEquationProtectedHost;
    const spans = try @import("local_field_spans.zig").collectReadableBound(a, raw, version, current);
    defer a.free(spans);
    for (spans) |span| {
        if (site.paragraph < span.begin.paragraph or site.paragraph > span.end.paragraph) continue;
        const end = std.math.add(u32, site.current_unit, 8) catch return error.SourceBindingMismatch;
        if ((site.paragraph != span.begin.paragraph or end > span.begin.unit) and (site.paragraph != span.end.paragraph or site.current_unit <= span.end.unit)) return error.UnsupportedEquationFieldHost;
    }
    // Explicit layout only. Tail bytes, fonts, version and unknown words stay opaque.
    const detail = try query.readSelected(a, raw, version, selector.equation_node, selector.layout, .{});
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const node = tree.nodes[selector.equation_node];
    if (node.subtree_end != selector.equation_node + 1) return error.UnsupportedEquationRecordChildren;
    const control = tree.nodes[site.control_node].record;
    if (check_object_protection) {
        if (control.value != .control_header) return error.SourceBindingMismatch;
        const object = try @import("../body/object_common.zig").parseControl(control.value.control_header);
        if (object.sizeProtected()) return error.UnsupportedEquationProtectedHost;
    }
    const control_hash = digest(control.framing.raw);
    var matching: usize = 0;
    for (tree.nodes) |record| {
        if (record.record.framing.tag != 71) continue;
        const hash = digest(record.record.framing.raw);
        if (std.mem.eql(u8, &control_hash, &hash)) matching += 1;
    }
    if (matching != 1) return error.UnsupportedEquationAmbiguousOwner;
    return .{ .selector = selector, .binding = binding, .site = site, .section_sha256 = digest(raw), .payload_sha256 = digest(node.record.framing.payload), .control_sha256 = control_hash, .control_rest_sha256 = try restDigest(control.framing.payload, control_size, 8), .tail_rest_sha256 = try restDigest(node.record.framing.payload[6 + detail.script.len ..], tail_baseline, 2), .attributes = detail.attributes, .color = detail.color, .tail_sha256 = digest(node.record.framing.payload[6 + detail.script.len ..]) };
}
/// Replaces only count+script. Every byte after the old script is retained.
pub fn patch(a: std.mem.Allocator, raw: []const u8, version: Version, node_index: usize, layout: @import("../body/equation.zig").Layout, expected_payload: [32]u8, script: []const u8, box: ?Box, limit: usize) !?[]u8 {
    if (script.len == 0) return error.EmptyEquationScript;
    if (script.len > @import("equation_create_request.zig").max_script_bytes) return error.LimitExceeded;
    if (!std.unicode.utf8ValidateSlice(script)) return error.InvalidEquationScriptEncoding;
    const units = std.unicode.calcUtf16LeLen(script) catch return error.InvalidEquationScriptEncoding;
    if (units > 65535) return error.LimitExceeded;
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    if (node_index >= tree.nodes.len) return error.InvalidEquationNode;
    const node = tree.nodes[node_index];
    if (node.record.framing.tag != 88 or node.subtree_end != node_index + 1) return error.InvalidEquationNode;
    const old = try query.readSelected(a, raw, version, node_index, layout, .{});
    const payload = node.record.framing.payload;
    const hash = digest(payload);
    if (!std.mem.eql(u8, &hash, &expected_payload)) return error.SourceBindingMismatch;
    const encoded = try std.unicode.utf8ToUtf16LeAlloc(a, script);
    defer a.free(encoded);
    const bytes = std.mem.sliceAsBytes(encoded);
    if (box) |frame| if (frame.width == 0 or frame.height == 0 or frame.base_line < 0 or frame.base_line > 100) return error.InvalidEquationBox;
    const control_node = node.parent orelse return error.OrphanEquation;
    const control = tree.nodes[control_node].record.framing;
    if (control.payload.len < control_size + 8) return error.SourceBindingMismatch;
    const framed = if (box) |frame| blk: {
        const now = control.payload[control_size..];
        break :blk std.mem.readInt(u32, now[0..4], .little) != frame.width or std.mem.readInt(u32, now[4..8], .little) != frame.height or old.baseline != frame.base_line;
    } else false;
    if (std.mem.eql(u8, old.script, bytes) and !framed) return null;
    const suffix_start = try std.math.add(usize, 6, old.script.len);
    if (suffix_start > payload.len) return error.SourceBindingMismatch;
    const size = try std.math.add(usize, 6 + bytes.len, payload.len - suffix_start);
    if (size > limit) return error.LimitExceeded;
    const replacement = try a.alloc(u8, size);
    defer a.free(replacement);
    @memcpy(replacement[0..4], payload[0..4]);
    std.mem.writeInt(u16, replacement[4..6], @intCast(units), .little);
    @memcpy(replacement[6..][0..bytes.len], bytes);
    @memcpy(replacement[6 + bytes.len ..], payload[suffix_start..]);
    const control_payload = try a.dupe(u8, control.payload);
    defer a.free(control_payload);
    if (box) |frame| {
        std.mem.writeInt(u32, control_payload[control_size..][0..4], frame.width, .little);
        std.mem.writeInt(u32, control_payload[control_size + 4 ..][0..4], frame.height, .little);
        std.mem.writeInt(i16, replacement[6 + bytes.len + tail_baseline ..][0..2], frame.base_line, .little);
    }
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(a);
    for (tree.nodes, 0..) |record, index| {
        if (index == node_index) {
            try @import("../record_writer.zig").append(a, &out, 88, record.record.framing.level, replacement, limit);
        } else if (framed and index == control_node) {
            try @import("../record_writer.zig").append(a, &out, control.tag, control.level, control_payload, limit);
        } else {
            if (out.items.len > limit or record.record.framing.raw.len > limit - out.items.len) return error.LimitExceeded;
            try out.appendSlice(a, record.record.framing.raw);
        }
    }
    const result = try query.readSelected(a, out.items, version, node_index, layout, .{});
    if (!std.mem.eql(u8, result.script, bytes)) return error.EquationScriptVerificationFailed;
    return try out.toOwnedSlice(a);
}
fn patchColor(a: std.mem.Allocator, raw: []const u8, version: Version, request: ColorRequest, limit: usize) !?[]u8 {
    try rgb.validate(request.color_rgb);
    if (try colorRgb(request.before) != request.expected_color_rgb) return error.SourceBindingMismatch;
    if (request.color_rgb == request.expected_color_rgb) return null;
    if (raw.len > limit) return error.LimitExceeded;
    const selector = request.before.selector;
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    const record = tree.nodes[selector.equation_node].record.framing;
    const detail = try query.readSelected(a, raw, version, selector.equation_node, selector.layout, .{});
    const offset = record.offset + record.raw.len - record.payload.len + 10 + detail.script.len;
    const bytes = try a.dupe(u8, raw);
    std.mem.writeInt(u32, bytes[offset..][0..4], rgb.hwp5(request.color_rgb), .little);
    return bytes;
}

/// No node count/order change: retain semantic intents and recompute byte offsets.
/// Fixed object geometry and its line placements are unchanged, not remeasured.
pub fn prepare(a: std.mem.Allocator, decoded: []const []u8, document: *const model.Document, version: Version, mutation: Mutation, binding: Ticket, style_count: usize, limit: usize) !?model.Section {
    const before = mutation.witness();
    if (!std.meta.eql(before.binding.binding, binding.binding)) return error.SourceBindingMismatch;
    if (before.binding.epoch != binding.epoch) return error.StaleMutationEpoch;
    const actual = try observeScoped(a, decoded, document, version, before.selector, binding, mutation == .color);
    if (!std.meta.eql(actual, before)) return error.SourceBindingMismatch;
    const index = actual.selector.section;
    const bytes = (try switch (mutation) {
        .script => |request| patch(a, decoded[index], version, actual.selector.equation_node, actual.selector.layout, actual.payload_sha256, request.script, request.box, limit),
        .color => |request| patchColor(a, decoded[index], version, request, limit),
    }) orelse return null;
    errdefer a.free(bytes);
    var offsets: std.ArrayList(usize) = .empty;
    defer offsets.deinit(a);
    var records = @import("../record.zig").Iterator.init(bytes, .{});
    var record_count: usize = 0;
    while (try records.next()) |record| : (record_count += 1) {
        if (record.tag != 66) continue;
        const Header = @import("../body/paragraph_header.zig").Header;
        const header = try Header.parse(record.payload, version);
        if (header.style_id >= style_count) return error.InvalidStyleReference;
        try offsets.append(a, record.offset + record.raw.len - record.payload.len + Header.style_id_offset);
    }
    const current = document.sections[index];
    if (record_count != current.source_record_count) return error.SourceBindingMismatch;
    const styles = try offsets.toOwnedSlice(a);
    errdefer a.free(styles);
    var candidate = try @import("../../model/clone.zig").section(a, current);
    const original_count = if (candidate.rebased_source) |basis| basis.original_record_count else candidate.source_record_count;
    if (candidate.rebased_source) |*basis| basis.deinit(a);
    candidate.rebased_source = .{ .bytes = bytes, .style_offsets = styles, .original_record_count = original_count };
    return candidate;
}

/// Actual CFB save is parsed afresh before publication. No caller/native node remap.
pub fn verifySaved(a: std.mem.Allocator, saved: []const u8, mutation: Mutation) !void {
    const before = mutation.witness();
    var source = try @import("../text_source.zig").Source.open(a, saved);
    defer source.deinit();
    const raw = try source.decodeSection(a, before.selector.section);
    defer a.free(raw);
    const version = source.header.version();
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var found: usize = 0;
    for (tree.nodes, 0..) |node, index| {
        if (node.record.framing.tag != 88) continue;
        const parent = node.parent orelse return error.OrphanEquation;
        const control = tree.nodes[parent].record.framing;
        const box = switch (mutation) {
            .script => |request| request.box,
            .color => null,
        };
        if (box) |frame| {
            if (control.payload.len < control_size + 8) continue;
            const rest = try restDigest(control.payload, control_size, 8);
            if (!std.mem.eql(u8, &rest, &before.control_rest_sha256)) continue;
            const now = control.payload[control_size..];
            if (std.mem.readInt(u32, now[0..4], .little) != frame.width or std.mem.readInt(u32, now[4..8], .little) != frame.height) continue;
        } else {
            const hash = digest(control.raw);
            if (!std.mem.eql(u8, &hash, &before.control_sha256)) continue;
        }
        const row = try query.readSelected(a, raw, version, index, before.selector.layout, .{});
        const payload = node.record.framing.payload;
        switch (mutation) {
            .script => |request| {
                const encoded = try std.unicode.utf8ToUtf16LeAlloc(a, request.script);
                defer a.free(encoded);
                if (!std.mem.eql(u8, row.script, std.mem.sliceAsBytes(encoded))) {
                    // Without its size a control can look like that of another equation.
                    if (request.box != null) continue;
                    return error.EquationScriptVerificationFailed;
                }
                const tail = payload[6 + row.script.len ..];
                const same_tail = if (request.box) |frame|
                    row.baseline == frame.base_line and std.mem.eql(u8, &(try restDigest(tail, tail_baseline, 2)), &before.tail_rest_sha256)
                else
                    std.mem.eql(u8, &digest(tail), &before.tail_sha256);
                if (row.attributes != before.attributes or !same_tail) return error.EquationScriptVerificationFailed;
            },
            .color => |request| {
                if (row.color != rgb.hwp5(request.color_rgb)) return error.EquationColorVerificationFailed;
                const offset = 10 + row.script.len;
                var old_color: [4]u8 = undefined;
                std.mem.writeInt(u32, &old_color, before.color, .little);
                var original = std.crypto.hash.sha2.Sha256.init(.{});
                original.update(payload[0..offset]);
                original.update(&old_color);
                original.update(payload[offset + 4 ..]);
                if (!std.mem.eql(u8, &original.finalResult(), &before.payload_sha256)) return error.EquationColorVerificationFailed;
            },
        }
        found += 1;
    }
    if (found != 1) return switch (mutation) {
        .script => error.EquationScriptVerificationFailed,
        .color => error.EquationColorVerificationFailed,
    };
}
