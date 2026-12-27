//! Keep allocation classes stable when resizing WASM buffers.
const std = @import("std");
const backing = std.heap.wasm_allocator;
const page_classes = @import("page_classes.zig");
// Read leases compare allocator identities. A stateless vtable still needs a
// defined context pointer; comparing an undefined pointer is undefined behavior.
var identity: u8 = 0;
pub const allocator: std.mem.Allocator = .{ .ptr = &identity, .vtable = &.{ .alloc = alloc, .resize = resize, .remap = remap, .free = free } };

/// The buffers that the backing allocator would round up by more than a page.
var pages: page_classes.PageClasses(grow) = .{};
fn grow(count: usize) ?[*]u8 {
    const index = @wasmMemoryGrow(0, count);
    return if (index < 0) null else @ptrFromInt(@as(usize, @intCast(index)) * page_classes.page);
}
fn large(len: usize, alignment: std.mem.Alignment) bool {
    return len > 2 * page_classes.page and alignment.toByteUnits() <= page_classes.page;
}

fn sameClass(old_len: usize, new_len: usize, alignment: std.mem.Alignment) bool {
    const old_size = std.math.ceilPowerOfTwo(usize, @max(old_len +| @sizeOf(usize), alignment.toByteUnits())) catch return false;
    const new_size = std.math.ceilPowerOfTwo(usize, @max(new_len +| @sizeOf(usize), alignment.toByteUnits())) catch return false;
    return old_size == new_size;
}
fn alloc(_: *anyopaque, len: usize, alignment: std.mem.Alignment, ra: usize) ?[*]u8 {
    if (large(len, alignment)) return pages.alloc(len);
    return backing.rawAlloc(len, alignment, ra);
}
fn resize(_: *anyopaque, bytes: []u8, alignment: std.mem.Alignment, len: usize, ra: usize) bool {
    if (large(bytes.len, alignment))
        return large(len, alignment) and pages.holds(bytes.len, len);
    if (large(len, alignment) or !sameClass(bytes.len, len, alignment)) return false;
    return backing.rawResize(bytes, alignment, len, ra);
}
fn remap(context: *anyopaque, bytes: []u8, alignment: std.mem.Alignment, len: usize, ra: usize) ?[*]u8 {
    if (large(bytes.len, alignment) or large(len, alignment))
        return if (resize(context, bytes, alignment, len, ra)) bytes.ptr else null;
    if (!sameClass(bytes.len, len, alignment)) return null;
    return backing.rawRemap(bytes, alignment, len, ra);
}
fn free(_: *anyopaque, bytes: []u8, alignment: std.mem.Alignment, ra: usize) void {
    if (large(bytes.len, alignment)) return pages.release(bytes);
    backing.rawFree(bytes, alignment, ra);
}
