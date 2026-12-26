const std = @import("std");
const records = @import("note_create_records.zig");
const RecordIterator = @import("../record.zig").Iterator;
const a = std.testing.allocator;
const modern = @import("../version.zig").Version{ .raw = 0x05010001 };

fn options() records.Options {
    return .{
        .kind = .footnote,
        .number = 1,
        .instance_id = 0x7cacaf75,
        .paragraph_shape = 10,
        .character_shape = 4,
        .style = 11,
        .body = "각주입니다.",
    };
}

test "HWP5 note fragment exact observed footnote bytes and no line cache" {
    var fragment = try records.create(a, modern, options(), 0, 4096);
    defer fragment.deinit();
    try std.testing.expectEqualSlices(u8, &.{ 17, 0, 32, 32, 'n', 'f', 0, 0, 0, 0, 0, 0, 0, 0, 17, 0 }, &fragment.anchor_bytes);
    const tags = [_]u10{ 71, 72, 66, 67, 68, 71 };
    const levels = [_]u10{ 1, 2, 2, 3, 3, 3 };
    const expected = [_][]const u8{
        "20206e6601000000000029000000000075afac7c",
        "01000000000000000000000000000000",
        "10000080000004000a000b00010000000000000000000000",
        "12006f6e746100000000000000001200200001acfcc885c7c8b2e4b22e000d00",
        "0000000004000000",
        "6f6e7461010000000100000000002900",
    };
    var it = RecordIterator.init(fragment.records, .{});
    for (tags, levels, expected) |tag, level, hex| {
        const item = (try it.next()).?;
        try std.testing.expectEqual(tag, item.tag);
        try std.testing.expectEqual(level, item.level);
        var bytes: [32]u8 = undefined;
        try std.testing.expectEqualSlices(u8, try std.fmt.hexToBytes(&bytes, hex), item.payload);
    }
    try std.testing.expectEqual(null, try it.next());
}

test "HWP5 note fragment endnote numbering, invalid body, limits and allocation failures" {
    var opts = options();
    opts.kind = .endnote;
    opts.number = 42;
    opts.body = "끝😀";
    var fragment = try records.create(a, modern, opts, 1, 4096);
    defer fragment.deinit();
    try std.testing.expectEqualSlices(u8, "  ne", fragment.anchor_bytes[2..6]);
    var it = RecordIterator.init(fragment.records, .{});
    for (0..5) |_| _ = (try it.next()).?;
    const numbering = (try it.next()).?;
    const auto = try @import("../body/number_control.zig").Auto.parse(numbering.payload[4..]);
    try std.testing.expectEqual(@as(u4, 2), auto.header.kind());
    try std.testing.expectEqual(@as(u16, 42), auto.header.number);
    try std.testing.checkAllAllocationFailures(a, struct {
        fn run(allocator: std.mem.Allocator, valid: records.Options) !void {
            var result = try records.create(allocator, modern, valid, 1, 4096);
            result.deinit();
        }
    }.run, .{opts});
    try std.testing.expectError(error.UnsupportedNoteCreationProfile, records.create(a, .{ .raw = 0x05000106 }, opts, 0, 4096));
    for ([_]u32{ 0x05000107, 0x05000300 }, [_]usize{ 16, 20 }, [_]usize{ 8, 16 }) |raw, control_size, list_size| {
        var early = try records.create(a, .{ .raw = raw }, opts, 0, 4096);
        defer early.deinit();
        var fields = @import("../record.zig").Iterator.init(early.records, .{});
        for ([_]usize{ control_size, list_size, 22 }) |size| try std.testing.expectEqual(size, (try fields.next()).?.payload.len);
    }
    try std.testing.expectError(error.LimitExceeded, records.create(a, modern, opts, 1022, 4096));
    try std.testing.expectError(error.LimitExceeded, records.create(a, modern, opts, 0, fragment.records.len - 1));
    opts.body = "한\r줄";
    try std.testing.expectError(error.InvalidNoteBody, records.create(a, modern, opts, 0, 4096));
}

