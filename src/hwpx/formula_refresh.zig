//! Works the calculations of a section out again. A save keeps the results of a text that nobody changed.
const std = @import("std");
const editor = @import("editor_session.zig");
const formulas = @import("formula_section_save.zig");

pub fn write(a: std.mem.Allocator, before: []const u8, current: *const editor.Session, section: usize, options: editor.Options) ![]u8 {
    if (section >= current.sections.len) return error.InvalidSectionIndex;
    const own = &current.sections[section];
    if (!try formulas.hasFormula(a, &own.tree)) return error.FormulasAreCurrent;
    const trees = try a.alloc(@import("xml_part_tree.zig").Tree, current.sections.len);
    defer a.free(trees);
    for (trees, current.sections) |*tree, *part| tree.* = part.tree;
    const xml = try formulas.writeWithDefinitions(a, trees, section, &own.sites, editor.siteOptions(options), &.{}, null, options.max_xml_bytes);
    defer a.free(xml);
    if (std.mem.eql(u8, xml, own.tree.source)) return error.FormulasAreCurrent;
    return @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = own.entry_index, .bytes = xml }}, .{ .max_output_bytes = options.max_output_bytes });
}
