//! Own source-only cohort. PNG is transport evidence, never browser painter proof.
const std = @import("std");
const a = std.testing.allocator;
const Session = @import("../edit/style_preservation.zig").Session;
const History = @import("../edit/history_v2.zig").History;
const types = @import("literal_edit_request.zig");
const wire = @import("../../wasm/hwp5_chart_literal_edit_wire.zig");
const profile = @import("literal_edit_profile.zig");
const horizontal = profile.Profile.spec24_clustered_horizontal_bar_literals_v1;
const data = @import("create_test_fixture.zig").data;
const png = @embedFile("test_fixtures/create-own-lines-64.png");
const changes: []const types.Edit = &.{
    .{ .value = .{ .series = 0, .category = 0, .expected = "10", .value = "-99" } },
    .{ .category = .{ .category = 1, .expected = "Two", .value = "둘 & <새>" } },
};
fn digest(bytes: []const u8) [32]u8 {
    var out: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(bytes, &out, .{});
    return out;
}
fn authored() ![]u8 {
    return @import("create_profile.zig").create(a, data, profile.createProfile(horizontal));
}
fn fixture() !*Session {
    const blank = try @import("../../new_document/hwp5.zig").create(a);
    defer a.free(blank);
    const s = try Session.open(a, blank);
    errdefer s.close();
    s.enableHistoryDelta();
    const reference = try s.currentSourceParagraphReference(0, 0);
    const text = try s.copyCurrentParagraphTextUtf16(a, 0, reference);
    defer a.free(text);
    const xml = try authored();
    defer a.free(xml);
    try s.apply(.{ .insert_chart = .{
        .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = reference.source.host, .unit = 16 } },
        .expected_text_utf16le = text,
        .box = .{ .width = 20000, .height = 12000 },
        .data = data,
        .profile = profile.createProfile(horizontal),
        .rendered = .{ .source_xml_sha256 = digest(xml), .pixel_width = 64, .pixel_height = 64, .bytes = png },
    } });
    return s;
}
fn lease(s: *Session) !@import("literal_edit_lease.zig").Lease {
    const rows = try s.hwp5ChartCandidates(a);
    defer a.free(rows);
    try std.testing.expectEqual(@as(usize, 1), rows.len);
    return s.hwp5ChartLiteralEditLease(a, rows[0].section, rows[0].owner.control_node);
}
fn saved(s: *Session) ![]u8 {
    // Explicit test option for edited H5 only; default save policy is unchanged.
    return (try s.save(a, .{ .allow_stale_layout = true })).bytes;
}
fn plan(l: *const @import("literal_edit_lease.zig").Lease, edits: []const types.Edit) types.Plan {
    return .{ .profile = l.context.patch.profile, .binding = l.binding, .owners = @as([*]const types.Target, @ptrCast(&l.target))[0..1], .source_xml_sha256 = l.source_xml_sha256, .edits = edits };
}
fn request(s: *Session, p: types.Plan, l: *const @import("literal_edit_lease.zig").Lease) !types.Request {
    const bytes = try s.hwp5ChartLiteralEditPreview(a, p);
    defer a.free(bytes);
    const parsed = try std.json.parseFromSlice(struct { profile: profile.Profile, changed: bool, xml_sha256: [32]u8 }, a, bytes, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    try std.testing.expectEqual(horizontal, parsed.value.profile);
    return .{ .plan = p, .rendered = if (!parsed.value.changed) null else .{ .source_xml_sha256 = parsed.value.xml_sha256, .pixel_width = l.context.input.width, .pixel_height = l.context.input.height, .bytes = l.context.input.file.entries[l.context.input.presentation_entry].content[40..] } };
}
fn replaceOnce(source: []const u8, needle: []const u8, value: []const u8) ![]u8 {
    const at = std.mem.indexOf(u8, source, needle) orelse return error.MissingTestNeedle;
    return std.mem.concat(a, u8, &.{ source[0..at], value, source[at + needle.len ..] });
}
test "H5 chart literal edit horizontal typed direction keeps column exact witness and horizontal leaf spans" {
    const xml = try authored();
    defer a.free(xml);
    var p = try @import("literal_edit_xml.zig").prepare(a, xml, digest(xml), changes, 1048576);
    defer p.deinit(a);
    try std.testing.expectEqual(horizontal, p.profile);
    try std.testing.expect(p.changed);
    try std.testing.expect(std.mem.indexOf(u8, p.xml, "<c:barDir val=\"bar\"/>") != null);
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, p.xml, "<c:barChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, p.xml, "<c:lineChart>"));
    try std.testing.expect(std.mem.indexOf(u8, p.xml, "<c:grouping val=\"clustered\"/>") != null);
    try std.testing.expectEqualStrings("둘 & <새>", p.data.data.categories[1]);
    try std.testing.expectEqualStrings("-99", p.data.data.series[0].values[0]);
    const legacy = try @import("../../hwpx/chart_create_xml.zig").create(a, data);
    defer a.free(legacy);
    var bar = try @import("literal_edit_xml.zig").prepare(a, legacy, digest(legacy), &.{}, 1048576);
    defer bar.deinit(a);
    try std.testing.expectEqual(profile.Profile.spec24_clustered_column_literals_v1, bar.profile);
    try std.testing.expectEqualSlices(u8, legacy, bar.xml);
}
test "H5 chart literal edit horizontal refuses stacked style marker mixed plots and external workbook" {
    const xml = try authored();
    defer a.free(xml);
    const bad_values = [_][]const u8{
        "<c:grouping val=\"stacked\"/>",
        "<c:grouping val=\"percentStacked\"/>",
        "<c:grouping val=\"clustered\"/><c:marker val=\"1\"/>",
        "<c:grouping val=\"clustered\"/><c:spPr/>",
    };
    for (bad_values) |value| {
        const bad = try replaceOnce(xml, "<c:grouping val=\"clustered\"/>", value);
        defer a.free(bad);
        try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, bad, digest(bad), changes, 1048576));
    }
    const mixed = try replaceOnce(xml, "</c:plotArea>", "<c:lineChart/></c:plotArea>");
    defer a.free(mixed);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, mixed, digest(mixed), changes, 1048576));
    const three_d_open = try replaceOnce(xml, "<c:barChart>", "<c:bar3DChart>");
    defer a.free(three_d_open);
    const three_d = try replaceOnce(three_d_open, "</c:barChart>", "</c:bar3DChart>");
    defer a.free(three_d);
    // Tag-only mutation retains 2D-only overlap, so the plot parser refuses it first.
    try std.testing.expectError(error.InvalidChartPlotSetting, @import("literal_edit_xml.zig").prepare(a, three_d, digest(three_d), changes, 1048576));
    // Standard 3D is valid shared OOXML but outside the clustered literal profiles.
    const valid_three_d = try @import("../../hwpx/chart_create_xml.zig").createFor(a, data, .{ .kind = .bar3DChart, .bar_direction = .bar, .grouping = .standard });
    defer a.free(valid_three_d);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, valid_three_d, digest(valid_three_d), changes, 1048576));
    const missing = try replaceOnce(xml, "<c:barDir val=\"bar\"/>", "<c:barDir/>");
    defer a.free(missing);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, missing, digest(missing), changes, 1048576));
    const external = try replaceOnce(xml, "</c:chartSpace>", "<c:externalData/></c:chartSpace>");
    defer a.free(external);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, @import("literal_edit_xml.zig").prepare(a, external, digest(external), changes, 1048576));
}
test "H5 chart literal edit horizontal lease carries actual profile while wire schema stays one" {
    const s = try fixture();
    defer s.close();
    var l = try lease(s);
    defer l.deinit(a);
    try std.testing.expectEqual(horizontal, l.context.patch.profile);
    const bytes = try wire.lease(a, &l, 9007199254740993, 7);
    defer a.free(bytes);
    const parsed = try std.json.parseFromSlice(struct { schemaVersion: u32, witness: wire.Witness }, a, bytes, .{ .ignore_unknown_fields = true });
    defer parsed.deinit();
    try std.testing.expectEqual(@as(u32, 1), parsed.value.schemaVersion);
    try std.testing.expectEqual(horizontal, parsed.value.witness.profile);
    try std.testing.expectEqual(@as(u32, 31), profile.capability_version);
    try wire.validateFence(parsed.value.witness, l.binding, 9007199254740993, 7);
    const request_bytes = try std.json.Stringify.valueAlloc(a, wire.Preview{ .schemaVersion = 1, .witness = parsed.value.witness, .edits = changes }, .{});
    defer a.free(request_bytes);
    var decoded = try wire.parse(wire.Preview, a, request_bytes);
    defer decoded.deinit();
    try std.testing.expectEqual(horizontal, decoded.value.witness.plan(decoded.value.edits).profile);
}
test "H5 chart literal edit horizontal one History save raw reopen undo redo resource preservation" {
    const s = try fixture();
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try saved(s);
    defer a.free(before);
    var l = try lease(s);
    defer l.deinit(a);
    const req = try request(s, plan(&l, changes), &l);
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
    try std.testing.expectError(error.LayoutReflowRequired, s.save(a, .{}));
    const after = try saved(s);
    defer a.free(after);
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();
    try tmp.dir.writeFile(std.testing.io, .{ .sub_path = "horizontal-edited.hwp", .data = after });
    const disk = try tmp.dir.readFileAlloc(std.testing.io, "horizontal-edited.hwp", a, .limited(64 * 1024 * 1024));
    defer a.free(disk);
    try std.testing.expectEqualSlices(u8, after, disk);
    const fresh = try Session.open(a, disk);
    defer fresh.close();
    fresh.enableHistoryDelta();
    var reopened = try lease(fresh);
    defer reopened.deinit(a);
    try std.testing.expectEqual(horizontal, reopened.context.patch.profile);
    try std.testing.expectEqualStrings("-99", reopened.context.patch.data.data.series[0].values[0]);
    try std.testing.expectEqualStrings("둘 & <새>", reopened.context.patch.data.data.categories[1]);
    try std.testing.expectEqual(@as(usize, 1), std.mem.count(u8, reopened.context.input.xml(), "<c:barChart>"));
    try std.testing.expectEqual(@as(usize, 0), std.mem.count(u8, reopened.context.input.xml(), "<c:lineChart>"));
    const old_resource = try fresh.binaryResource(a, l.target.owner.ordinal, 1048576);
    defer a.free(old_resource);
    try std.testing.expectEqualSlices(u8, l.context.input.file.bytes, old_resource[4..]);
    const presentation = reopened.context.input.file.entries[reopened.context.input.presentation_entry].content;
    try std.testing.expectEqualSlices(u8, png, presentation[40..]);
    try std.testing.expectEqual(l.target.owner.geometry.width, reopened.target.owner.geometry.width);
    try std.testing.expectEqual(l.target.owner.geometry.height, reopened.target.owner.geometry.height);
    try std.testing.expect(try history.undo(s));
    const undo = try saved(s);
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, before, undo);
    try std.testing.expectError(error.StaleMutationEpoch, history.applyBatch(s, &.{.{ .edit_chart_literals = req }}));
    try std.testing.expect(try history.redo(s));
    const redo = try saved(s);
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, after, redo);
}
test "H5 chart literal edit horizontal profile mismatch refuses before publication and no-op preserves bytes" {
    const s = try fixture();
    defer s.close();
    var l = try lease(s);
    defer l.deinit(a);
    const before = try saved(s);
    defer a.free(before);
    const ticket = try s.historyTicket();
    var wrong = plan(&l, changes);
    wrong.profile = .spec24_clustered_column_literals_v1;
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, s.hwp5ChartLiteralEditPreview(a, wrong));
    const same: []const types.Edit = &.{.{ .value = .{ .series = 0, .category = 0, .expected = "10", .value = "10" } }};
    try s.apply(.{ .edit_chart_literals = try request(s, plan(&l, same), &l) });
    const after = try saved(s);
    defer a.free(after);
    try std.testing.expectEqualSlices(u8, before, after);
    try std.testing.expectEqualDeep(ticket, try s.historyTicket());
}

