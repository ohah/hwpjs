//! 한 문단의 모양을 한 번에 바꾸는 요청.
//!
//! 문단 모양을 바꿀 때마다 헤더를 다시 읽고 새 문단 모양을 만든다. 항목마다 따로 바꾸면 그만큼
//! 느리고, 쓰지 않는 중간 모양이 파일에 남는다.
const std = @import("std");
const m = @import("../model/formatting_patch.zig");
const Session = @import("editor_session.zig").Session;
const Command = @import("editor_history.zig").Command;

pub const Change = struct {
    alignment: ?@import("paragraph_resource_clone.zig").Alignment = null,
    margins: @import("paragraph_margin_patch.zig").Patch = .{},
    spacing: ?@import("paragraph_spacing_patch.zig").Spacing = null,
    flags: @import("../model/paragraph_flags.zig").Patch = .{},
    border_fill: @import("../model/border_fill_patch.zig").Patch = .{},
    bullet: ?m.Bullet = null,

    /// 문단 모양 항목 하나를 바꾸는 명령이면 이 요청에 더한다.
    fn add(self: *Change, command: Command) bool {
        switch (command.kind) {
            .paragraph_alignment => self.alignment = command.paragraph_alignment,
            .paragraph_margins => self.margins = command.paragraph_margins,
            .paragraph_spacing => self.spacing = command.paragraph_spacing,
            .paragraph_flags => self.flags = command.paragraph_flags,
            .paragraph_border_fill => {
                self.border_fill = command.paragraph_border_fill;
                self.flags = command.paragraph_flags;
            },
            .paragraph_bullet => self.bullet = command.paragraph_bullet,
            else => return false,
        }
        return true;
    }
};

pub fn apply(session: *Session, section: usize, paragraph: usize, change: Change) !bool {
    return @import("paragraph_alignment_session.zig").applyWithBullet(session, section, paragraph, change.alignment, change.margins, change.spacing, change.flags, change.border_fill, change.bullet);
}

/// 서식 계획은 대상 하나에 항목마다 명령을 하나씩, 잇달아 만든다. 같은 문단에 잇단 항목을 한
/// 명령으로 묶어 앞에서부터 채운다.
pub fn join(commands: []Command) []Command {
    var length: usize = 0;
    for (commands) |command| {
        var change: Change = .{};
        if (!change.add(command)) {
            commands[length] = command;
            length += 1;
            continue;
        }
        if (length != 0) {
            const last = &commands[length - 1];
            if (last.kind == .paragraph_shape and last.section == command.section and last.paragraph == command.paragraph) {
                _ = last.paragraph_shape.add(command);
                continue;
            }
        }
        commands[length] = .{ .kind = .paragraph_shape, .section = command.section, .paragraph = command.paragraph, .start = 0, .deleted = 0, .inserted = "", .paragraph_shape = change };
        length += 1;
    }
    return commands[0..length];
}

test "paragraph shape changes of one target become one command in order" {
    const at = struct {
        fn at(kind: @FieldType(Command, "kind"), paragraph: usize) Command {
            return .{ .kind = kind, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "" };
        }
    }.at;
    var margins = at(.paragraph_margins, 3);
    margins.paragraph_margins = .{ .left = 3000 };
    var alignment = at(.paragraph_alignment, 3);
    alignment.paragraph_alignment = .CENTER;
    var bold = at(.character_properties, 4);
    bold.character_properties = .{ .bold = true };
    var commands = [_]Command{ alignment, margins, bold, at(.paragraph_bullet, 4), at(.paragraph_format, 4), at(.paragraph_spacing, 5), at(.paragraph_spacing, 6) };
    const joined = join(&commands);
    try std.testing.expectEqual(@as(usize, 6), joined.len);
    try std.testing.expectEqual(.paragraph_shape, joined[0].kind);
    try std.testing.expectEqual(.CENTER, joined[0].paragraph_shape.alignment.?);
    try std.testing.expectEqual(@as(?i32, 3000), joined[0].paragraph_shape.margins.left);
    try std.testing.expect(joined[0].paragraph_shape.spacing == null);
    try std.testing.expectEqual(.character_properties, joined[1].kind);
    try std.testing.expect(joined[2].paragraph_shape.bullet != null);
    // 문단 모양 ID를 통째로 바꾸는 명령은 항목이 아니다.
    try std.testing.expectEqual(.paragraph_format, joined[3].kind);
    try std.testing.expectEqual(@as(usize, 5), joined[4].paragraph);
    try std.testing.expectEqual(@as(usize, 6), joined[5].paragraph);
}
