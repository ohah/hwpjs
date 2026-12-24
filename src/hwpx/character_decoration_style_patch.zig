//! 선모양만 갱신하며 type/color/알 수 없는 속성과 자식은 보존합니다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const Kind = @import("../model/character_line_style.zig").Kind;
const fromName = @import("../model/character_line_style.zig").fromName;
const line_style = @import("line_style_values.zig");
pub fn write(a: std.mem.Allocator, tree: *const Tree, node: usize, strike: bool, style: Kind, limit: usize) ![]u8 {
    const name = if (strike) "strikeout" else "underline";
    const source = try current(a, tree, node, strike);
    // HWPX에서는 모양이 곧 취소선의 켜짐 여부입니다. 꺼진 글자를 모양만으로 켜지 않습니다.
    if (strike and @import("character_strike_values.zig").enabled(source) == false) {
        a.free(source);
        return error.InactiveCharacterStrikeStyle;
    }
    defer a.free(source);
    const before = fromName(source) orelse return error.UnsupportedCharacterLineStyle;
    if (before == style) return a.dupe(u8, tree.sourceOf(node));
    return @import("character_child_attribute_patch.zig").write(a, tree, node, name, "shape", line_style.exchanged(@tagName(style)), limit);
}
/// The name of the line that is drawn.
fn current(a: std.mem.Allocator, tree: *const Tree, node: usize, strike: bool) ![]const u8 {
    const name = if (strike) "strikeout" else "underline";
    var found: ?usize = null;
    var child = tree.elements[node].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) if (tree.elements[index].is(@import("document_xml.zig").head_uri, name)) {
        if (found != null) return error.DuplicateCharacterDecoration;
        found = index;
    };
    const index = found orelse return error.MissingCharacterDecoration;
    const attr = (try tree.attributeValue(a, index, "", "shape")) orelse return error.MissingCharacterLineStyle;
    return line_style.meaning(a, try attr.toUtf8(a, 4096));
}
pub fn matches(a: std.mem.Allocator, tree: *const Tree, node: usize, patch: @import("../model/document.zig").CharacterPropertyPatch) !bool {
    inline for (.{ .{ "underline_style", false }, .{ "strike_style", true } }) |entry| if (@field(patch, entry[0])) |style| {
        const value = current(a, tree, node, entry[1]) catch |err| {
            // 같은 batch의 기존 kind writer가 부재 자식을 생성합니다. style-only나 malformed 자식은 허용하지 않습니다.
            if (err == error.MissingCharacterDecoration and !entry[1] and patch.underline_kind != null and patch.underline_kind.? != .none) return false;
            return err;
        };
        defer a.free(value);
        if (fromName(value) != style) return false;
    };
    return true;
}