test "H5 chart literal edit horizontal known catalog raw category value COW and reopen" {
    const raw = @embedFile("test_fixtures/own-horizontal-catalog134.hwp");
    const s = try Session.open(a, raw);
    defer s.close();
    s.enableHistoryDelta();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    var l = try lease(s);
    defer l.deinit(a);
    try std.testing.expectEqual(horizontal, l.context.patch.profile);
    try std.testing.expectEqual(@as(usize, 1), l.context.patch.data.data.series.len);
    try std.testing.expectEqualStrings("가로", l.context.patch.data.data.series[0].name);
    try std.testing.expectEqualStrings("나", l.context.patch.data.data.categories[1]);
    try std.testing.expectEqualStrings("3", l.context.patch.data.data.series[0].values[0]);
    try std.testing.expectEqualStrings("7", l.context.patch.data.data.series[0].values[2]);
    try std.testing.expectEqual(@as(u32, 267), l.context.input.width);
    try std.testing.expectEqual(@as(u32, 160), l.context.input.height);
    const edits: []const types.Edit = &.{
        .{ .value = .{ .series = 0, .category = 2, .expected = "7", .value = "77" } },
        .{ .category = .{ .category = 1, .expected = "나", .value = "새 범주" } },
    };
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = try request(s, plan(&l, edits), &l) }}));
    const after = try saved(s);
    defer a.free(after);
    const fresh = try Session.open(a, after);
    defer fresh.close();
    fresh.enableHistoryDelta();
    var current = try lease(fresh);
    defer current.deinit(a);
    try std.testing.expectEqual(horizontal, current.context.patch.profile);
    try std.testing.expectEqualStrings("77", current.context.patch.data.data.series[0].values[2]);
    try std.testing.expectEqualStrings("새 범주", current.context.patch.data.data.categories[1]);
    try std.testing.expectEqual(l.target.owner.geometry.width, current.target.owner.geometry.width);
    try std.testing.expectEqual(l.target.owner.geometry.height, current.target.owner.geometry.height);
    const original = try fresh.binaryResource(a, l.target.owner.ordinal, 1048576);
    defer a.free(original);
    try std.testing.expectEqualSlices(u8, l.context.input.file.bytes, original[4..]);
    try std.testing.expect(try history.undo(s));
    const undo = try saved(s);
    defer a.free(undo);
    try std.testing.expectEqualSlices(u8, raw, undo);
    try std.testing.expect(try history.redo(s));
    const redo = try saved(s);
    defer a.free(redo);
    try std.testing.expectEqualSlices(u8, after, redo);
}
test "H5 chart literal edit horizontal allocation failures release owned stages" {
    const xml = try authored();
    defer a.free(xml);
    try @import("../../testing/allocation_failures.zig").check(struct {
        fn run(allocator: std.mem.Allocator, source: []const u8) !void {
            var prepared = try @import("literal_edit_xml.zig").prepare(allocator, source, digest(source), changes, 1048576);
            defer prepared.deinit(allocator);
            try std.testing.expectEqual(horizontal, prepared.profile);
            try std.testing.expectEqualStrings("-99", prepared.data.data.series[0].values[0]);
        }
    }.run, .{xml});
}

