//! The metadata of the package. Hancom Office names every value but the title and the language in
//! an attribute, and files of others may use the elements of Dublin Core.
const std = @import("std");
const editor = @import("editor_session.zig");
const model = @import("../model/document_info.zig");
const document_xml = @import("document_xml.zig");
const xml = @import("../xml/root.zig");
const attributes = @import("xml_attributes.zig");
const Change = @import("xml_source_writer.zig").Change;
const opf_uri = "http://www.idpf.org/2007/opf/";
const dc_uri = "http://purl.org/dc/elements/1.1/";
const xml_limit = 16 * 1024 * 1024;

const Slot = enum { title, subject, author, keywords, description, created, modified, date, saved_by };
const names = [_]struct { slot: Slot, name: []const u8, dublin: []const u8 }{
    .{ .slot = .title, .name = "", .dublin = "title" },
    .{ .slot = .subject, .name = "subject", .dublin = "subject" },
    .{ .slot = .author, .name = "creator", .dublin = "creator" },
    .{ .slot = .keywords, .name = "keyword", .dublin = "" },
    .{ .slot = .description, .name = "description", .dublin = "description" },
    .{ .slot = .created, .name = "CreatedDate", .dublin = "" },
    .{ .slot = .modified, .name = "ModifiedDate", .dublin = "" },
    // The time of creation as words, which nothing here writes.
    .{ .slot = .date, .name = "date", .dublin = "" },
    .{ .slot = .saved_by, .name = "lastsaveby", .dublin = "" },
};
const Item = struct { start: usize, content: usize, end: usize = 0, finish: usize = 0 };

const Scan = struct {
    a: std.mem.Allocator,
    source: []const u8,
    items: std.enums.EnumArray(Slot, ?Item) = .initFill(null),
    open: ?Slot = null,
    /// Where new items go.
    end: ?usize = null,
    inside: bool = false,

    fn tag(raw: *anyopaque, value: xml.tags.Tag, scope: *const xml.namespaces.State, depth: usize) anyerror!void {
        const self: *Scan = @ptrCast(@alignCast(raw));
        const at = @intFromPtr(value.raw.ptr) - @intFromPtr(self.source.ptr);
        if (depth == 2 and try attributes.element(value, scope, opf_uri, "metadata")) {
            self.inside = value.kind == .start;
            if (value.kind == .end) self.end = at;
            return;
        }
        if (!self.inside or depth != 3) return;
        if (value.kind == .end) {
            const slot = self.open orelse return;
            self.items.getPtr(slot).*.?.end = at;
            self.items.getPtr(slot).*.?.finish = at + value.raw.len;
            self.open = null;
            return;
        }
        const slot = try self.which(value, scope) orelse return;
        if (self.items.get(slot) != null) return;
        const behind = at + value.raw.len;
        self.items.set(slot, .{ .start = at, .content = behind, .end = behind, .finish = behind });
        if (value.kind == .start) self.open = slot;
    }
    fn which(self: *Scan, value: xml.tags.Tag, scope: *const xml.namespaces.State) !?Slot {
        if (try attributes.element(value, scope, opf_uri, "title")) return .title;
        if (try attributes.element(value, scope, opf_uri, "meta")) {
            const name = try attributes.attribute(self.a, value, scope, "name", 4096) orelse return null;
            defer self.a.free(name);
            for (names) |one| if (one.name.len != 0 and std.mem.eql(u8, one.name, name)) return one.slot;
            return null;
        }
        for (names) |one| if (one.dublin.len != 0 and try attributes.element(value, scope, dc_uri, one.dublin)) return one.slot;
        return null;
    }
};

const Source = struct { document: @import("package.zig").Document, name: []const u8, entry: usize, bytes: []u8 };
fn load(own: std.mem.Allocator, bytes: []const u8) !Source {
    const document = try @import("package.zig").inspectDocument(own, bytes, .{});
    const path = document.container.path;
    for (document.archive.entries, 0..) |entry, index| if (std.mem.eql(u8, entry.name, path))
        return .{ .document = document, .name = path, .entry = index, .bytes = try document.archive.decode(entry, xml_limit) };
    return error.MissingContentManifest;
}
fn scan(own: std.mem.Allocator, source: []const u8) !Scan {
    var found: Scan = .{ .a = own, .source = source };
    _ = try document_xml.visitBytes(own, source, xml_limit, .{}, .{ .context = &found, .on_tag = Scan.tag });
    return found;
}

/// The text of an element without children.
pub fn plain(own: std.mem.Allocator, raw: []const u8) ![]const u8 {
    if (std.mem.indexOfScalar(u8, raw, '<') != null) return "";
    if (std.mem.indexOfScalar(u8, raw, '&') == null) return raw;
    var out: std.ArrayList(u8) = .empty;
    var at: usize = 0;
    while (at < raw.len) {
        if (raw[at] != '&') {
            try out.append(own, raw[at]);
            at += 1;
            continue;
        }
        const end = std.mem.indexOfScalarPos(u8, raw, at, ';') orelse return "";
        const name = raw[at + 1 .. end];
        at = end + 1;
        const known = [_][2][]const u8{ .{ "lt", "<" }, .{ "gt", ">" }, .{ "amp", "&" }, .{ "quot", "\"" }, .{ "apos", "'" } };
        const text = for (known) |pair| {
            if (std.mem.eql(u8, pair[0], name)) break pair[1];
        } else null;
        if (text) |one| {
            try out.appendSlice(own, one);
            continue;
        }
        if (name.len < 2 or name[0] != '#') return "";
        const scalar = if (name[1] == 'x') std.fmt.parseInt(u21, name[2..], 16) else std.fmt.parseInt(u21, name[1..], 10);
        var buffer: [4]u8 = undefined;
        const length = std.unicode.utf8Encode(scalar catch return "", &buffer) catch return "";
        try out.appendSlice(own, buffer[0..length]);
    }
    return out.items;
}

