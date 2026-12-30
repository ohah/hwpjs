//! HWP 5.0 문서를 HWPX 꾸러미로 바꾼다. 한글이 같은 문서를 HWPX로 저장한 모습을 따르고,
//! 옮기지 못한 것은 목록으로 돌려준다. docs/hwp-to-hwpx.md에 대응을 적는다.
const std = @import("std");
const Out = @import("xml_out.zig").Out;
const Losses = @import("losses.zig").Losses;
const package = @import("package.zig");
const Source = @import("../hwp5/text_source.zig").Source;
const Table = @import("doc_info.zig").Table;
const BinData = @import("../hwp5/docinfo/bin_data.zig").BinData;
const body = @import("body.zig");

pub const Converted = struct {
    a: std.mem.Allocator,
    bytes: []u8,
    /// 옮기지 못한 것의 JSON 목록.
    losses: []u8,
    pub fn deinit(self: *Converted) void {
        self.a.free(self.bytes);
        self.a.free(self.losses);
        self.* = undefined;
    }
};
pub const max_output = 512 * 1024 * 1024;

pub fn hwpx(a: std.mem.Allocator, input: []const u8) !Converted {
    return exportHwpx(a, input, null);
}

pub const ExpectedWarning = struct { kind: @import("losses.zig").Kind, count: usize };

