const std = @import("std");
const t = std.testing;
const symbols = @import("symbols.zig");
const commands = @import("commands.zig");
const parser = @import("parser.zig");
test "equation symbols allow CDOT in a fraction without matching longer identifiers" {
    const source = "P over {g CDOT △}";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var plan = try @import("measurement_plan.zig").build(t.allocator, &tree, .{ .size = 12, .script_scale = 0.65, .fraction_scale = 1 });
    defer plan.deinit();
    try t.expect(plan.ready());
    try t.expectEqual(@as(usize, 4), plan.requests.len);
    const dot = plan.requests[2];
    try t.expectEqualStrings("⋅", dot.text);
    try t.expectEqualStrings("CDOT", source[dot.source_start..dot.source_end]);
    try t.expect(commands.prefix("cdotproduct") == null);
}
test "equation small product and prime preserve scripts, private separators and quoted text" {
    const source = "it _{5} rm SMALLPROD it _{it 2} + f' + A \u{e04d} B \u{f0040} C \"'\"";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var plan = try @import("measurement_plan.zig").build(t.allocator, &tree, .{ .size = 20, .script_scale = 0.65, .fraction_scale = 1 });
    defer plan.deinit();
    try t.expect(plan.ready());
    const labels = [_][]const u8{ "∏", "2", "5", "+", "f", "′", "+", "A", "∣", "B", "∾", "C", "'" };
    try t.expectEqualSlices(usize, &.{ 0, 2, 1 }, plan.glyph_order.?[0..3]);
    try t.expectEqual(labels.len, plan.requests.len);
    for (plan.requests, labels) |r, label| try t.expectEqualStrings(label, r.text);
    try t.expectEqualStrings(source, plan.source);
    try t.expectEqualStrings("SMALLPROD", source[plan.requests[0].source_start..plan.requests[0].source_end]);
    try t.expectEqual(@as(f64, 13), plan.requests[1].size);
    try t.expectEqual(@as(f64, 13), plan.requests[2].size);
    try t.expect(commands.prefix("smallproduct") == null);
}
test "equation symbols distinguish Greek and arrow case without changing source spellings" {
    for (symbols.entries, 0..) |entry, index| {
        try t.expectEqualStrings(entry.glyph, symbols.lookup(entry.name).?.glyph);
        try t.expect(std.unicode.utf8ValidateSlice(entry.glyph));
        try t.expectEqual(commands.Family.symbol, commands.lookup(entry.name).?.family);
        for (symbols.entries[index + 1 ..]) |other| {
            try t.expect(!std.mem.eql(u8, entry.name, other.name));
            if (!entry.case_sensitive or !other.case_sensitive) try t.expect(!std.ascii.eqlIgnoreCase(entry.name, other.name));
        }
    }
    try t.expectEqualStrings("α", symbols.lookup("alpha").?.glyph);
    try t.expectEqualStrings("Α", symbols.lookup("Alpha").?.glyph);
    try t.expect(symbols.lookup("ALPHA") == null);
    try t.expectEqualStrings("→", symbols.lookup("rarrow").?.glyph);
    try t.expectEqualStrings("⇒", symbols.lookup("RARROW").?.glyph);
    try t.expectEqualStrings("∣", symbols.lookup("vert").?.glyph);
    try t.expectEqualStrings("∥", symbols.lookup("VERT").?.glyph);
    try t.expect(symbols.lookup("Rarrow") == null);
    try t.expectEqualStrings("∩", symbols.lookup("CAP").?.glyph);
    try t.expectEqualStrings("∪", symbols.lookup("CUP").?.glyph);
    try t.expectEqual(symbols.Basis.observed_compatibility, symbols.lookup("CAP").?.basis);
    try t.expectEqual(commands.Family.big_operator, commands.lookup("PROD").?.family);
    try t.expect(symbols.lookup("PROD") == null);
    try t.expect(commands.prefix("alphabet") == null);
}
test "equation symbols parser preserves token bytes while resolving glyph and role" {
    const source = "alpha Alpha rarrow RARROW timesm x<=y cap CUP g CDOT h cdot j cdots";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    try t.expectEqualStrings(source, tree.source);
    var glyphs: std.ArrayList([]const u8) = .empty;
    defer glyphs.deinit(t.allocator);
    for (tree.nodes) |node| if (node.data == .symbol) {
        const value = node.data.symbol;
        try t.expectEqual(symbols.lookup(value.token.value).?.basis, value.basis);
        try t.expectEqualStrings(value.token.value, tree.source[value.token.start..value.token.end]);
        try glyphs.append(t.allocator, value.glyph);
    };
    const expected = [_][]const u8{ "α", "Α", "→", "⇒", "×", "≤", "∩", "∪", "⋅", "⋅", "⋯" };
    try t.expectEqual(expected.len, glyphs.items.len);
    for (expected, glyphs.items) |wanted, observed| try t.expectEqualStrings(wanted, observed);
    try @import("../testing/allocation_failures.zig").check(struct {
        fn run(a: std.mem.Allocator) !void {
            var parsed = try parser.parse(a, "{alpha+beta} over {Gamma times 2 CDOT x}", .{});
            defer parsed.deinit();
        }
    }.run, .{});
}