test "H5 bar direction conversion for all canonical orientation pairs preserves titled XML and history" {
    const writer = @import("create_profile.zig");
    const title = "  방향 😀 & _x0041_  ";
    for ([_]profile.Profile{
        .spec24_clustered_column_literals_v1,
        .spec24_stacked_column_literals_v1,
        .spec24_percent_stacked_column_literals_v1,
        .spec24_clustered_column_3d_literals_v1,
        .spec24_stacked_column_3d_literals_v1,
        .spec24_percent_stacked_column_3d_literals_v1,
    }) |column| {
        const pair = profile.barDirectionProfiles(column).?;
        for ([_]types.BarDirection{ .col, .bar }) |direction| {
            const source = if (direction == .col) pair.col else pair.bar;
            const target = if (direction == .col) pair.bar else pair.col;
            const flipped: types.BarDirection = if (direction == .col) .bar else .col;
            const original = try writer.createWithTitle(a, data, profile.createProfile(source), title);
            defer a.free(original);
            const expected = try writer.createWithTitle(a, data, profile.createProfile(target), title);
            defer a.free(expected);
            const blank = try @import("../../new_document/hwp5.zig").create(a);
            defer a.free(blank);
            const s = try Session.open(a, blank);
            defer s.close();
            s.enableHistoryDelta();
            const reference = try s.currentSourceParagraphReference(0, 0);
            const text = try s.copyCurrentParagraphTextUtf16(a, 0, reference);
            defer a.free(text);
            try s.apply(.{ .insert_chart = .{
                .target = .{ .section = 0, .binding = try s.historyTicket(), .anchor = .{ .host = reference.source.host, .unit = 16 } },
                .expected_text_utf16le = text,
                .box = .{ .width = 20000, .height = 12000 },
                .title = title,
                .data = data,
                .profile = profile.createProfile(source),
                .rendered = .{ .source_xml_sha256 = digest(original), .pixel_width = 64, .pixel_height = 64, .bytes = png },
            } });
            const before = try saved(s);
            defer a.free(before);
            const history = try History.create(a, s, .{});
            defer history.deinit();
            var current = try lease(s);
            defer current.deinit(a);
            try std.testing.expectEqualStrings(original, current.context.input.xml());
            const edit: types.Edit = .{ .bar_direction = .{ .expected = direction, .value = flipped } };
            const unchanged: types.Edit = .{ .bar_direction = .{ .expected = direction, .value = direction } };
            const bad: types.Edit = .{ .bar_direction = .{ .expected = flipped, .value = direction } };
            try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{bad})));
            try std.testing.expectError(error.InvalidChartBarDirectionBatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{ edit, unchanged })));
            try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan(&current, &.{unchanged}) } }}));
            const conversion = plan(&current, &.{edit});
            const output = try s.hwp5ChartLiteralEditPreview(a, conversion);
            defer a.free(output);
            const reply = try std.json.parseFromSlice(struct { profile: profile.Profile, xml_sha256: [32]u8, changed: bool }, a, output, .{ .ignore_unknown_fields = true });
            defer reply.deinit();
            try std.testing.expect(reply.value.changed);
            try std.testing.expectEqual(target, reply.value.profile);
            try std.testing.expectEqual(digest(expected), reply.value.xml_sha256);
            var raster: @import("create_rendered_resources.zig").Payload = .{ .source_xml_sha256 = digest(original), .pixel_width = 64, .pixel_height = 64, .bytes = png };
            try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
            raster.source_xml_sha256 = reply.value.xml_sha256;
            try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
            try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, conversion));
            const after = try saved(s);
            defer a.free(after);
            const reopened = try Session.open(a, after);
            defer reopened.close();
            reopened.enableHistoryDelta();
            var fresh = try lease(reopened);
            defer fresh.deinit(a);
            try std.testing.expectEqual(target, fresh.context.patch.profile);
            try std.testing.expectEqualStrings(expected, fresh.context.input.xml());
            if (target == .spec24_stacked_bar_3d_literals_v1 or target == .spec24_percent_stacked_bar_3d_literals_v1) {
                const section = fresh.target.section;
                const control = fresh.target.owner.control_node;
                var inventory = try reopened.hwp5ChartSeriesStructureDiscover(a, section, control);
                defer inventory.deinit();
                try std.testing.expectEqual(target, inventory.single_profile.?);
                const binding = try reopened.hwp5ChartSeriesStructureCapture(a, section, control, inventory.plots[0].plotNode);
                const append: @import("series_structure.zig").Change = .{ .append = .{ .name = "Another", .values = &.{ "2", "-3", "0" } } };
                const append_preview = try reopened.hwp5ChartSeriesStructurePreview(a, binding, append, 1048576);
                defer a.free(append_preview);
                var categories = try reopened.hwp5ChartCategoryStructureCapture(a, section, control);
                defer categories.deinit();
                try std.testing.expectEqual(target, categories.profile);
                const remove: @import("category_structure.zig").Change = .{ .remove_category = .{ .categoryIndex = 0, .expectedLabel = categories.categories[0] } };
                const remove_preview = try reopened.hwp5ChartCategoryStructurePreview(a, categories.binding, remove, 1048576);
                defer a.free(remove_preview);
            }

            const retained = try reopened.binaryResource(a, current.target.owner.ordinal, 1048576);
            defer a.free(retained);
            try std.testing.expectEqual(current.target.resource_sha256, digest(retained));
            try std.testing.expect(try history.undo(s));
            const undone = try saved(s);
            defer a.free(undone);
            try std.testing.expectEqualSlices(u8, before, undone);
            try std.testing.expect(try history.redo(s));
            const redone = try saved(s);
            defer a.free(redone);
            try std.testing.expectEqualSlices(u8, after, redone);
        }
    }
}

