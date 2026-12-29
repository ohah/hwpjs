//! Validate the complete UTF-16 pair. Only built-in empty events or the
//! restricted form list initializer are eligible for transport.
const std = @import("std");
const cfb = @import("../cfb/writer.zig");
const Document = @import("../hwpx/package.zig").Document;
const src = @import("hwp5_source.zig");
const S = src.Str;
const names = [_]S{ "Scripts/headerScripts.js", "Scripts/sourceScripts.js" };
const base = "var Documents = XHwpDocuments;\r\nvar Document = Documents.Active_XHwpDocument;\r\n";
const header = utf16(base);
const compact_header = utf16("var Documents = XHwpDocuments;var Document = Documents.Active_XHwpDocument;");
const compact_empty = utf16("function OnDocument_New(){\r\n\t//todo :\r\n}");
const forms_header = blk: {
    @setEvalBranchQuota(20000);
    break :blk utf16(base ++
        "var PushButton = Document.XHwpFormPushButtons.ItemFromName(\"PushButton\");\r\n" ++
        "var CheckBox = Document.XHwpFormCheckButtons.ItemFromName(\"CheckBox\");\r\n" ++
        "var ComboBox = Document.XHwpFormComboBoxs.ItemFromName(\"ComboBox\");\r\n" ++
        "var RadioButton = Document.XHwpFormRadioButtons.ItemFromName(\"RadioButton\");\r\n" ++
        "var Edit = Document.XHwpFormEdits.ItemFromName(\"Edit\");\r\n");
};

// Resolve declarations against emitted controls, never the unselected
// branches of an XML switch. No owned data from a section lives here.
pub const Controls = struct {
    mask: u8 = 0,
    invalid: bool = false,

    pub fn observe(self: *Controls, n: *const src.Node) void {
        const tags = [_]S{ "btn", "checkBtn", "comboBox", "radioBtn", "edit" };
        for (tags, control_names, 0..) |tag, name, bit| {
            if (!std.ascii.eqlIgnoreCase(n.value("name", ""), name)) continue;
            const flag = @as(u8, 1) << @intCast(bit);
            if (self.mask & flag != 0 or !n.is(tag) or !src.eq(n.value("name", ""), name) or n.value("command", "").len != 0)
                self.invalid = true;
            self.mask |= flag;
        }
    }
};
const control_names = [_]S{ "PushButton", "CheckBox", "ComboBox", "RadioButton", "Edit" };
const Pair = struct { declaration: S = header, source: S = "", on_open: bool = false };
const empty = "function OnDocument_New()\r\n{\r\n\t//todo : \r\n}\r\n";
const max_source = 64 * 1024;

fn utf16(comptime text: S) S {
    return std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral(text));
}

// A fixed first stub, followed only by empty form event handlers. Fail
// closed on any unconsumed byte (including odd tails, NUL and non-ASCII).
fn emptyEvents(raw: S) bool {
    if (raw.len == 0) return true;
    if (!std.mem.startsWith(u8, raw, utf16(empty))) return false;
    var tail = raw[utf16(empty).len..];
    const prefix = utf16("function On");
    const block = utf16("()\r\n{\r\n\t//todo : \r\n}\r\n");
    const gap = utf16("\r\n");
    while (tail.len != 0) {
        if (std.mem.startsWith(u8, tail, gap)) tail = tail[gap.len..];
        if (tail.len == 0) break;
        if (!std.mem.startsWith(u8, tail, prefix)) return false;
        tail = tail[prefix.len..];
        var size: usize = 0;
        while (size + 2 <= tail.len and tail[size + 1] == 0) : (size += 2) {
            const ch = tail[size];
            if (std.ascii.isAlphabetic(ch)) continue;
            if (size == 0) return false;
            if (!std.ascii.isDigit(ch) and ch != '_') break;
        }
        if (size == 0 or size > 128 or
            (!std.mem.endsWith(u8, tail[0..size], utf16("_Click")) and
                !std.mem.endsWith(u8, tail[0..size], utf16("_DblClick")))) return false;
        if (!std.mem.startsWith(u8, tail[size..], block)) return false;
        tail = tail[size + block.len ..];
    }
    return true;
}

const Cursor = struct {
    rest: S,

    fn eat(c: *Cursor, comptime token: S) bool {
        const bytes = utf16(token);
        if (!std.mem.startsWith(u8, c.rest, bytes)) return false;
        c.rest = c.rest[bytes.len..];
        return true;
    }

    // No quoting, escapes, control characters or line separators. Labels
    // in this profile consist only of Hangul, ASCII letters, digits and spaces.
    fn label(c: *Cursor) bool {
        if (!c.eat("\"")) return false;
        var n: usize = 0;
        while (c.rest.len >= 2 and n <= 128) : (n += 1) {
            const ch = std.mem.readInt(u16, c.rest[0..2], .little);
            if (ch == '"') return n != 0 and c.eat("\"");
            if (ch != ' ' and !(ch >= 0xac00 and ch <= 0xd7a3) and !(ch < 128 and std.ascii.isAlphanumeric(@intCast(ch)))) return false;
            c.rest = c.rest[2..];
        }
        return false;
    }

    fn list(c: *Cursor) bool {
        _ = c.eat("\t//todo : \r\n");
        if (!c.eat("ComboBox.Enabled = 1;\r\nComboBox.ResetContent();\r\nComboBox.Text =")) return false;
        _ = c.eat(" ");
        if (!c.label()) return false;
        _ = c.eat(";");
        if (!c.eat("\r\n")) return false;
        var count: usize = 0;
        while (c.eat("ComboBox.InsertString(")) : (count += 1) {
            if (count == 256 or !c.label() or !c.eat(",")) return false;
            var buffer: [3]u8 = undefined;
            for (std.fmt.bufPrint(&buffer, "{d}", .{count}) catch return false) |digit| {
                if (c.rest.len < 2 or c.rest[0] != digit or c.rest[1] != 0) return false;
                c.rest = c.rest[2..];
            }
            if (!c.eat(");\r\n")) return false;
        }
        return count > 0 and c.eat("}\r\n");
    }
};

