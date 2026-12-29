//! How the parts of a chart look: its automatic title, the side of its legend,
//! grid lines, text and colors. Display only. A value that is absent or cannot
//! be read stays null, and the chart is still shown.
const std = @import("std");
const Tree = @import("../hwpx/chart_tree.zig").Tree;
const uri = @import("../hwpx/chart_namespace.zig").uri;
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
const max_attribute_bytes = 4096;

pub const Side = enum { b, l, r, t, tr };
pub const LabelPlace = enum { bestFit, b, ctr, inBase, inEnd, l, outEnd, r, t };

/// "none", or "#RRGGBB" with the theme color and its tint already applied.
pub const Paint = struct {
    none: bool = false,
    rgb: [3]u8 = .{ 0, 0, 0 },
    pub fn jsonStringify(self: Paint, writer: anytype) !void {
        if (self.none) return writer.write("none");
        var bytes: [7]u8 = undefined;
        try writer.write(std.fmt.bufPrint(&bytes, "#{X:0>2}{X:0>2}{X:0>2}", .{ self.rgb[0], self.rgb[1], self.rgb[2] }) catch unreachable);
    }
};

/// Short text kept in place, so that a display snapshot owns no strings.
pub const Name = struct {
    bytes: [96]u8 = undefined,
    len: u8 = 0,
    pub fn jsonStringify(self: Name, writer: anytype) !void {
        try writer.write(self.bytes[0..self.len]);
    }
};
/// size is in hundredths of a point.
pub const Text = struct { size: ?u32 = null, font: ?Name = null, color: ?Paint = null, bold: ?bool = null };
/// line_width is in EMU.
pub const Shape = struct { fill: ?Paint = null, line: ?Paint = null, line_width: ?u32 = null };
pub const Labels = struct {
    value: bool = false,
    percent: bool = false,
    category: bool = false,
    series: bool = false,
    place: ?LabelPlace = null,
    /// Null when the numbers keep the format of their source.
    number_format: ?Name = null,
    text: Text = .{},
};
pub const Axis = struct { node: usize, gridlines: bool = false, grid: Shape = .{}, major_unit: ?f64 = null, number_format: ?Name = null, shape: Shape = .{}, text: Text = .{} };
/// number_format is the one stored with the numbers of the series.
pub const Series = struct { node: usize, shape: Shape = .{}, labels: ?Labels = null, number_format: ?Name = null };
pub const Point = struct { series_node: usize, index: u32, shape: Shape };

pub const Appearance = struct {
    /// The title element when it has no text of its own. The chart names itself.
    auto_title: ?usize = null,
    /// A line chart whose series have markers unless one says otherwise.
    line_markers: bool = false,
    legend: ?Side = null,
    frame: Shape = .{},
    plot: Shape = .{},
    text: Text = .{},
    title_text: Text = .{},
    legend_text: Text = .{},
    axes: []Axis = &.{},
    series: []Series = &.{},
    points: []Point = &.{},
    pub fn deinit(self: *Appearance, a: std.mem.Allocator) void {
        a.free(self.axes);
        a.free(self.series);
        a.free(self.points);
        self.* = undefined;
    }
};