test "HWP5 note fragment inserts into the actual section and preserves every unrelated record" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{raw});
    defer document.deinit(a);
    var before = try @import("source_tree.zig").parse(a, raw, modern, .{});
    defer before.deinit(a);
    const paragraph: usize = 0;
    const unit: u32 = 20;
    const owner = try document.sections[0].paragraphs[paragraph].originalNode();
    const writer = @import("note_create_section.zig");
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }) |kind| {
        var opts = options();
        opts.kind = kind;
        opts.instance_id += 10;
        opts.number = 3;
        var result = try writer.write(a, raw, modern, document.sections[0], paragraph, unit, opts, 128, 4_000_000);
        defer result.deinit(a);
        var after = try @import("source_tree.zig").parse(a, result.raw, modern, .{});
        defer after.deinit(a);
        try std.testing.expectEqual(@as(u32, 11), result.control_node);
        try std.testing.expectEqual(before.nodes.len + records.record_count - 1, after.nodes.len);
        try std.testing.expectEqual(@as(u32, 17), try result.map.get(12));
        const shared = @import("../body/paragraph_children.zig");
        const parts = try shared.collect(before, owner);
        const new_parts = try shared.collect(after, try result.map.get(owner));
        try std.testing.expectEqual(null, new_parts.line_node);
        for (before.nodes, 0..) |node, index| {
            if (index == owner or index == parts.text_node or index == parts.line_node or
                (node.parent == owner and (node.record.framing.tag == 68 or node.record.framing.tag == 70))) continue;
            const mapped = try result.map.get(@intCast(index));
            try std.testing.expectEqualSlices(u8, node.record.framing.raw, after.nodes[mapped].record.framing.raw);
        }
    }
    try std.testing.expectError(error.InvalidInlineCaret, writer.write(a, raw, modern, document.sections[0], paragraph, 0, options(), 128, 4_000_000));
}

test "HWP5 note fragment renumbers the actual stored reference and directly owned auto-number in order" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{raw});
    defer document.deinit(a);
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }, [_]usize{ 0, 3 }, [_]u32{ 28, 12 }) |kind, paragraph, unit| {
        var opts = options();
        opts.kind = kind;
        opts.number = 1;
        opts.instance_id += 200;
        var numbered = try @import("note_create_section.zig").writeNumbered(a, raw, modern, document.sections[0], paragraph, unit, opts, 128, 4_000_000, .document_start);
        defer numbered.section.deinit(a);
        const changed = numbered.section;
        try std.testing.expectEqual(@as(u16, 2), numbered.number);
        var tree = try @import("source_tree.zig").parse(a, changed.raw, modern, .{});
        defer tree.deinit(a);
        var groups = try @import("../body/list_groups.zig").Groups.build(a, tree);
        defer groups.deinit(a);
        const report = try @import("../body/note_number_links.zig").inspect(tree, groups.items, .observed16);
        try std.testing.expectEqual(@as(usize, 5), report.matching_stored_numbers);
        try std.testing.expectEqual(@as(usize, 5), report.matching_kinds);
        var iterator = RecordIterator.init(changed.raw, .{});
        var target: u16 = 1;
        var other: u16 = 1;
        while (try iterator.next()) |record| {
            if (record.tag != 71) continue;
            const control = try @import("../body/control_header.zig").Header.parse(record.payload);
            const actual_kind = @import("../body/note_control.zig").kind(control.id) orelse continue;
            const expected = if (actual_kind == kind) &target else &other;
            try std.testing.expectEqual(@as(u32, expected.*), std.mem.readInt(u32, record.payload[4..8], .little));
            expected.* += 1;
        }
        try std.testing.expectEqual(@as(u16, 4), target);
        try std.testing.expectEqual(@as(u16, 3), other);
    }
}

