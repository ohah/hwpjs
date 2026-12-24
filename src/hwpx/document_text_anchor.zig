//! Current display -> observation inverse through the canonical serializer SSOT.
const std = @import("std");
const editor = @import("editor_session.zig");
const anchor = @import("../model/document_text_anchor.zig");
const Reading = @import("document_text_reading.zig").Reading;
pub fn query(a: std.mem.Allocator, live: *const editor.Session, lifetime: @import("../model/formatting_binding.zig").State, revision: ?u32, request: anchor.Request) !anchor.Response {
    var reading = try Reading.open(a, live, lifetime, revision, request.read_stamp);
    defer reading.deinit();
    return queryReading(a, live, &reading, request);
}
pub fn queryReading(a: std.mem.Allocator, live: *const editor.Session, reading: *Reading, request: anchor.Request) !anchor.Response {
    const observation = &reading.observation;
    try anchor.validate(&observation.snapshot, request);
    switch (request.target) {
        .paragraph => |point| {
            const first = live.sections[request.section].first_paragraph;
            if (point.paragraph < first) return error.InvalidParagraph;
            const index = point.paragraph - first;
            const text = (try reading.paragraph(live, request.section, index)).text;
            const row = try observation.snapshot.rowForSource(request.section, .{ .paragraph = index });
            const unit = try @import("document_text_source_axis.zig").unprojectPoint(row.text, text, observation.pending_positions[request.section][index], request.unit);
            try observation.assertCurrent(live);
            return anchor.respond(a, &observation.snapshot, request, row, text, unit);
        },
        .created_cell => |point| {
            const row = try observation.snapshot.rowForSource(request.section, .{ .created_cell = point });
            const entries = live.sections[request.section].created_tables.entries.items;
            var table: ?*const @import("../model/created_table.zig").Table = null;
            for (entries) |*entry| if (entry.table.identity == point.identity) {
                if (table != null) return error.InvalidCreatedTableIdentity;
                table = &entry.table;
            };
            const current = table orelse return error.InvalidCreatedTableIdentity;
            _ = try current.plan.cell(point.row, point.column);
            const index = try std.math.add(usize, try std.math.mul(usize, point.row, current.plan.columns), point.column);
            if (index >= current.cells.len) return error.InvalidTableCell;
            const text = current.cells[index].text;
            if (!std.mem.eql(u8, row.text, text)) return error.SourceBindingMismatch;
            try observation.assertCurrent(live);
            return anchor.respond(a, &observation.snapshot, request, row, text, request.unit);
        },
    }
}
