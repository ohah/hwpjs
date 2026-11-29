//! Shared lexical profile for source-bound HWP5 and HWPX web addresses.
const std = @import("std");

/// Source spelling is significant. This lexical profile is shared with
/// callers: ASCII http(s), DNS labels, optional decimal port, URI suffix.
pub fn validate(url: []const u8, max_url_bytes: usize) !void {
    if (url.len > max_url_bytes) return error.LimitExceeded;
    const prefix: usize = if (std.mem.startsWith(u8, url, "https://")) 8 else if (std.mem.startsWith(u8, url, "http://")) 7 else return error.InvalidHyperlinkUrl;
    const rest = url[prefix..];
    const authority_end = std.mem.indexOfAny(u8, rest, "/?#") orelse rest.len;
    const authority = rest[0..authority_end];
    const host_end = std.mem.indexOfScalar(u8, authority, ':') orelse authority.len;
    const host = authority[0..host_end];
    const labels = if (std.mem.endsWith(u8, host, ".")) host[0 .. host.len - 1] else host;
    if (labels.len == 0 or labels.len > 253) return error.InvalidHyperlinkUrl;
    var parts = std.mem.splitScalar(u8, labels, '.');
    while (parts.next()) |part| {
        if (part.len == 0 or part.len > 63 or !std.ascii.isAlphanumeric(part[0]) or !std.ascii.isAlphanumeric(part[part.len - 1]))
            return error.InvalidHyperlinkUrl;
        for (part) |byte| if (!std.ascii.isAlphanumeric(byte) and byte != '-') return error.InvalidHyperlinkUrl;
    }
    if (host_end != authority.len) {
        const port = authority[host_end + 1 ..];
        if (port.len == 0 or port.len > 5) return error.InvalidHyperlinkUrl;
        for (port) |byte| if (!std.ascii.isDigit(byte)) return error.InvalidHyperlinkUrl;
        _ = std.fmt.parseInt(u16, port, 10) catch return error.InvalidHyperlinkUrl;
    }
    const suffix = rest[authority_end..];
    var cursor: usize = 0;
    while (cursor < suffix.len) : (cursor += 1) {
        const byte = suffix[cursor];
        if (byte == '%') {
            if (suffix.len - cursor < 3 or !std.ascii.isHex(suffix[cursor + 1]) or !std.ascii.isHex(suffix[cursor + 2]))
                return error.InvalidHyperlinkUrl;
            cursor += 2;
        } else if (!std.ascii.isAlphanumeric(byte) and std.mem.indexOfScalar(u8, "-._~!$&'()*+,=:@/?#[]", byte) == null) {
            return error.InvalidHyperlinkUrl;
        }
    }
}