test "HWP5 note fragment managed insertion saves reopens and restores exact undo redo" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    const Session = @import("style_preservation.zig").Session;
    const History = @import("editor_history.zig").History;
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }, [_]usize{ 0, 3 }, [_]u32{ 28, 12 }) |kind, paragraph, unit| {
        const session = try Session.open(a, bytes);
        defer session.close();
        var history = try History.initV2(a, session, .{});
        defer history.deinit();
        const reference = try session.currentSourceParagraphReference(0, paragraph);
        const command: @import("style_preservation.zig").Command = .{ .insert_note = .{
            .section = 0,
            .anchor = .{ .host = reference.source.host, .unit = unit },
            .kind = kind,
            .body = "새 주석😀",
            .paragraph_shape = 0,
            .character_shape = 0,
            .style = 0,
        } };
        try std.testing.expect(try history.apply(session, command));
        const saved = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(saved);
        const reopened = try Session.open(a, saved);
        defer reopened.close();
        const sites = try reopened.noteSources(a, 0);
        defer a.free(sites);
        try std.testing.expectEqual(@as(usize, 5), sites.len);
        var found: usize = 0;
        for (sites) |site| {
            if (site.kind != kind or site.paragraph != paragraph or site.current_unit != unit) continue;
            try std.testing.expectEqual(@as(u32, 2), site.number);
            const flow = try reopened.paragraphFlow(a, 0);
            defer a.free(flow);
            var matching_bodies: usize = 0;
            for (flow) |entry| {
                if ((entry.parent_node orelse continue) != site.control_node) continue;
                const body = try reopened.copyText(a, 0, entry.paragraph);
                defer a.free(body);
                const expected = std.unicode.utf8ToUtf16LeStringLiteral(" 새 주석😀\r");
                try std.testing.expectEqualSlices(u8, std.mem.sliceAsBytes(expected[0..expected.len]), body[16..]);
                matching_bodies += 1;
            }
            try std.testing.expectEqual(@as(usize, 1), matching_bodies);
            found += 1;
        }
        try std.testing.expectEqual(@as(usize, 1), found);
        try std.testing.expect(try history.undo(session));
        const reverted = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(reverted);
        try std.testing.expectEqualSlices(u8, bytes, reverted);
        var rejected = command;
        rejected.insert_note.body = "줄\r바꿈";
        try std.testing.expectError(error.InvalidNoteBody, history.apply(session, rejected));
        try std.testing.expect(try history.redo(session));
        const repeated = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(repeated);
        try std.testing.expectEqualSlices(u8, saved, repeated);
    }
}

test "HWP5 note fragment deletes the selected actual reference and body and renumbers survivors" {
    const bytes = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(bytes);
    var source = try @import("../text_source.zig").Source.open(a, bytes);
    defer source.deinit();
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    var document = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{raw});
    defer document.deinit(a);
    const section = document.sections[0];
    const writer = @import("note_delete_section.zig");
    try std.testing.expectError(error.MissingNoteAnchor, writer.write(a, raw, modern, section, 0, 21, 128, 4_000_000, &.{}));
    for ([_]usize{ 0, 3 }, [_]u32{ 20, 4 }, [_]usize{ 12, 30 }) |paragraph, unit, expected_node| {
        var changed = (try writer.write(a, raw, modern, section, paragraph, unit, 128, 4_000_000, &.{})).section;
        defer changed.deinit(a);
        try std.testing.expectEqual(expected_node, changed.control_node);
        for (expected_node..expected_node + 7) |node| try std.testing.expectEqual(null, changed.map.nodes[node]);
        var tree = try @import("source_tree.zig").parse(a, changed.raw, modern, .{});
        defer tree.deinit(a);
        var groups = try @import("../body/list_groups.zig").Groups.build(a, tree);
        defer groups.deinit(a);
        const report = try @import("../body/note_number_links.zig").inspect(tree, groups.items, .observed16);
        try std.testing.expectEqual(@as(usize, 3), report.matching_stored_numbers);
        try std.testing.expectEqual(@as(usize, 3), report.matching_kinds);
        const survivor = tree.nodes[try changed.map.get(@intCast(expected_node + 7))].record.value.control_header;
        const properties = (try @import("../body/note_control.zig").Properties.parse(survivor.properties, .observed16)).observed.?;
        try std.testing.expectEqual(@as(u32, 1), properties.number);
        const outside = if (paragraph == 0) @as(u32, 30) else 12;
        const unrelated = tree.nodes[try changed.map.get(outside)].record.framing.payload;
        try std.testing.expectEqual(@as(u32, 1), std.mem.readInt(u32, unrelated[4..8], .little));
    }
}

