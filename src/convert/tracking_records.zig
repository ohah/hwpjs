//! HWP5 DocInfo table 4 and ID mapping slots 16/17. The settings.xml set
//! carries opaque parts for HWPJS round trips. It is not native OWPML history.
//! Keep actual change records behind the normal loss-report gate.
const std = @import("std");
const src = @import("hwp5_source.zig");
const S = src.Str;
const Out = @import("xml_out.zig").Out;
const xml = @import("../hwpx/settings.zig");
const reader = @import("../hwp5/docinfo/reader.zig");
const size = @import("../hwp5/docinfo/track_change_info.zig").specified_size;
const Sha = std.crypto.hash.sha2.Sha256;
const max_records = 4096;
const max_author_units = 255;

pub const set_name = "HWPJS.TrackChange.v1";
const encoder = std.base64.standard.Encoder;
const decoder = std.base64.standard.Decoder;

fn num(data: S) u32 {
    return std.mem.readInt(u32, data[0..4], .little);
}

fn add(hash: *Sha, bytes: S) void {
    var n: [8]u8 = undefined;
    std.mem.writeInt(u64, &n, bytes.len, .little);
    hash.update(&n);
    hash.update(bytes);
}

pub const Binding = struct {
    hash: Sha = Sha.init(.{}),
    pub fn part(b: *Binding, bytes: S) void {
        add(&b.hash, bytes);
    }
};

// Only accept the observed envelopes, without interpreting the trailing
// author fields as e.g. OWPML colors. Never import an arbitrary record tag.
fn validAuthor(bytes: S) bool {
    if (bytes.len < 14 or bytes.len > 12 + 2 * max_author_units or bytes.len % 2 != 0 or
        num(bytes) != (bytes.len - 12) / 2) return false;
    var high = false;
    var pos: usize = 4;
    while (pos < bytes.len - 8) : (pos += 2) {
        const c = std.mem.readInt(u16, bytes[pos..][0..2], .little);
        if (c < 32 or c == 0xfffe or c == 0xffff or high != (c >= 0xdc00 and c <= 0xdfff)) return false;
        high = c >= 0xd800 and c <= 0xdbff;
    }
    return !high;
}

fn validChange(bytes: S) bool {
    return bytes.len == 26 or bytes.len == 30;
}

pub const Records = struct {
    configuration: ?S = null,
    authors: std.ArrayList(S) = .empty,
    changes: std.ArrayList(S) = .empty,
    enabled: bool = false,
    invalid: bool = false,

    pub fn collect(r: *Records, a: std.mem.Allocator, tag: reader.Tag, data: S) !void {
        if (r.invalid) return;
        switch (tag) {
            .track_change_info => {
                if (r.configuration != null or data.len != size) {
                    r.invalid = true;
                    return;
                }
                r.configuration = data;
            },
            .track_change_author => {
                if (r.changes.items.len != 0 or r.authors.items.len == max_records or !validAuthor(data)) {
                    r.invalid = true;
                    return;
                }
                try r.authors.append(a, data);
            },
            .track_change => {
                if (r.changes.items.len == max_records or !validChange(data)) {
                    r.invalid = true;
                    return;
                }
                try r.changes.append(a, data);
            },
            else => unreachable,
        }
    }

    pub fn hasHistory(r: *const Records) bool {
        return r.enabled or r.changes.items.len != 0 or r.authors.items.len != 0;
    }

    pub fn checkCounts(r: *Records, mappings: ?reader.IdMappings) void {
        const ids = mappings orelse {
            if (r.hasHistory()) r.invalid = true;
            return;
        };
        if ((ids.get(.track_change) orelse 0) != r.changes.items.len or
            (ids.get(.track_change_author) orelse 0) != r.authors.items.len) r.invalid = true;
    }

    pub fn needed(r: *const Records) bool {
        if (r.invalid) return false;
        const data = r.configuration orelse return false;
        return r.hasHistory() or !std.mem.allEqual(u8, data[4..], 0);
    }

    fn checksum(r: *const Records, binding: Binding) [32]u8 {
        // Detect stale references and accidental damage, not authorship.
        var h = binding.hash;
        add(&h, set_name);
        add(&h, r.configuration.?);
        add(&h, &.{@intFromBool(r.enabled)});
        for (r.authors.items) |v| add(&h, v);
        add(&h, "");
        for (r.changes.items) |v| add(&h, v);
        return h.finalResult();
    }

    pub fn write(r: *const Records, out: *Out, binding: Binding) !void {
        if (!r.needed()) return;
        try out.raw("<config:config-item-set name=\"" ++ set_name ++ "\">");
        try item(out, "Configuration", r.configuration.?);
        if (r.enabled) try item(out, "TrackChanges", &.{1});
        for (r.authors.items) |data| try item(out, "Author", data);
        for (r.changes.items) |data| try item(out, "Change", data);
        try item(out, "Checksum", &r.checksum(binding));
        try out.raw("</config:config-item-set>");
    }

    // The XML report borrows no part of the restored records. The caller
    // owns the conversion arena and discards it on success and on failure.
    pub fn read(a: std.mem.Allocator, items: []const xml.ConfigItem, flags: u32, trees: *const @import("../hwpx/package.zig").XmlTrees) !?Records {
        if (items.len < 2 or items.len > 3 + 2 * max_records) return null;
        var r = Records{};
        const payload = try decode(a, items[0], "Configuration", size) orelse return null;
        if (payload.len != size or num(payload) != flags) return null;
        r.configuration = payload;
        for (items[1 .. items.len - 1], 1..) |entry, k| {
            const name = entry.name orelse return null;
            if (k == 1 and src.eq(name, "TrackChanges")) {
                const marker = try decode(a, entry, name, 1) orelse return null;
                if (!src.eq(marker, &.{1})) return null;
                r.enabled = true;
            } else if (src.eq(name, "Author")) {
                try r.collect(a, .track_change_author, try decode(a, entry, name, 12 + 2 * max_author_units) orelse return null);
            } else if (src.eq(name, "Change")) {
                try r.collect(a, .track_change, try decode(a, entry, name, 30) orelse return null);
            } else return null;
            if (r.invalid) return null;
        }
        if (!r.needed()) return null;
        const check = try decode(a, items[items.len - 1], "Checksum", 32) orelse return null;
        var binding = Binding{};
        if (r.hasHistory()) {
            binding.part(trees.header.source);
            for (trees.sections) |section| binding.part(section.source);
        }
        if (!src.eq(check, &r.checksum(binding))) return null;
        return r;
    }

    pub fn history(r: *const Records, out: *src.Buffer) !void {
        for (r.authors.items) |raw| try out.record(@backingInt(reader.Tag.track_change_author), 1, raw);
        for (r.changes.items) |raw| try out.record(@backingInt(reader.Tag.track_change), 1, raw);
    }
};

fn item(out: *Out, name: S, data: S) !void {
    try out.print("<config:config-item name=\"{s}\" type=\"string\">", .{name});
    var buf: [encoder.calcSize(size)]u8 = undefined;
    try out.raw(encoder.encode(&buf, data));
    try out.raw("</config:config-item>");
}

fn decode(a: std.mem.Allocator, entry: xml.ConfigItem, name: S, max: usize) !?S {
    if (!src.eq(entry.name orelse return null, name) or !src.eq(entry.type_name orelse return null, "string")) return null;
    const text = entry.value.items;
    const n = decoder.calcSizeForSlice(text) catch return null;
    if (n > max or n == 0 or text.len != encoder.calcSize(n)) return null;
    const data = try a.alloc(u8, n);
    decoder.decode(data, text) catch return null;
    return data;
}
