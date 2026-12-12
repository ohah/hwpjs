const std = @import("std");
const editor = @import("hwpx/editor_session.zig");
const histories = @import("hwpx/editor_history.zig");
const deletion = @import("hwpx/drawing_delete.zig");
const drawing_owner = @import("hwpx/rectangle_display_host.zig");
const package = @import("hwpx/package.zig");
const publication = @import("hwpx/original_object_delete_package.zig");
const uri = @import("hwpx/document_xml.zig").paragraph_uri;
const a = std.testing.allocator;

fn load(comptime file: []const u8) ![]u8 {
    return std.Io.Dir.cwd().readFileAlloc(std.testing.io, "apps/docs/docs/public/editor/fixtures/" ++ file, a, .limited(8 * 1024 * 1024));
}

fn command(binding: *const deletion.Binding) histories.Command {
    return .{ .kind = .drawing_delete, .section = binding.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .drawing_delete = binding };
}

fn expectSave(s: *const editor.Session, expected: []const u8) !void {
    const bytes = try s.save();
    defer a.free(bytes);
    try std.testing.expectEqualSlices(u8, expected, bytes);
}

fn expectDrawingCount(s: *const editor.Session, expected: usize) !void {
    var count: usize = 0;
    for (s.sections[0].tree.elements) |element| {
        if (element.is(uri, "rect")) count += 1;
    }
    try std.testing.expectEqual(expected, count);
}

test "HWPX standalone drawing deletion manages bare and text-bearing rectangle owners" {
    inline for (.{ .{ "shaperect.hwpx", 31, 3 }, .{ "shaperect.hwpx", 52, 3 } }) |fixture| {
        const input = try load(fixture[0]);
        defer a.free(input);
        var session = try editor.open(a, input, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();

        const bound = try history.captureDrawingDelete(&session, a, 0, fixture[1]);
        var peer = try editor.open(a, input, .{});
        defer peer.deinit();
        peer.history_delta_managed = true;
        var peer_history = try histories.History.initV2(&peer, .{});
        defer peer_history.deinit();
        _ = try peer_history.captureDrawingDelete(&peer, a, 0, fixture[1]);
        try std.testing.expectError(error.StaleDrawingDeleteCapture, peer_history.apply(&peer, command(&bound)));
        try expectSave(&peer, input);

        try std.testing.expect(try history.apply(&session, command(&bound)));
        const removed = try session.save();
        defer a.free(removed);
        try expectDrawingCount(&session, fixture[2]);
        try std.testing.expectError(error.StaleDrawingDeleteCapture, history.apply(&session, command(&bound)));
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, input);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, removed);

        var reopened = try editor.open(a, removed, .{});
        defer reopened.deinit();
        try expectDrawingCount(&reopened, fixture[2]);
        try expectSave(&reopened, removed);
    }
}

test "HWPX standalone drawing deletion refuses nested group, locked, duplicate, protected-text, linked and field owners" {
    const grouped = try load("shapecontainer-2.hwpx");
    defer a.free(grouped);
    var group_session = try editor.open(a, grouped, .{});
    defer group_session.deinit();
    group_session.history_delta_managed = true;
    var group_history = try histories.History.initV2(&group_session, .{});
    defer group_history.deinit();
    const anchor = try drawing_owner.read(a, &group_session, 0, 41);
    try std.testing.expectEqual(@as(usize, 31), anchor.anchor_node);
    try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, group_history.captureDrawingDelete(&group_session, a, 0, 82));

    const input = try load("shaperect.hwpx");
    defer a.free(input);
    var document = try package.inspectDocument(a, input, .{});
    defer document.deinit(a);
    var tree = try document.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const node = tree.elements[52];
    const drawing = tree.sourceOf(52);
    const locked = try std.mem.replaceOwned(u8, a, drawing, "lock=\"0\"", "lock=\"1\"");
    defer a.free(locked);
    try std.testing.expect(!std.mem.eql(u8, locked, drawing));
    const doubled = try std.mem.concat(a, u8, &.{ drawing, drawing });
    defer a.free(doubled);
    const linked = try std.mem.replaceOwned(u8, a, drawing, "linkListNextIDRef=\"0\"", "linkListNextIDRef=\"9\"");
    defer a.free(linked);
    const protected = try std.mem.replaceOwned(u8, a, drawing, "<hp:subList ", "<hp:subList protect=\"1\" ");
    defer a.free(protected);
    const field = try std.mem.replaceOwned(u8, a, drawing, "</hp:t>", "</hp:t><hp:ctrl><hp:fieldBegin id=\"99\" type=\"CLICK_HERE\" editable=\"0\"/></hp:ctrl>");
    defer a.free(field);
    for ([_][]const u8{ linked, protected, field }) |candidate| {
        try std.testing.expect(!std.mem.eql(u8, drawing, candidate));
    }
    const entry = try publication.sectionEntry(&document, &tree, error.AmbiguousDrawingDeleteOwner);
    for ([_][]const u8{ locked, doubled, linked, protected, field }, [_]anyerror{ error.ProtectedDrawingDeleteOwner, error.AmbiguousDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner, error.ProtectedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner }) |replacement, expected| {
        const section = try @import("hwpx/xml_source_writer.zig").write(a, tree.source, &.{.{
            .start = node.start_tag.start,
            .end = node.end,
            .text = "",
            .serialized_xml = replacement,
        }}, 8 * 1024 * 1024);
        defer a.free(section);
        const modified = try @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = section }}, .{});
        defer a.free(modified);
        var session = try editor.open(a, modified, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        try std.testing.expectError(expected, history.captureDrawingDelete(&session, a, 0, 52));
        try expectSave(&session, modified);
    }
}