test "HWP5 note fragment managed deletion saves reopens and restores exact undo redo" {
    const input = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(input);
    const edit = @import("style_preservation.zig");
    const History = @import("editor_history.zig").History;
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }, [_]usize{ 0, 3 }, [_]u32{ 20, 4 }) |kind, paragraph, unit| {
        const session = try edit.Session.open(a, input);
        defer session.close();
        var history = try History.initV2(a, session, .{});
        defer history.deinit();
        const alive = try session.currentSourceParagraphReference(0, paragraph);
        const remove: edit.Command = .{ .delete_note = .{ .section = 0, .anchor = .{ .host = alive.source.host, .unit = unit } } };
        try std.testing.expect(try history.apply(session, remove));
        const saved = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(saved);
        const reopened = try edit.Session.open(a, saved);
        defer reopened.close();
        try std.testing.expectEqual(@as(usize, 5), try reopened.paragraphCount(0));
        const notes = try reopened.noteSources(a, 0);
        defer a.free(notes);
        try std.testing.expectEqual(@as(usize, 3), notes.len);
        var survivors: usize = 0;
        for (notes) |entry| if (entry.kind == kind) {
            try std.testing.expectEqual(@as(u32, 1), entry.number);
            survivors += 1;
        };
        try std.testing.expectEqual(@as(usize, 1), survivors);
        try std.testing.expect(try history.undo(session));
        const undone = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(undone);
        try std.testing.expectEqualSlices(u8, input, undone);
        var invalid = remove;
        invalid.delete_note.anchor.unit += 1;
        try std.testing.expectError(error.SplitControlToken, history.apply(session, invalid));
        try std.testing.expect(try history.redo(session));
        const redone = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
        defer a.free(redone);
        try std.testing.expectEqualSlices(u8, saved, redone);
    }
}

fn restartingSections(input: []const u8, first_restarts: bool, second_restarts: bool) ![]u8 {
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const info = try source.decodeDocInfo(a, 4_000_000);
    defer a.free(info);
    const raw = try source.decodeSection(a, 0);
    defer a.free(raw);
    const first = try a.dupe(u8, raw);
    defer a.free(first);
    var it = RecordIterator.init(first, .{});
    var count: usize = 0;
    while (try it.next()) |record| {
        if (record.tag != 74) continue;
        const at = record.offset + record.raw.len - record.payload.len;
        const attrs = std.mem.readInt(u32, first[at..][0..4], .little);
        std.mem.writeInt(u32, first[at..][0..4], attrs | (1 << 10), .little);
        count += 1;
    }
    try std.testing.expectEqual(@as(usize, 2), count);
    try std.testing.expectEqual(@as(u32, 16), std.mem.readInt(u32, info[0..4], .little) & 1023);
    std.mem.writeInt(u16, info[4..6], 2, .little);
    const deflate = @import("../../compression/raw_deflate.zig").encodeStored;
    const encoded_info = try deflate(a, info, 4_000_000);
    defer a.free(encoded_info);
    const encoded_first = try deflate(a, if (first_restarts) first else raw, 4_000_000);
    defer a.free(encoded_first);
    const continued = if (second_restarts) null else try continueFixtureNumbers(raw);
    defer if (continued) |bytes| a.free(bytes);
    const encoded_second = try deflate(a, continued orelse first, 4_000_000);
    defer a.free(encoded_second);
    const writer = @import("../../cfb/writer.zig");
    const old = try source.file.toNodes(a);
    defer a.free(old);
    const nodes = try a.alloc(writer.Node, old.len + 1);
    defer a.free(nodes);
    @memcpy(nodes[0..old.len], old);
    const doc = try source.file.nodeIndex((try source.file.findExact("/DocInfo")).?);
    const body = try source.file.nodeIndex((try source.file.findExact("/BodyText")).?);
    const section = try source.file.nodeIndex((try source.file.findExact("/BodyText/Section0")).?);
    nodes[doc].content = encoded_info;
    nodes[section].content = encoded_first;
    nodes[old.len] = .{ .name = "Section1", .parent = @intCast(body), .content = encoded_second };
    return writer.write(a, nodes, .{});
}

