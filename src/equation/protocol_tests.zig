const std = @import("std");
const t = std.testing;
const protocol = @import("protocol.zig");
const measure =
    \\{"operation":"measure","source":"x over y","size":20,"script_scale":0.5,"fraction_scale":0.75}
;
const layout =
    \\{"operation":"layout","source":"x over y","size":20,"script_scale":0.5,"fraction_scale":0.75,"measurements":[{"request":0,"box":{"width":7.5,"ascent":9,"descent":3}},{"request":1,"box":{"width":7.5,"ascent":9,"descent":3}}],"layout":{"fraction":{"padding":0.1,"gap":0.1,"rule_thickness":0.05,"axis":0.25},"script":{"gap":0.1,"superscript_shift":0.5,"subscript_shift":0.3,"clearance":0.1},"normal_space":0.25,"thin_space":0.1}}
;
fn check(a: std.mem.Allocator, input: []const u8) !void {
    const output = try protocol.run(a, input);
    defer a.free(output);
    const parsed = try std.json.parseFromSlice(std.json.Value, a, output, .{});
    defer parsed.deinit();
    if (std.mem.eql(u8, input, measure)) {
        try t.expect(parsed.value.object.get("ready").?.bool);
        try t.expectEqual(@as(usize, 2), parsed.value.object.get("requests").?.array.items.len);
    } else {
        try t.expectEqual(@as(usize, 2), parsed.value.object.get("glyphs").?.array.items.len);
        try t.expectEqual(@as(usize, 1), parsed.value.object.get("rules").?.array.items.len);
        try t.expectEqual(@as(f64, 11.5), parsed.value.object.get("box").?.object.get("width").?.float);
    }
}
test "equation protocol performs both stateless phases and releases every allocation" {
    try @import("../testing/allocation_failures.zig").check(check, .{measure});
    try @import("../testing/allocation_failures.zig").check(check, .{layout});
}
test "equation protocol refuses missing phase inputs and malformed JSON" {
    try t.expectError(error.InvalidEquationProtocolOperation, protocol.run(t.allocator,
        \\{"operation":"layout","source":"x","size":20,"script_scale":0.5,"fraction_scale":0.75}
    ));
    try t.expectError(error.UnknownField, protocol.run(t.allocator,
        \\{"operation":"measure","source":"x","size":20,"script_scale":0.5,"fraction_scale":0.75,"extra":true}
    ));
}

test "equation delimiter preview keeps the source positions and never qualifies as strict ink" {
    for ([_]struct { src: []const u8, expected: ?[]const u8 }{
        .{ .src = "(e^{beta } -4) (e^beta} +5)=0", .expected = "exponent_closer" },
        .{ .src = "=sqrt { rm {bar { AF prime}}^2 -{bar { AF}}}^2 }", .expected = "radical_closer" },
        .{ .src = "{4!}over3!}=4", .expected = "factorial_group" },
        .{ .src = "g(t) = cases { {x} # { y", .expected = "cases_at_end" },
        .{ .src = "g(t) = cases { {x} # { y}", .expected = "cases_at_end" },
        .{ .src = "=2 ^{2} +1 ^{2} - left(`{BOX{````-2 ````}`right)}", .expected = "crossed_box" },
        .{ .src = "left(`{x`right)}", .expected = null },
        .{ .src = "matrix{x", .expected = null },
        .{ .src = "}x", .expected = null },
        .{ .src = "x}}", .expected = null },
        .{ .src = "a over b!}", .expected = null },
        .{ .src = "cases{x#}", .expected = null },
    }) |c| {
        for ([_]bool{ false, true }) |enabled| {
            const input = try std.json.Stringify.valueAlloc(t.allocator, .{ .operation = "measure", .source = c.src, .size = 16, .script_scale = 0.7, .fraction_scale = 0.9, .allow_delimiter_preview = enabled }, .{});
            defer t.allocator.free(input);
            const out = try protocol.run(t.allocator, input);
            defer t.allocator.free(out);
            var data = try std.json.parseFromSlice(std.json.Value, t.allocator, out, .{});
            defer data.deinit();
            const obj = data.value.object;
            const info = obj.get("recovered_delimiter").?;
            if (enabled and c.expected != null) {
                try t.expect(info == .object);
                try t.expectEqualStrings(c.expected.?, info.object.get("kind").?.string);
                try t.expect(obj.get("ready").?.bool);
                try t.expect(obj.get("inline_print_ink").? == .null);
                if (std.mem.eql(u8, c.expected.?, "factorial_group")) {
                    for (obj.get("requests").?.array.items) |request| {
                        const r = request.object;
                        const start: usize = @intCast(r.get("source_start").?.integer);
                        const end: usize = @intCast(r.get("source_end").?.integer);
                        try t.expectEqualStrings(r.get("text").?.string, c.src[start..end]);
                    }
                }
            } else {
                try t.expect(info == .null);
                if (c.expected != null) try t.expect(!obj.get("ready").?.bool);
            }
        }
    }
}

