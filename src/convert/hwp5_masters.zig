//! Master page lists are children of the section definition. Normal sides
//! are stored in bit order, followed by the optional last-page list.
const std = @import("std");
const src = @import("hwp5_source.zig");
const N = src.Node;
const Info = @import("hwp5_info.zig").Info;
const parts = @import("../hwpx/masterpage_parts.zig");
const body = @import("hwp5_body.zig");

const Page = struct {
    side: ?parts.Kind,
    list: *const N,
    used: bool = false,
};

pub const Pages = struct {
    entries: std.StringHashMapUnmanaged(Page) = .empty,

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
            const valid = part.manifest_id_matches and part.other_direct_elements == 0 and part.sub_lists.len == 1 and list.has("p") and
                root.int(u32, "pageNumber", 0) == 0 and root.flag("pageDuplicate") == 0 and root.flag("pageFront") == 0;
            row.value_ptr.* = .{ .list = list, .side = if (valid) part.kind else null };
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
                .last_page => 3,
                .optional_page => continue,
            };
            if (result.lists[index] != null) {
                try info.losses.add(.formatting);
                continue;
            }
            if (index != 3) result.flags |= @as(u32, 1) << @intCast(29 + index);
            result.lists[index] = page.list;
            page.used = true;
        }
        if (result.flags == 0 and result.lists[3] != null) {
            try info.losses.add(.formatting);
            result.lists[3] = null;
        }
        return result;
    }
};

const Selection = struct {
    flags: u32 = 0,
    lists: [4]?*const N = @splat(null),
    pub fn write(self: Selection, out: *src.Buffer, info: *Info, level: u10) !void {
        for (self.lists) |item| {
            const list = item orelse continue;
            var b = src.Buffer{ .a = out.a };
            try body.listHeader(&b, list, 0);
            try b.long(list.int(u32, "textWidth", 0));
            try b.long(list.int(u32, "textHeight", 0));
            try b.put(u8, @intCast(list.flag("hasTextRef")));
            try b.put(u8, @intCast(list.flag("hasNumRef")));
            try out.record(72, level, b.bytes());
            try body.paragraphs(out, info, list, level);
        }
    }
};