fn replaceDrawing(input: []const u8, index: usize, replacement: []const u8) ![]u8 {
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const node = tree.elements[index];
    const xml = try @import("hwpx/xml_source_writer.zig").write(a, tree.source, &.{.{
        .start = node.start_tag.start,
        .end = node.end,
        .text = "",
        .serialized_xml = replacement,
    }}, 8 * 1024 * 1024);
    defer a.free(xml);
    const index_in_zip = try publication.sectionEntry(&doc, &tree, error.AmbiguousDrawingDeleteOwner);
    return @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = index_in_zip, .bytes = xml }}, .{});
}

const ellipse_prefix = "<hp:ellipse id='9000' groupLevel='0' lock='0' intervalDirty='0' arcType='NORMAL' ";
const ellipse_points = "><hc:center x='60' y='50'/><hc:ax1 x='60' y='0'/><hc:ax2 x='120' y='50'/><hp:sz width='120' height='100' protect='0'/></hp:ellipse>";

test "HWPX standalone drawing deletion manages both public lines and an unlinked full ellipse" {
    const lines = try load("shapeline.hwpx");
    defer a.free(lines);
    const rect = try load("shaperect.hwpx");
    defer a.free(rect);
    const ellipse = try replaceDrawing(rect, 31, ellipse_prefix ++ "hasArcPr='0'" ++ ellipse_points);
    defer a.free(ellipse);

    for ([_]struct { bytes: []const u8, node: u32, tag: []const u8, peers: usize }{
        .{ .bytes = lines, .node = 31, .tag = "line", .peers = 1 },
        .{ .bytes = lines, .node = 48, .tag = "line", .peers = 1 },
        .{ .bytes = ellipse, .node = 31, .tag = "ellipse", .peers = 0 },
    }) |fixture| {
        var session = try editor.open(a, fixture.bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        const binding = try history.captureDrawingDelete(&session, a, 0, fixture.node);
        try std.testing.expect(try history.apply(&session, command(&binding)));
        const removed = try session.save();
        defer a.free(removed);
        var count: usize = 0;
        for (session.sections[0].tree.elements) |element| {
            if (element.is(uri, fixture.tag)) count += 1;
        }
        try std.testing.expectEqual(fixture.peers, count);
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, fixture.bytes);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, removed);
        var reopened = try editor.open(a, removed, .{});
        defer reopened.deinit();
        try expectSave(&reopened, removed);
    }

    const arc = try replaceDrawing(rect, 31, ellipse_prefix ++ "hasArcPr='1'" ++ ellipse_points);
    defer a.free(arc);
    var arc_session = try editor.open(a, arc, .{});
    defer arc_session.deinit();
    arc_session.history_delta_managed = true;
    var arc_history = try histories.History.initV2(&arc_session, .{});
    defer arc_history.deinit();
    try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, arc_history.captureDrawingDelete(&arc_session, a, 0, 31));
    try expectSave(&arc_session, arc);
}