// The source fixture has two footnotes and two endnotes. A continued copy
// stores 3 and 4 for each kind in both the reference and the body auto-number.
fn continueFixtureNumbers(raw: []const u8) ![]u8 {
    const result = try a.dupe(u8, raw);
    errdefer a.free(result);
    const rules = @import("../body/control_rules.zig");
    var it = RecordIterator.init(result, .{});
    var references: usize = 0;
    var automatic: usize = 0;
    while (try it.next()) |record| {
        if (record.tag != 71 or record.payload.len < 4) continue;
        const offset = record.offset + record.raw.len - record.payload.len;
        const id = std.mem.readInt(u32, result[offset..][0..4], .little);
        if (id == rules.id("fn  ") or id == rules.id("en  ")) {
            const number = result[offset + 4 ..][0..4];
            std.mem.writeInt(u32, number, std.mem.readInt(u32, number, .little) + 2, .little);
            references += 1;
        } else if (id == rules.id("atno")) {
            const kind = result[offset + 4] & 15;
            if (kind != 1 and kind != 2) continue;
            const number = result[offset + 8 ..][0..2];
            std.mem.writeInt(u16, number, std.mem.readInt(u16, number, .little) + 2, .little);
            automatic += 1;
        }
    }
    try std.testing.expectEqual(@as(usize, 4), references);
    try std.testing.expectEqual(@as(usize, 4), automatic);
    return result;
}

