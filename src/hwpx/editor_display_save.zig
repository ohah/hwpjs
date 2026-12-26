//! Read-only projection bytes keep existing paragraph addresses stable.
//! Created tables are supplied separately by the current owned snapshot API.
const std = @import("std");
pub fn save(session: *const @import("editor_session.zig").Session) ![]u8 {
    if (@import("checked_save.zig").take(session)) |bytes| {
        errdefer session.allocator.free(bytes);
        try @import("rendered_session.zig").keep(session, bytes);
        return bytes;
    }
    const a = session.allocator;
    const sections = try a.dupe(@import("editor_session.zig").Section, session.sections);
    defer a.free(sections);
    for (sections) |*section| section.created_tables = .{};
    var borrowed = session.*;
    borrowed.sections = sections;
    const bytes = try borrowed.save();
    errdefer a.free(bytes);
    try @import("rendered_session.zig").keep(session, bytes);
    return bytes;
}