test "HWPX standalone drawing deletion guards connector endpoints and handles extreme ellipse points" {
    const rect = try load("shaperect.hwpx");
    defer a.free(rect);
    const lines = try load("shapeline.hwpx");
    defer a.free(lines);
    const extreme = "hasArcPr='0'><hc:center x='-2147483648' y='-2147483648'/><hc:ax1 x='4294967295' y='-2147483648'/><hc:ax2 x='-2147483648' y='4294967295'/></hp:ellipse>";
    const extreme_doc = try replaceDrawing(rect, 31, ellipse_prefix ++ extreme);
    defer a.free(extreme_doc);
    const ellipse_link = try replaceDrawing(rect, 31, ellipse_prefix ++ "hasArcPr='0'" ++ ellipse_points ++ "<hp:connectLine><hp:startPt subjectIDRef='+0009000'/></hp:connectLine>");
    defer a.free(ellipse_link);
    const line_link = try replaceDrawing(lines, 48, "<hp:connectLine><hp:endPt subjectIDRef='01017951814'/></hp:connectLine>");
    defer a.free(line_link);
    const unrelated = try replaceDrawing(lines, 48, "<hp:connectLine><hp:endPt subjectIDRef='999'/></hp:connectLine>");
    defer a.free(unrelated);
    for ([_][]const u8{ extreme_doc, ellipse_link, line_link, unrelated }, [_]bool{ false, true, true, false }) |bytes, referenced| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        if (referenced) {
            try std.testing.expectError(error.ReferencedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 31));
            try expectSave(&session, bytes);
        } else {
            const binding = try history.captureDrawingDelete(&session, a, 0, 31);
            try std.testing.expect(try history.apply(&session, command(&binding)));
            try std.testing.expect(try history.undo(&session));
            try expectSave(&session, bytes);
        }
    }
}

test "HWPX standalone drawing deletion removes the original group as one managed edit" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    var s = try editor.open(a, input, .{});
    defer s.deinit();
    s.history_delta_managed = true;
    var history = try histories.History.initV2(&s, .{});
    defer history.deinit();
    for ([_]u32{ 61, 82 }) |node| {
        try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&s, a, 0, node));
    }
    const binding = try history.captureDrawingDelete(&s, a, 0, 31);
    try std.testing.expect(try history.apply(&s, command(&binding)));
    const edited = try s.save();
    defer a.free(edited);
    for (s.sections[0].tree.elements) |element| {
        try std.testing.expect(!element.is(uri, "rect") and !element.is(uri, "pic") and !element.is(uri, "container"));
    }
    try std.testing.expect(try history.undo(&s));
    try expectSave(&s, input);
    try std.testing.expect(try history.redo(&s));
    try expectSave(&s, edited);
    var reopened = try editor.open(a, edited, .{});
    defer reopened.deinit();
    try expectSave(&reopened, edited);
}

test "HWPX standalone drawing deletion refuses existing group children with locks or external references" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    var package_doc = try package.inspectDocument(a, input, .{});
    defer package_doc.deinit(a);
    var tree = try package_doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const locked_child = try std.mem.replaceOwned(u8, a, tree.sourceOf(94), "lock=\"0\"", "lock=\"1\"");
    defer a.free(locked_child);
    const locked = try replaceDrawing(input, 94, locked_child);
    defer a.free(locked);
    const foreign = try std.mem.concat(a, u8, &.{ tree.sourceOf(31), "<hp:connectLine><hp:endPt subjectIDRef='+01017951730'/></hp:connectLine>" });
    defer a.free(foreign);
    const attached = try replaceDrawing(input, 31, foreign);
    defer a.free(attached);
    const extension = try std.mem.concat(a, u8, &.{ tree.sourceOf(41), "<hp:newObject/>" });
    defer a.free(extension);
    const unknown = try replaceDrawing(input, 41, extension);
    defer a.free(unknown);
    const duplicate_root = try std.mem.concat(a, u8, &.{ tree.sourceOf(31), tree.sourceOf(31) });
    defer a.free(duplicate_root);
    const duplicate = try replaceDrawing(input, 31, duplicate_root);
    defer a.free(duplicate);
    for ([_][]const u8{ locked, attached, unknown, duplicate }, [_]anyerror{
        error.ProtectedDrawingDeleteOwner,
        error.ReferencedDrawingDeleteOwner,
        error.UnsupportedDrawingDeleteOwner,
        error.AmbiguousDrawingDeleteOwner,
    }) |bytes, expected| {
        var s = try editor.open(a, bytes, .{});
        defer s.deinit();
        s.history_delta_managed = true;
        var history = try histories.History.initV2(&s, .{});
        defer history.deinit();
        try std.testing.expectError(expected, history.captureDrawingDelete(&s, a, 0, 31));
        try expectSave(&s, bytes);
    }
}

