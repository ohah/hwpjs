//! OWPML 9.2.6 and 9.3.11–12. The on-disk producer and the new-document
//! template also use two different spellings for the same flags.
const source = @import("hwp5_source.zig");
const N = source.Node;
const eq = source.eq;
const Losses = @import("losses.zig").Losses;
const head_uri = @import("../hwpx/document_xml.zig").head_uri;

fn isConfig(n: *const N) bool {
    return n.is("trackchageConfig") or n.is("trackChangeConfig") or n.is("trackchangeConfig");
}

fn hasHistory(header: *const N) bool {
    var part = header.child;
    while (part) |ref| : (part = ref.next) {
        if (!ref.is("refList")) continue;
        var field = ref.child;
        while (field) |list| : (field = list.next) {
            if (list.is("trackChanges") or list.is("trackChangeAuthors")) {
                if (list.child != null or !eq(list.value("itemCnt", ""), "0")) return true;
            } else if (list.is("trackChange") or list.is("trackChangeAuthor")) return true;
        }
    }
    return false;
}

pub const Options = struct {
    flags: ?u32 = null,
    // A private copy cannot override OWPML history or protection settings.
    allow_copy: bool = false,
    descriptor: bool = false,
};

// XML namespace declarations are not data fields.
fn fieldCount(node: *const N) usize {
    var count: usize = 0;
    for (node.fields) |field| {
        if (@import("../xml/namespaces.zig").isDeclaration(field.name) catch false) continue;
        count += 1;
    }
    return count;
}

pub fn read(header: *const N, losses: *Losses) !Options {
    const history = hasHistory(header);
    if (history) try losses.add(.tracked_change);
    var only: ?*const N = null;
    var it = header.child;
    while (it) |n| : (it = n.next) {
        if (!isConfig(n)) continue;
        if (only != null or !eq(n.element.?.name.uri, head_uri)) {
            try losses.add(.tracked_change);
            return .{};
        }
        only = n;
    }
    const n = only orelse return .{};
    const flags = @import("../hwpx/xml_values.zig").unsigned32(n.value("flags", "")) catch {
        try losses.add(.tracked_change);
        return .{};
    };
    if (n.child != null or fieldCount(n) != 1) {
        try losses.add(.tracked_change);
        if (fieldCount(n) != 1 or flags != 56 or !algorithmOnly(n)) return .{};
        return .{ .flags = flags, .descriptor = !history };
    }
    return .{ .flags = flags, .allow_copy = !history };
}

// Preserve only this enumerated descriptor for HWPJS round trips. Never read
// or emit a password, and never store an unrecognized configuration subtree.
// HWP5 has no verified equivalent, so the forward conversion still warns.
pub const descriptor_name = "HWPJS.TrackDescriptor.v1";
pub const descriptor_bytes = "56\x00TrackChangePasswordInfo\x00algorithm-name\x00string\x00SHA1";
pub const descriptor_xml = "<hh:trackchageConfig flags=\"56\"><config:config-item-set name=\"TrackChangePasswordInfo\"><config:config-item name=\"algorithm-name\" type=\"string\">SHA1</config:config-item></config:config-item-set></hh:trackchageConfig>";

pub fn matchesDescriptor(bytes: []const u8, records: *const @import("tracking_records.zig").Records) bool {
    const data = records.configuration orelse return false;
    const std = @import("std");
    return !records.invalid and !records.hasHistory() and eq(bytes, descriptor_bytes) and
        data.len == @import("../hwp5/docinfo/track_change_info.zig").specified_size and
        std.mem.readInt(u32, data[0..4], .little) == 56 and std.mem.allEqual(u8, data[4..], 0);
}

fn algorithmOnly(n: *const source.Node) bool {
    const group = n.child orelse return false;
    if (!group.config("config-item-set") or group.next != null or fieldCount(group) != 1 or
        !source.eq(group.value("name", ""), "TrackChangePasswordInfo")) return false;
    const item = group.child orelse return false;
    if (!item.config("config-item") or item.next != null or fieldCount(item) != 2 or
        !source.eq(item.value("name", ""), "algorithm-name") or !source.eq(item.value("type", ""), "string")) return false;
    const text = item.child orelse return false;
    return text.element == null and text.next == null and source.eq(text.text, "SHA1");
}