test "equation print inventory counts ink before accepting any host geometry" {
    for ([_]struct { src: []const u8, expected: ?[4]usize }{
        .{ .src = "{x over y} + sqrt {z over q}", .expected = .{ 2, 0, 1, 0 } },
        .{ .src = "int _{0} ^{1} {bar{x}+vec{y}}", .expected = .{ 0, 0, 0, 5 } },
        .{ .src = "LEFT | x RIGHT | = cases{a&b#c&d}", .expected = .{ 0, 2, 0, 2 } },
        .{ .src = "pmatrix{p#q#r}", .expected = .{ 0, 0, 0, 2 } },
        .{ .src = "a over {b", .expected = null },
        .{ .src = "BOX{a over b}", .expected = .{ 1, 0, 0, 4 } },
        .{ .src = "it _{5} rm SMALLPROD it _{it 2}", .expected = .{ 0, 0, 0, 0 } },
        .{ .src = "rm P it LEFT ( x RIGHT )", .expected = .{ 0, 0, 0, 2 } },
        .{ .src = "it _{5}", .expected = null },
        .{ .src = "rm", .expected = null },
        .{ .src = "sqrt {missingcommand}", .expected = null },
        .{ .src = "dint x + tint x + oint x + odint x + otint x", .expected = .{ 0, 0, 0, 17 } },
        .{ .src = "bold x + rm y + cos theta + Lim _{x -> 0} tan x", .expected = .{ 0, 0, 0, 0 } },
        .{ .src = "bmatrix{1&2#3&4} + dmatrix{a&b#c&d}", .expected = .{ 0, 8, 0, 0 } },
        .{ .src = "dot x + ddot y + hat z + dyad w", .expected = .{ 0, 0, 0, 13 } },
        .{ .src = "LEFT ( x atop y RIGHT ) + LEFT [ x RIGHT ] + LEFT VERT x RIGHT VERT", .expected = .{ 0, 10, 0, 2 } },
        .{ .src = "ladder{1&2#3&4}", .expected = null },
        .{ .src = "LADDER{ 2 & 12 & 18 # 3 & 6 & 9 # 2 & 3 & }", .expected = .{ 0, 3, 0, 0 } },
        .{ .src = "ladder{2&6#3&} + a over b", .expected = .{ 1, 2, 0, 0 } },
        .{ .src = "ladder{1&2#3}", .expected = null },
        .{ .src = "ladder{1&}", .expected = null },
        .{ .src = "ladder{1#}", .expected = null },
        .{ .src = "sladder{2&6#3&}", .expected = null },
    }) |c| {
        const input = try std.json.Stringify.valueAlloc(t.allocator, .{ .operation = "measure", .source = c.src, .size = 16, .script_scale = 0.7, .fraction_scale = 0.9, .allow_unclosed_groups = true }, .{});
        defer t.allocator.free(input);
        const out = try protocol.run(t.allocator, input);
        defer t.allocator.free(out);
        const data = try std.json.parseFromSlice(std.json.Value, t.allocator, out, .{});
        defer data.deinit();
        const value = data.value.object.get("inline_print_ink").?;
        if (c.expected) |expected| {
            try t.expect(value == .object);
            const obj = value.object;
            try t.expectEqual(c.src.len, @as(usize, @intCast(obj.get("source_bytes").?.integer)));
            try t.expectEqual(data.value.object.get("requests").?.array.items.len, @as(usize, @intCast(obj.get("glyphs").?.integer)));
            for ([_][]const u8{ "rules", "rectangles", "paths", "curves" }, expected) |key, count| try t.expectEqual(count, @as(usize, @intCast(obj.get(key).?.integer)));
        } else try t.expect(value == .null);
    }
}
