//! Read-only resolution to the existing saveForDisplay address space. No edit
//! eligibility, current-reference mutation ticket or renderer geometry is issued.
const std = @import("std");
const editor = @import("editor_session.zig");
const selection = @import("../model/document_text_selection.zig");
const Reading = @import("document_text_reading.zig").Reading;
pub fn query(a: std.mem.Allocator, live: *const editor.Session, lifetime: @import("../model/formatting_binding.zig").State, revision: ?u32, request: selection.Request) !selection.Response {
    var reading = try Reading.open(a, live, lifetime, revision, request.read_stamp);
    defer reading.deinit();
    return queryReading(a, live, &reading, request);
}
pub fn queryReading(a: std.mem.Allocator, live: *const editor.Session, reading: *Reading, request: selection.Request) !selection.Response {
    const observation = &reading.observation;
    const row = try selection.resolve(&observation.snapshot, request);
    switch (row.source) {
        .paragraph => |index| {
            // Reuse the Runtime's canonical read-only display save. That SSOT
            // preserves current source addresses and supplies typed tables apart.
            const shown = try reading.paragraph(live, row.section, index);
            const text = shown.text;
            const mapped = try @import("document_text_source_axis.zig").map(a, row.text, text, observation.pending_positions[row.section][index], &.{.{
                .start = request.start,
                .end = request.end,
                .text = request.expected,
                .expected = request.expected,
            }});
            defer a.free(mapped);
            try observation.assertCurrent(live);
            return selection.paragraph(a, &observation.snapshot, request, try std.math.add(usize, shown.first_paragraph, index), text, mapped[0].start, mapped[0].end);
        },
        .created_cell => |point| {
            const tables = live.sections[row.section].created_tables.entries.items;
            var table: ?*const @import("../model/created_table.zig").Table = null;
            for (tables) |*entry| if (entry.table.identity == point.identity) {
                if (table != null) return error.InvalidCreatedTableIdentity;
                table = &entry.table;
            };
            const current = table orelse return error.InvalidCreatedTableIdentity;
            _ = try current.plan.cell(point.row, point.column);
            const index = try std.math.add(usize, try std.math.mul(usize, point.row, current.plan.columns), point.column);
            if (index >= current.cells.len) return error.InvalidTableCell;
            try observation.assertCurrent(live);
            return selection.cell(a, &observation.snapshot, request, current.cells[index].text);
        },
    }
}
