//! Current editable model values; immutable source supplies ownership only.
const std = @import("std");
const model = @import("../../model/document.zig");
const values = @import("../body/formula_values.zig");
pub const Reader = struct {
    allocator: std.mem.Allocator,
    section: model.Section,
    /// The paragraph that a text edit has just changed.
    edited: ?usize = null,

    /// SUM and AVG go past the text cells around a text edit. Words typed into a number stay an error.
    pub fn readNumber(self: Reader, function: @import("../../model/range_aggregate.zig").Function, tree: @import("../body/tree.zig").Tree, group: @import("../body/list_groups.zig").Group) !?f64 {
        return self.read(tree, group) catch |err| {
            const edited = self.edited orelse return err;
            if (err != error.InvalidFormulaNumber or (function != .sum and function != .average)) return err;
            if (try values.paragraphNode(tree, group) != edited) return null;
            for (self.section.paragraphs) |paragraph| {
                const source_node = paragraph.source_node orelse continue;
                if (source_node != edited) continue;
                const bytes = try @import("plain_text_content.zig").textBytes(self.allocator, paragraph);
                defer self.allocator.free(bytes);
                var tokens = (try @import("../body/text.zig").Text.parse(bytes)).tokens();
                while (try tokens.next()) |token| if (token.value == .text) return err;
                return null;
            }
            return err;
        };
    }

    pub fn read(self: Reader, tree: @import("../body/tree.zig").Tree, group: @import("../body/list_groups.zig").Group) !f64 {
        const node = try values.paragraphNode(tree, group);
        var found: ?model.Paragraph = null;
        for (self.section.paragraphs) |paragraph| {
            const source_node = paragraph.source_node orelse continue;
            if (source_node != node) continue;
            if (found != null) return error.SourceBindingMismatch;
            found = paragraph;
        }
        const paragraph = found orelse return error.SourceBindingMismatch;
        const bytes = try @import("plain_text_content.zig").textBytes(self.allocator, paragraph);
        defer self.allocator.free(bytes);
        return values.numberFromText(bytes, paragraph.declared_units);
    }
};