test "HWPX standalone drawing deletion proves grouped line payload and connector isolation" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    const line_input = try load("shapeline.hwpx");
    defer a.free(line_input);
    var line_package = try package.inspectDocument(a, line_input, .{});
    defer line_package.deinit(a);
    var line_tree = try line_package.readSectionTree(a, 0, .{});
    defer line_tree.deinit(a);
    const grouped_line = try std.mem.replaceOwned(u8, a, line_tree.sourceOf(31), "groupLevel=\"0\"", "groupLevel=\"1\"");
    defer a.free(grouped_line);
    const with_line = try replaceDrawing(input, 41, grouped_line);
    defer a.free(with_line);
    var session = try editor.open(a, with_line, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 41));
    const binding = try history.captureDrawingDelete(&session, a, 0, 31);
    try std.testing.expect(try history.apply(&session, command(&binding)));
    const edited = try session.save();
    defer a.free(edited);
    for (session.sections[0].tree.elements) |element|
        try std.testing.expect(!element.is(uri, "line"));
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, with_line);
    try std.testing.expect(try history.redo(&session));
    try expectSave(&session, edited);
    var with_line_package = try package.inspectDocument(a, with_line, .{});
    defer with_line_package.deinit(a);
    var with_line_tree = try with_line_package.readSectionTree(a, 0, .{});
    defer with_line_tree.deinit(a);
    const foreign = try std.mem.concat(a, u8, &.{
        with_line_tree.sourceOf(31),
        "<hp:connectLine><hp:endPt subjectIDRef='+01017951814'/></hp:connectLine>",
    });
    defer a.free(foreign);
    const attached = try replaceDrawing(with_line, 31, foreign);
    defer a.free(attached);
    var protected = try editor.open(a, attached, .{});
    defer protected.deinit();
    protected.history_delta_managed = true;
    var protected_history = try histories.History.initV2(&protected, .{});
    defer protected_history.deinit();
    try std.testing.expectError(error.ReferencedDrawingDeleteOwner, protected_history.captureDrawingDelete(&protected, a, 0, 31));
    try expectSave(&protected, attached);
}

test "HWPX standalone drawing deletion proves grouped closed ellipse and rejects arcs and backlinks" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    const tag = "<hp:ellipse id='9000' instid='9001' groupLevel='1' lock='0' intervalDirty='0' arcType='NORMAL' ";
    const complete = try replaceDrawing(input, 41, tag ++ "hasArcPr='0'" ++ ellipse_points);
    defer a.free(complete);
    const arc = try replaceDrawing(input, 41, tag ++ "hasArcPr='1'" ++ ellipse_points);
    defer a.free(arc);
    var doc = try package.inspectDocument(a, complete, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const foreign = try std.mem.concat(a, u8, &.{
        tree.sourceOf(31), "<hp:connectLine><hp:startPt subjectIDRef='+0009001'/></hp:connectLine>",
    });
    defer a.free(foreign);
    const referenced = try replaceDrawing(complete, 31, foreign);
    defer a.free(referenced);
    for ([_][]const u8{ complete, arc, referenced }, [_]?anyerror{ null, error.UnsupportedDrawingDeleteOwner, error.ReferencedDrawingDeleteOwner }) |bytes, expected| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 41));
        if (expected) |err| {
            try std.testing.expectError(err, history.captureDrawingDelete(&session, a, 0, 31));
            try expectSave(&session, bytes);
        } else {
            const lease = try history.captureDrawingDelete(&session, a, 0, 31);
            try std.testing.expect(try history.apply(&session, command(&lease)));
            for (session.sections[0].tree.elements) |element|
                try std.testing.expect(!element.is(uri, "ellipse"));
            const edited = try session.save();
            defer a.free(edited);
            try std.testing.expect(try history.undo(&session));
            try expectSave(&session, bytes);
            try std.testing.expect(try history.redo(&session));
            try expectSave(&session, edited);
        }
    }
}

