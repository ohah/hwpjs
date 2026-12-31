const std = @import("std");
const t = std.testing;
const commands = @import("commands.zig");
const Stream = @import("command_stream.zig").Stream;
const parser = @import("parser.zig");

test "equation command stream separates fixture geometry and relation operands without splitting Greek names" {
    const source = "trianglePQR leq6 geq8 geq73 alphabet sigmaRIGHT";
    var stream = try Stream.init(source, .{});
    const expected = [_][]const u8{ "triangle", "PQR", "leq", "6", "geq", "8", "geq", "73", "alphabet", "sigmaRIGHT" };
    for (expected) |value| {
        const token = try stream.next();
        try t.expectEqualStrings(value, token.value);
        try t.expectEqualStrings(value, source[token.start..token.end]);
    }
    try t.expectEqual(@import("token.zig").Kind.eof, (try stream.next()).kind);
    var tree = try parser.parse(t.allocator, "trianglePQR leq6 geq8", .{});
    defer tree.deinit();
    var symbols: usize = 0;
    for (tree.nodes) |node| if (node.data == .symbol) {
        symbols += 1;
    };
    try t.expectEqual(@as(usize, 3), symbols);
    try t.expectEqualStrings("trianglePQR leq6 geq8", tree.source);
    var limited = try Stream.init("trianglePQR", .{ .max_tokens = 1 });
    _ = try limited.next();
    for (0..2) |_| try t.expectError(error.EquationTokenLimitExceeded, limited.next());
    try t.expectEqual(@as(usize, 8), limited.lexer.offset);
}

test "equation joined operators preserve Greek spellings, digits and delimiter scope" {
    const source = "LEFT ( piover7 + 4 CDOT3 + A SMALLINTER B + sigmaRIGHT )";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var plan = try @import("measurement_plan.zig").build(t.allocator, &tree, .{ .size = 12, .script_scale = 0.65, .fraction_scale = 1 });
    defer plan.deinit();
    try t.expect(plan.ready());
    const labels = [_][]const u8{ "π", "7", "+", "4", "⋅", "3", "+", "A", "∩", "B", "+", "σ" };
    const spans = [_][]const u8{ "pi", "7", "+", "4", "CDOT", "3", "+", "A", "SMALLINTER", "B", "+", "sigma" };
    try t.expectEqual(labels.len, plan.requests.len);
    for (plan.requests, labels, spans) |request, label, span| {
        try t.expectEqualStrings(label, request.text);
        try t.expectEqualStrings(span, source[request.source_start..request.source_end]);
    }
    try t.expect(tree.nodes[tree.children[tree.nodes[tree.root].data.row.start]].data == .delimited);
    for ([_][]const u8{ "cdotproduct", "SMALLINTERVAL", "pioverlap", "piover", "alphabetover7", "sigmaRIGHT" }) |word| try t.expect(commands.prefix(word) == null);
    var limited = try Stream.init("piover7", .{ .max_tokens = 2 });
    try t.expectEqualStrings("pi", (try limited.next()).value);
    try t.expectEqualStrings("over", (try limited.next()).value);
    try t.expectError(error.EquationTokenLimitExceeded, limited.next());
}

test "equation command registry preserves case-sensitive limits and whole-word priority" {
    for (commands.groups) |group| for (group.names) |name| {
        try t.expectEqual(group.family, commands.lookup(name).?.family);
        if (!group.case_sensitive) {
            const upper = try std.ascii.allocUpperString(t.allocator, name);
            defer t.allocator.free(upper);
            try t.expectEqual(group.family, commands.lookup(upper).?.family);
        }
    };
    try t.expectEqual(commands.Family.lower_limit, commands.lookup("lim").?.family);
    try t.expectEqual(commands.Family.upper_limit, commands.lookup("Lim").?.family);
    try t.expect(commands.lookup("LIM") == null);
    try t.expectEqual(@as(usize, 4), commands.prefix("sinh").?.consumed);
    try t.expectEqual(@as(usize, 4), commands.prefix("sinhx").?.consumed);
    try t.expectEqual(commands.Family.decoration, commands.prefix("overline").?.family);
    for ([_][]const u8{ "", "overlap", "rootn", "mineral", "maximum", "expression", "overa", "sin😀", "unknownWord" }) |word| try t.expect(commands.prefix(word) == null);
    try t.expectEqual(@as(usize, 4), commands.prefix("over20").?.consumed);
    try t.expectEqual(@as(usize, 2), commands.prefix("rmK").?.consumed);
}

