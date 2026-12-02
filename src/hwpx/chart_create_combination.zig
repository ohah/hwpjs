//! Authored ECMA-376 CT_PlotArea, CT_BarChart, CT_LineChart and category/value axes.
pub const wire_version: u32 = 1;
const std = @import("std");
const model = @import("chart_create_data.zig");
const decimal = @import("chart_create_decimal.zig");
const Writer = @import("chart_create_writer.zig").Writer;
const primary = @import("chart_create_axes.zig");
const column_profile = @import("chart_create_profile.zig").Profile{
    .kind = .barChart,
    .bar_direction = .col,
    .grouping = .clustered,
};

pub fn validate(series: []const model.Series, combo: model.Combination) !void {
    const bounds = combo.secondary_axis;
    if (bounds) |axis| {
        if (try decimal.compare(axis.minimum, axis.maximum) != .lt) return error.InvalidChartCombinationBounds;
    }
    var columns: usize = 0;
    var lines: usize = 0;
    for (series) |item| {
        const family = item.family orelse return error.InvalidChartCombination;
        const axis = item.value_axis orelse return error.InvalidChartCombination;
        switch (family) {
            .column => {
                if (lines != 0 or axis != .primary) return error.InvalidChartCombination;
                columns += 1;
            },
            .line => {
                if (axis != (if (bounds == null) model.ValueAxis.primary else .secondary)) return error.InvalidChartCombination;
                if (bounds) |limits| for (item.values) |value| {
                    if (try decimal.compare(value, limits.minimum) == .lt or
                        try decimal.compare(value, limits.maximum) == .gt) return error.InvalidChartCombinationBounds;
                };
                lines += 1;
            },
        }
    }
    if (columns == 0 or lines == 0) return error.InvalidChartCombination;
}

pub fn create(a: std.mem.Allocator, data: model.Data, combo: model.Combination) ![]u8 {
    var w: Writer = .{ .a = a };
    defer w.deinit();
    try w.add("<?xml version=\"1.0\" encoding=\"UTF-8\"?><c:chartSpace xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\"><c:chart><c:plotArea><c:layout/>");
    var line_start: usize = 0;
    while (data.series[line_start].family == .column) : (line_start += 1) {}
    try @import("chart_create_category.zig").write(&w, .{ .categories = data.categories, .series = data.series[0..line_start] }, column_profile);
    try w.add("<c:lineChart><c:grouping val=\"standard\"/><c:varyColors val=\"0\"/>");
    for (data.series[line_start..], line_start..) |series, ordinal| {
        try w.startSeries(series, ordinal);
        try w.categories(data, series);
        try w.close("ser");
    }
    try w.option("axId", "1");
    try w.option("axId", if (combo.secondary_axis == null) "2" else "3");
    try w.close("lineChart");
    try primary.write(&w, column_profile);
    if (combo.secondary_axis) |bounds| try writeSecondary(&w, bounds);
    try @import("chart_create_serialize.zig").finish(&w);
    return w.out.toOwnedSlice(a);
}

pub fn writeSecondary(w: *Writer, bounds: model.AxisBounds) !void {
    try w.add("<c:valAx><c:axId val=\"3\"/><c:scaling><c:orientation val=\"minMax\"/>");
    try w.option("max", bounds.maximum);
    try w.option("min", bounds.minimum);
    try w.add("</c:scaling><c:axPos val=\"r\"/><c:majorTickMark val=\"out\"/><c:tickLblPos val=\"nextTo\"/><c:crossAx val=\"1\"/><c:crosses val=\"max\"/><c:crossBetween val=\"between\"/></c:valAx>");
}