test "HWPX standalone drawing deletion guards grouped polygon contours and external references" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    const polygon = "<hp:polygon id='9200' instid='9201' groupLevel='1' lock='0'><hc:pt x='0' y='0'/><hc:pt x='100' y='0'/><hc:pt x='50' y='100'/>";
    const closed = try replaceDrawing(input, 41, polygon ++ "<hc:pt x='0' y='0'/></hp:polygon>");
    defer a.free(closed);
    const outline = "<hp:lineShape color='#123456' width='90' style='SOLID' endCap='FLAT'/>";
    const open = try replaceDrawing(input, 41, polygon ++ outline ++ "</hp:polygon>");
    defer a.free(open);
    const no_stroke = try replaceDrawing(input, 41, polygon ++ "</hp:polygon>");
    defer a.free(no_stroke);
    const filled = try replaceDrawing(input, 41, polygon ++ outline ++ "<hc:fillBrush><hc:winBrush faceColor='#FEDCBA' hatchColor='#000000' alpha='0'/></hc:fillBrush></hp:polygon>");
    defer a.free(filled);
    var doc = try package.inspectDocument(a, open, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const xml = try std.mem.concat(a, u8, &.{ tree.sourceOf(31), "<hp:connectLine><hp:startPt subjectIDRef='+0009201'/></hp:connectLine>" });
    defer a.free(xml);
    const referenced = try replaceDrawing(open, 31, xml);
    defer a.free(referenced);
    for ([_][]const u8{ closed, open, no_stroke, filled, referenced }, [_]?anyerror{ null, null, null, null, error.ReferencedDrawingDeleteOwner }) |bytes, expected| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 41));
        if (expected) |err| {
            try std.testing.expectError(err, history.captureDrawingDelete(&session, a, 0, 31));
        } else {
            const lease = try history.captureDrawingDelete(&session, a, 0, 31);
            try std.testing.expect(try history.apply(&session, command(&lease)));
            for (session.sections[0].tree.elements) |element|
                try std.testing.expect(!element.is(uri, "polygon"));
            try std.testing.expect(try history.undo(&session));
        }
        try expectSave(&session, bytes);
    }
}

test "HWPX standalone drawing deletion qualifies grouped curve source and owned plain text" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    const open = "<hp:curve id='9300' instid='9301' groupLevel='1' lock='0'>";
    const segs = "<hp:seg type='CURVE' x1='0' y1='0' x2='720' y2='700'/><hp:seg type='CURVE' x1='720' y1='700' x2='0' y2='1400'/>";
    const text_open = "<hp:drawText><hp:subList";
    const text_tail = "><hp:p id='3000' paraPrIDRef='1' styleIDRef='0'><hp:run charPrIDRef='0'><hp:t>곡선 글</hp:t>";
    const text_close = "</hp:run></hp:p></hp:subList></hp:drawText>";
    const close = "</hp:curve>";
    const positive = try replaceDrawing(input, 41, open ++ segs ++ text_open ++ text_tail ++ text_close ++ close);
    defer a.free(positive);
    const linked = try replaceDrawing(input, 41, open ++ segs ++ text_open ++ " linkListNextIDRef='9'" ++ text_tail ++ text_close ++ close);
    defer a.free(linked);
    const field = try replaceDrawing(input, 41, open ++ segs ++ text_open ++ text_tail ++ "<hp:ctrl><hp:fieldBegin type='CLICK_HERE' id='44'/></hp:ctrl>" ++ text_close ++ close);
    defer a.free(field);
    const bad_kind = try replaceDrawing(input, 41, open ++ "<hp:seg type='OPAQUE' x1='0' y1='0' x2='50' y2='20'/>" ++ close);
    defer a.free(bad_kind);
    const discontinuous = try replaceDrawing(input, 41, open ++ segs ++ "<hp:seg type='CURVE' x1='42' y1='0' x2='50' y2='20'/>" ++ close);
    defer a.free(discontinuous);
    const incomplete = try replaceDrawing(input, 41, open ++ "<hp:seg type='LINE' x1='0' y1='0' x2='50'/>" ++ close);
    defer a.free(incomplete);
    var doc = try package.inspectDocument(a, positive, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const external = try std.mem.concat(a, u8, &.{ tree.sourceOf(31), "<hp:connectLine><hp:endPt subjectIDRef='+0009301'/></hp:connectLine>" });
    defer a.free(external);
    const referenced = try replaceDrawing(positive, 31, external);
    defer a.free(referenced);

    for ([_][]const u8{ positive, linked, field, bad_kind, discontinuous, incomplete, referenced }, [_]?anyerror{
        null,                                error.UnsupportedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner,
        error.UnsupportedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner, error.ReferencedDrawingDeleteOwner,
    }) |bytes, refusal| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 41));
        if (refusal) |err| {
            try std.testing.expectError(err, history.captureDrawingDelete(&session, a, 0, 31));
            try expectSave(&session, bytes);
            continue;
        }
        const lease = try history.captureDrawingDelete(&session, a, 0, 31);
        try std.testing.expect(try history.apply(&session, command(&lease)));
        const edited = try session.save();
        defer a.free(edited);
        for (session.sections[0].tree.elements) |element| try std.testing.expect(!element.is(uri, "curve"));
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, bytes);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try expectSave(&reopened, edited);
    }
}

