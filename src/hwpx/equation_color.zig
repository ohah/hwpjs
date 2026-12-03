//! Foreground-only source edit for a bound original inline equation.
const std = @import("std");
const editor = @import("editor_session.zig");
const owners = @import("equation_delete.zig");
const package = @import("package.zig");
const rgb = @import("../model/rgb_color.zig");
const Tree = @import("xml_part_tree.zig").Tree;
const writer = @import("xml_source_writer.zig");

pub const Request = struct {
    before: owners.Binding,
    expected_color_rgb: u32,
    color_rgb: u32,
};

const Source = struct { start: usize, color: u32 };

fn read(a: std.mem.Allocator, tree: *const Tree, node: usize) !Source {
    const attr = try tree.attributeValue(a, node, "", "textColor") orelse return error.UnsupportedEquationColorSource;
    const raw = attr.borrowedNormalizedUtf8() orelse return error.UnsupportedEquationColorSource;
    const color = rgb.xml(raw) orelse return error.UnsupportedEquationColorSource;
    const start = @intFromPtr(raw.ptr) - @intFromPtr(tree.source.ptr);
    const tag = tree.elements[node].start_tag;
    if (start <= tag.start or start + raw.len >= tag.end) return error.UnsupportedEquationColorSource;
    return .{ .start = start, .color = color };
}

pub fn current(a: std.mem.Allocator, session: *const editor.Session, binding: owners.Binding) !u32 {
    return (try read(a, &session.sections[binding.section].tree, binding.equation_node)).color;
}

pub fn prepare(a: std.mem.Allocator, session: *const editor.Session, before: []const u8, request: Request) !?editor.Session {
    try rgb.validate(request.expected_color_rgb);
    try rgb.validate(request.color_rgb);
    const binding = request.before;
    var doc = try package.inspectDocument(a, before, .{});
    defer doc.deinit(a);
    var saved = try doc.readSectionTree(a, binding.section, .{});
    defer saved.deinit(a);
    const target = owners.bindSaved(a, session, before, binding, &doc, &saved) catch |err| switch (err) {
        error.StaleEquationDeleteCapture => return error.StaleEquationColorLease,
        else => return err,
    };
    const old = try read(a, &saved, target.node);
    if (old.color != request.expected_color_rgb) return error.StaleEquationColorLease;
    if (old.color == request.color_rgb) return null;

    // Color is outside the glyph metrics and layout settings. Keep the label,
    // dimensions and every cache byte, and replace only the six hex digits.
    var raw: [6]u8 = undefined;
    const hex = std.fmt.bufPrint(&raw, "{x:0>6}", .{request.color_rgb}) catch unreachable;
    const xml = try writer.write(a, saved.source, &.{.{
        .start = old.start + 1,
        .end = old.start + 7,
        .text = "",
        .serialized_xml = hex,
    }}, session.options.max_xml_bytes);
    defer a.free(xml);
    const bytes = try @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = target.entry, .bytes = xml }}, .{ .max_output_bytes = session.options.max_output_bytes });
    defer a.free(bytes);
    var candidate = try editor.open(a, bytes, session.options);
    errdefer candidate.deinit();
    if (candidate.sections.len != session.sections.len or
        !std.mem.eql(u8, candidate.sections[binding.section].tree.source, xml) or
        (try read(a, &candidate.sections[binding.section].tree, target.node)).color != request.color_rgb)
        return error.InvalidEquationColorResult;
    return candidate;
}
