//! The text of a document as the calls of one search read it. Reading saves the document and opens
//! it again, twice: once for the text and once for the paragraphs of the display. A search asks where
//! the caret is, looks through the text and selects the match, and between these calls nothing
//! changes. So whoever answers them may keep one reading for as long as it is current.
const std = @import("std");
const editor = @import("editor_session.zig");
const snapshot = @import("document_text_snapshot.zig");
const Lifetime = @import("../model/formatting_binding.zig").State;
const Stamp = @import("../model/document_text_read_binding.zig").Stamp;

/// Only the text is kept, not the document that was opened for it.
const Display = struct {
    arena: std.heap.ArenaAllocator,
    first_paragraphs: []const usize,
    texts: []const []const []const u8,
};

pub const Paragraph = struct { first_paragraph: usize, text: []const u8 };

pub const Reading = struct {
    allocator: std.mem.Allocator,
    observation: snapshot.Observation,
    lifetime: Lifetime,
    revision: ?u32,
    stamp: ?Stamp,
    display: ?Display = null,

    pub fn open(a: std.mem.Allocator, live: *const editor.Session, lifetime: Lifetime, revision: ?u32, stamp: ?Stamp) !Reading {
        var observation = try snapshot.observe(a, live, lifetime, revision);
        errdefer observation.deinit();
        if (stamp) |value| try observation.snapshot.bindReadStamp(value);
        return .{ .allocator = a, .observation = observation, .lifetime = lifetime, .revision = revision, .stamp = stamp };
    }

    pub fn deinit(self: *Reading) void {
        if (self.display) |*display| display.arena.deinit();
        self.observation.deinit();
        self.* = undefined;
    }

    pub fn isCurrent(self: *const Reading, live: *const editor.Session, lifetime: Lifetime, revision: ?u32, stamp: ?Stamp) bool {
        if (!std.meta.eql(self.lifetime, lifetime) or self.revision != revision or !std.meta.eql(self.stamp, stamp)) return false;
        self.observation.assertCurrent(live) catch return false;
        return true;
    }

    /// A paragraph of the display, by its place in the section.
    pub fn paragraph(self: *Reading, live: *const editor.Session, section: usize, index: usize) !Paragraph {
        if (self.display == null) self.display = try readDisplay(self.allocator, live, &self.observation);
        const display = &self.display.?;
        if (section >= display.texts.len or index >= display.texts[section].len) return error.SourceBindingMismatch;
        return .{ .first_paragraph = display.first_paragraphs[section], .text = display.texts[section][index] };
    }
};

fn readDisplay(a: std.mem.Allocator, live: *const editor.Session, observation: *const snapshot.Observation) !Display {
    const bytes = try @import("editor_display_save.zig").save(live);
    defer live.allocator.free(bytes);
    var display = try editor.open(a, bytes, live.options);
    defer display.deinit();
    if (display.sections.len != live.sections.len or display.sections.len != observation.pending_positions.len) return error.SourceBindingMismatch;
    var arena = std.heap.ArenaAllocator.init(a);
    errdefer arena.deinit();
    const owned = arena.allocator();
    const first_paragraphs = try owned.alloc(usize, display.sections.len);
    const texts = try owned.alloc([]const []const u8, display.sections.len);
    const read_limits = try @import("document_text_read_options.zig").fromSession(display.options);
    for (display.sections, live.sections, observation.pending_positions, first_paragraphs, texts) |*section, current, pending, *first, *rows| {
        if (section.first_paragraph != current.first_paragraph) return error.SourceBindingMismatch;
        var physical = try @import("display_current_paragraphs.zig").read(a, section, display.options);
        defer physical.deinit(a);
        if (physical.paragraphs.len != pending.len) return error.SourceBindingMismatch;
        var read_context = try @import("control_text_read_context.zig").Context.init(a, &section.tree, physical.paragraphs, read_limits);
        defer read_context.deinit();
        const copies = try owned.alloc([]const u8, physical.paragraphs.len);
        for (physical.paragraphs, copies, 0..) |row, *copy, index| {
            const text = try read_context.copyVisibleText(a, index, row.template_element, read_limits.max_bytes);
            defer a.free(text);
            copy.* = try owned.dupe(u8, text);
        }
        first.* = section.first_paragraph;
        rows.* = copies;
    }
    return .{ .arena = arena, .first_paragraphs = first_paragraphs, .texts = texts };
}
