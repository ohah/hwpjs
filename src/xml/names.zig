const Input = @import("input.zig").Input;
const chars = @import("characters.zig");
pub const Name = @import("text.zig").View;
/// Consume one Name, leaving the delimiter unread. No namespace or reserved-name
/// policy here. Failure does not consume caller input or its character budget.
pub fn parse(input: *Input, max_bytes: usize) !Name {
    var cursor = input.*;
    var first = true;
    if (input.encoding == .utf8 and input.offset < input.bytes.len and input.bytes[input.offset] < 0x80 and chars.nameStart(input.bytes[input.offset])) {
        // The loop below still reads what follows, so limits and errors stay the same.
        const available = @min(input.bytes.len - input.offset, @min(input.remaining, max_bytes));
        const count = @import("name_ascii.zig").run(input.bytes[input.offset..][0..available]);
        cursor.offset += count;
        cursor.remaining -= count;
        first = count == 0;
    }
    while (true) {
        var look = cursor;
        const c = (try look.next()) orelse break;
        if (if (first) !chars.nameStart(c.value) else !chars.nameContinue(c.value)) break;
        if (c.end - input.offset > max_bytes) return error.LimitExceeded;
        cursor = look;
        first = false;
    }
    if (first) return error.InvalidXmlName;
    const result: Name = .{ .raw = input.bytes[input.offset..cursor.offset], .encoding = input.encoding };
    input.* = cursor;
    return result;
}