test "equation spaced image relation keeps the original two powers and source span" {
    const source = "{h _{1}} over {h _{2}} =( sqrt {a} ) ^{M _{2} -M _{1}}  image 2.5 ^{M _{2} -M _{1}}";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var plan = try @import("measurement_plan.zig").build(t.allocator, &tree, .{ .size = 20, .script_scale = 0.7, .fraction_scale = 0.9 });
    defer plan.deinit();
    try t.expect(plan.ready());
    try t.expectEqualStrings(source, tree.source);
    try t.expectEqualStrings(source, plan.source);
    try t.expectEqual(@as(usize, 20), plan.requests.len);
    const request = plan.requests[13];
    try t.expect(request.role == .symbol and !request.style.italic and !request.style.bold);
    try t.expectEqualStrings("\u{2252}", request.text);
    try t.expect(request.source_start == 56 and request.source_end == 61);
    try t.expectEqualStrings("image", plan.source[request.source_start..request.source_end]);
    const data = tree.nodes[request.node].data;
    try t.expect(data == .symbol and data.symbol.role == .relation and data.symbol.basis == .observed_alias);
    try t.expectEqualStrings("2.5", plan.requests[14].text);
    for (plan.requests[8..13], plan.requests[15..20]) |left, right| try t.expectEqualStrings(left.text, right.text);
}

test "equation spaced image relation requires distinct operands in one row" {
    try t.expect(symbols.lookup("image") == null and commands.prefix("image") == null);
    for ([_][]const u8{ "a image b", "1  image 2", "x^2 image y^2" }) |source| {
        var tree = try parser.parse(t.allocator, source, .{});
        defer tree.deinit();
        var count: usize = 0;
        for (tree.nodes) |node| if (node.data == .symbol and std.mem.eql(u8, node.data.symbol.glyph, "\u{2252}")) {
            count += 1;
        };
        try t.expectEqual(@as(usize, 1), count);
    }
    for ([_][]const u8{ "image", "image b", "a image", "a IMAGE b", "a Image b", "a \"image\" b", "a myimage b", "a imagex b", "a image2 b", "a sinimage b", "a 2image b", "a image_2 b", "a {image} b", "a + image b", "a image + b", "a image = b", "a image(b)", "a image^2 b", "a image +^2", "ab image cd", "a IMAG b" }) |source| {
        var tree = try parser.parse(t.allocator, source, .{});
        defer tree.deinit();
        for (tree.nodes) |node| if (node.data == .symbol) {
            try t.expect(!std.mem.eql(u8, node.data.symbol.glyph, "\u{2252}"));
        };
        try t.expectEqualStrings(source, tree.source);
    }
}

test "equation documented words own a whole token before glued prefixes" {
    const source = "SIMEQ lNoT triangled PARTIAL Ni INTER UNION SQSUBSETEQ CONG forall OPLUS DEG deg arc Pr";
    const expected = [_][]const u8{ "≃", "¬", "▽", "∂", "∋", "⋂", "⋃", "⊑", "≅", "∀", "⊕", "°", "deg", "arc", "Pr" };
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var plan = try @import("measurement_plan.zig").build(t.allocator, &tree, .{ .size = 20, .script_scale = 0.7, .fraction_scale = 0.9 });
    defer plan.deinit();
    try t.expect(plan.ready());
    try t.expectEqualStrings(source, plan.source);
    try t.expectEqual(expected.len, plan.requests.len);
    var tokens = std.mem.tokenizeScalar(u8, source, ' ');
    for (plan.requests, expected, 0..) |request, glyph, i| {
        try t.expectEqualStrings(tokens.next().?, source[request.source_start..request.source_end]);
        try t.expectEqualStrings(glyph, request.text);
        try t.expect(if (i < 12) request.role == .symbol else request.role == .function);
        try t.expect(!request.style.italic and !request.style.bold);
    }
    try t.expect(tokens.next() == null);
    try t.expect(commands.prefix("partialx") == null);
    try t.expectEqualStrings("ln", commands.prefix("lnx").?.canonical);
    try t.expectEqualStrings("sim", commands.prefix("simx").?.canonical);
    try t.expectEqualStrings("triangle", commands.prefix("trianglePQR").?.canonical);
}

test "equation special signs preserve handedness and the literal spelling" {
    const samples = [_][2][]const u8{
        .{ "REIMAGE", "≓" },
        .{ "base", "⌂" },
        .{ "MSANGLE", "∡" },
        .{ "SANGLE", "∢" },
        .{ "RTANGLE", "⊾" },
        .{ "VDASH", "⊢" },
        .{ "HLEFT", "⊣" },
        .{ "AST", "∗" },
        .{ "XOR", "⊻" },
        .{ "DIAMOND", "⋄" },
        .{ "MHO", "℧" },
        .{ "ELL", "ℓ" },
    };
    for (samples) |sample| {
        const command = commands.prefix(sample[0]).?;
        try t.expectEqual(commands.Family.symbol, command.family);
        try t.expectEqual(sample[0].len, command.consumed);
        try t.expectEqualStrings(sample[1], symbols.lookup(sample[0]).?.glyph);
    }
}
