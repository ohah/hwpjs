//! Ordinary master pages belong to the section definition in bit order.
//! Extended master pages follow the last body paragraph, before any memos.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const Info = @import("hwp5_info.zig").Info;
const parts = @import("../hwpx/masterpage_parts.zig");
const body = @import("hwp5_body.zig");

const master = @import("../hwp5/body/master_page.zig");

const Page = struct {
    number: u32,
    side: ?parts.Kind,
    list: *const N,
    used: bool = false,
};

pub const Pages = struct {
    entries: std.StringHashMapUnmanaged(Page) = .empty,
    pending: ?*const Page = null,

    pub fn read(self: *Pages, a: std.mem.Allocator, doc: *const @import("../hwpx/package.zig").Document, profile: *const @import("../hwpx/source_color_profile.zig").Profile) !void {
        const selected = try parts.inspect(a, doc.archive, doc.manifest.items, .{});
        const trees = try @import("../hwpx/masterpage_xml_trees.zig").read(a, doc.archive, selected.parts, .{});
        for (selected.parts, trees.trees) |part, *tree| {
            const root = try src.root(a, tree, profile);
            const row = try self.entries.getOrPut(a, part.id);
            if (row.found_existing) {
                row.value_ptr.side = null;
                continue;
            }
            const list = root.get("subList");
            const number = root.int(u32, "pageNumber", 0);
            const valid_number = if (part.kind == .optional_page) number > 0 and number <= master.max_page_number else number == 0;
            const valid = part.manifest_id_matches and part.other_direct_elements == 0 and part.sub_lists.len == 1 and list.has("p") and
                valid_number and root.flag("pageDuplicate") == 0 and root.flag("pageFront") == 0;
            row.value_ptr.* = .{ .list = list, .number = number, .side = if (valid) part.kind else null };
        }
    }

    pub fn select(self: *Pages, info: *Info, section: *const N) !Selection {
        var result = Selection{};
        var next = section.child;
        while (next) |node| : (next = node.next) {
            if (!node.is("masterPage")) continue;
            const page = self.entries.getPtr(node.value("idRef", "")) orelse {
                try info.losses.add(.formatting);
                continue;
            };
            const index: usize = switch (page.side orelse continue) {
                .both => 0,
                .even => 1,
                .odd => 2,
                .last_page, .optional_page => {
                    if (result.extended != null) {
                        try info.losses.add(.formatting);
                        continue;
                    }
                    result.extended = page;
                    page.used = true;
                    continue;
                },
            };
            if (result.lists[index] != null) {
                try info.losses.add(.formatting);
                continue;
            }
            result.flags |= @as(u32, 1) << @intCast(29 + index);
            result.lists[index] = page.list;
            page.used = true;
        }
        if (result.flags == 0 and result.extended != null) {
            try info.losses.add(.formatting);
            result.extended = null;
        }
        self.pending = result.extended;
        return result;
    }

    pub fn finish(self: *Pages, out: *src.Buffer, info: *Info) !void {
        const page = self.pending orelse return;
        self.pending = null;
        try writeList(out, info, page.list, 1, page.number);
    }
};

const Selection = struct {
    flags: u32 = 0,
    extended: ?*const Page = null,
    lists: [3]?*const N = @splat(null),
    pub fn write(self: Selection, out: *src.Buffer, info: *Info, level: u10) !void {
        for (self.lists) |item| {
            try writeList(out, info, item orelse continue, level, null);
        }
    }
};

fn writeList(out: *src.Buffer, info: *Info, list: *const N, level: u10, number: ?u32) anyerror!void {
    var b = src.Buffer{ .a = out.a };
    try body.listHeader(&b, list, 0);
    try b.long(list.int(u32, "textWidth", 0));
    try b.long(list.int(u32, "textHeight", 0));
    try b.put(u8, @intCast(list.flag("hasTextRef")));
    try b.put(u8, @intCast(list.flag("hasNumRef")));
    if (number) |value| try b.add(&try master.tail(value));
    try out.record(72, level, b.bytes());
    try body.paragraphs(out, info, list, level);
}