fn attachGroupCaption(input: []const u8, node: usize, caption: []const u8) ![]u8 {
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const raw = tree.sourceOf(node);
    const end = std.mem.lastIndexOf(u8, raw, "</hp:container>") orelse return error.ExpectedGroupFixture;
    const successor = try std.mem.concat(a, u8, &.{ raw[0..end], caption, raw[end..] });
    defer a.free(successor);
    return replaceDrawing(input, node, successor);
}

test "HWPX standalone drawing deletion admits root and nested owned plain group captions" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    const caption = "<hp:caption side='BOTTOM' fullSz='0' width='8504' gap='850' lastWidth='8504'>";
    const list = " id='' textDirection='HORIZONTAL' lineWrap='BREAK' vertAlign='TOP' hasTextRef='0' hasNumRef='0'>";
    const text = "<hp:p id='19321' paraPrIDRef='12' styleIDRef='0'><hp:run charPrIDRef='5'><hp:t>캡션검증</hp:t>";
    const close = "</hp:run></hp:p></hp:subList></hp:caption>";
    const plain = caption ++ "<hp:subList" ++ list ++ text ++ close;
    const root = try attachGroupCaption(input, 31, plain);
    defer a.free(root);
    const nested = try attachGroupCaption(input, 82, plain);
    defer a.free(nested);
    const vertical = try attachGroupCaption(input, 82, caption ++ "<hp:subList id='' textDirection='VERTICAL' lineWrap='BREAK' vertAlign='TOP'>" ++ text ++ close);
    defer a.free(vertical);
    const linked = try attachGroupCaption(input, 82, caption ++ "<hp:subList linkListNextIDRef='6'" ++ list ++ text ++ close);
    defer a.free(linked);
    const field = try attachGroupCaption(input, 82, caption ++ "<hp:subList" ++ list ++ text ++ "<hp:ctrl><hp:fieldBegin type='CLICK_HERE' id='42'/></hp:ctrl>" ++ close);
    defer a.free(field);
    const autonumber = try attachGroupCaption(input, 82, caption ++ "<hp:subList" ++ list ++ text ++ "<hp:ctrl><hp:autoNum num='1' numType='PICTURE'/></hp:ctrl>" ++ close);
    defer a.free(autonumber);
    const locked = try attachGroupCaption(input, 82, "<hp:caption lock='1' side='BOTTOM' fullSz='0' width='8504' gap='850' lastWidth='8504'><hp:subList" ++ list ++ text ++ close);
    defer a.free(locked);
    const duplicate = try attachGroupCaption(input, 82, plain ++ plain);
    defer a.free(duplicate);
    for ([_][]const u8{ root, nested, vertical, linked, field, autonumber, locked, duplicate }, [_]?anyerror{
        null,
        null,
        null,
        error.UnsupportedDrawingDeleteOwner,
        error.UnsupportedDrawingDeleteOwner,
        error.UnsupportedDrawingDeleteOwner,
        error.ProtectedDrawingDeleteOwner,
        error.DuplicateTableCaptionChild,
    }) |bytes, refusal| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        if (refusal) |err| {
            try std.testing.expectError(err, history.captureDrawingDelete(&session, a, 0, 31));
            try expectSave(&session, bytes);
            continue;
        }
        const bindings = try @import("hwpx/container_caption_bindings.zig").read(a, &session, 0);
        defer a.free(bindings);
        try std.testing.expectEqual(@as(usize, 1), bindings.len);
        try std.testing.expectEqual(@as(usize, if (bytes.ptr == root.ptr) 31 else 82), bindings[0].owner.container_node);
        const lease = try history.captureDrawingDelete(&session, a, 0, 31);
        try std.testing.expect(try history.apply(&session, command(&lease)));
        const edited = try session.save();
        defer a.free(edited);
        for (session.sections[0].tree.elements) |element| try std.testing.expect(!element.is(uri, "caption"));
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, bytes);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try expectSave(&reopened, edited);
    }
}