test "HWP5 note fragment manages independent numbering in actual two-section CFB" {
    const fixture = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(fixture);
    const Edit = @import("style_preservation.zig");
    const History = @import("editor_history.zig").History;
    for ([_]struct { bool, bool }{ .{ true, false }, .{ true, true }, .{ false, true } }) |policy| {
        const second_restarts = policy[1];
        const input = try restartingSections(fixture, policy[0], second_restarts);
        defer a.free(input);
        const session = try Edit.Session.open(a, input);
        defer session.close();
        var history = try History.initV2(a, session, .{});
        defer history.deinit();
        if (!second_restarts) {
            const notes = try session.noteSources(a, 1);
            defer a.free(notes);
            try std.testing.expectEqual(@as(usize, 4), notes.len);
            for (notes, [_]u32{ 3, 4, 3, 4 }) |note, number| try std.testing.expectEqual(number, note.number);
        }
        for (0..2) |section| {
            const source = try session.currentSourceParagraphReference(section, 0);
            const remove: Edit.Command = .{ .delete_note = .{ .section = section, .anchor = .{ .host = source.source.host, .unit = 20 } } };
            if (!second_restarts) {
                if (section == 0) {
                    try std.testing.expect(try history.apply(session, remove));
                    const saved = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                    defer a.free(saved);
                    const reopened = try Edit.Session.open(a, saved);
                    defer reopened.close();
                    const notes = try reopened.noteSources(a, 1);
                    defer a.free(notes);
                    for (notes, [_]u32{ 2, 3, 3, 4 }) |entry, number|
                        try std.testing.expectEqual(number, entry.number);
                    try std.testing.expect(try history.undo(session));
                    try std.testing.expect(try history.redo(session));
                    const redone = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                    defer a.free(redone);
                    try std.testing.expectEqualSlices(u8, saved, redone);
                    try std.testing.expect(try history.undo(session));

                    const caret = try session.currentSourceParagraphReference(section, 0);
                    try std.testing.expect(try history.apply(session, .{ .insert_note = .{
                        .section = section,
                        .anchor = .{ .host = caret.source.host, .unit = 20 },
                        .kind = .footnote,
                        .body = "연속 각주",
                        .paragraph_shape = 0,
                        .character_shape = 0,
                        .style = 0,
                    } }));
                    const inserted = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                    defer a.free(inserted);
                    const inserted_session = try Edit.Session.open(a, inserted);
                    defer inserted_session.close();
                    const inserted_notes = try inserted_session.noteSources(a, 1);
                    defer a.free(inserted_notes);
                    for (inserted_notes, [_]u32{ 4, 5, 3, 4 }) |entry, number|
                        try std.testing.expectEqual(number, entry.number);
                    try std.testing.expect(try history.undo(session));
                    try std.testing.expect(try history.redo(session));
                    const reinserted = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                    defer a.free(reinserted);
                    try std.testing.expectEqualSlices(u8, inserted, reinserted);
                    try std.testing.expect(try history.undo(session));
                } else {
                    try std.testing.expect(try history.apply(session, remove));
                    const remaining = try session.noteSources(a, 1);
                    defer a.free(remaining);
                    for (remaining, [_]u32{ 3, 3, 4 }) |entry, number|
                        try std.testing.expectEqual(number, entry.number);
                    try std.testing.expect(try history.undo(session));

                    const caret = try session.currentSourceParagraphReference(section, 0);
                    try std.testing.expect(try history.apply(session, .{ .insert_note = .{
                        .section = section,
                        .anchor = .{ .host = caret.source.host, .unit = 20 },
                        .kind = .footnote,
                        .body = "이어받은 각주😀\r\n\n마지막 문단",
                        .paragraph_shape = 0,
                        .character_shape = 0,
                        .style = 0,
                    } }));
                    const bytes = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                    defer a.free(bytes);
                    const reopened = try Edit.Session.open(a, bytes);
                    defer reopened.close();
                    const notes = try reopened.noteSources(a, 1);
                    defer a.free(notes);
                    for (notes, [_]u32{ 3, 4, 5, 3, 4 }) |entry, number|
                        try std.testing.expectEqual(number, entry.number);
                    try std.testing.expectEqual(@as(usize, 3), notes[0].paragraph_count);
                    const flow = try reopened.paragraphFlow(a, 1);
                    defer a.free(flow);
                    const expected_body = [_][]const u16{
                        std.unicode.utf8ToUtf16LeStringLiteral(" 이어받은 각주😀\r"),
                        std.unicode.utf8ToUtf16LeStringLiteral("\r"),
                        std.unicode.utf8ToUtf16LeStringLiteral("마지막 문단\r"),
                    };
                    var owned: usize = 0;
                    for (flow) |entry| {
                        if ((entry.parent_node orelse continue) != notes[0].control_node) continue;
                        try std.testing.expect(owned < expected_body.len);
                        const body = try reopened.copyText(a, 1, entry.paragraph);
                        defer a.free(body);
                        try std.testing.expectEqualSlices(u8, std.mem.sliceAsBytes(expected_body[owned]), if (owned == 0) body[16..] else body);
                        owned += 1;
                    }
                    try std.testing.expectEqual(expected_body.len, owned);
                    const new_host = try session.currentSourceParagraphReference(1, notes[0].paragraph);
                    try std.testing.expect(try history.apply(session, .{ .delete_note = .{
                        .section = 1,
                        .anchor = .{ .host = new_host.source.host, .unit = notes[0].current_unit },
                    } }));
                    const remaining_after_remove = try session.noteSources(a, 1);
                    defer a.free(remaining_after_remove);
                    for (remaining_after_remove, [_]u32{ 3, 4, 3, 4 }) |entry, number|
                        try std.testing.expectEqual(number, entry.number);
                    try std.testing.expect(try history.undo(session));
                    const restored = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                    defer a.free(restored);
                    try std.testing.expectEqualSlices(u8, bytes, restored);
                    try std.testing.expect(try history.undo(session));
                }
                const unchanged = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
                defer a.free(unchanged);
                try std.testing.expectEqualSlices(u8, input, unchanged);
                continue;
            }

            try std.testing.expect(try history.apply(session, remove));
            const saved = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
            defer a.free(saved);
            const reopened = try Edit.Session.open(a, saved);
            defer reopened.close();
            const notes = try reopened.noteSources(a, section);
            defer a.free(notes);
            try std.testing.expectEqual(@as(usize, 3), notes.len);
            try std.testing.expectEqual(@as(u32, 1), notes[0].number);
            const untouched = try reopened.noteSources(a, 1 - section);
            defer a.free(untouched);
            try std.testing.expectEqual(@as(usize, 4), untouched.len);
            try std.testing.expectEqual(@as(u32, 2), untouched[1].number);
            const path = if (section == 0) "/BodyText/Section1" else "/BodyText/Section0";
            const File = @import("../../cfb/reader.zig").File;
            var old = try File.open(a, input, .{});
            defer old.deinit();
            var new = try File.open(a, saved, .{});
            defer new.deinit();
            try std.testing.expectEqualSlices(u8, try old.readStream(a, path), try new.readStream(a, path));
            try std.testing.expect(try history.undo(session));
            const undone = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
            defer a.free(undone);
            try std.testing.expectEqualSlices(u8, input, undone);
            const target = try session.currentSourceParagraphReference(section, 0);
            const create: Edit.Command = .{ .insert_note = .{
                .section = section,
                .anchor = .{ .host = target.source.host, .unit = 20 },
                .kind = .footnote,
                .body = "구역별 각주",
                .paragraph_shape = 0,
                .character_shape = 0,
                .style = 0,
            } };
            try std.testing.expect(try history.apply(session, create));
            const added = (try session.save(a, .{ .allow_stale_layout = true })).bytes;
            defer a.free(added);
            const added_session = try Edit.Session.open(a, added);
            defer added_session.close();
            const added_notes = try added_session.noteSources(a, section);
            defer a.free(added_notes);
            try std.testing.expectEqual(@as(usize, 5), added_notes.len);
            for (added_notes[0..3], 1..) |note, number| try std.testing.expectEqual(number, note.number);
            var added_file = try File.open(a, added, .{});
            defer added_file.deinit();
            try std.testing.expectEqualSlices(u8, try old.readStream(a, path), try added_file.readStream(a, path));
            try std.testing.expect(try history.undo(session));
        }
    }
}

