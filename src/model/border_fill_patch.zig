//! 선택 소유 resource의 sparse intent. 기존 resource를 제자리 변경하지 않습니다.
const std = @import("std");
pub const Style = enum { NONE, SOLID, DASH, DOT, DASH_DOT, DASH_DOT_DOT, LONG_DASH, DOUBLE_SLIM, SLIM_THICK, THICK_SLIM, SLIM_THICK_SLIM, WAVE, DOUBLEWAVE, THICK3D, THICKREV3D, @"3D", REV3D, CIRCLE };
pub const widths = [_]u16{ 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 100, 150, 200, 300, 400, 500 };
pub const Edge = struct { style: ?Style = null, width_hundredth_mm: ?u16 = null, color: ?u32 = null };
pub const Border = struct { edges: [4]?Edge = @splat(null) };
pub const DiagonalDirections = @import("table_diagonal_values.zig").Directions;
pub const DiagonalPatch = struct { directions: ?DiagonalDirections = null, stroke: Edge = .{} };
pub const Hatch = enum { HORIZONTAL, VERTICAL, BACK_SLASH, SLASH, CROSS, CROSS_DIAGONAL };
/// Canonical XML names and HWP5 BorderFill ordinals differ for the two diagonals.
/// Verified by official paired HWP/HWPX exports; the published table 29 differs.
pub fn hwp5Hatch(style: Hatch) i32 {
    return switch (style) {
        .HORIZONTAL => 0,
        .VERTICAL => 1,
        .SLASH => 2,
        .BACK_SLASH => 3,
        .CROSS => 4,
        .CROSS_DIAGONAL => 5,
    };
}
pub fn fromHwp5Hatch(raw: i32) ?Hatch {
    return switch (raw) {
        0 => .HORIZONTAL,
        1 => .VERTICAL,
        2 => .SLASH,
        3 => .BACK_SLASH,
        4 => .CROSS,
        5 => .CROSS_DIAGONAL,
        else => null,
    };
}
pub const Solid = struct { color: u32, hatch_color: ?u32 = null };
pub const Pattern = struct { face: u32, hatch: u32, style: Hatch };
pub const Linear = struct { colors: [2]u32, angle: u16, center_x: u8, center_y: u8, step: u8, step_center: u8 };
pub const Background = union(enum) { none, solid: Solid, hatch: Pattern, linear: Linear };
pub const Patch = struct { border: Border = .{}, background: ?Background = null, diagonal: ?DiagonalPatch = null };
pub fn edgeHas(v: Edge) bool {
    return v.style != null or v.width_hundredth_mm != null or v.color != null;
}
pub fn diagonalHas(v: DiagonalPatch) bool {
    return v.directions != null or edgeHas(v.stroke);
}
pub fn has(v: Patch) bool {
    if (v.background != null) return true;
    if (v.diagonal) |diagonal| if (diagonalHas(diagonal)) return true;
    for (v.border.edges) |e| if (e) |x| if (edgeHas(x)) return true;
    return false;
}
pub fn widthCode(width: u16) !u8 {
    for (widths, 0..) |v, i| if (v == width) return @intCast(i);
    return error.UnsupportedBorderWidth;
}
pub fn validate(patch: Patch) !void {
    for (patch.border.edges) |e| if (e) |x| {
        if (x.width_hundredth_mm) |width| _ = try widthCode(width);
        if (x.color) |color| try @import("rgb_color.zig").validate(color);
    };
    if (patch.diagonal) |diagonal| {
        if (!diagonalHas(diagonal)) return error.InvalidCellDiagonal;
        if (diagonal.stroke.width_hundredth_mm) |width| _ = try widthCode(width);
        if (diagonal.stroke.color) |color| try @import("rgb_color.zig").validate(color);
    }
    if (patch.background) |background| switch (background) {
        .none => {},
        .solid => |v| {
            try @import("rgb_color.zig").validate(v.color);
            if (v.hatch_color) |color| try @import("rgb_color.zig").validate(color);
        },
        .hatch => |p| {
            try @import("rgb_color.zig").validate(p.face);
            try @import("rgb_color.zig").validate(p.hatch);
        },
        .linear => |g| {
            for (g.colors) |color| try @import("rgb_color.zig").validate(color);
            if (g.angle >= 360 or g.center_x > 100 or g.center_y > 100 or g.step > 100 or g.step_center > 100) return error.InvalidBackgroundGradient;
        },
    };
}
pub fn merge(old: Patch, patch: Patch) Patch {
    var out = old;
    for (patch.border.edges, 0..) |e, i| if (e) |value| {
        var current = out.border.edges[i] orelse Edge{};
        inline for (.{ "style", "width_hundredth_mm", "color" }) |name| if (@field(value, name)) |v| {
            @field(current, name) = v;
        };
        out.border.edges[i] = current;
    };
    if (patch.diagonal) |value| {
        var current = out.diagonal orelse DiagonalPatch{};
        if (value.directions) |directions| current.directions = directions;
        inline for (.{ "style", "width_hundredth_mm", "color" }) |name| if (@field(value.stroke, name)) |v| {
            @field(current.stroke, name) = v;
        };
        out.diagonal = current;
    }
    if (patch.background) |b| {
        var next = b;
        if (next == .solid and next.solid.hatch_color == null) if (old.background) |previous| {
            next.solid.hatch_color = switch (previous) {
                .solid => |v| v.hatch_color,
                .hatch => |v| v.hatch,
                else => null,
            };
        };
        out.background = next;
    }
    return out;
}
/// BorderFill의 선 종류 번호입니다. HWP5 명세 표 25의 값에 1을 더한 순서이고 0은 선 없음입니다.
/// 근거와 표본은 docs/hwpx-line-style-names.md에 있습니다.
const hwp5_styles = [_]Style{ .NONE, .SOLID, .DASH, .DOT, .DASH_DOT, .DASH_DOT_DOT, .LONG_DASH, .CIRCLE, .DOUBLE_SLIM, .SLIM_THICK, .THICK_SLIM, .SLIM_THICK_SLIM, .WAVE, .DOUBLEWAVE, .THICK3D, .THICKREV3D, .@"3D", .REV3D };
pub fn hwp5Style(style: Style) u8 {
    return @intCast(std.mem.indexOfScalar(Style, &hwp5_styles, style).?);
}
pub fn fromHwp5(raw: u8) ?Style {
    return if (raw < hwp5_styles.len) hwp5_styles[raw] else null;
}
/// 화면에 그릴 수 있는 선만 셀 명령으로 받습니다. 물결과 입체 선은 원본에서만 보존합니다.
pub fn requireDrawn(style: Style) !void {
    switch (style) {
        .WAVE, .DOUBLEWAVE, .THICK3D, .THICKREV3D, .@"3D", .REV3D => return error.UnsupportedBorderLineStyle,
        else => {},
    }
}
test "HWP5 border styles are one bijection" {
    try std.testing.expectEqual(@typeInfo(Style).@"enum".field_names.len, hwp5_styles.len);
    for (0..hwp5_styles.len) |raw| try std.testing.expectEqual(raw, hwp5Style(fromHwp5(@intCast(raw)).?));
    try std.testing.expectEqual(@as(u8, 2), hwp5Style(.DASH));
    try std.testing.expectEqual(@as(u8, 3), hwp5Style(.DOT));
    try std.testing.expectEqual(@as(u8, 8), hwp5Style(.DOUBLE_SLIM));
    try std.testing.expectEqual(@as(?Style, null), fromHwp5(18));
}
pub const EdgeValue = struct { style: ?Style = null, width_hundredth_mm: ?u16 = null, color: ?u32 = null };
pub const DiagonalValue = struct { directions: ?DiagonalDirections = null, stroke: EdgeValue = .{} };
pub const Value = struct { edges: [4]EdgeValue = @splat(.{}), background: ?Background = null, diagonal: DiagonalValue = .{} };
pub fn matches(value: Value, patch: Patch) bool {
    for (patch.border.edges, 0..) |edge, i| if (edge) |expected| {
        if (expected.style) |v| if (value.edges[i].style != v) return false;
        if (expected.width_hundredth_mm) |v| if (value.edges[i].width_hundredth_mm != v) return false;
        if (expected.color) |v| if (value.edges[i].color != v) return false;
    };
    if (patch.diagonal) |diagonal| {
        if (diagonal.directions) |directions| if (value.diagonal.directions != directions) return false;
        inline for (.{ "style", "width_hundredth_mm", "color" }) |name| if (@field(diagonal.stroke, name)) |v| {
            if (@field(value.diagonal.stroke, name) != v) return false;
        };
    }
    if (patch.background) |background| {
        if (value.background == null or std.meta.activeTag(value.background.?) != std.meta.activeTag(background)) return false;
        if (background == .solid) {
            if (value.background.?.solid.color != background.solid.color) return false;
            if (background.solid.hatch_color) |color| if (value.background.?.solid.hatch_color != color) return false;
        } else if (!std.meta.eql(value.background.?, background)) return false;
    }
    return true;
}

/// Release only source-matching scalar components. Unknown source fields are
/// nullable observations, never defaults. Resolved solid foreground participates.
pub fn canonical(original: Value, patch: Patch) Patch {
    var out = patch;
    for (&out.border.edges, original.edges) |*edge, source| if (edge.*) |value| {
        const next = canonicalEdge(source, value);
        edge.* = if (edgeHas(next)) next else null;
    };
    if (out.diagonal) |*diagonal| {
        if (diagonal.directions != null and diagonal.directions == original.diagonal.directions) diagonal.directions = null;
        diagonal.stroke = canonicalEdge(original.diagonal.stroke, diagonal.stroke);
        if (!diagonalHas(diagonal.*)) out.diagonal = null;
    }
    if (out.background) |background| {
        if (matches(original, .{ .background = background })) out.background = null;
    }
    return out;
}
fn canonicalEdge(source: EdgeValue, patch: Edge) Edge {
    var out = patch;
    inline for (.{ "style", "width_hundredth_mm", "color" }) |name| {
        if (@field(out, name) != null and @field(out, name) == @field(source, name)) @field(out, name) = null;
    }
    return out;
}
