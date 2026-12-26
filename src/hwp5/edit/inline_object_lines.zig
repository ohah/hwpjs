//! A resized object in a line of text makes the stored lines around it wrong. A
//! paragraph with its own ranges is saved from the current text, without lines.
const std = @import("std");
const model = @import("../../model/document.zig");
const Version = @import("../version.zig").Version;
const Tree = @import("../body/tree.zig").Tree;

pub const Retired = struct { paragraph: usize, ranges: []model.TextRange, records: usize };

/// The paragraph with the object, and each paragraph up to the body whose line holds the owner
/// of this text. A header and the mark of a note keep their line. The caller frees the result.
pub fn read(a: std.mem.Allocator, raw: []const u8, version: Version, part: model.Section, paragraph: usize, shapes: usize) ![]Retired {
    var tree = try @import("source_tree.zig").parse(a, raw, version, .{});
    defer tree.deinit(a);
    var owners = try @import("current_paragraph_sources.zig").build(a, part.paragraphs);
    defer owners.deinit(a);
    var out: std.ArrayList(Retired) = .empty;
    errdefer free(a, &out);
    var index = paragraph;
    for (0..64) |_| {
        const node: usize = part.paragraphs[index].source_node orelse break;
        if (try one(a, tree, raw, version, part.paragraphs[index], node, shapes)) |value| {
            out.append(a, .{ .paragraph = index, .ranges = value.ranges, .records = value.records }) catch |err| {
                a.free(value.ranges);
                return err;
            };
        }
        const owner = @import("text_list_owner.zig").find(tree, node) orelse break;
        if (owner.kind == .page_area or owner.kind == .note) break;
        index = owners.get(@intCast(owner.host)) orelse break;
    }
    return out.toOwnedSlice(a);
}

fn free(a: std.mem.Allocator, out: *std.ArrayList(Retired)) void {
    for (out.items) |item| a.free(item.ranges);
    out.deinit(a);
}

const One = struct { ranges: []model.TextRange, records: usize };

/// Null when the paragraph has no lines in the file, or when its records cannot be written again.
fn one(a: std.mem.Allocator, tree: Tree, raw: []const u8, version: Version, p: model.Paragraph, node: usize, shapes: usize) !?One {
    if (p.range_tags != null or tree.nodes[node].record.value.header.line_segment_count == 0) return null;
    const valid = @import("plain_text_source.zig").validateCharacterFormat(a, raw, version, p, shapes) catch |err|
        return if (err == error.OutOfMemory) err else null;
    const text = try @import("plain_text_content.zig").textBytes(a, p);
    defer a.free(text);
    const ranges = @import("text_ranges.zig").prepare(a, null, valid.ranges, text, 0, 0, 0) catch |err|
        return if (err == error.OutOfMemory) err else null;
    return .{ .ranges = ranges, .records = valid.preserved_direct_records };
}

/// Cannot fail, so that the size and the lines change together.
pub fn apply(a: std.mem.Allocator, part: *model.Section, retired: []Retired) void {
    for (retired) |item| {
        part.paragraphs[item.paragraph].range_tags = item.ranges;
        part.paragraphs[item.paragraph].deferred_direct_records = item.records;
    }
    a.free(retired);
}

pub fn discard(a: std.mem.Allocator, retired: []Retired) void {
    for (retired) |item| a.free(item.ranges);
    a.free(retired);
}
