//! CRC-32 of a ZIP entry, eight bytes at a time. A saved section is some ten megabytes long.
const std = @import("std");

const tables = make: {
    @setEvalBranchQuota(20_000);
    var made: [8][256]u32 = undefined;
    for (0..256) |byte| {
        var value: u32 = byte;
        for (0..8) |_| value = (value >> 1) ^ (if (value & 1 != 0) 0xedb88320 else 0);
        made[0][byte] = value;
    }
    for (1..8) |step| for (0..256) |byte| {
        const last = made[step - 1][byte];
        made[step][byte] = (last >> 8) ^ made[0][last & 0xff];
    };
    break :make made;
};

pub fn hash(bytes: []const u8) u32 {
    var value: u32 = 0xffffffff;
    var at: usize = 0;
    while (at + 8 <= bytes.len) : (at += 8) {
        const low = std.mem.readInt(u32, bytes[at..][0..4], .little) ^ value;
        const high = std.mem.readInt(u32, bytes[at + 4 ..][0..4], .little);
        value = tables[7][low & 0xff] ^ tables[6][(low >> 8) & 0xff] ^ tables[5][(low >> 16) & 0xff] ^ tables[4][low >> 24] ^
            tables[3][high & 0xff] ^ tables[2][(high >> 8) & 0xff] ^ tables[1][(high >> 16) & 0xff] ^ tables[0][high >> 24];
    }
    for (bytes[at..]) |byte| value = (value >> 8) ^ tables[0][(value ^ byte) & 0xff];
    return ~value;
}

test "ZIP CRC-32 reads eight bytes at a time like the standard one" {
    var bytes: [1000]u8 = undefined;
    var random = std.Random.DefaultPrng.init(3);
    random.random().bytes(&bytes);
    for (0..40) |start| for ([_]usize{ start, start + 1, 77, 512, 999, 1000 }) |end| if (start <= end)
        try std.testing.expectEqual(std.hash.Crc32.hash(bytes[start..end]), hash(bytes[start..end]));
    try std.testing.expectEqual(@as(u32, 0xcbf43926), hash("123456789"));
}