pub fn exportHwpx(a: std.mem.Allocator, input: []const u8, expected: ?ExpectedWarning) !Converted {
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var source = try Source.openReadOnly(a, input);
    defer source.deinit();
    // 배포용 문서를 풀어 저장하면 만든 사람이 막은 것이 풀린다.
    if (source.header.has(.distribution)) return error.DistributionDocument;
    var losses: Losses = .{ .a = a };
    defer losses.deinit();
    const version = source.header.version();
    const info = try source.decodeDocInfo(scratch, 64 * 1024 * 1024);
    var table = try Table.read(scratch, info, version, &losses);
    table.tracking.enabled = source.header.has(.track_changes);
    table.tracking.checkCounts(table.mappings);
    const options = @import("tracking_options.zig");
    var stale_descriptor = false;
    if (try source.file.findExact("/" ++ options.descriptor_name)) |index| {
        const item = source.file.entries[index];
        table.track_descriptor = item.kind == 2 and options.matchesDescriptor(item.content, &table.tracking);
        stale_descriptor = !table.track_descriptor;
    }
    if (stale_descriptor or table.tracking.invalid or table.tracking.hasHistory()) try losses.add(.tracked_change);
    var shared: body.Shared = .{ .a = scratch, .table = &table, .losses = &losses, .source = &source, .ole = try scratch.alloc(bool, table.binaries.items.len) };
    if (try stream(scratch, &source, @import("inline_shadow.zig").path)) |bytes| {
        shared.inline_shadows.load(scratch, bytes) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => try losses.add(.formatting),
        };
    }
    defer shared.memos.deinit(a);
    @memset(shared.ole, false);

    var parts: std.ArrayList(Part) = .empty;
    defer for (parts.items) |*part| part.out.deinit();
    try parts.append(scratch, .{ .name = "Contents/header.xml", .out = .{ .a = a } });
    for (0..source.section_count) |index| {
        const bytes = try source.decodeSection(a, index);
        // 바탕쪽의 글은 구역의 바이트를 빌리지 않는다.
        defer a.free(bytes);
        var tree = try @import("../hwp5/edit/source_tree.zig").parse(a, bytes, version, .{});
        defer tree.deinit(a);
        losses.section = @intCast(index);
        try parts.append(scratch, .{ .name = try std.fmt.allocPrint(scratch, "Contents/section{d}.xml", .{index}), .out = .{ .a = a } });
        try body.Writer.section(&shared, &parts.items[parts.items.len - 1].out, &tree);
    }
    losses.section = null;
    const fonts = @import("embedded_fonts.zig");
    if (try source.file.findExact("/" ++ fonts.stream_name)) |entry| {
        table.embedded = fonts.Fonts.read(scratch, source.file.entries[entry].content, &table) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => blk: {
                try losses.add(.formatting);
                break :blk .{};
            },
        };
    }
    try @import("header.zig").write(&parts.items[0].out, &table, source.section_count, &losses);
    for (shared.masters.items, 0..) |master, index| try parts.append(scratch, .{ .name = try std.fmt.allocPrint(scratch, "Contents/masterpage{d}.xml", .{index}), .out = .{ .a = a, .list = try copy(a, master.list.items) } });

    if (source.header.has(.history) and try source.file.findExact("/DocHistory") != null) try losses.add(.history);
    if (try source.file.findExact("/XMLTemplate/Schema") != null) try losses.add(.xml_template);
    const script = try scripts(scratch, &source, &losses);
    const binaries = try collect(scratch, &source, &table, shared.ole, &losses);

    var content: Out = .{ .a = scratch };
    try package.content(&content, try summary(scratch, &source), binaries, shared.masters.items.len, source.section_count, if (script) |pair| pair else .{ "", "" });
    var settings: Out = .{ .a = scratch };
    const caret: [3]u32 = if (table.properties) |value| .{ value.caret_list, value.caret_paragraph, value.caret_character } else .{ 0, 0, 0 };
    var binding = @import("tracking_records.zig").Binding{};
    if (table.tracking.needed() and table.tracking.hasHistory()) {
        for (parts.items[0 .. 1 + source.section_count]) |part| binding.part(part.out.list.items);
    }
    try package.settings(&settings, caret, table.print_settings, &table.tracking, binding, &shared.presentation);
    var rdf: Out = .{ .a = scratch };
    try package.rdf(&rdf, source.section_count);

    const Entry = @import("../zip/deflate_writer.zig").Source;
    var entries: std.ArrayList(Entry) = .empty;
    try entries.append(scratch, .{ .name = "mimetype", .bytes = "application/hwp+zip", .store = true });
    try entries.append(scratch, .{ .name = "version.xml", .bytes = @import("../model/authored_hwpx_profile.zig").version_xml });
    for (parts.items) |part| try entries.append(scratch, .{ .name = part.name, .bytes = part.out.list.items });
    for (binaries) |row| if (row.bytes.len != 0) try entries.append(scratch, .{ .name = row.path, .bytes = row.bytes, .store = packedPicture(row.path) });
    for (shared.charts.items, 1..) |xml, index| try entries.append(scratch, .{ .name = try std.fmt.allocPrint(scratch, "Chart/chart{d}.xml", .{index}), .bytes = xml });
    if (script) |parts_of_script| for ([_][]const u8{ "Scripts/headerScripts.js", "Scripts/sourceScripts.js" }, parts_of_script) |name, bytes| {
        if (bytes.len != 0) try entries.append(scratch, .{ .name = name, .bytes = bytes });
    };
    try entries.append(scratch, .{ .name = "Preview/PrvText.txt", .bytes = try preview(scratch, &source) });
    if (try stream(scratch, &source, "/PrvImage")) |image| if (std.mem.startsWith(u8, image, "\x89PNG")) try entries.append(scratch, .{ .name = "Preview/PrvImage.png", .bytes = image, .store = true });
    try entries.append(scratch, .{ .name = "settings.xml", .bytes = settings.list.items });
    try entries.append(scratch, .{ .name = "META-INF/container.rdf", .bytes = rdf.list.items });
    try entries.append(scratch, .{ .name = "Contents/content.hpf", .bytes = content.list.items });
    try entries.append(scratch, .{ .name = "META-INF/container.xml", .bytes = package.container });
    try entries.append(scratch, .{ .name = "META-INF/manifest.xml", .bytes = package.manifest });
    const bytes = try @import("../zip/deflate_writer.zig").write(a, entries.items, max_output);
    errdefer a.free(bytes);
    if (expected) |warning| {
        const rows = losses.rows.items;
        if (rows.len != 1 or rows[0].kind != warning.kind or rows[0].count != warning.count) return error.UnexpectedRoundTripLoss;
        if (warning.kind == .unknown_field and !losses.singleUnclosedClick()) return error.UnexpectedRoundTripLoss;
    } else if (losses.singleUnclosedClick()) {
        losses.verified_unclosed_click = @import("unclosed_click.zig").verifyExport(a, bytes) catch |err| switch (err) {
            error.OutOfMemory => return err,
            else => false,
        };
    }
    return .{ .a = a, .bytes = bytes, .losses = try losses.json() };
}
fn packedPicture(path: []const u8) bool {
    for ([_][]const u8{ ".jpg", ".jpeg", ".png", ".gif" }) |extension| if (std.mem.endsWith(u8, path, extension)) return true;
    return false;
}
const Part = struct { name: []const u8, out: Out };
fn copy(a: std.mem.Allocator, bytes: []const u8) !std.ArrayList(u8) {
    var list: std.ArrayList(u8) = .empty;
    try list.appendSlice(a, bytes);
    return list;
}

