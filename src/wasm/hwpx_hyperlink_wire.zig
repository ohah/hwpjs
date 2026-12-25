//! Version 1 source-bound selectors and mutation witnesses for HWPX hyperlinks.
const std = @import("std");
const editor = @import("../hwpx/editor_session.zig");
const history = @import("../hwpx/editor_history.zig");
const edit = @import("../hwpx/hyperlink_edit.zig");
const create = @import("../hwpx/named_field_create.zig");
const confirmed = @import("../hwpx/field_edit_confirmed.zig");

pub const version: u32 = 1;
pub const max_request_bytes: usize = 64 * 1024;
const max_label_bytes: usize = 4096;

const Range = struct { start: u32, end: u32 };
const Target = struct {
    beginElement: u32,
    endElement: u32,
    beginId: u32,

    fn native(self: Target) edit.Selector {
        return .{ .begin_element = self.beginElement, .end_element = self.endElement, .begin_id = self.beginId };
    }
};
pub const Selector = struct {
    operation: enum { insert, retarget },
    section: u32,
    paragraph: u32,
    range: ?Range = null,
    target: ?Target = null,
};

pub const Selection = struct { section: u32, paragraph: u32, start: u32, end: u32 };
pub const Located = struct { target: Target, url: []const u8 };

/// Results are owned by `scratch`. Elements are those of the document an edit
/// would start from, see field_edit_confirmed.zig.
pub fn locate(scratch: std.mem.Allocator, session: *const editor.Session, selection: Selection) !?Located {
    if (confirmed.pending(session, selection.section)) {
        var written = try confirmed.open(session);
        defer written.deinit();
        return locateSource(scratch, &written, selection);
    }
    return locateSource(scratch, session, selection);
}

fn locateSource(scratch: std.mem.Allocator, session: *const editor.Session, selection: Selection) !?Located {
    const result = try @import("../hwpx/hyperlink_selection.zig").find(
        scratch,
        session,
        selection.section,
        selection.paragraph,
        selection.start,
        selection.end,
    ) orelse return null;
    return .{
        .target = .{
            .beginElement = std.math.cast(u32, result.selector.begin_element) orelse return error.LimitExceeded,
            .endElement = std.math.cast(u32, result.selector.end_element) orelse return error.LimitExceeded,
            .beginId = result.selector.begin_id,
        },
        .url = result.url,
    };
}

pub const Binding = struct { session: []const u8, serial: []const u8 };
pub const Witness = struct {
    selector: Selector,
    ownerElement: u32,
    textElement: ?u32,
    expectedText: ?[]const u8,
    expectedUrl: ?[]const u8,
    historyRevision: u32,
    binding: Binding,
};
/// The label is the text of a link at a caret. A link at a selection goes around its text.
pub const Request = struct { witness: Witness, url: []const u8, label: ?[]const u8 = null };

/// Results are owned by `scratch` and `binding`.
pub fn observe(scratch: std.mem.Allocator, session: *const editor.Session, selector: Selector, revision: u32, binding: Binding) !Witness {
    if (confirmed.pending(session, selector.section)) {
        var written = try confirmed.open(session);
        defer written.deinit();
        return observeSource(scratch, &written, selector, revision, binding);
    }
    return observeSource(scratch, session, selector, revision, binding);
}

fn observeSource(scratch: std.mem.Allocator, session: *const editor.Session, selector: Selector, revision: u32, binding: Binding) !Witness {
    var witness: Witness = .{
        .selector = selector,
        .ownerElement = undefined,
        .textElement = null,
        .expectedText = null,
        .expectedUrl = null,
        .historyRevision = revision,
        .binding = binding,
    };
    switch (selector.operation) {
        .insert => {
            if (selector.target != null) return error.InvalidHyperlinkSelector;
            const range = selector.range orelse return error.InvalidHyperlinkSelector;
            if (range.start > range.end) return error.InvalidTextPosition;
            _ = try @import("../hwpx/named_fields.zig").nextLinkId(session);
            if (range.start == range.end) {
                // The edit writes the text of the link here and checks the place as typing does.
                witness.ownerElement = 0;
                witness.textElement = 0;
                witness.expectedText = "";
                return witness;
            }
            const found = try create.inspectSelection(session, selector.section, selector.paragraph, range.start, range.end);
            if (found.label.len > max_label_bytes) return error.LimitExceeded;
            witness.ownerElement = std.math.cast(u32, found.owner) orelse return error.LimitExceeded;
            witness.textElement = std.math.cast(u32, found.element) orelse return error.LimitExceeded;
            witness.expectedText = try scratch.dupe(u8, found.label);
        },
        .retarget => {
            if (selector.range != null) return error.InvalidHyperlinkSelector;
            const target = selector.target orelse return error.InvalidHyperlinkSelector;
            const found = try edit.inspectTarget(scratch, session, selector.section, selector.paragraph, target.native());
            witness.ownerElement = std.math.cast(u32, found.owner) orelse return error.LimitExceeded;
            witness.expectedUrl = found.url;
        },
    }
    return witness;
}

fn optionalEqual(lhs: ?[]const u8, rhs: ?[]const u8) bool {
    return if (lhs) |left| if (rhs) |right| std.mem.eql(u8, left, right) else false else rhs == null;
}

// The selector is replayed against the current source, not accepted as proof.
pub fn command(scratch: std.mem.Allocator, session: *const editor.Session, request: Request, revision: u32, binding: Binding) !history.Command {
    try edit.validateUrl(request.url);
    const before = request.witness;
    if (before.historyRevision != revision or !std.mem.eql(u8, before.binding.session, binding.session) or
        !std.mem.eql(u8, before.binding.serial, binding.serial)) return error.StaleHyperlinkWitness;
    const selector = before.selector;
    const now = try observe(scratch, session, selector, revision, binding);
    if (now.ownerElement != before.ownerElement or now.textElement != before.textElement or
        !optionalEqual(now.expectedText, before.expectedText) or !optionalEqual(now.expectedUrl, before.expectedUrl))
        return error.StaleHyperlinkWitness;
    var result: history.Command = .{
        .kind = .hyperlink_insert,
        .section = selector.section,
        .paragraph = selector.paragraph,
        .start = 0,
        .deleted = 0,
        .inserted = request.url,
    };
    switch (selector.operation) {
        .insert => {
            const range = selector.range.?;
            result.start = range.start;
            result.deleted = range.end - range.start;
            result.expected_field_creation_text = before.expectedText.?;
            if (range.start == range.end) {
                const label = request.label orelse return error.InvalidHyperlinkLabel;
                if (label.len == 0 or label.len > max_label_bytes or !std.unicode.utf8ValidateSlice(label)) return error.InvalidHyperlinkLabel;
                for (label) |byte| if (byte < 0x20) return error.InvalidHyperlinkLabel;
                result.expected_field_creation_text = label;
            } else if (request.label != null) return error.InvalidHyperlinkLabel;
        },
        .retarget => {
            const target = selector.target.?;
            result.kind = .hyperlink_retarget;
            result.hyperlink_target = .{
                .begin_element = target.beginElement,
                .end_element = target.endElement,
                .begin_id = target.beginId,
                .expected_url = before.expectedUrl.?,
            };
        },
    }
    return result;
}