const Reader = struct {
    a: std.mem.Allocator,
    tree: *const Tree,

    fn child(self: Reader, parent: usize, ns: []const u8, name: []const u8) ?usize {
        var next = self.tree.elements[parent].first_child;
        while (next) |node| : (next = self.tree.elements[node].next_sibling)
            if (self.tree.elements[node].is(ns, name)) return node;
        return null;
    }
    fn attribute(self: Reader, node: usize, name: []const u8, out: []u8) !?[]const u8 {
        const raw = (self.tree.attributeValue(self.a, node, "", name) catch |err| return dropped(err)) orelse return null;
        const text = raw.toUtf8(self.a, max_attribute_bytes) catch |err| return dropped(err);
        defer self.a.free(text);
        if (text.len > out.len) return null;
        @memcpy(out[0..text.len], text);
        return out[0..text.len];
    }
    fn nameOf(self: Reader, node: usize, key: []const u8) !?Name {
        var result: Name = .{};
        const text = try self.attribute(node, key, &result.bytes) orelse return null;
        if (text.len == 0) return null;
        result.len = @intCast(text.len);
        return result;
    }
    /// The format of c:numFmt, unless it follows the source of the numbers.
    fn formatOf(self: Reader, owner: usize) !?Name {
        const node = self.child(owner, uri, "numFmt") orelse return null;
        var bytes: [16]u8 = undefined;
        if (try self.attribute(node, "sourceLinked", &bytes)) |linked|
            if (std.mem.eql(u8, linked, "1") or std.mem.eql(u8, linked, "true")) return null;
        return self.nameOf(node, "formatCode");
    }
    /// c:formatCode beside the cached numbers of a series.
    fn sourceFormat(self: Reader, series: usize) ?Name {
        const values = self.child(series, uri, "val") orelse self.child(series, uri, "yVal") orelse return null;
        const cache = if (self.child(values, uri, "numRef")) |reference|
            self.child(reference, uri, "numCache") orelse return null
        else
            self.child(values, uri, "numLit") orelse return null;
        const element = self.tree.elements[self.child(cache, uri, "formatCode") orelse return null];
        const end = element.end_tag orelse return null;
        if (element.first_child != null) return null;
        return plain(self.tree.source[element.start_tag.end..end.start]);
    }
    fn integer(self: Reader, node: usize, name: []const u8) !?u32 {
        var bytes: [32]u8 = undefined;
        const text = try self.attribute(node, name, &bytes) orelse return null;
        return std.fmt.parseInt(u32, text, 10) catch null;
    }
    fn number(self: Reader, node: usize) !?f64 {
        var bytes: [64]u8 = undefined;
        const text = try self.attribute(node, "val", &bytes) orelse return null;
        const value = std.fmt.parseFloat(f64, text) catch return null;
        return if (std.math.isFinite(value)) value else null;
    }
    /// An element without a value is on, as in ST_OnOff.
    fn flag(self: Reader, node: ?usize) !bool {
        var bytes: [16]u8 = undefined;
        const text = try self.attribute(node orelse return false, "val", &bytes) orelse return true;
        return std.mem.eql(u8, text, "1") or std.mem.eql(u8, text, "true");
    }
    fn radarTitleEnabled(self: Reader, chart: usize) !bool {
        var seen = false;
        var next = self.tree.elements[chart].first_child;
        while (next) |node| : (next = self.tree.elements[node].next_sibling) {
            if (!self.tree.elements[node].is(uri, "autoTitleDeleted")) continue;
            if (seen) return false;
            seen = true;
            var bytes: [16]u8 = undefined;
            const value = try self.attribute(node, "val", &bytes) orelse return false;
            if (!std.mem.eql(u8, value, "0") and !std.mem.eql(u8, value, "false")) return false;
        }
        return true;
    }
    fn option(self: Reader, comptime T: type, node: ?usize) !?T {
        var bytes: [32]u8 = undefined;
        const text = try self.attribute(node orelse return null, "val", &bytes) orelse return null;
        return std.meta.stringToEnum(T, text);
    }

    fn color(self: Reader, fill: usize) !?Paint {
        const node = self.tree.elements[fill].first_child orelse return null;
        const element = self.tree.elements[node];
        var bytes: [32]u8 = undefined;
        var rgb: [3]f64 = undefined;
        if (element.is(drawing, "srgbClr")) {
            rgb = hex(try self.attribute(node, "val", &bytes) orelse return null) orelse return null;
        } else if (element.is(drawing, "sysClr")) {
            rgb = hex(try self.attribute(node, "lastClr", &bytes) orelse return null) orelse return null;
        } else if (element.is(drawing, "schemeClr")) {
            rgb = scheme(try self.attribute(node, "val", &bytes) orelse return null) orelse return null;
        } else return null;
        var next = element.first_child;
        while (next) |change| : (next = self.tree.elements[change].next_sibling) {
            const share = @as(f64, @floatFromInt(try self.integer(change, "val") orelse continue)) / 100_000;
            const row = self.tree.elements[change];
            if (row.is(drawing, "lumMod")) {
                rgb = luminance(rgb, share, 0);
            } else if (row.is(drawing, "lumOff")) {
                rgb = luminance(rgb, 1, share);
            } else if (row.is(drawing, "tint")) {
                for (&rgb) |*v| v.* = 1 - (1 - v.*) * share;
            } else if (row.is(drawing, "shade")) {
                for (&rgb) |*v| v.* *= share;
            }
        }
        var paint: Paint = .{};
        for (rgb, &paint.rgb) |value, *byte| byte.* = @round(std.math.clamp(value, 0, 1) * 255);
        return paint;
    }
    fn fillOf(self: Reader, parent: usize) !?Paint {
        var next = self.tree.elements[parent].first_child;
        while (next) |node| : (next = self.tree.elements[node].next_sibling) {
            if (self.tree.elements[node].is(drawing, "noFill")) return .{ .none = true };
            if (self.tree.elements[node].is(drawing, "solidFill")) return self.color(node);
        }
        return null;
    }
    fn shapeOf(self: Reader, owner: usize) !Shape {
        const properties = self.child(owner, uri, "spPr") orelse return .{};
        var result: Shape = .{ .fill = try self.fillOf(properties) };
        if (self.child(properties, drawing, "ln")) |line| {
            result.line = try self.fillOf(line);
            result.line_width = try self.integer(line, "w");
        }
        return result;
    }
    fn run(self: Reader, properties: usize) !Text {
        var result: Text = .{ .size = try self.integer(properties, "sz"), .color = try self.fillOf(properties) };
        var bytes: [16]u8 = undefined;
        if (try self.attribute(properties, "b", &bytes)) |bold| result.bold = std.mem.eql(u8, bold, "1") or std.mem.eql(u8, bold, "true");
        // Chart text is mostly Korean, so the East Asian face comes first.
        for ([_][]const u8{ "ea", "latin" }) |name| {
            const node = self.child(properties, drawing, name) orelse continue;
            const font = try self.nameOf(node, "typeface") orelse continue;
            // A leading plus sign refers to a theme part, which is not stored.
            if (font.bytes[0] == '+') continue;
            result.font = font;
            break;
        }
        return result;
    }
    /// Text settings in c:txPr, or in the first run of c:tx/c:rich.
    fn textOf(self: Reader, owner: usize) !Text {
        const body = self.child(owner, uri, "txPr") orelse rich: {
            const tx = self.child(owner, uri, "tx") orelse return .{};
            break :rich self.child(tx, uri, "rich") orelse return .{};
        };
        const paragraph = self.child(body, drawing, "p") orelse return .{};
        if (self.child(paragraph, drawing, "r")) |node|
            if (self.child(node, drawing, "rPr")) |properties| return self.run(properties);
        const properties = self.child(paragraph, drawing, "pPr") orelse return .{};
        return self.run(self.child(properties, drawing, "defRPr") orelse return .{});
    }
    fn labelsOf(self: Reader, series: usize) !?Labels {
        const node = self.child(series, uri, "dLbls") orelse return null;
        if (try self.flag(self.child(node, uri, "delete"))) return null;
        return .{
            .value = try self.flag(self.child(node, uri, "showVal")),
            .percent = try self.flag(self.child(node, uri, "showPercent")),
            .category = try self.flag(self.child(node, uri, "showCatName")),
            .series = try self.flag(self.child(node, uri, "showSerName")),
            .place = try self.option(LabelPlace, self.child(node, uri, "dLblPos")),
            .number_format = try self.formatOf(node),
            .text = try self.textOf(node),
        };
    }
};

