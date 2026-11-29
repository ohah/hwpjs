//! Prepare an owned source-basis replacement without publishing it.
const editor = @import("editor_session.zig");

pub fn prepare(session: *const editor.Session, section: usize, xml: []const u8) !editor.Section {
    const a = session.allocator;
    const old = &session.sections[section];
    const original = old.original_basis orelse return error.SourceBindingMismatch;
    const next = try @import("section_source_basis.zig").prepare(a, xml, section, old.tree.item_index, old.first_paragraph, session.options);
    var staged: editor.Section = .{
        .original_basis = original,
        .owned_rebased_basis = next.basis,
        .tree = next.basis.tree,
        .sites = next.sites,
        .locations = next.basis.locations,
        .entry_index = old.entry_index,
        .first_paragraph = old.first_paragraph,
        .source_first_paragraph = old.first_paragraph,
        .last_paragraph = next.basis.last_paragraph,
    };
    errdefer staged.deinitCurrent(a);
    if (staged.last_paragraph != old.last_paragraph) return error.SourceBindingMismatch;
    return staged;
}