/// 선언부와 본문은 UTF-16 파일 두 개가 된다.
fn scripts(a: std.mem.Allocator, source: *const Source, losses: *Losses) !?[2][]const u8 {
    const raw = try stream(a, source, "/Scripts/DefaultJScript") orelse return null;
    const bytes = @import("../hwp5/stream.zig").decode(a, &source.header, raw, 16 * 1024 * 1024) catch |err| {
        if (err == error.OutOfMemory) return err;
        try losses.add(.script);
        return null;
    };
    const script = @import("../hwp5/scripts/source.zig").Source.parse(bytes) catch {
        try losses.add(.script);
        return null;
    };
    if (script.pre.len != 0 or script.post.len != 0 or script.extra.len != 0) try losses.add(.script);
    if (script.header.len == 0 and script.source.len == 0) return null;
    return .{ script.header, script.source };
}

fn stream(a: std.mem.Allocator, source: *const Source, path: []const u8) !?[]const u8 {
    if (try source.file.findExact(path) == null) return null;
    return source.file.readStream(a, path) catch |err| if (err == error.OutOfMemory) err else null;
}

/// 문서가 가진 그림과 OLE. 번호는 DocInfo의 순번 그대로 쓴다.
fn collect(a: std.mem.Allocator, source: *const Source, table: *const Table, used_as_ole: []const bool, losses: *Losses) ![]const package.Binary {
    var rows: std.ArrayList(package.Binary) = .empty;
    for (table.binaries.items, used_as_ole, 1..) |item, ole, ordinal| {
        if (item.data == .link) {
            try losses.add(.linked_picture);
            const links = @import("picture_links.zig");
            if (!ole) {
                if (try links.fromRecord(a, item)) |path| try rows.append(a, .{
                    .id = try std.fmt.allocPrint(a, "image{d}", .{ordinal}),
                    .path = "",
                    .media = links.mediaType(path).?,
                    .bytes = "",
                    .link_utf16 = item.data.link.absolute_utf16,
                });
            }
            continue;
        }
        const target = (item.target(.observed_optional_extension) catch null) orelse {
            try losses.add(.missing_binary);
            continue;
        };
        const path = @import("../hwp5/container/paths.zig").binary(a, target.id, target.extension_utf16 orelse &.{}) catch {
            try losses.add(.missing_binary);
            continue;
        };
        const bytes = read(a, source, item, path) catch |err| {
            if (err == error.OutOfMemory) return err;
            try losses.add(.missing_binary);
            continue;
        };
        const dot = std.mem.lastIndexOfScalar(u8, path, '.');
        const stored = if (dot) |at| try std.ascii.allocLowerString(a, path[at + 1 ..]) else "";
        const extension = if (ole) "ole" else if (stored.len != 0) stored else "bin";
        const name: []const u8 = if (ole) "ole" else "image";
        try rows.append(a, .{
            .id = try std.fmt.allocPrint(a, "{s}{d}", .{ name, ordinal }),
            .path = try std.fmt.allocPrint(a, "BinData/{s}{d}.{s}", .{ name, ordinal, extension }),
            .media = if (ole) "application/ole" else try std.fmt.allocPrint(a, "image/{s}", .{extension}),
            .bytes = bytes,
        });
    }
    try rows.appendSlice(a, table.embedded.files.items);
    return rows.items;
}
/// 차트의 OLE에는 HWPX가 따로 두는 차트 XML이 함께 들어 있다.
pub fn chart(a: std.mem.Allocator, source: *const Source, table: *const Table, ordinal: u16) !?[]const u8 {
    if (ordinal == 0 or ordinal > table.binaries.items.len) return null;
    const item = table.binaries.items[ordinal - 1];
    const target = (item.target(.observed_optional_extension) catch null) orelse return null;
    const path = @import("../hwp5/container/paths.zig").binary(a, target.id, target.extension_utf16 orelse &.{}) catch return null;
    const bytes = read(a, source, item, path) catch |err| return if (err == error.OutOfMemory) err else null;
    if (bytes.len < 12) return null;
    var file = @import("../cfb/reader.zig").File.open(a, bytes[4..], .{}) catch |err| return if (err == error.OutOfMemory) err else null;
    defer file.deinit();
    const index = try file.findExact("/OOXMLChartContents") orelse return null;
    return try a.dupe(u8, file.entries[index].content);
}