/// Everything but running out of memory leaves the value unread.
fn dropped(err: anyerror) error{OutOfMemory}!?[]const u8 {
    return if (err == error.OutOfMemory) error.OutOfMemory else null;
}
/// One line of text with the entities that XML always knows.
fn plain(source: []const u8) ?Name {
    const entities = [_]struct { []const u8, u8 }{ .{ "&quot;", '"' }, .{ "&amp;", '&' }, .{ "&lt;", '<' }, .{ "&gt;", '>' }, .{ "&apos;", '\'' } };
    var result: Name = .{};
    var at: usize = 0;
    next: while (at < source.len) {
        if (result.len == result.bytes.len or source[at] < ' ') return null;
        if (source[at] == '&') {
            for (entities) |entity| {
                if (!std.mem.startsWith(u8, source[at..], entity[0])) continue;
                result.bytes[result.len] = entity[1];
                result.len += 1;
                at += entity[0].len;
                continue :next;
            }
            return null;
        }
        result.bytes[result.len] = source[at];
        result.len += 1;
        at += 1;
    }
    if (result.len == 0 or !std.unicode.utf8ValidateSlice(result.bytes[0..result.len])) return null;
    return result;
}
fn hex(text: []const u8) ?[3]f64 {
    if (text.len != 6) return null;
    const value = std.fmt.parseInt(u24, text, 16) catch return null;
    return .{ @as(f64, @floatFromInt(value >> 16)) / 255, @as(f64, @floatFromInt((value >> 8) & 255)) / 255, @as(f64, @floatFromInt(value & 255)) / 255 };
}
/// HWPX and HWP5 charts carry no theme part. These are the colors Hangul uses.
fn scheme(name: []const u8) ?[3]f64 {
    const Key = enum { accent1, accent2, accent3, accent4, accent5, accent6, bg1, lt1, tx1, dk1 };
    return hex(switch (std.meta.stringToEnum(Key, name) orelse return null) {
        .accent1 => "6182D6",
        .accent2 => "FF843A",
        .accent3 => "B2B2B2",
        .accent4 => "FFD700",
        .accent5 => "289B6E",
        .accent6 => "9D5CBB",
        .bg1, .lt1 => "FFFFFF",
        .tx1, .dk1 => "000000",
    });
}
/// Scales and shifts the lightness of a color and keeps its hue and saturation.
fn luminance(rgb: [3]f64, scale: f64, shift: f64) [3]f64 {
    const high = @max(rgb[0], rgb[1], rgb[2]);
    const low = @min(rgb[0], rgb[1], rgb[2]);
    const light = (high + low) / 2;
    const span = high - low;
    const next = std.math.clamp(light * scale + shift, 0, 1);
    if (span == 0) return .{ next, next, next };
    const saturation = span / (1 - @abs(2 * light - 1));
    const wanted = saturation * (1 - @abs(2 * next - 1));
    var result: [3]f64 = undefined;
    for (rgb, &result) |value, *out| out.* = next + ((value - low) / span - 0.5) * wanted;
    return result;
}