test "equation command stream relexes glued numeric operands and retains source offsets budgets" {
    var stream = try Stream.init("over20x rmK sinx sinh coshx sqrt3 overline overlap rootn mineral", .{});
    const expected = [_][]const u8{ "over", "20", "x", "rm", "K", "sin", "x", "sinh", "cosh", "x", "sqrt", "3", "overline", "overlap", "rootn", "mineral" };
    var previous: usize = 0;
    for (expected) |value| {
        const token = try stream.next();
        try t.expectEqualStrings(value, token.value);
        try t.expectEqualStrings(value, stream.lexer.source[token.start..token.end]);
        try t.expectEqual(token.start > previous, token.space_before);
        previous = token.end;
    }
    const eof = try stream.next();
    try t.expectEqual(@import("token.zig").Kind.eof, eof.kind);
    try t.expectEqualDeep(eof, try stream.next());
    var limited = try Stream.init("rmK", .{ .max_tokens = 1 });
    _ = try limited.next();
    for (0..2) |_| try t.expectError(error.EquationTokenLimitExceeded, limited.next());
    try t.expectEqual(@as(usize, 2), limited.lexer.offset);
    try t.expectEqual(@as(usize, 1), limited.lexer.count);
}

test "equation command parser connects aliases glued fractions and explicit unimplemented families" {
    var tree = try parser.parse(t.allocator, "x sub {a+b} SUP 2", .{});
    defer tree.deinit();
    const root = tree.nodes[tree.root].data.row;
    const scripts = tree.nodes[tree.children[root.start]].data.scripts;
    try t.expect(scripts.sub != null and scripts.sup != null);
    try t.expectEqualStrings("x", tree.nodes[scripts.base].data.literal.value);
    try t.expectEqualStrings("2", tree.nodes[scripts.sup.?].data.literal.value);
    var fraction = try parser.parse(t.allocator, "x over20", .{});
    defer fraction.deinit();
    const pair = fraction.nodes[fraction.children[fraction.nodes[fraction.root].data.row.start]].data.fraction;
    try t.expectEqualStrings("20", fraction.nodes[pair.bottom].data.literal.value);
    var classified = try parser.parse(t.allocator, "rmK sinx root3 CASES{x}", .{});
    defer classified.deinit();
    var families: std.ArrayList(commands.Family) = .empty;
    defer families.deinit(t.allocator);
    for (classified.nodes) |node| if (node.data == .command) try families.append(t.allocator, node.data.command.family);
    try t.expectEqual(@as(usize, 0), families.items.len);
    var cases: usize = 0;
    for (classified.nodes) |node| if (node.data == .grid and node.data.grid.kind == .cases) {
        cases += 1;
    };
    try t.expectEqual(@as(usize, 1), cases);
    var radicals: usize = 0;
    for (classified.nodes) |node| if (node.data == .radical) {
        radicals += 1;
    };
    try t.expectEqual(@as(usize, 1), radicals);
    var styled: usize = 0;
    var functions: usize = 0;
    for (classified.nodes) |node| switch (node.data) {
        .styled => styled += 1,
        .function => functions += 1,
        else => {},
    };
    try t.expectEqual(@as(usize, 1), styled);
    try t.expectEqual(@as(usize, 1), functions);
    try t.expectEqualStrings("rmK sinx root3 CASES{x}", classified.source);
    try t.expectError(error.EquationTokenLimitExceeded, parser.parse(t.allocator, "rmitboldK", .{ .lexical = .{ .max_tokens = 3 } }));
    try t.checkAllAllocationFailures(t.allocator, struct {
        fn run(a: std.mem.Allocator) !void {
            var result = try parser.parse(a, "rmK sinx over20 + sqrt3", .{});
            defer result.deinit();
            try t.expectEqualStrings("rmK sinx over20 + sqrt3", result.source);
        }
    }.run, .{});
}