test "H5 bar grouping conversion proves all canonical target pairs and signed overflow" {
    const xml_edit = @import("literal_edit_xml.zig");
    const writer = @import("create_profile.zig");
    const title = "  그룹 😀 & _x0041_  ";
    const mixed: @import("../../hwpx/chart_create_data.zig").Data = .{
        .categories = &.{ "A", "B", "C" },
        .series = &.{
            .{ .name = "First", .values = &.{ "3", "-2", "0" } },
            .{ .name = "Second", .values = &.{ "4.0", "5e0", "0" } },
        },
    };
    for ([_]bool{ false, true }) |spatial| {
        for ([_]types.BarDirection{ .col, .bar }) |direction| {
            for (std.enums.values(types.BarGrouping)) |source| {
                const before = try writer.createWithTitle(a, mixed, profile.createProfile(source.profile(direction, spatial)), title);
                defer a.free(before);
                for (std.enums.values(types.BarGrouping)) |target| {
                    const after = try writer.createWithTitle(a, mixed, profile.createProfile(target.profile(direction, spatial)), title);
                    defer a.free(after);
                    const edit: types.Edit = .{ .bar_grouping = .{ .expected = source, .value = target } };
                    var prepared = try xml_edit.prepare(a, before, digest(before), &.{edit}, 1048576);
                    defer prepared.deinit(a);
                    try std.testing.expectEqualStrings(after, prepared.xml);
                    try std.testing.expectEqual(source.profile(direction, spatial), prepared.source_profile);
                    try std.testing.expectEqual(target.profile(direction, spatial), prepared.profile);
                    try std.testing.expectEqual(source != target, prepared.changed);
                    try std.testing.expectEqualStrings(title, (try xml_edit.authoredTitle(&prepared.values)).?);
                }
            }
        }
    }

    const large: @import("../../hwpx/chart_create_data.zig").Data = .{
        .categories = &.{ "Positive", "Negative" },
        .series = &.{
            .{ .name = "First", .values = &.{ "1e308", "-1e308" } },
            .{ .name = "Second", .values = &.{ "1e308", "-1e308" } },
        },
    };
    const percent: types.Edit = .{ .bar_grouping = .{ .expected = .clustered, .value = .percentStacked } };
    for ([_]profile.Profile{ horizontal, .spec24_clustered_bar_3d_literals_v1 }) |clustered_profile| {
        const clustered = try writer.create(a, large, profile.createProfile(clustered_profile));
        defer a.free(clustered);
        const overflow: types.Edit = .{ .bar_grouping = .{ .expected = .clustered, .value = .stacked } };
        try std.testing.expectError(error.ChartStackOverflow, xml_edit.prepare(a, clustered, digest(clustered), &.{overflow}, 1048576));
        var normalized = try xml_edit.prepare(a, clustered, digest(clustered), &.{percent}, 1048576);
        defer normalized.deinit(a);
        try std.testing.expectEqualStrings("1e308", normalized.data.data.series[1].values[0]);
        try std.testing.expectEqualStrings("-1e308", normalized.data.data.series[1].values[1]);
    }

    const line_3d = try writer.create(a, mixed, .spec24_registered_png_presentation_line_3d_v1);
    defer a.free(line_3d);
    try std.testing.expectError(error.UnsupportedChartLiteralEditProfile, xml_edit.prepare(a, line_3d, digest(line_3d), &.{percent}, 1048576));
}

