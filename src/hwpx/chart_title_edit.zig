//! Guarded replacement of a chart-owned, single-run DrawingML title.
const std = @import("std");
const Session = @import("editor_session.zig").Session;
const model = @import("chart_rich_text_values.zig");
const guarded_source = @import("chart_guarded_text_source.zig");
const unsupported = error.UnsupportedChartTitle;
const Sha256 = std.crypto.hash.sha2.Sha256;

pub const version: u32 = 1;
pub const digest_bytes = Sha256.digest_length;
pub const max_title_bytes = model.default_max_value_bytes;
pub const Frame = @import("chart_series_rename.zig").Frame;

pub const Observation = struct {
    ordinal: usize,
    title: []u8,
    digest: [digest_bytes]u8,

    pub fn deinit(self: Observation, a: std.mem.Allocator) void {
        a.free(self.title);
    }
};

const site = @import("../chart/title_source.zig").site;

pub fn observe(a: std.mem.Allocator, session: *Session, frame: Frame, section: u32, wrapper: u32) !Observation {
    var bound = try guarded_source.load(a, session, section, wrapper, error.ProtectedChartTitleOwner, .authored_title);
    defer bound.deinit(a, session);
    var original = try model.collect(a, &bound.live.tree, .{});
    defer original.deinit(a);
    var current = try model.collect(a, &bound.current, .{});
    defer current.deinit(a);
    const ordinal = try site(&bound.current, current);
    const resource = try session.chart_resources.find(bound.live.pair.chart_path, bound.live.pair.ole_path);
    const setter_values = if (resource) |entry| entry.rich_text orelse original else original;
    try setter_values.validateSource(&bound.live.tree);
    if (ordinal != try site(&bound.live.tree, original) or ordinal != try site(&bound.live.tree, setter_values) or
        !model.sameOwner(original.items[ordinal], current.items[ordinal]) or
        !model.sameOwner(original.items[ordinal], setter_values.items[ordinal])) return error.SourceBindingMismatch;
    const title = current.items[ordinal].text;
    if (!std.mem.eql(u8, title, setter_values.items[ordinal].text)) return error.SourceBindingMismatch;

    const binding = [_]u64{
        frame.instance, frame.view, frame.revision,                session.mutation_serial,
        section,        wrapper,    bound.saved.pair.wrapper_node, current.items[ordinal].value_node,
    };
    var hash = Sha256.init(.{});
    hash.update("hwpjs hwpx chart title v1");
    hash.update(std.mem.asBytes(&binding));
    hash.update(bound.bytes);
    var digest: [digest_bytes]u8 = undefined;
    hash.final(&digest);
    return .{ .ordinal = ordinal, .title = try a.dupe(u8, title), .digest = digest };
}

test "guarded chart title admits one direct styled run and refuses axis, linked and ambiguous titles" {
    const a = std.testing.allocator;
    const head = "<c:chartSpace xmlns:c='http://schemas.openxmlformats.org/drawingml/2006/chart' xmlns:a='http://schemas.openxmlformats.org/drawingml/2006/main'><c:chart>";
    const tail = "</c:chart></c:chartSpace>";
    const title = "<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr lang='ko-KR'/><a:t>  A &amp; B  </a:t></a:r></a:p></c:rich></c:tx></c:title>";
    const axis = "<c:plotArea><c:valAx>" ++ title ++ "</c:valAx></c:plotArea>";
    for ([_]struct { middle: []const u8, allowed: bool = false }{
        .{ .middle = title ++ axis, .allowed = true },
        .{ .middle = axis },
        .{ .middle = title ++ title },
        .{ .middle = "<c:title><c:tx><c:strRef/></c:tx></c:title>" },
        .{ .middle = "<c:title><c:tx><c:rich><a:p><a:r><a:t>A</a:t></a:r><a:r><a:t>B</a:t></a:r></a:p></c:rich></c:tx></c:title>" },
        .{ .middle = "<c:title><c:tx>unexpected<c:rich><a:p><a:r><a:t>A</a:t></a:r></a:p></c:rich></c:tx></c:title>" },
        .{ .middle = "<c:title><c:tx><c:rich><a:p><a:r><a:t>A<!-- comment -->B</a:t></a:r></a:p></c:rich></c:tx></c:title>" },
    }) |case| {
        const xml = try std.mem.concat(a, u8, &.{ head, case.middle, tail });
        defer a.free(xml);
        var tree = try @import("chart_tree.zig").parse(a, xml, 0, .{});
        defer tree.deinit(a);
        var values = try model.collect(a, &tree, .{});
        defer values.deinit(a);
        if (case.allowed) {
            const ordinal = try site(&tree, values);
            try std.testing.expectEqualStrings("  A & B  ", values.items[ordinal].text);
            const edited = try @import("chart_rich_text_write.zig").write(a, &tree, &values, ordinal, "  새 😀\n<&>  ", 10000);
            defer a.free(edited);
            const expected = head ++ "<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr lang='ko-KR'/><a:t>  새 😀\n&lt;&amp;&gt;  </a:t></a:r></a:p></c:rich></c:tx></c:title>" ++ axis ++ tail;
            try std.testing.expectEqualStrings(expected, edited);
        } else try std.testing.expectError(unsupported, site(&tree, values));
    }
}