test "equation compact line accents and adjacent primes only bind short point labels" {
    const source = "rmbarOD + BARX + bar{F primeF}";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var plan = try @import("measurement_plan.zig").build(t.allocator, &tree, .{ .size = 12, .script_scale = 0.65, .fraction_scale = 1 });
    defer plan.deinit();
    try t.expect(plan.ready());
    const labels = [_][]const u8{ "OD", "+", "X", "+", "F", "′", "F" };
    const spans = [_][]const u8{ "OD", "+", "X", "+", "F", "prime", "F" };
    try t.expectEqual(labels.len, plan.requests.len);
    for (plan.requests, labels, spans) |request, label, span| {
        try t.expectEqualStrings(label, request.text);
        try t.expectEqualStrings(span, source[request.source_start..request.source_end]);
    }
    var accents: usize = 0;
    for (tree.nodes) |node| if (node.data == .decoration) {
        accents += 1;
    };
    try t.expectEqual(@as(usize, 3), accents);
    for ([_][]const u8{ "barrier", "barcode", "barABC", "barA2", "barIN", "primeFactor", "primer" }) |word| try t.expect(commands.prefix(word) == null);
}

test "equation joined variable fractions preserve coefficient, scripts, boundaries and token budgets" {
    const source = "2x overa^2 + y^2 overb ^2 + dy overdx + 4 overc + LEFT (x overy RIGHT )";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    const numerators = [_][]const u8{ "2x", "y^2", "dy", "4", "x" };
    const denominators = [_][]const u8{ "a^2", "b ^2", "dx", "c", "y" };
    var count: usize = 0;
    for (tree.nodes) |node| if (node.data == .fraction) {
        const pair = node.data.fraction;
        const top = tree.nodes[pair.top];
        const bottom = tree.nodes[pair.bottom];
        try t.expect(count < numerators.len);
        try t.expectEqualStrings(numerators[count], source[top.start..top.end]);
        try t.expectEqualStrings(denominators[count], source[bottom.start..bottom.end]);
        count += 1;
    };
    try t.expectEqual(numerators.len, count);
    try t.expectEqualStrings(source, tree.source);
    for ([_][]const u8{ "overa", "x overlap", "x overdx", "name overa", "xovera", "x overabc", "x \"overa\"", "x overline{a}", "x + overa", "x overa1" }) |value| {
        var untouched = try parser.parse(t.allocator, value, .{});
        defer untouched.deinit();
        for (untouched.nodes) |node| try t.expect(node.data != .fraction);
    }
    try t.expectError(error.EquationTokenLimitExceeded, parser.parse(t.allocator, "x overa", .{ .lexical = .{ .max_tokens = 2 } }));
    try t.expectError(error.EquationEdgeLimitExceeded, parser.parse(t.allocator, "2x overa", .{ .max_edges = 2 }));
}

test "equation summation binds an adjacent simple lower equality only before the upper limit" {
    const source = "sum_k=1 ^6 (k+1)^2 - SUM_i=12 ^{n} i";
    var tree = try parser.parse(t.allocator, source, .{});
    defer tree.deinit();
    var seen: usize = 0;
    for (tree.nodes) |node| {
        if (node.data != .scripts) continue;
        const scripts = node.data.scripts;
        const base = tree.nodes[scripts.base];
        if (base.data != .command or base.data.command.family != .big_operator) continue;
        try t.expect(scripts.sup != null);
        const lower = tree.nodes[scripts.sub.?];
        try t.expectEqualStrings(if (seen == 0) "k=1" else "i=12", source[lower.start..lower.end]);
        try t.expectEqual(@as(usize, 3), lower.data.row.len);
        seen += 1;
    }
    try t.expectEqual(@as(usize, 2), seen);
    for ([_][]const u8{ "sum_k = 1 ^6", "sum_k=1", "sum_k=1^6", "sum_k=a ^6", "x_k=1 ^6", "sum_{k}=1 ^6" }) |input| {
        var other = try parser.parse(t.allocator, input, .{});
        defer other.deinit();
        for (other.nodes) |item| if (item.data == .scripts) {
            const sub = item.data.scripts.sub orelse continue;
            try t.expect(other.nodes[sub].data != .row);
        };
    }
    try t.expectError(error.EquationDelimiterScanLimitExceeded, parser.parse(t.allocator, "sum_k=1 ^6", .{ .max_scan_steps = 1 }));
    try t.expectError(error.EquationTokenLimitExceeded, parser.parse(t.allocator, "sum_k=1 ^6", .{ .lexical = .{ .max_tokens = 6 } }));
}