test "HWP5 note fragment carries exact paired footnote numbers into a continued section" {
    const fixture = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(fixture);
    const input = try restartingSections(fixture, true, false);
    defer a.free(input);
    var source = try @import("../text_source.zig").Source.open(a, input);
    defer source.deinit();
    const original = try source.decodeSection(a, 1);
    defer a.free(original);
    const raw = try a.dupe(u8, original);
    defer a.free(raw);
    const numbering = @import("note_create_numbering.zig");
    try std.testing.expectError(error.UnsupportedNoteCreationNumbering, numbering.continueSequence(a, raw, modern, .footnote, .{ .before = 2, .after = 3 }));
    try std.testing.expectEqualSlices(u8, original, raw);
    const next = try numbering.continueSequence(a, raw, modern, .footnote, .{ .before = 3, .after = 4 });
    try std.testing.expectEqual(numbering.Sequence{ .before = 5, .after = 6 }, next);
    const other = try numbering.continueSequence(a, raw, modern, .endnote, .{ .before = 3, .after = 3 });
    try std.testing.expectEqual(numbering.Sequence{ .before = 5, .after = 5 }, other);
    _ = try numbering.continueSequence(a, raw, modern, .footnote, .{ .before = 4, .after = 3 });
    try std.testing.expectEqualSlices(u8, original, raw);
}