fn formList(raw: S) ?bool {
    var c = Cursor{ .rest = raw };
    const suffix = "()\r\n{\r\n\t//todo : \r\n}\r\n";
    const on_open = c.eat("function OnDocument_Open" ++ suffix);
    if (on_open) _ = c.eat("\r\n");
    if (!c.eat(empty)) return null;
    var seen: u16 = 0;
    var found = false;
    while (c.rest.len > 0) {
        _ = c.eat("\r\n");
        if (c.rest.len == 0) break;
        if (c.eat("{\r\n")) {
            if (found or !c.list()) return null;
            found = true;
            continue;
        }
        if (!c.eat("function On")) return null;
        const control: usize = inline for (control_names, 0..) |name, i| {
            if (c.eat(name ++ "_")) break i;
        } else return null;
        const event: usize = inline for (.{ "Click", "DblClick", "Change" }, 0..) |key, i| {
            if (c.eat(key ++ suffix)) break i;
        } else return null;
        const bit = @as(u16, 1) << @intCast(control * 3 + event);
        if (seen & bit != 0) return null;
        seen |= bit;
    }
    return if (found) on_open else null;
}

fn match(a: std.mem.Allocator, doc: *const Document, controls: Controls) !?Pair {
    var parts: [2]?usize = @splat(null);
    var has_suffix: ?bool = null;
    for (doc.manifest.items) |item| {
        if (!std.mem.startsWith(u8, item.href, "Scripts/")) continue;
        if (!src.eq(item.media_type, "application/x-javascript ;charset=utf-16")) return null;
        const suffix = std.mem.endsWith(u8, item.href, ".js");
        if (has_suffix != null and has_suffix.? != suffix) return null;
        has_suffix = suffix;
        const i = for (names, 0..) |name, idx| {
            if (src.eq(item.href, if (suffix) name else name[0 .. name.len - 3])) break idx;
        } else return null;
        if (parts[i] != null) return null;
        parts[i] = item.entry_index orelse return null;
    }
    const h = doc.archive.entries[parts[0] orelse return null];
    const raw_header = try doc.archive.decode(h, forms_header.len);
    defer doc.archive.allocator.free(raw_header);
    // The compact spelling is a closed pair. Reject mixed spellings
    // and any additional statement, handler or trailing byte.
    if (src.eq(raw_header, compact_header)) {
        const body = doc.archive.entries[parts[1] orelse return null];
        const bytes = try doc.archive.decode(body, compact_empty.len);
        defer doc.archive.allocator.free(bytes);
        if (!src.eq(bytes, compact_empty)) return null;
        return .{ .declaration = compact_header, .source = compact_empty };
    }
    const form = src.eq(raw_header, forms_header);
    if (form) {
        if (controls.invalid or controls.mask != 0x1f) return null;
    } else if (!src.eq(raw_header, header)) return null;
    const s = doc.archive.entries[parts[1] orelse return if (form) null else Pair{}];
    const raw_body = try doc.archive.decode(s, max_source);
    defer doc.archive.allocator.free(raw_body);
    const on_open = if (form) formList(raw_body) orelse return null else false;
    if (!form and !emptyEvents(raw_body)) return null;
    return .{ .declaration = if (form) forms_header else header, .source = try a.dupe(u8, raw_body), .on_open = on_open };
}

pub fn write(a: std.mem.Allocator, nodes: *std.ArrayList(cfb.Node), doc: *const Document, controls: Controls, file_header: *[256]u8, losses: *@import("losses.zig").Losses) !void {
    var declared: usize = 0;
    for (doc.manifest.items) |item| {
        if (std.mem.startsWith(u8, item.href, "Scripts/")) declared += 1;
    }
    var present: usize = 0;
    for (doc.archive.entries) |entry| {
        if (std.mem.startsWith(u8, entry.name, "Scripts/") and entry.name.len > "Scripts/".len) present += 1;
    }
    if (declared == 0 and present == 0) return;
    const matched = if (declared == present and (declared == 1 or declared == 2)) match(a, doc, controls) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => null,
    } else null;
    const pair = matched orelse {
        for (0..@max(declared, present)) |_| try losses.add(.script);
        return;
    };
    var b = src.Buffer{ .a = a };
    if (pair.on_open) file_header[36] |= 8;
    for ([_]S{ pair.declaration, pair.source, "", "" }) |part| {
        try b.long(@intCast(part.len / 2));
        try b.add(part);
    }
    try b.long(0xffffffff);
    const parent: u32 = @intCast(nodes.items.len);
    try nodes.appendSlice(a, &.{
        .{ .name = "Scripts", .parent = 0, .kind = 1 },
        .{ .name = "JScriptVersion", .parent = parent, .content = &.{ 1, 0, 0, 0, 0, 0, 0, 0 } },
        .{ .name = "DefaultJScript", .parent = parent, .content = b.bytes() },
    });
}