pub fn read(a: std.mem.Allocator, tree: *const Tree, axes: []const @import("../hwpx/chart_axis_values.zig").Axis, plots: []const @import("../hwpx/chart_plot_values.zig").Plot) !Appearance {
    const reader: Reader = .{ .a = a, .tree = tree };
    var result: Appearance = .{};
    errdefer result.deinit(a);
    const chart = reader.child(0, uri, "chart") orelse return result;
    result.frame = try reader.shapeOf(0);
    result.text = try reader.textOf(0);
    if (reader.child(chart, uri, "title")) |title| {
        result.title_text = try reader.textOf(title);
        if (reader.child(title, uri, "tx") == null and !try reader.flag(reader.child(chart, uri, "autoTitleDeleted")))
            result.auto_title = title;
    } else if (plots.len == 1 and plots[0].kind == .radarChart and plots[0].series_nodes.len == 1 and
        tree.elements[plots[0].area_node].parent == chart and try reader.radarTitleEnabled(chart))
    {
        // Hangul supplies the lone series name. No title run exists to edit.
        result.auto_title = chart;
    }
    if (reader.child(chart, uri, "legend")) |legend| {
        result.legend = try reader.option(Side, reader.child(legend, uri, "legendPos")) orelse .r;
        result.legend_text = try reader.textOf(legend);
    }
    if (reader.child(chart, uri, "plotArea")) |area| result.plot = try reader.shapeOf(area);

    result.axes = try a.alloc(Axis, axes.len);
    for (result.axes, axes) |*out, axis| out.* = .{ .node = axis.node };
    for (result.axes) |*axis| {
        axis.shape = try reader.shapeOf(axis.node);
        axis.text = try reader.textOf(axis.node);
        if (reader.child(axis.node, uri, "majorGridlines")) |grid| {
            axis.gridlines = true;
            axis.grid = try reader.shapeOf(grid);
        }
        axis.number_format = try reader.formatOf(axis.node);
        if (reader.child(axis.node, uri, "majorUnit")) |unit| {
            const value = try reader.number(unit);
            if (value != null and value.? > 0) axis.major_unit = value;
        }
    }
    var series: std.ArrayList(Series) = .empty;
    defer series.deinit(a);
    var points: std.ArrayList(Point) = .empty;
    defer points.deinit(a);
    for (plots) |plot| if (plot.kind == .lineChart and try reader.flag(reader.child(plot.node, uri, "marker"))) {
        result.line_markers = true;
    };
    for (plots) |plot| for (plot.series_nodes) |node| {
        try series.append(a, .{ .node = node, .shape = try reader.shapeOf(node), .labels = try reader.labelsOf(node), .number_format = reader.sourceFormat(node) });
        var next = tree.elements[node].first_child;
        while (next) |item| : (next = tree.elements[item].next_sibling) {
            if (!tree.elements[item].is(uri, "dPt")) continue;
            const index = try reader.integer(reader.child(item, uri, "idx") orelse continue, "val") orelse continue;
            try points.append(a, .{ .series_node = node, .index = index, .shape = try reader.shapeOf(item) });
        }
    };
    result.series = try series.toOwnedSlice(a);
    result.points = try points.toOwnedSlice(a);
    return result;
}

