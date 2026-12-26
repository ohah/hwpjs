//! 원본 BorderFill clone과 sparse 속성 변경. 표·글자·문단 선택 정책은 포함하지 않습니다.
const std = @import("std");
const Tree = @import("xml_part_tree.zig").Tree;
const p = @import("../model/border_fill_patch.zig");
const profile_mod = @import("source_color_profile.zig");
const line_style = @import("line_style_values.zig");
const head = @import("document_xml.zig").head_uri;
const core = "http://www.hancom.co.kr/hwpml/2011/core";
const edge_names = [_][]const u8{ "leftBorder", "rightBorder", "topBorder", "bottomBorder" };
pub fn direct(tree: *const Tree, parent: usize, uri: []const u8, name: []const u8) !?usize {
    var found: ?usize = null;
    var cursor = tree.elements[parent].first_child;
    while (cursor) |index| : (cursor = tree.elements[index].next_sibling) if (tree.elements[index].is(uri, name)) {
        if (found != null) return error.DuplicateBorderFillChild;
        found = index;
    };
    return found;
}
pub fn attribute(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, text: []const u8, limit: usize) ![]u8 {
    // text는 enum/숫자/검증 RGB만 상위에서 생성합니다. 임의 XML 문자열은 받지 않습니다.
    for (text) |c| if (c == '&' or c == '<' or c == '>' or c == '\'' or c == '"') return error.InvalidBorderFillAttribute;
    const raw = try tree.attributeValue(a, node, "", name);
    const replacement = if (raw) |v| try std.fmt.allocPrint(a, "{c}{s}{c}", .{ v.raw[0], text, v.raw[0] }) else try std.fmt.allocPrint(a, " {s}=\"{s}\"", .{ name, text });
    defer a.free(replacement);
    const start = if (raw) |v| @intFromPtr(v.raw.ptr) - @intFromPtr(tree.source.ptr) else tree.elements[node].start_tag.end - (if (tree.elements[node].end_tag == null) @as(usize, 2) else 1);
    return @import("xml_source_writer.zig").write(a, tree.source, &.{.{ .start = start, .end = start + if (raw) |v| v.raw.len else @as(usize, 0), .text = "", .serialized_xml = replacement }}, limit);
}
const Assignment = struct { node: usize, name: []const u8, text: []u8 };
/// 선 하나의 종류·굵기·색 가운데 바꿀 것을 모은다. 값마다 문서를 다시 해석하지 않는다.
fn assignLine(a: std.mem.Allocator, output: *std.ArrayList(Assignment), node: usize, line: anytype, profile: profile_mod.Profile) !void {
    inline for (.{ .{ "style", "type" }, .{ "width_hundredth_mm", "width" }, .{ "color", "color" } }) |entry| if (@field(line, entry[0])) |value| {
        const text = if (comptime std.mem.eql(u8, entry[0], "style")) try a.dupe(u8, line_style.exchanged(@tagName(value))) else if (comptime std.mem.eql(u8, entry[0], "color")) try profile_mod.encode(a, profile, .line_color, value) else try widthText(a, value);
        output.append(a, .{ .node = node, .name = entry[1], .text = text }) catch |err| {
            a.free(text);
            return err;
        };
    };
}
fn attributes(a: std.mem.Allocator, tree: *const Tree, assignments: []const Assignment, limit: usize) ![]u8 {
    var changes: std.ArrayList(writer.Change) = .empty;
    defer {
        for (changes.items) |change| a.free(change.serialized_xml.?);
        changes.deinit(a);
    }
    for (assignments) |item| {
        for (item.text) |c| if (c == '&' or c == '<' or c == '>' or c == '\'' or c == '"') return error.InvalidBorderFillAttribute;
        const raw = try tree.attributeValue(a, item.node, "", item.name);
        const element = tree.elements[item.node];
        const start = if (raw) |v| @intFromPtr(v.raw.ptr) - @intFromPtr(tree.source.ptr) else element.start_tag.end - (if (element.end_tag == null) @as(usize, 2) else 1);
        // 없던 속성들은 여는 태그 끝의 같은 자리에 차례로 붙는다.
        const same: ?*writer.Change = if (raw != null) null else for (changes.items) |*change| {
            if (change.start == start and change.end == start) break change;
        } else null;
        const text = if (raw) |v| try std.fmt.allocPrint(a, "{c}{s}{c}", .{ v.raw[0], item.text, v.raw[0] }) else try std.fmt.allocPrint(a, "{s} {s}=\"{s}\"", .{ if (same) |change| change.serialized_xml.? else "", item.name, item.text });
        if (same) |change| {
            a.free(change.serialized_xml.?);
            change.serialized_xml = text;
            continue;
        }
        changes.append(a, .{ .start = start, .end = start + if (raw) |v| v.raw.len else @as(usize, 0), .text = "", .serialized_xml = text }) catch |err| {
            a.free(text);
            return err;
        };
    }
    std.mem.sort(writer.Change, changes.items, {}, struct {
        fn less(_: void, left: writer.Change, right: writer.Change) bool {
            return left.start < right.start;
        }
    }.less);
    return writer.write(a, tree.source, changes.items, limit);
}
const writer = @import("xml_source_writer.zig");
fn readText(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?[]u8 {
    return if (try tree.attributeValue(a, node, "", name)) |v| try v.toUtf8(a, 4096) else null;
}
fn readUnsigned(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !?u32 {
    const value = (try readText(a, tree, node, name)) orelse return null;
    defer a.free(value);
    return @import("xml_values.zig").unsigned32(value) catch null;
}
fn readColor(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, profile: profile_mod.Profile, field: profile_mod.Field) !?u32 {
    const value = (try readText(a, tree, node, name)) orelse return null;
    defer a.free(value);
    return profile_mod.decode(profile, field, value);
}
/// Hangul writes "no color" as the word or as a color with the reserved high byte.
fn noColor(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8) !bool {
    const value = (try readText(a, tree, node, name)) orelse return false;
    defer a.free(value);
    return std.mem.eql(u8, value, "none") or (value.len == 9 and std.ascii.startsWithIgnoreCase(value, "#ff"));
}
fn readWidth(a: std.mem.Allocator, raw: []const u8) !?u16 {
    _ = a;
    if (!std.mem.endsWith(u8, raw, " mm")) return null;
    const number = raw[0 .. raw.len - 3];
    if (number.len == 0) return null;
    var whole: u32 = 0;
    var fraction: u32 = 0;
    var digits: usize = 0;
    var dot = false;
    var whole_digits: usize = 0;
    for (number) |c| {
        if (c == '.') {
            if (dot or whole_digits == 0) return null;
            dot = true;
            continue;
        }
        if (c < '0' or c > '9') return null;
        if (!dot) {
            whole = std.math.mul(u32, whole, 10) catch return null;
            whole = std.math.add(u32, whole, c - '0') catch return null;
            whole_digits += 1;
        } else {
            if (digits < 2) fraction = fraction * 10 + c - '0' else if (c != '0') return null;
            digits += 1;
        }
    }
    if (whole_digits == 0 or (dot and digits == 0)) return null;
    if (digits == 1) fraction *= 10;
    const scaled = std.math.add(u32, std.math.mul(u32, whole, 100) catch return null, fraction) catch return null;
    for (p.widths) |value| if (scaled == value) return value;
    return null;
}
pub fn observe(a: std.mem.Allocator, tree: *const Tree, node: usize, profile: profile_mod.Profile) !p.Value {
    return observeSelected(a, tree, node, profile, @splat(true), true);
}
pub fn observeSelected(a: std.mem.Allocator, tree: *const Tree, node: usize, profile: profile_mod.Profile, mask: [4]bool, background: bool) !p.Value {
    return observeSelectedWithDiagonal(a, tree, node, profile, mask, background, null);
}
/// Additive selected diagonal observation; old callers keep their exact field scope.
pub fn observeSelectedWithDiagonal(a: std.mem.Allocator, tree: *const Tree, node: usize, profile: profile_mod.Profile, mask: [4]bool, background: bool, diagonal: ?p.DiagonalPatch) !p.Value {
    if (!tree.elements[node].is(head, "borderFill")) return error.InvalidBorderFillElement;
    var out: p.Value = .{};
    for (edge_names, 0..) |name, i| {
        if (!mask[i]) continue;
        if (try direct(tree, node, head, name)) |edge| {
            if (try readText(a, tree, edge, "type")) |token| {
                defer a.free(token);
                out.edges[i].style = std.meta.stringToEnum(p.Style, line_style.exchanged(token));
            }
            if (try readText(a, tree, edge, "width")) |token| {
                defer a.free(token);
                out.edges[i].width_hundredth_mm = try readWidth(a, token);
            }
            out.edges[i].color = try readColor(a, tree, edge, "color", profile, .line_color);
        }
    }
    if (diagonal) |selected| {
        if (selected.directions != null) out.diagonal.directions = try diagonalDirections(a, tree, node);
        if (try direct(tree, node, head, "diagonal")) |stroke| {
            if (selected.stroke.style != null) if (try readText(a, tree, stroke, "type")) |token| {
                defer a.free(token);
                out.diagonal.stroke.style = std.meta.stringToEnum(p.Style, line_style.exchanged(token));
            };
            if (selected.stroke.width_hundredth_mm != null) if (try readText(a, tree, stroke, "width")) |token| {
                defer a.free(token);
                out.diagonal.stroke.width_hundredth_mm = try readWidth(a, token);
            };
            if (selected.stroke.color != null) out.diagonal.stroke.color = try readColor(a, tree, stroke, "color", profile, .line_color);
        }
    }
    if (!background) return out;
    const brush = (try direct(tree, node, core, "fillBrush")) orelse {
        out.background = .none;
        return out;
    };
    var counts: usize = 0;
    var child = tree.elements[brush].first_child;
    while (child) |index| : (child = tree.elements[index].next_sibling) {
        counts += 1;
    }
    if (counts == 0) {
        out.background = .none;
        return out;
    }
    if (counts != 1) return out;
    if (try direct(tree, brush, core, "winBrush")) |win| {
        const style = try readText(a, tree, win, "hatchStyle");
        defer if (style) |v| a.free(v);
        const face = (try readColor(a, tree, win, "faceColor", profile, .win_brush_face_color)) orelse {
            if (style == null and try noColor(a, tree, win, "faceColor")) out.background = .none;
            return out;
        };
        if (style == null) {
            out.background = .{ .solid = .{ .color = face, .hatch_color = try readColor(a, tree, win, "hatchColor", profile, .win_brush_hatch_color) } };
            return out;
        }
        const hatch = std.meta.stringToEnum(p.Hatch, style.?) orelse return out;
        const hatch_color = (try readColor(a, tree, win, "hatchColor", profile, .win_brush_hatch_color)) orelse return out;
        out.background = .{ .hatch = .{ .face = face, .hatch = hatch_color, .style = hatch } };
        return out;
    }
    if (try direct(tree, brush, core, "gradation")) |grad| {
        const kind = (try readText(a, tree, grad, "type")) orelse return out;
        defer a.free(kind);
        if (!std.mem.eql(u8, kind, "LINEAR")) return out;
        const angle = (try readUnsigned(a, tree, grad, "angle")) orelse return out;
        const x = (try readUnsigned(a, tree, grad, "centerX")) orelse return out;
        const y = (try readUnsigned(a, tree, grad, "centerY")) orelse return out;
        const step = (try readUnsigned(a, tree, grad, "step")) orelse return out;
        const center = (try readUnsigned(a, tree, grad, "stepCenter")) orelse return out;
        if (angle >= 360 or x > 100 or y > 100 or step > 100 or center > 100) return out;
        if ((try readUnsigned(a, tree, grad, "colorNum")) orelse 2 != 2) return out;
        var colors: [2]u32 = undefined;
        var count: usize = 0;
        child = tree.elements[grad].first_child;
        while (child) |index| : (child = tree.elements[index].next_sibling) {
            if (!tree.elements[index].is(core, "color") or count >= 2) return out;
            colors[count] = (try readColor(a, tree, index, "value", profile, .gradation_color_value)) orelse return out;
            count += 1;
        }
        if (count != 2) return out;
        out.background = .{ .linear = .{ .colors = colors, .angle = @intCast(angle), .center_x = @intCast(x), .center_y = @intCast(y), .step = @intCast(step), .step_center = @intCast(center) } };
    }
    return out;
}
fn textIs(a: std.mem.Allocator, tree: *const Tree, node: usize, name: []const u8, expected: []const u8) !bool {
    const value = (try readText(a, tree, node, name)) orelse return false;
    defer a.free(value);
    return std.mem.eql(u8, value, expected);
}
const diagonal_values = @import("../model/table_diagonal_values.zig");
/// The schema makes both elements optional: a resource without one draws no line in that direction.
fn diagonalDirections(a: std.mem.Allocator, tree: *const Tree, node: usize) !?p.DiagonalDirections {
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const scratch = arena.allocator();
    var values: [5]?[]const u8 = .{ try readText(scratch, tree, node, "centerLine"), null, null, null, null };
    for ([_][]const u8{ "slash", "backSlash" }, 0..) |name, index| if (try direct(tree, node, head, name)) |child| {
        values[1 + index * 2] = try readText(scratch, tree, child, "type");
        values[2 + index * 2] = try readText(scratch, tree, child, "Crooked");
    };
    return diagonal_values.fromHwpx(values[0], values[1], values[2], values[3], values[4]);
}
fn emptyDirection(comptime name: []const u8) []const u8 {
    return "<" ++ name ++ " xmlns=\"" ++ head ++ "\" type=\"NONE\" Crooked=\"0\" isCounter=\"0\"/>";
}
/// The two direction elements lead the schema sequence, slash first.
fn withDirections(a: std.mem.Allocator, tree: *const Tree, node: usize, limit: usize) ![]u8 {
    const slash = try direct(tree, node, head, "slash");
    const back = try direct(tree, node, head, "backSlash");
    if (slash != null and back != null) return a.dupe(u8, tree.source);
    const element = tree.elements[node];
    const ending = element.end_tag orelse return error.MissingBorderFillEndTag;
    const at = if (slash) |child| tree.elements[child].end else if (element.first_child) |child| tree.elements[child].start_tag.start else ending.start;
    const added: []const u8 = if (slash != null) emptyDirection("backSlash") else if (back != null) emptyDirection("slash") else comptime emptyDirection("slash") ++ emptyDirection("backSlash");
    return @import("xml_source_writer.zig").write(a, tree.source, &.{.{ .start = at, .end = at, .text = "", .serialized_xml = added }}, limit);
}
/// The width names of the schema: one decimal unless the second one is needed.
fn widthText(a: std.mem.Allocator, hundredth_mm: u16) ![]u8 {
    if (hundredth_mm % 10 == 0) return std.fmt.allocPrint(a, "{d}.{d} mm", .{ hundredth_mm / 100, hundredth_mm % 100 / 10 });
    return std.fmt.allocPrint(a, "{d}.{d:0>2} mm", .{ hundredth_mm / 100, hundredth_mm % 100 });
}
fn parse(a: std.mem.Allocator, bytes: []const u8, tree: *const Tree, limit: usize) !Tree {
    return @import("xml_part_tree.zig").parse(a, bytes, .header, null, tree.item_index, .{ .max_xml_bytes = limit });
}
fn rawBackgroundXml(a: std.mem.Allocator, b: p.Background, profile: profile_mod.Profile) ![]u8 {
    switch (b) {
        .none => return a.dupe(u8, ""),
        .solid => |v| {
            const face = try profile_mod.encode(a, profile, .win_brush_face_color, v.color);
            defer a.free(face);
            return std.fmt.allocPrint(a, "<fillBrush xmlns=\"{s}\"><winBrush faceColor=\"{s}\"/></fillBrush>", .{ core, face });
        },
        .hatch => |v| {
            const face = try profile_mod.encode(a, profile, .win_brush_face_color, v.face);
            defer a.free(face);
            const hatch = try profile_mod.encode(a, profile, .win_brush_hatch_color, v.hatch);
            defer a.free(hatch);
            return std.fmt.allocPrint(a, "<fillBrush xmlns=\"{s}\"><winBrush faceColor=\"{s}\" hatchColor=\"{s}\" hatchStyle=\"{s}\"/></fillBrush>", .{ core, face, hatch, @tagName(v.style) });
        },
        .linear => |g| {
            const c0 = try profile_mod.encode(a, profile, .gradation_color_value, g.colors[0]);
            defer a.free(c0);
            const c1 = try profile_mod.encode(a, profile, .gradation_color_value, g.colors[1]);
            defer a.free(c1);
            return std.fmt.allocPrint(a, "<fillBrush xmlns=\"{s}\"><gradation type=\"LINEAR\" angle=\"{d}\" centerX=\"{d}\" centerY=\"{d}\" step=\"{d}\" stepCenter=\"{d}\" colorNum=\"2\"><color value=\"{s}\"/><color value=\"{s}\"/></gradation></fillBrush>", .{ core, g.angle, g.center_x, g.center_y, g.step, g.step_center, c0, c1 });
        },
    }
}
fn backgroundXml(a: std.mem.Allocator, b: p.Background, profile: profile_mod.Profile, alpha: ?[]const u8, old_hatch: ?[]const u8) ![]u8 {
    var raw = try rawBackgroundXml(a, b, profile);
    errdefer a.free(raw);
    if (b == .solid) {
        const hatch: ?[]u8 = if (b.solid.hatch_color) |color| blk: {
            const token = try profile_mod.encode(a, profile, .win_brush_hatch_color, color);
            defer a.free(token);
            break :blk try std.fmt.allocPrint(a, "\"{s}\"", .{token});
        } else null;
        defer if (hatch) |value| a.free(value);
        const retained = if (hatch) |value| value else old_hatch;
        if (retained) |value| {
            const marker = "<winBrush ";
            const offset = (std.mem.indexOf(u8, raw, marker) orelse return error.MissingBackgroundChild) + marker.len;
            const next = try std.fmt.allocPrint(a, "{s}hatchColor={s} {s}", .{ raw[0..offset], value, raw[offset..] });
            a.free(raw);
            raw = next;
        }
    }
    if (alpha == null or b == .none) return raw;
    const marker = if (b == .linear) "<gradation " else "<winBrush ";
    const offset = (std.mem.indexOf(u8, raw, marker) orelse return error.MissingBackgroundChild) + marker.len;
    const result = try std.fmt.allocPrint(a, "{s}alpha={s} {s}", .{ raw[0..offset], alpha.?, raw[offset..] });
    a.free(raw);
    return result;
}

pub fn write(a: std.mem.Allocator, whole: *const Tree, source_node: usize, patch: p.Patch, limit: usize, profile: profile_mod.Profile) ![]u8 {
    try p.validate(patch);
    if (whole.part_kind != .header or source_node >= whole.elements.len or !whole.elements[source_node].is(head, "borderFill")) return error.InvalidBorderFillElement;
    var local = try @import("header_fragment_tree.zig").isolate(a, whole, source_node);
    defer local.deinit(a);
    const tree = &local.tree;
    const node = local.node;
    var current = try a.dupe(u8, tree.source);
    defer a.free(current);
    var assignments: std.ArrayList(Assignment) = .empty;
    defer {
        for (assignments.items) |item| a.free(item.text);
        assignments.deinit(a);
    }
    for (patch.border.edges, 0..) |e, i| if (e) |edge| {
        if (edge.style == null and edge.width_hundredth_mm == null and edge.color == null) continue;
        try assignLine(a, &assignments, (try direct(tree, node, head, edge_names[i])) orelse return error.MissingBorderFillEdge, edge, profile);
    };
    if (assignments.items.len != 0) {
        const next = try attributes(a, tree, assignments.items, limit);
        a.free(current);
        current = next;
    }
    if (patch.diagonal) |diagonal| {
        if (diagonal.directions) |directions| {
            var parsed = try parse(a, current, tree, limit);
            defer parsed.deinit(a);
            const before = try diagonalDirections(a, &parsed, node) orelse return error.UnsupportedCellDiagonalGeometry;
            if (directions != .none and (try direct(&parsed, node, head, "diagonal")) == null and
                (diagonal.stroke.style == null or diagonal.stroke.width_hundredth_mm == null or diagonal.stroke.color == null)) return error.IncompleteCellDiagonalStroke;
            if (before != directions) {
                const seeded = try withDirections(a, &parsed, node, limit);
                a.free(current);
                current = seeded;
                const shape = diagonal_values.hwpx(directions);
                var target = try parse(a, current, tree, limit);
                defer target.deinit(a);
                var written: std.ArrayList(Assignment) = .empty;
                defer {
                    for (written.items) |item| a.free(item.text);
                    written.deinit(a);
                }
                const slash = (try direct(&target, node, head, "slash")).?;
                const back = (try direct(&target, node, head, "backSlash")).?;
                for ([_]struct { usize, []const u8, []const u8 }{
                    .{ node, "centerLine", shape.center_line },
                    .{ slash, "type", if (shape.slash) "CENTER" else "NONE" },
                    .{ slash, "Crooked", shape.slash_crooked },
                    .{ slash, "isCounter", "0" },
                    .{ back, "type", if (shape.back_slash) "CENTER" else "NONE" },
                    .{ back, "Crooked", shape.back_slash_crooked },
                    .{ back, "isCounter", "0" },
                }) |field| {
                    if (try textIs(a, &target, field[0], field[1], field[2])) continue;
                    const text = try a.dupe(u8, field[2]);
                    written.append(a, .{ .node = field[0], .name = field[1], .text = text }) catch |err| {
                        a.free(text);
                        return err;
                    };
                }
                const next = try attributes(a, &target, written.items, limit);
                a.free(current);
                current = next;
            }
        }
        if (p.edgeHas(diagonal.stroke)) {
            var parsed = try parse(a, current, tree, limit);
            defer parsed.deinit(a);
            if (try direct(&parsed, node, head, "diagonal") == null) {
                const stroke = diagonal.stroke;
                if (stroke.style == null or stroke.width_hundredth_mm == null or stroke.color == null) return error.IncompleteCellDiagonalStroke;
                const color = try profile_mod.encode(a, profile, .line_color, stroke.color.?);
                defer a.free(color);
                const width = try widthText(a, stroke.width_hundredth_mm.?);
                defer a.free(width);
                const fragment = try std.fmt.allocPrint(a, "<diagonal xmlns=\"{s}\" type=\"{s}\" width=\"{s}\" color=\"{s}\"/>", .{ head, line_style.exchanged(@tagName(stroke.style.?)), width, color });
                defer a.free(fragment);
                const ending = parsed.elements[node].end_tag orelse return error.MissingBorderFillEndTag;
                // The schema sequence puts the stroke between the edges and the fill.
                const at = if (try direct(&parsed, node, core, "fillBrush")) |brush| parsed.elements[brush].start_tag.start else ending.start;
                const next = try @import("xml_source_writer.zig").write(a, current, &.{.{ .start = at, .end = at, .text = "", .serialized_xml = fragment }}, limit);
                a.free(current);
                current = next;
            } else {
                var strokes: std.ArrayList(Assignment) = .empty;
                defer {
                    for (strokes.items) |item| a.free(item.text);
                    strokes.deinit(a);
                }
                try assignLine(a, &strokes, (try direct(&parsed, node, head, "diagonal")).?, diagonal.stroke, profile);
                const next = try attributes(a, &parsed, strokes.items, limit);
                a.free(current);
                current = next;
            }
        }
    }
    if (patch.background) |background| {
        var parsed = try parse(a, current, tree, limit);
        defer parsed.deinit(a);
        const child = try direct(&parsed, node, core, "fillBrush");
        var alpha: ?[]u8 = null;
        defer if (alpha) |raw| a.free(raw);
        var old_hatch: ?[]u8 = null;
        defer if (old_hatch) |raw| a.free(raw);
        if (child) |brush| {
            // The new fill replaces the old one as a whole, whatever that was. Only a
            // single color or gradient hands over its hatch color and transparency.
            if (parsed.elements[brush].first_child) |index| if (parsed.elements[index].next_sibling == null) {
                const color = parsed.elements[index].is(core, "winBrush");
                if (color) if (try parsed.attributeValue(a, index, "", "hatchColor")) |raw| {
                    old_hatch = try a.dupe(u8, raw.raw);
                };
                if (color or parsed.elements[index].is(core, "gradation")) if (try parsed.attributeValue(a, index, "", "alpha")) |raw| {
                    const decoded = try raw.toUtf8(a, 4096);
                    defer a.free(decoded);
                    if (@import("xml_values.zig").floatLexical(decoded)) |_| {
                        alpha = try a.dupe(u8, raw.raw);
                    } else |_| {}
                };
            };
        }
        const replacement = try backgroundXml(a, background, profile, alpha, old_hatch);
        defer a.free(replacement);
        const ending = parsed.elements[node].end_tag orelse return error.MissingBorderFillEndTag;
        const start = if (child) |index| parsed.elements[index].start_tag.start else ending.start;
        const end = if (child) |index| parsed.elements[index].end else start;
        const next = try @import("xml_source_writer.zig").write(a, current, &.{.{ .start = start, .end = end, .text = "", .serialized_xml = replacement }}, limit);
        a.free(current);
        current = next;
    }
    var parsed = try parse(a, current, tree, limit);
    defer parsed.deinit(a);
    return a.dupe(u8, parsed.sourceOf(node));
}
