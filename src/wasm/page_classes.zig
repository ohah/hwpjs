//! Large buffers in whole pages. The general allocator rounds each of them up to a power of two, so
//! an edit history full of them takes up to twice the memory that it holds. Here a buffer is at most
//! an eighth larger than asked. What is free is only used for buffers of the same class: a history
//! step never takes the place of a buffer that each edit needs again.
const std = @import("std");
pub const page = 64 * 1024;
const steps = 8;
const Class = struct { index: usize, pages: usize };

/// The class of a buffer, with the pages that all buffers of the class have.
fn classOf(len: usize) Class {
    const pages = @max(1, len / page + @intFromBool(len % page != 0));
    if (pages <= steps) return .{ .index = pages - 1, .pages = pages };
    // Eight classes from one power of two to the next.
    const shift = std.math.log2_int(usize, pages - 1) - 3;
    const rounded = ((pages - 1) >> shift) + 1;
    return .{ .index = @as(usize, shift) * steps + rounded - 1, .pages = rounded << shift };
}

/// `grow(pages)` gives new pages, or null when there are no more.
pub fn PageClasses(comptime grow: fn (pages: usize) ?[*]u8) type {
    return struct {
        const Self = @This();
        const Free = struct { next: ?*align(page) Free };
        const classes = (@bitSizeOf(usize) - 16) * steps;
        free: [classes]?*align(page) Free = @splat(null),

        pub fn alloc(self: *Self, len: usize) ?[*]u8 {
            const class = classOf(len);
            const first = self.free[class.index] orelse return grow(class.pages);
            self.free[class.index] = first.next;
            return @ptrCast(first);
        }

        pub fn release(self: *Self, bytes: []u8) void {
            const class = classOf(bytes.len);
            const freed: *align(page) Free = @ptrCast(@alignCast(bytes.ptr));
            freed.next = self.free[class.index];
            self.free[class.index] = freed;
        }

        /// Whether a buffer has the room for another length where it is.
        pub fn holds(_: *const Self, len: usize, wanted: usize) bool {
            return classOf(len).index == classOf(wanted).index;
        }
    };
}

test "a class is at most an eighth larger than its buffers, and larger buffers have later classes" {
    var before: Class = .{ .index = 0, .pages = 1 };
    for (1..70_000) |pages| {
        const class = classOf(pages * page);
        try std.testing.expect(class.pages >= pages and (class.pages - pages) * 8 <= pages);
        try std.testing.expectEqual(class.pages == before.pages, class.index == before.index);
        try std.testing.expect(class.index >= before.index and class.index <= before.index + 1);
        try std.testing.expectEqual(class, classOf(pages * page - 1));
        before = class;
    }
}

test "large buffers never share a page, and a free one is only used by its class" {
    const most = 512;
    const Memory = struct {
        var bytes: [(most + 1) * page]u8 = undefined;
        var used: usize = 0;
        fn at(place: usize) [*]u8 {
            // Not every system places a variable as exactly as a page of WASM needs it.
            return @ptrFromInt(std.mem.alignForward(usize, @intFromPtr(&bytes), page) + place * page);
        }
        fn grow(pages: usize) ?[*]u8 {
            if (used + pages > most) return null;
            defer used += pages;
            return at(used);
        }
    };
    var memory: PageClasses(Memory.grow) = .{};
    const step = memory.alloc(20 * page).?;
    memory.release(step[0 .. 20 * page]);
    try std.testing.expect(memory.alloc(9 * page).? != step);
    try std.testing.expectEqual(step, memory.alloc(19 * page + 1).?);
    try std.testing.expect(memory.holds(19 * page, 20 * page) and !memory.holds(20 * page, 20 * page + 1));

    var random = std.Random.DefaultPrng.init(7);
    var owner: [most]u8 = @splat(0);
    var held: [16]?[]u8 = @splat(null);
    for (0..3000) |_| {
        const slot = random.random().uintLessThan(usize, held.len);
        const name: u8 = @intCast(slot + 1);
        if (held[slot]) |own| {
            const place = (@intFromPtr(own.ptr) - @intFromPtr(Memory.at(0))) / page;
            const pages = own.len / page;
            for (owner[place..][0..pages]) |item| try std.testing.expectEqual(name, item);
            @memset(owner[place..][0..pages], 0);
            memory.release(own);
            held[slot] = null;
        } else {
            const pages = 1 + random.random().uintLessThan(usize, 14);
            const start = memory.alloc(pages * page) orelse continue;
            const place = (@intFromPtr(start) - @intFromPtr(Memory.at(0))) / page;
            for (owner[place..][0..pages]) |item| try std.testing.expectEqual(@as(u8, 0), item);
            @memset(owner[place..][0..pages], name);
            held[slot] = start[0 .. pages * page];
        }
    }
}
