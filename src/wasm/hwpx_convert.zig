//! HWP 5.0 파일의 바이트를 HWPX 꾸러미로 바꾼다. 편집 중인 문서는 건드리지 않는다.
const a = @import("memory.zig").allocator;
const Converted = @import("../convert/root.zig").Converted;
var output: ?Converted = null;

export fn hwpx_convert_free() void {
    if (output) |*value| value.deinit();
    output = null;
}
export fn hwpx_convert(ptr: [*]const u8, len: usize) u32 {
    hwpx_convert_free();
    output = @import("../convert/root.zig").hwpx(a, ptr[0..len]) catch |err| {
        _ = @import("cfb.zig").fail(err);
        return 0;
    };
    return 1;
}
export fn hwpx_convert_ptr() usize {
    return if (output) |value| @intFromPtr(value.bytes.ptr) else 0;
}
export fn hwpx_convert_len() usize {
    return if (output) |value| value.bytes.len else 0;
}
/// 옮기지 못한 것의 JSON 목록.
export fn hwpx_convert_losses_ptr() usize {
    return if (output) |value| @intFromPtr(value.losses.ptr) else 0;
}
export fn hwpx_convert_losses_len() usize {
    return if (output) |value| value.losses.len else 0;
}

export fn hwp5_convert(ptr: [*]const u8, len: usize) u32 {
    return toHwp5(ptr, len, @import("../convert/hwp5.zig").convert);
}

export fn hwp5_convert_xml_rgb(ptr: [*]const u8, len: usize) u32 {
    return toHwp5(ptr, len, @import("../convert/hwp5.zig").convertWithXmlColors);
}

fn toHwp5(ptr: [*]const u8, len: usize, comptime convert: anytype) u32 {
    hwpx_convert_free();
    output = convert(a, ptr[0..len]) catch |err| {
        _ = @import("cfb.zig").fail(err);
        return 0;
    };
    return 1;
}
