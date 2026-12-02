//! CT_StockChart only: validated explicit HLC/OHLC order.
const Writer = @import("chart_create_writer.zig").Writer;
pub fn write(w: *Writer, data: @import("chart_create_data.zig").Data, p: @import("chart_create_profile.zig").Profile) !void {
    try w.open("stockChart");
    for (data.series, 0..) |series, ordinal| try writeSeries(w, data, series, p, ordinal, ordinal);
    try w.add("<c:hiLowLines/>");
    if (p.stock_layout == .openHighLowClose) try w.add("<c:upDownBars><c:gapWidth val=\"150\"/><c:upBars/><c:downBars/></c:upDownBars>");
    try @import("chart_create_axes.zig").ids(w, false);
    try w.close("stockChart");
}

pub fn writeSeries(w: *Writer, data: @import("chart_create_data.zig").Data, series: @import("chart_create_data.zig").Series, p: @import("chart_create_profile.zig").Profile, index: usize, order: usize) !void {
    try w.startSeriesWithIdentity(series, index, order);
    // HLC has no open/close body, so the closing price needs its own mark.
    if (p.stock_layout == .highLowClose and series.stock_role == .close)
        try w.add("<c:marker><c:symbol val=\"dash\"/></c:marker>")
    else
        try w.add("<c:marker><c:symbol val=\"none\"/></c:marker>");
    try w.categories(data, series);
    try w.close("ser");
}