const opening = "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart' xmlns:a='http://schemas.openxmlformats.org/drawingml/2006/main'><c:chart>";
fn testRead(a: std.mem.Allocator, bytes: []const u8) !Appearance {
    var tree = try @import("../hwpx/chart_tree.zig").parse(a, bytes, 0, .{});
    defer tree.deinit(a);
    const display = @import("display_values.zig");
    var values = try display.collectBody(a, &tree, try display.readHeaders(a, &tree), .{});
    defer values.deinit(a);
    return read(a, &tree, values.axes.items, values.plots.plots);
}

test "a title without text names itself unless it was deleted" {
    const a = std.testing.allocator;
    const cases = [_]struct { xml: []const u8, auto: bool }{
        .{ .xml = "<c:title><c:layout/></c:title>", .auto = true },
        .{ .xml = "<c:title/><c:autoTitleDeleted val='0'/>", .auto = true },
        .{ .xml = "<c:title/><c:autoTitleDeleted val='1'/>", .auto = false },
        .{ .xml = "<c:title><c:tx><c:rich><a:p><a:r><a:t>T</a:t></a:r></a:p></c:rich></c:tx></c:title>", .auto = false },
        .{ .xml = "", .auto = false },
    };
    for (cases) |case| {
        const bytes = try std.fmt.allocPrint(a, opening ++ "{s}<c:plotArea><c:barChart/></c:plotArea></c:chart></c:chartSpace>", .{case.xml});
        defer a.free(bytes);
        var value = try testRead(a, bytes);
        defer value.deinit(a);
        try std.testing.expectEqual(case.auto, value.auto_title != null);
        try std.testing.expectEqual(@as(?Side, null), value.legend);
    }
}