fn appendTestSectionParagraph(input: []const u8, paragraph: []const u8) ![]u8 {
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const at = tree.elements[0].end_tag.?.start;
    const xml = try std.mem.concat(a, u8, &.{ tree.source[0..at], paragraph, tree.source[at..] });
    defer a.free(xml);
    const entry = try publication.sectionEntry(&doc, &tree, error.AmbiguousDrawingDeleteOwner);
    return @import("zip/replace_writer.zig").write(a, input, &.{.{ .entry_index = entry, .bytes = xml }}, .{});
}

test "HWPX standalone drawing deletion preserves explicit peer numbers and fences numbered caption references" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    const caption = "<hp:caption side='BOTTOM' fullSz='0' width='8504' gap='850' lastWidth='8504'><hp:subList id='' textDirection='HORIZONTAL' lineWrap='BREAK' vertAlign='TOP'><hp:p id='19321' paraPrIDRef='12' styleIDRef='0'><hp:run charPrIDRef='5'>";
    const format = "<hp:autoNumFormat type='DIGIT' userChar='' prefixChar='' suffixChar='.' supscript='0'/>";
    const start = "<hp:ctrl><hp:autoNum num='1' numType='PICTURE'>";
    const end = "</hp:autoNum></hp:ctrl>";
    const close = "<hp:t>그룹</hp:t></hp:run></hp:p></hp:subList></hp:caption>";
    const with_caption = try attachGroupCaption(input, 82, caption ++ start ++ format ++ end ++ close);
    defer a.free(with_caption);
    const peer = "<hp:p id='19322' paraPrIDRef='12' styleIDRef='0'><hp:run charPrIDRef='5'><hp:ctrl><hp:autoNum num='2' numType='PICTURE'>" ++ format ++ end ++ "<hp:t>남은 번호</hp:t></hp:run></hp:p>";
    const numbered = try appendTestSectionParagraph(with_caption, peer);
    defer a.free(numbered);
    const crossref = "<hp:p id='19323' paraPrIDRef='12' styleIDRef='0'><hp:run charPrIDRef='5'><hp:ctrl><hp:fieldBegin id='551' type=' cr&#111;sSrEf ' editable='0' fieldid='552'/></hp:ctrl><hp:t>1.</hp:t><hp:ctrl><hp:fieldEnd beginIDRef='551' fieldid='552'/></hp:ctrl></hp:run></hp:p>";
    const referenced = try appendTestSectionParagraph(numbered, crossref);
    defer a.free(referenced);
    const plain_referenced = try appendTestSectionParagraph(input, crossref);
    defer a.free(plain_referenced);
    const wrong_kind = try attachGroupCaption(input, 82, caption ++ "<hp:ctrl><hp:autoNum num='1' numType='TABLE'>" ++ format ++ end ++ close);
    defer a.free(wrong_kind);
    const unknown = try attachGroupCaption(input, 82, caption ++ "<hp:ctrl><hp:autoNum num='1' numType='PICTURE' future='yes'>" ++ format ++ end ++ close);
    defer a.free(unknown);
    const restart = try attachGroupCaption(input, 82, caption ++ "<hp:ctrl><hp:newNum num='1' numType='PICTURE'/></hp:ctrl>" ++ close);
    defer a.free(restart);
    for ([_][]const u8{ numbered, referenced, plain_referenced, wrong_kind, unknown, restart }, [_]?anyerror{
        null, error.ReferencedDrawingDeleteOwner, null, error.UnsupportedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner,
    }) |bytes, refusal| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        if (refusal) |err| {
            try std.testing.expectError(err, history.captureDrawingDelete(&session, a, 0, 31));
            try expectSave(&session, bytes);
            continue;
        }
        const lease = try history.captureDrawingDelete(&session, a, 0, 31);
        try std.testing.expect(try history.apply(&session, command(&lease)));
        const edited = try session.save();
        defer a.free(edited);
        if (bytes.ptr == numbered.ptr) {
            const source = session.sections[0].tree.source;
            try std.testing.expect(std.mem.indexOf(u8, source, peer) != null);
            try std.testing.expect(std.mem.indexOf(u8, source, start) == null);
        }
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, bytes);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try expectSave(&reopened, edited);
    }
}

