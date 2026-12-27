const std = @import("std");
const sites_module = @import("text_sites.zig");
const edit = @import("text_site_edit.zig");

/// Shared atomic string transaction. Callers own structural/type permission
/// checks; an explicit site provides field-owned insertion affinity.
pub fn spliceProjected(a: std.mem.Allocator, sites: *sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, start: u32, deleted: u32, inserted: []const u8, max_bytes: usize, insertion_site: ?usize) !bool {
    const end = std.math.add(u32, start, deleted) catch return error.InvalidTextPosition;
    try @import("paragraph_text_positions.zig").validateRange(positions, start, end);
    // Text equality is a semantic no-op across run boundaries too. Do not
    // redistribute unchanged text into the insertion run and lose styling.
    if (try replacementIsNoOp(a, sites, positions, start, end, inserted)) return false;
    // Existing source text retains insertion affinity; derived empty anchor
    // boundaries are fallback sites only, never a new styling preference.
    const target_site = insertion_site orelse insertionSite(sites, positions, start);
    // Draft owns every current string; no original site is touched on failure.
    var draft = try sites.clone(a);
    errdefer draft.deinit(a);
    var inserted_once = false;
    var changed = false;
    for (positions) |position| {
        if (position.kind != .text) continue;
        const index = position.index;
        const cursor = position.start_unit;
        const stop = position.end_unit;
        const insert_here = !inserted_once and target_site == index and start >= cursor and start <= stop;
        const low = @max(@as(usize, start), cursor);
        const high = @min(@as(usize, end), stop);
        if (insert_here or high > low) {
            const local_start: u32 = @intCast(if (insert_here) start - cursor else low - cursor);
            const local_delete: u32 = @intCast(if (high > low) high - low else 0);
            changed = (try edit.splice(a, &draft, index, local_start, local_delete, if (insert_here) inserted else "", max_bytes)) or changed;
            if (insert_here) inserted_once = true;
        }
    }
    if (!inserted_once) return error.InvalidTextPosition;
    var bytes: usize = 0;
    for (draft.items) |site| {
        if (site.text.len > max_bytes -| bytes) return error.LimitExceeded;
        bytes += site.text.len;
    }
    if (!changed) {
        draft.deinit(a);
        return false;
    }
    sites.deinit(a);
    sites.* = draft;
    return true;
}

/// 텍스트 재분배 없이 같은 교체인지 확인하는 공통 읽기 전용 검사입니다.
pub fn replacementIsNoOp(a: std.mem.Allocator, sites: *const sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, start: u32, end: u32, inserted: []const u8) !bool {
    try @import("paragraph_text_positions.zig").validateRange(positions, start, end);
    var current: std.ArrayList(u8) = .empty;
    defer current.deinit(a);
    for (positions) |position| try current.appendSlice(a, @import("paragraph_text_positions.zig").segmentText(sites, position));
    const start_byte = try edit.bytePosition(current.items, start);
    const end_byte = try edit.bytePosition(current.items, end);
    return std.mem.eql(u8, current.items[start_byte..end_byte], inserted);
}

/// A plain end split puts the previous style on the first site. That same
/// site also receives the first character after save and reopen. Field and
/// object rows retain their own marker-relative insertion rules.
pub fn plainRowInsertionSite(sites: *const sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, start: u32, continuation: bool) ?usize {
    if (positions.len != 0 and positions[positions.len - 1].end_unit == 0) return insertionSite(sites, positions, start);
    return rowInsertionSite(sites, positions, start, continuation);
}

/// The site for typed text in a row. A row that a split made begins with the emptied sites of the text
/// before it. Those have no say in its first character, which continues the run of the text behind it.
/// Without text behind it, the row was split off at the end and goes on in the last site.
pub fn rowInsertionSite(sites: *const sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, start: u32, continuation: bool) ?usize {
    const leading = insertionSite(sites, positions, start);
    if (!continuation or start != 0) return leading;
    var last = leading;
    for (positions) |position| {
        if (position.kind != .text) return leading;
        if (sites.items[position.index].anchor_boundary) {
            if (position.end_unit != 0) return leading;
            continue;
        }
        last = position.index;
        if (position.end_unit != 0) break;
    }
    // Parts of one text element share its run, so a mark between them keeps its place.
    if (leading) |index| if (last) |other| if (sites.items[index].element_index == sites.items[other].element_index) return leading;
    return last;
}

/// Shared left-affinity choice for text and style transactions.
pub fn insertionSite(sites: *const sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, start: u32) ?usize {
    var fallback: ?usize = null;
    for (positions) |position| {
        if (position.kind != .text or start < position.start_unit or start > position.end_unit) continue;
        if (!sites.items[position.index].anchor_boundary) return position.index;
        if (fallback == null) fallback = position.index;
    }
    return fallback;
}

/// Replacement inherits the first deleted text site, never a preceding run
/// whose inclusive end shares this boundary. Pure insertion stays left-affine.
/// Explicit field-label insertion_site always takes precedence at the caller.
pub fn replacementInsertionSite(sites: *const sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, start: u32, deleted: u32) ?usize {
    if (deleted != 0) {
        for (positions) |position| {
            if (position.kind == .text and position.start_unit <= start and start < position.end_unit) return position.index;
        }
    }
    return insertionSite(sites, positions, start);
}

/// Independent edits use original UTF-16 coordinates and a single Sites commit.
/// Does not apply paragraph/style/field/metadata or History policy for the caller.
pub const BulkOptions = @import("text_splice_many.zig").Options;
pub const bulkTesting = @import("text_splice_many.zig").testing;
pub fn spliceManyProjected(a: std.mem.Allocator, sites: *sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, edits: []const @import("../model/independent_text_edits.zig").Edit, options: BulkOptions) !bool {
    return @import("text_splice_many.zig").apply(a, sites, positions, edits, options);
}

/// Owns ephemeral source receipts, text outputs and effective per-edit metadata.
pub const Prepared = @import("text_splice_many.zig").Prepared;
pub fn prepareManyProjected(a: std.mem.Allocator, sites: *sites_module.Sites, positions: []const @import("paragraph_text_positions.zig").Segment, edits: []const @import("../model/independent_text_edits.zig").Edit, options: BulkOptions) !Prepared {
    return @import("text_splice_many.zig").prepare(a, sites, positions, edits, options);
}
