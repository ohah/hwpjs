//! Prepare the new paragraph's style intent; caller commits it with topology.
const std = @import("std");
const Resources = @import("paragraph_resource_values.zig").Values;
const Paragraph = @import("paragraph_structure_values.zig").Paragraph;
pub fn prepare(session: *const @import("editor_session.zig").Session, section: usize, paragraph: usize, right: *Paragraph) !?Resources {
    for (right.sites.items) |site| if (site.text.len != 0) return null;
    if (right.protected_positions) |positions| if (positions.len != 0) return null;
    const a = session.allocator;
    const current = session.paragraphShapeId(section, paragraph) catch |err| switch (err) {
        error.MissingParagraphShapeReference => return null,
        else => return err,
    };
    if (try keepsLines(session, current)) |kept| if (!kept) return null;
    const shapes = try session.paragraphShapes();
    defer @import("paragraph_display_resources.zig").deinit(a, shapes);
    for (shapes) |shape| if (shape.id == current) {
        if (shape.break_settings == null or shape.break_settings.?.keep_lines != true) return null;
        var alignment: ?@import("paragraph_resource_clone.zig").Alignment = null;
        var source_id = current;
        var bullet: ?@import("../model/formatting_patch.zig").Bullet = null;
        var border_fill: @import("../model/border_fill_patch.zig").Patch = .{};
        var flags: @import("../model/paragraph_flags.zig").Patch = .{};
        var margins: @import("paragraph_margin_patch.zig").Patch = .{};
        var spacing: ?@import("paragraph_spacing_patch.zig").Spacing = null;
        for (session.paragraph_resources.entries.items) |entry| if (entry.id == current) {
            source_id = entry.source_id;
            bullet = entry.bullet;
            alignment = entry.alignment;
            margins = entry.margins;
            spacing = entry.spacing;
            flags = entry.flags;
            border_fill = entry.border_fill;
            break;
        };
        var original = session.*;
        original.paragraph_resources = .{};
        const ids = try original.paragraphShapeIds();
        defer a.free(ids);
        var pending = try session.paragraph_resources.clone(a);
        errdefer pending.deinit(a);
        right.paragraph_shape_id = try pending.addWithBullet(a, ids, source_id, alignment, margins, spacing, false, flags, border_fill, bullet);
        return pending;
    };
    return error.InvalidParagraphShapeReference;
}

/// Most shapes let their lines part, and one look at the shape in the open header tells. Null: read all shapes.
fn keepsLines(session: *const @import("editor_session.zig").Session, id: u32) !?bool {
    for (session.paragraph_resources.entries.items) |entry| if (entry.id == id) return null;
    const tree = @import("header_read_context.zig").held(session) orelse return null;
    const head = @import("document_xml.zig").head_uri;
    const a = session.allocator;
    for (tree.elements, 0..) |element, index| {
        if (!element.is(head, "paraPr") or !tree.elements[element.parent orelse continue].is(head, "paraProperties")) continue;
        const own = (try tree.attributeValue(a, index, "", "id")) orelse return null;
        if (try @import("table_xml_fields.zig").unsigned(a, own, 4096) != id) continue;
        const shape = try @import("paragraph_display_shape.zig").read(a, tree, index);
        return if (shape.break_settings) |settings| settings.keep_lines == true else false;
    }
    return null;
}
