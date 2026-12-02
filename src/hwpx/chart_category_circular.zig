//! Chart category edits must leave the canonical circular preview paintable.
const std = @import("std");
const decimal = @import("chart_create_decimal.zig");
const invalid = error.UnrenderableChartCategoryCircularValues;

const Total = struct {
    magnitude: f64 = 0,
    scaled: f64 = 0,

    fn measure(values: []const f64) Total {
        var total: Total = .{};
        for (values) |value| total.magnitude = @max(total.magnitude, value);
        if (total.magnitude != 0) for (values) |value| {
            total.scaled += value / total.magnitude;
        };
        return total;
    }

    fn share(self: Total, value: f64) f64 {
        return value / self.magnitude / self.scaled;
    }
};

// Match chartCircularIntervals in the preview. Normalization handles very
// large finite values without overflowing the total. Check both the running
// fraction and the angle, where a positive slice can otherwise collapse.
fn intervals(values: []const f64, origin: f64) !void {
    const total = Total.measure(values);
    if (total.magnitude == 0) return;
    var sum: f64 = 0;
    var previous: f64 = 0;
    const pi: f64 = std.math.pi;
    for (values) |value| {
        sum += value / total.magnitude;
        const next = sum / total.scaled;
        if (value > 0 and (total.share(value) == 0 or next <= previous or
            origin + next * 2 * pi <= origin + previous * 2 * pi)) return invalid;
        previous = next;
    }
}

pub fn validate(a: std.mem.Allocator, source: []const []const u8, of_pie: bool) !void {
    const values = try a.alloc(f64, source.len);
    defer a.free(values);
    for (source, values) |text, *value| {
        const exact = try decimal.parse(text);
        value.* = std.fmt.parseFloat(f64, text) catch return invalid;
        if (!std.math.isFinite(value.*) or exact.negative or (exact.len != 0 and value.* == 0)) return invalid;
    }
    const total = Total.measure(values);
    if (total.magnitude == 0) return invalid;
    if (!of_pie) return intervals(values, -@as(f64, std.math.pi) / 2);

    // Automatic of-pie renders the last two items (leaving one primary).
    // The combined slice uses a running sum against the global magnitude.
    if (values.len < 2) return invalid;
    const split = values.len - @min(2, values.len - 1);
    var combined: f64 = 0;
    for (values, 0..) |value, i| {
        const share = total.share(value);
        if (value > 0 and share == 0) return invalid;
        if (i < split) {
            values[i] = share;
        } else {
            combined += value / total.magnitude;
        }
    }
    const fraction = combined / total.scaled;
    const origin = fraction * @as(f64, std.math.pi);
    // A zero secondary group is already an explicit preview state.
    try intervals(values[split..], origin);
    values[split] = fraction;
    try intervals(values[0 .. split + 1], origin);
}

test "circular category numeric guard mirrors paintable normalized intervals" {
    const t = std.testing;
    for ([_]bool{ false, true }) |of_pie| {
        try validate(t.allocator, &.{ "1e308", "1e308", "-0" }, of_pie);
        try t.expectError(invalid, validate(t.allocator, &.{ "0", "-0" }, of_pie));
        try t.expectError(invalid, validate(t.allocator, &.{ "1", "1e-999" }, of_pie));
        try t.expectError(invalid, validate(t.allocator, &.{ "-1e-999", "1" }, of_pie));
        try t.expectError(invalid, validate(t.allocator, &.{ "1", "1e-20" }, of_pie));
    }
    try validate(t.allocator, &.{ "1", "0" }, true);
}