test "HWP5 note fragment preserves policy prefix and suffix through insertion and removal" {
    const fixture = try std.Io.Dir.cwd().readFileAlloc(std.testing.io, "legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp", a, .limited(4_000_000));
    defer a.free(fixture);
    var source = try @import("../text_source.zig").Source.open(a, fixture);
    defer source.deinit();
    const codes = @import("../body/control_rules.zig");
    const Writer = @import("note_create_section.zig");
    const Delete = @import("note_delete_section.zig");
    for ([_]@import("../body/note_control.zig").Kind{ .footnote, .endnote }, [_]u16{ 0x3010, '[' }, [_]u16{ 0x3011, 0 }) |kind, prefix, suffix| {
        const raw = try source.decodeSection(a, 0);
        defer a.free(raw);
        var it = RecordIterator.init(raw, .{});
        const shape_index: usize = if (kind == .footnote) 0 else 1;
        const control_id = if (kind == .footnote) codes.id("fn  ") else codes.id("en  ");
        var shapes: usize = 0;
        var references: usize = 0;
        var numbers: usize = 0;
        var mismatched_offset: usize = undefined;
        while (try it.next()) |record| {
            const offset = record.offset + record.raw.len - record.payload.len;
            const at: ?usize = switch (record.tag) {
                74 => blk: {
                    defer shapes += 1;
                    break :blk if (shapes == shape_index) offset + 6 else null;
                },
                71 => blk: {
                    const id = std.mem.readInt(u32, raw[offset..][0..4], .little);
                    if (id == control_id) {
                        references += 1;
                        break :blk offset + 8;
                    }
                    if (id == codes.id("atno") and raw[offset + 4] & 15 == shape_index + 1) {
                        numbers += 1;
                        mismatched_offset = offset + 12;
                        break :blk mismatched_offset;
                    }
                    break :blk null;
                },
                else => null,
            };
            if (at) |position| {
                std.mem.writeInt(u16, raw[position..][0..2], prefix, .little);
                std.mem.writeInt(u16, raw[position + 2 ..][0..2], suffix, .little);
            }
        }
        try std.testing.expectEqual(@as(usize, 2), shapes);
        try std.testing.expectEqual(@as(usize, 2), references);
        try std.testing.expectEqual(@as(usize, 2), numbers);
        var document = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{raw});
        defer document.deinit(a);
        const paragraph: usize = if (kind == .footnote) 0 else 3;
        const unit: u32 = if (kind == .footnote) 20 else 4;
        var opts = options();
        opts.kind = kind;
        var changed = (try Writer.writeNumbered(a, raw, modern, document.sections[0], paragraph, unit, opts, 128, 4_000_000, .document_start)).section;
        defer changed.deinit(a);
        var added = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{changed.raw});
        defer added.deinit(a);
        const sites = try @import("note_sources.zig").read(a, changed.raw, modern, added.sections[0].paragraphs);
        defer a.free(sites);
        var seen: u32 = 0;
        for (sites) |site| {
            if (site.kind != kind) continue;
            seen += 1;
            try std.testing.expectEqual(seen, site.number);
            try std.testing.expectEqual(prefix, site.prefix);
            try std.testing.expectEqual(suffix, site.suffix);
        }
        try std.testing.expectEqual(@as(u32, 3), seen);
        var removed = (try Delete.write(a, changed.raw, modern, added.sections[0], paragraph, unit, 128, 4_000_000, &.{})).section;
        defer removed.deinit(a);
        var restored = try @import("../model_projection.zig").fromDecodedSections(a, modern, &.{removed.raw});
        defer restored.deinit(a);
        const after = try @import("note_sources.zig").read(a, removed.raw, modern, restored.sections[0].paragraphs);
        defer a.free(after);
        for (after) |site| if (site.kind == kind) {
            try std.testing.expectEqual(prefix, site.prefix);
            try std.testing.expectEqual(suffix, site.suffix);
        };
        std.mem.writeInt(u16, raw[mismatched_offset..][0..2], 0, .little);
        try std.testing.expectError(error.UnsupportedNoteCreationNumbering, Writer.writeNumbered(a, raw, modern, document.sections[0], paragraph, unit, opts, 128, 4_000_000, .document_start));
    }
}
