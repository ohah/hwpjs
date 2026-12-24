const Input = @import("input.zig").Input;
const Cursor = @import("token_cursor.zig").Cursor;
const chars = @import("characters.zig");
pub const Report = struct { scalars: usize = 0, references: usize = 0 };
/// One CharData/reference run ending before '<'. Outside-root input is literal S
/// only: even a numeric space reference is not Misc. Never expand unknown entities.
pub fn inspect(input: *Input, max_bytes: usize, reference_options: @import("references.zig").Options, max_references: usize, outside_root: bool) !Report {
    var cursor: Cursor = .{ .input = input.*, .start = input.offset, .max_bytes = max_bytes };
    var report: Report = .{};
    var brackets: usize = 0;
    while (true) {
        if (!outside_root) {
            const plain = plainRun(&cursor);
            if (plain != 0) {
                report.scalars += plain;
                brackets = 0;
            }
        }
        // '<' belongs to the next token, not this run's byte budget.
        var look = cursor.input;
        const next = (try look.next()) orelse break;
        const c = next.value;
        if (c == '<') break;
        if (outside_root and !chars.whitespace(c)) return error.TextOutsideXmlRoot;
        if (c == '&') {
            if (report.references == max_references) return error.LimitExceeded;
            const ref = try cursor.reference(reference_options);
            if (ref.value == .unresolved) return error.UnresolvedXmlEntity;
            report.references += 1;
            report.scalars += 1;
            brackets = 0; // A reference interrupts lexical CharData, even &#93;.
        } else {
            if (c == '>' and brackets == 2) return error.InvalidXmlCharData;
            brackets = if (c == ']') @min(brackets + 1, 2) else 0;
            if (next.end - cursor.input.offset > try cursor.remainingBytes()) return error.LimitExceeded;
            cursor.input = look;
            report.scalars += 1;
        }
    }
    input.* = cursor.input;
    return report;
}

/// Pass over ASCII that has no meaning in character data. Whatever stops it, a limit included, is
/// decided by the caller's own step.
fn plainRun(cursor: *Cursor) usize {
    const input = &cursor.input;
    if (input.encoding != .utf8 or input.offset > input.bytes.len) return 0;
    const available = @min(input.bytes.len - input.offset, @min(input.remaining, cursor.remainingBytes() catch return 0));
    var count: usize = 0;
    for (input.bytes[input.offset..][0..available]) |byte| {
        switch (byte) {
            '\t', '\n', ' '...'%', '\''...';', '=', '?'...'\\', '^'...0x7f => count += 1,
            else => break,
        }
    }
    input.offset += count;
    input.remaining -= count;
    return count;
}
