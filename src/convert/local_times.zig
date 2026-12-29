//! FILETIME has to identify an instant. A local clock has no time zone.
//! Keep its spelling only for HWPJS round trips of an unchanged summary.
const std = @import("std");
const model = @import("../model/document_info.zig");
const Node = @import("../cfb/writer.zig").Node;
const Bytes = []const u8;
const name = "HWPJS.LocalTimes.v1";
pub const path = "/" ++ name;

fn binding(summary: Bytes, payload: Bytes) [32]u8 {
    var sha = std.crypto.hash.sha2.Sha256.init(.{});
    sha.update(name);
    sha.update(&.{@intCast(payload.len)});
    sha.update(payload);
    sha.update(summary);
    return sha.finalResult();
}

pub fn append(a: std.mem.Allocator, nodes: *std.ArrayList(Node), summary: Bytes, local: model.LocalTimes) !void {
    if (local[0].len == 0 and local[1].len == 0) return;
    const n = 2 + local[0].len + local[1].len;
    const data = try a.alloc(u8, n + 32);
    data[0] = @intCast(local[0].len);
    data[1] = @intCast(local[1].len);
    @memcpy(data[2..][0..local[0].len], local[0]);
    @memcpy(data[2 + local[0].len .. n], local[1]);
    data[n..][0..32].* = binding(summary, data[0..n]);
    try nodes.append(a, .{ .name = name, .parent = 0, .content = data });
}

pub fn read(summary: Bytes, raw: Bytes) ?model.LocalTimes {
    if (raw.len < 53 or raw.len > 74) return null;
    const n = raw.len - 32;
    const mid = 2 + @as(usize, raw[0]);
    if (mid + raw[1] != n or !std.mem.eql(u8, raw[n..], &binding(summary, raw[0..n]))) return null;
    const local = model.LocalTimes{ raw[2..mid], raw[mid..n] };
    for (local) |text| if (text.len != 0 and model.localClock(text).len == 0) return null;
    return local;
}