test "HWPX standalone drawing deletion includes public textbox caption and keeps outside references" {
    const input = try load("textbox.hwpx");
    defer a.free(input);
    var doc = try package.inspectDocument(a, input, .{});
    defer doc.deinit(a);
    var tree = try doc.readSectionTree(a, 0, .{});
    defer tree.deinit(a);
    const rect = tree.sourceOf(31);
    const caption = tree.sourceOf(58);
    try std.testing.expect(std.mem.indexOf(u8, caption, "num=\"1\" numType=\"PICTURE\"") != null);
    const external = try std.mem.concat(a, u8, &.{ rect, "<hp:connectLine><hp:endPt subjectIDRef='+01017952105'/></hp:connectLine>" });
    defer a.free(external);
    const connector = try replaceDrawing(input, 31, external);
    defer a.free(connector);
    const crossref = try appendTestSectionParagraph(input, "<hp:p id='41' paraPrIDRef='1' styleIDRef='0'><hp:run charPrIDRef='0'><hp:ctrl><hp:fieldBegin id='551' type='CROSSREF' editable='0' fieldid='552'/></hp:ctrl><hp:t>1.</hp:t><hp:ctrl><hp:fieldEnd beginIDRef='551' fieldid='552'/></hp:ctrl></hp:run></hp:p>");
    defer a.free(crossref);
    const modified = try std.mem.replaceOwned(u8, a, caption, "linkListNextIDRef=\"0\"", "linkListNextIDRef=\"7\"");
    defer a.free(modified);
    try std.testing.expect(!std.mem.eql(u8, modified, caption));
    const unsafe = try replaceDrawing(input, 58, modified);
    defer a.free(unsafe);
    for ([_][]const u8{ input, connector, crossref, unsafe }, [_]?anyerror{
        null, error.ReferencedDrawingDeleteOwner, error.ReferencedDrawingDeleteOwner, error.UnsupportedDrawingDeleteOwner,
    }) |bytes, refusal| {
        var session = try editor.open(a, bytes, .{});
        defer session.deinit();
        session.history_delta_managed = true;
        var history = try histories.History.initV2(&session, .{});
        defer history.deinit();
        if (refusal) |err| {
            try std.testing.expectError(err, history.captureDrawingDelete(&session, a, 0, 31));
            try expectSave(&session, bytes);
            continue;
        }
        try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 58));
        const lease = try history.captureDrawingDelete(&session, a, 0, 31);
        try std.testing.expect(try history.apply(&session, command(&lease)));
        for (session.sections[0].tree.elements) |element| {
            try std.testing.expect(!element.is(uri, "rect") and !element.is(uri, "drawText") and !element.is(uri, "caption"));
        }
        const edited = try session.save();
        defer a.free(edited);
        try std.testing.expect(try history.undo(&session));
        try expectSave(&session, bytes);
        try std.testing.expect(try history.redo(&session));
        try expectSave(&session, edited);
        var reopened = try editor.open(a, edited, .{});
        defer reopened.deinit();
        try expectSave(&reopened, edited);
    }
    const multi = try load("multicolumns-in-common-controls.hwpx");
    defer a.free(multi);
    var session = try editor.open(a, multi, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 69));
    try expectSave(&session, multi);
}

test "HWPX standalone drawing deletion preserves the root when removing its direct rectangle" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const original = &session.sections[0].tree;
    const rect = original.elements[41];
    const expected = try std.mem.concat(a, u8, &.{ original.source[0..rect.start_tag.start], original.source[rect.end..] });
    defer a.free(expected);
    const binding = try history.captureDrawingDelete(&session, a, 0, 41);
    try std.testing.expect(try history.apply(&session, command(&binding)));
    try std.testing.expectEqualSlices(u8, expected, session.sections[0].tree.source);
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, input);
}

test "HWPX standalone drawing deletion uses nested textbox instance while preserving the peer ID" {
    const input = try load("shapecontainer-2.hwpx");
    defer a.free(input);
    var session = try editor.open(a, input, .{});
    defer session.deinit();
    session.history_delta_managed = true;
    var history = try histories.History.initV2(&session, .{});
    defer history.deinit();
    const original = &session.sections[0].tree;
    const rect = original.elements[94];
    const expected = try std.mem.concat(a, u8, &.{ original.source[0..rect.start_tag.start], original.source[rect.end..] });
    defer a.free(expected);
    const binding = try history.captureDrawingDelete(&session, a, 0, 94);
    try std.testing.expect(try history.apply(&session, command(&binding)));
    try std.testing.expectEqualSlices(u8, expected, session.sections[0].tree.source);
    try std.testing.expectError(error.UnsupportedDrawingDeleteOwner, history.captureDrawingDelete(&session, a, 0, 94));
    try std.testing.expect(try history.undo(&session));
    try expectSave(&session, input);
}