/// Everything belongs to `own`, an arena.
pub fn read(own: std.mem.Allocator, session: *const editor.Session) !model.Observed {
    const source = try load(own, session.source);
    return (try fields(own, source.bytes, .editing)).fields;
}

/// Reuse the selected container entry. The string properties of a conversion
/// retain surrounding spaces, and a local clock without a zone is not UTC.
pub fn summary(own: std.mem.Allocator, doc: *const @import("package.zig").Document) !model.Summary {
    const item = doc.archive.find(doc.container.path) orelse return error.MissingContentManifest;
    return fields(own, try doc.archive.decode(item, xml_limit), .conversion);
}

const Purpose = enum { editing, conversion };
fn fields(own: std.mem.Allocator, bytes: []const u8, purpose: Purpose) !model.Summary {
    const found = try scan(own, bytes);
    var data: std.enums.EnumArray(Slot, []const u8) = .initFill("");
    for (std.enums.values(Slot)) |slot| {
        if (purpose == .editing and slot == .date) continue;
        const item = found.items.get(slot) orelse continue;
        const raw = bytes[item.content..item.end];
        const trim = purpose == .editing or slot == .created or slot == .modified;
        var content = if (trim) std.mem.trim(u8, raw, " \t\r\n") else raw;
        if (purpose == .conversion and std.mem.indexOfScalar(u8, content, '\r') != null) {
            // XML 1.0 normalizes physical line endings before entity expansion.
            const lines = try std.mem.replaceOwned(u8, own, content, "\r\n", "\n");
            std.mem.replaceScalar(u8, lines, '\r', '\n');
            content = lines;
        }
        data.set(slot, try plain(own, content));
    }
    return .{ .fields = .{
        .title = data.get(.title),
        .subject = data.get(.subject),
        .author = data.get(.author),
        .keywords = data.get(.keywords),
        .description = data.get(.description),
        .created = timestamp(data.get(.created), purpose),
        .modified = timestamp(data.get(.modified), purpose),
        .saved_by = data.get(.saved_by),
    }, .date_text = data.get(.date), .local_times = if (purpose == .conversion) .{ model.localClock(data.get(.created)), model.localClock(data.get(.modified)) } else .{ "", "" } };
}

fn timestamp(raw: []const u8, purpose: Purpose) ?u64 {
    const value = model.fromIsoTime(raw) orelse return null;
    if (purpose == .conversion) {
        var canonical: [20]u8 = undefined;
        if (value > model.max_time or !std.mem.eql(u8, model.isoTime(&canonical, value), raw)) return null;
    }
    return value;
}

/// `before` with other metadata.
pub fn write(a: std.mem.Allocator, before: []const u8, value: model.Values, options: editor.Options) ![]u8 {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const own = arena.allocator();
    const source = try load(own, before);
    const found = try scan(own, source.bytes);
    const end = found.end orelse return error.MissingContentManifest;
    var changes: std.ArrayList(Change) = .empty;
    var added: std.Io.Writer.Allocating = .init(own);
    for (model.texts) |which| if (value.text(which)) |text| {
        const slot = std.meta.stringToEnum(Slot, @tagName(which)).?;
        try put(own, &changes, &added.writer, &found, slot, text);
    };
    if (value.created) |created| {
        var buffer: [20]u8 = undefined;
        try put(own, &changes, &added.writer, &found, .created, model.isoTime(&buffer, created));
        // The words would go on naming the old day.
        if (found.items.get(.date)) |item| try changes.append(own, .{ .start = item.start, .end = item.finish, .text = "", .serialized_xml = "" });
    }
    if (added.written().len != 0) try changes.append(own, .{ .start = end, .end = end, .text = "", .serialized_xml = added.written() });
    std.mem.sort(Change, changes.items, {}, struct {
        fn inOrder(_: void, left: Change, right: Change) bool {
            return left.start < right.start;
        }
    }.inOrder);
    const changed = try @import("xml_source_writer.zig").write(own, source.bytes, changes.items, xml_limit);
    return @import("../zip/replace_writer.zig").write(a, before, &.{.{ .entry_index = source.entry, .bytes = changed }}, .{ .max_output_bytes = options.max_output_bytes });
}

fn put(own: std.mem.Allocator, changes: *std.ArrayList(Change), added: *std.Io.Writer, found: *const Scan, slot: Slot, text: []const u8) !void {
    const encoded = try @import("../xml/text_writer.zig").encode(own, text, xml_limit);
    const name = for (names) |one| {
        if (one.slot == slot) break one.name;
    } else unreachable;
    const element = if (name.len == 0)
        try std.fmt.allocPrint(own, "<opf:title xmlns:opf=\"{s}\">{s}</opf:title>", .{ opf_uri, encoded })
    else
        try std.fmt.allocPrint(own, "<opf:meta xmlns:opf=\"{s}\" name=\"{s}\" content=\"text\">{s}</opf:meta>", .{ opf_uri, name, encoded });
    if (found.items.get(slot)) |item|
        try changes.append(own, .{ .start = item.start, .end = item.finish, .text = "", .serialized_xml = element })
    else
        added.writeAll(element) catch return error.OutOfMemory;
}