test "legend side, grid lines, units, text and theme colors are read together" {
    const source = opening ++
        "<c:title><c:tx><c:rich><a:p><a:r><a:rPr sz='1300' b='1'><a:latin typeface='Arial'/><a:ea typeface='맑은 고딕'/></a:rPr><a:t>T</a:t></a:r></a:p></c:rich></c:tx></c:title>" ++
        "<c:plotArea><c:barChart><c:ser><c:spPr><a:solidFill><a:schemeClr val='accent4'><a:lumMod val='40000'/><a:lumOff val='60000'/></a:schemeClr></a:solidFill><a:ln w='9525'><a:noFill/></a:ln></c:spPr>" ++
        "<c:dPt><c:idx val='2'/><c:spPr><a:solidFill><a:srgbClr val='12AB34'/></a:solidFill></c:spPr></c:dPt><c:dLbls><c:numFmt formatCode='0%' sourceLinked='1'/><c:dLblPos val='outEnd'/><c:showVal val='1'/></c:dLbls><c:val><c:numLit><c:formatCode>#,##0&quot;원&quot;</c:formatCode><c:ptCount val='0'/></c:numLit></c:val></c:ser><c:ser><c:dLbls><c:delete val='1'/></c:dLbls><c:val><c:numRef><c:numCache><c:formatCode>0.0&quot;x&quot;;&lt;0&gt;</c:formatCode><c:ptCount val='0'/></c:numCache></c:numRef></c:val></c:ser><c:axId val='1'/><c:axId val='2'/></c:barChart>" ++
        "<c:catAx><c:axId val='1'/><c:crossAx val='2'/></c:catAx>" ++
        "<c:valAx><c:axId val='2'/><c:majorGridlines><c:spPr><a:ln><a:solidFill><a:schemeClr val='tx1'><a:lumMod val='15000'/><a:lumOff val='85000'/></a:schemeClr></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:crossAx val='2'/><c:numFmt formatCode='#,##0'/><c:majorUnit val='2.5'/></c:valAx>" ++
        "</c:plotArea><c:legend><c:legendPos val='b'/></c:legend></c:chart><c:spPr><a:solidFill><a:schemeClr val='bg1'/></a:solidFill></c:spPr><c:txPr><a:p><a:pPr><a:defRPr sz='1000'><a:latin typeface='+mn-lt'/></a:defRPr></a:pPr></a:p></c:txPr></c:chartSpace>";
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator) !void {
            var value = try testRead(a, source);
            defer value.deinit(a);
            const bytes = try @import("../json/bounded_stringify.zig").encode(a, value, 10_000);
            defer a.free(bytes);
            var parsed = try std.json.parseFromSlice(std.json.Value, a, bytes, .{});
            defer parsed.deinit();
            const row = parsed.value.object;
            try std.testing.expectEqualStrings("b", row.get("legend").?.string);
            try std.testing.expectEqualStrings("#,##0", row.get("axes").?.array.items[1].object.get("number_format").?.string);
            try std.testing.expectEqualStrings("맑은 고딕", row.get("title_text").?.object.get("font").?.string);
            try std.testing.expectEqual(@as(i64, 1300), row.get("title_text").?.object.get("size").?.integer);
            try std.testing.expect(row.get("text").?.object.get("font").? == .null);
            try std.testing.expectEqualStrings("#FFFFFF", row.get("frame").?.object.get("fill").?.string);
        }
    }.run, .{});
    const a = std.testing.allocator;
    var value = try testRead(a, source);
    defer value.deinit(a);
    try std.testing.expectEqual(@as(usize, 2), value.axes.len);
    try std.testing.expect(!value.axes[0].gridlines and value.axes[1].gridlines);
    try std.testing.expectEqual(@as(?f64, 2.5), value.axes[1].major_unit);
    try std.testing.expectEqual([3]u8{ 0xD9, 0xD9, 0xD9 }, value.axes[1].grid.line.?.rgb);
    // The 40% tint of the fourth accent, as Hangul stores it elsewhere.
    try std.testing.expectEqual([3]u8{ 0xFF, 0xEF, 0x99 }, value.series[0].shape.fill.?.rgb);
    try std.testing.expect(value.series[0].shape.line.?.none);
    try std.testing.expect(value.series[0].labels.?.value and value.series[0].labels.?.place == .outEnd);
    // A linked format gives way to the one stored with the numbers.
    try std.testing.expect(value.series[0].labels.?.number_format == null);
    for (value.series, [_][]const u8{ "#,##0\"원\"", "0.0\"x\";<0>" }) |row, expected| {
        const stored = row.number_format.?;
        try std.testing.expectEqualStrings(expected, stored.bytes[0..stored.len]);
    }
    try std.testing.expect(value.series[1].labels == null);
    try std.testing.expectEqual(@as(u32, 2), value.points[0].index);
    try std.testing.expectEqual([3]u8{ 0x12, 0xAB, 0x34 }, value.points[0].shape.fill.?.rgb);
}