test "H5 bar grouping conversion saves exact target and fences History" {
    const s = try fixture();
    defer s.close();
    const history = try History.create(a, s, .{});
    defer history.deinit();
    const before = try saved(s);
    defer a.free(before);
    var current = try lease(s);
    defer current.deinit(a);
    const edit: types.Edit = .{ .bar_grouping = .{ .expected = .clustered, .value = .percentStacked } };
    const noop: types.Edit = .{ .bar_grouping = .{ .expected = .clustered, .value = .clustered } };
    const wrong: types.Edit = .{ .bar_grouping = .{ .expected = .stacked, .value = .clustered } };
    try std.testing.expectError(error.SourceBindingMismatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{wrong})));
    try std.testing.expectError(error.InvalidChartBarGroupingBatch, s.hwp5ChartLiteralEditPreview(a, plan(&current, &.{ edit, noop })));
    try std.testing.expect(!try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = plan(&current, &.{noop}) } }}));
    const conversion = plan(&current, &.{edit});
    const out = try s.hwp5ChartLiteralEditPreview(a, conversion);
    defer a.free(out);
    const reply = try std.json.parseFromSlice(struct { profile: profile.Profile, xml_sha256: [32]u8, changed: bool }, a, out, .{ .ignore_unknown_fields = true });
    defer reply.deinit();
    const target = profile.Profile.spec24_percent_stacked_bar_literals_v1;
    try std.testing.expect(reply.value.changed);
    try std.testing.expectEqual(target, reply.value.profile);
    const expected = try @import("create_profile.zig").create(a, data, profile.createProfile(target));
    defer a.free(expected);
    try std.testing.expectEqual(digest(expected), reply.value.xml_sha256);
    var raster: @import("create_rendered_resources.zig").Payload = .{ .source_xml_sha256 = current.source_xml_sha256, .pixel_width = 64, .pixel_height = 64, .bytes = png };
    try std.testing.expectError(error.StaleChartCreatePreview, history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
    raster.source_xml_sha256 = reply.value.xml_sha256;
    try std.testing.expect(try history.applyBatch(s, &.{.{ .edit_chart_literals = .{ .plan = conversion, .rendered = raster } }}));
    try std.testing.expectError(error.StaleMutationEpoch, s.hwp5ChartLiteralEditPreview(a, conversion));
    const after = try saved(s);
    defer a.free(after);
    const reopened = try Session.open(a, after);
    defer reopened.close();
    reopened.enableHistoryDelta();
    var fresh = try lease(reopened);
    defer fresh.deinit(a);
    try std.testing.expectEqualStrings(expected, fresh.context.input.xml());
    const retained = try reopened.binaryResource(a, current.target.owner.ordinal, 1048576);
    defer a.free(retained);
    try std.testing.expectEqual(current.target.resource_sha256, digest(retained));
    try std.testing.expect(try history.undo(s));
    const undone = try saved(s);
    defer a.free(undone);
    try std.testing.expectEqualSlices(u8, before, undone);
    try std.testing.expect(try history.redo(s));
    const redone = try saved(s);
    defer a.free(redone);
    try std.testing.expectEqualSlices(u8, after, redone);
}
