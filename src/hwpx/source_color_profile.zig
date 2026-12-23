//! HWPX source color compatibility, not producer authentication.
//! Only exact observed identities and observed fields differ from standard RGB.
const std = @import("std");
const Version = @import("version_xml.zig").Version;
const rgb = @import("../model/rgb_color.zig");
pub const Encoding = enum { rgb24, colorref24 };
pub const Field = enum { win_brush_face_color, win_brush_hatch_color, gradation_color_value, character_text_color, character_decoration_color, other };
pub const Profile = struct { id: []const u8 = "unknown", encoding: Encoding = .rgb24, verified: bool = false };
const old: Profile = .{ .id = "hangul-10.0.0.5060-xml1.2", .encoding = .colorref24, .verified = true };
const modern: Profile = .{ .id = "hangul-12.0.0.4426-xml1.5", .encoding = .rgb24, .verified = true };
fn equals(value: ?[]u8, expected: []const u8) bool {
    return if (value) |text| std.mem.eql(u8, text, expected) else false;
}
pub fn classify(value: ?*const Version) Profile {
    const v = value orelse return .{};
    const authored = @import("../model/authored_hwpx_profile.zig");
    if (v.major == authored.major and v.minor == authored.minor and v.micro == authored.micro and v.build_number == authored.build_number and v.os == authored.os and v.patch == null and v.revision == null and equals(v.target_application, authored.target_application) and equals(v.application, authored.application) and equals(v.xml_version, authored.xml_version) and equals(v.app_version, authored.app_version)) return .{ .id = "hwpjs-authored-v1-rgb24", .encoding = .rgb24, .verified = true };
    if (v.major != 5 or v.minor != 1 or v.os != 1 or v.patch != null or v.revision != null or !equals(v.target_application, "WORDPROCESSOR") or !equals(v.application, "Hancom Office Hangul")) return .{};
    if (v.micro == 0 and v.build_number == 1 and equals(v.xml_version, "1.2") and equals(v.app_version, "10, 0, 0, 5060 WIN32LEWindows_8")) return old;
    if (v.micro == 1 and v.build_number == 0 and equals(v.xml_version, "1.5") and equals(v.app_version, "12, 0, 0, 4426 WIN32LEWindows_10")) return modern;
    return .{};
}
fn swaps(profile: Profile, field: Field) bool {
    return profile.encoding == .colorref24 and switch (field) {
        .win_brush_face_color, .win_brush_hatch_color, .gradation_color_value, .character_text_color, .character_decoration_color => true,
        .other => false,
    };
}
pub fn decodeNumber(profile: Profile, field: Field, raw: u32) !u32 {
    try rgb.validate(raw);
    return if (swaps(profile, field)) rgb.hwp5(raw) else raw;
}
/// null is unsupported/non-six-digit source, never a guessed black/alpha.
pub fn decode(profile: Profile, field: Field, raw: []const u8) ?u32 {
    const value = rgb.xml(raw) orelse return null;
    return if (swaps(profile, field)) rgb.hwp5(value) else value;
}
pub fn encodeNumber(profile: Profile, field: Field, canonical: u32) !u32 {
    try rgb.validate(canonical);
    return if (swaps(profile, field)) rgb.hwp5(canonical) else canonical;
}
pub fn encode(a: std.mem.Allocator, profile: Profile, field: Field, canonical: u32) ![]u8 {
    return rgb.format(a, try encodeNumber(profile, field, canonical));
}

/// Colors of a charPr in the order of the source, for writers that copy them as they are.
pub fn encodeCharacter(profile: Profile, properties: @import("../model/document.zig").CharacterPropertyPatch) !@import("../model/document.zig").CharacterPropertyPatch {
    var stored = properties;
    if (stored.text_color) |*color| color.* = try encodeNumber(profile, .character_text_color, color.*);
    if (stored.underline_color) |*color| color.* = try encodeNumber(profile, .character_decoration_color, color.*);
    if (stored.strike_color) |*color| color.* = try encodeNumber(profile, .character_decoration_color, color.*);
    if (stored.shadow) |*shadow| if (shadow.color) |*color| {
        color.* = try encodeNumber(profile, .character_decoration_color, color.*);
    };
    if (stored.shade) |*shade| switch (shade.*) {
        .color => |*color| color.* = try encodeNumber(profile, .character_decoration_color, color.*),
        .none => {},
    };
    return stored;
}
/// Takes over `raw`. Text that is no plain color stays as it is.
pub fn decodeText(a: std.mem.Allocator, profile: Profile, field: Field, raw: []const u8) ![]const u8 {
    if (!swaps(profile, field)) return raw;
    const color = decode(profile, field, raw) orelse return raw;
    errdefer a.free(raw);
    const text = try rgb.format(a, color);
    a.free(raw);
    return text;
}

pub const SemanticFillColor = struct {
    node: usize,
    field: []const u8 = "winBrush.faceColor",
    rgb: ?u32,
};

/// Compatibility view; values are copied from the canonical fill array.
pub const SemanticFaceColor = SemanticFillColor;