fn read(a: std.mem.Allocator, source: *const Source, item: BinData, path: []const u8) ![]const u8 {
    const index = try @import("../hwp5/container/paths.zig").required(&source.file, path, 2);
    return @import("../hwp5/bin_data_stream.zig").decodeWithPolicy(a, &source.header, item, source.file.entries[index].content, 256 * 1024 * 1024, .reject);
}

fn preview(a: std.mem.Allocator, source: *const Source) ![]const u8 {
    const bytes = try stream(a, source, "/PrvText") orelse return "";
    var out: std.ArrayList(u8) = .empty;
    var at: usize = 0;
    while (at + 1 < bytes.len) : (at += 2) {
        const unit = std.mem.readInt(u16, bytes[at..][0..2], .little);
        var scalar: u21 = unit;
        if (unit >= 0xd800 and unit < 0xdc00 and at + 3 < bytes.len) {
            const low = std.mem.readInt(u16, bytes[at + 2 ..][0..2], .little);
            if (low >= 0xdc00 and low < 0xe000) {
                scalar = 0x10000 + (@as(u21, unit - 0xd800) << 10) + (low - 0xdc00);
                at += 2;
            }
        }
        var buffer: [4]u8 = undefined;
        const length = std.unicode.utf8Encode(scalar, &buffer) catch continue;
        try out.appendSlice(a, buffer[0..length]);
    }
    return out.items;
}

/// 문서 정보를 읽지 못해도 문서는 바꾼다.
fn summary(a: std.mem.Allocator, source: *const Source) !package.Info {
    var info: package.Info = .{};
    const local = @import("local_times.zig");
    const stream_bytes = try stream(a, source, "/\x05HwpSummaryInformation");
    if (try stream(a, source, local.path)) |raw| {
        if (local.read(stream_bytes orelse "", raw)) |times| info.local_times = times;
    }
    const bytes = stream_bytes orelse return info;
    const document = @import("../hwp5/summary/parser.zig").Document.parse(a, bytes, 1024) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => return .{},
    };
    for (document.properties) |row| switch (row.value) {
        .utf16 => |raw| {
            const text = trimmed(raw);
            switch (row.id) {
                2 => info.title = text,
                3 => info.subject = text,
                4 => info.author = text,
                5 => info.keywords = text,
                6 => info.comments = text,
                8 => info.last_author = text,
                20 => info.date_text = text,
                else => {},
            }
        },
        .filetime => |time| switch (row.id) {
            12 => info.created = std.math.cast(i64, time),
            13 => info.modified = std.math.cast(i64, time),
            else => {},
        },
        else => {},
    };
    return info;
}
fn trimmed(utf16: []const u8) []const u8 {
    var end = utf16.len / 2 * 2;
    while (end >= 2 and utf16[end - 1] == 0 and utf16[end - 2] == 0) end -= 2;
    return utf16[0..end];
}

test {
    _ = @import("xml_out.zig");
    _ = @import("losses.zig");
    _ = @import("hwp5_test.zig");
    _ = @import("../zip/deflate_writer.zig");
}

fn unpacked(a: std.mem.Allocator, bytes: []const u8, name: []const u8) ![]u8 {
    var opened = try @import("../zip/archive.zig").open(a, bytes, .{});
    defer opened.deinit();
    return opened.decode(opened.find(name) orelse return error.MissingPart, 1 << 20);
}

test "새 HWP 문서는 새 HWPX 문서와 같은 쪽과 글꼴로 바뀐다" {
    const a = std.testing.allocator;
    const input = try @import("../new_document/root.zig").hwp5(a);
    defer a.free(input);
    var converted = try hwpx(a, input);
    defer converted.deinit();
    try std.testing.expectEqualStrings("[]", converted.losses);
    const expected = try @import("../new_document/root.zig").hwpx(a);
    defer a.free(expected);
    for ([_][2][]const u8{ .{ "Contents/section0.xml", "<hp:pagePr landscape=\"" }, .{ "Contents/header.xml", "<hh:font id=\"0\" face=\"" }, .{ "Contents/header.xml", "<hh:style id=\"0\"" } }) |row| {
        const mine = try unpacked(a, converted.bytes, row[0]);
        defer a.free(mine);
        const theirs = try unpacked(a, expected, row[0]);
        defer a.free(theirs);
        const at = std.mem.indexOf(u8, mine, row[1]) orelse return error.MissingElement;
        const other = std.mem.indexOf(u8, theirs, row[1]) orelse return error.MissingElement;
        try std.testing.expectEqualStrings(theirs[other..][0 .. row[1].len + 8], mine[at..][0 .. row[1].len + 8]);
    }
}
