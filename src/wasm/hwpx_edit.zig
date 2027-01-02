//! One owned HWPX editing session per WASM instance.
const std = @import("std");
const a = @import("memory.zig").allocator;
const errors = @import("cfb.zig");
const editor = @import("../hwpx/editor_session.zig");
const histories = @import("../hwpx/editor_history.zig");
const read_scopes = @import("../hwpx/paragraph_read_scope.zig");
const ReadScope = union(enum) {
    section: read_scopes.Scope,
    document: read_scopes.DocumentScope,
    fn deinit(self: *ReadScope) void {
        switch (self.*) {
            inline else => |*scope| scope.deinit(),
        }
    }
};
var read_scope: ?ReadScope = null;
var read_scope_token: u32 = 0;
var last_read_scope_token: u32 = 0;

fn requireNoReadScope() !void {
    if (read_scope != null) return error.ReadObservationScopeActive;
}
fn closeReadScope() void {
    @import("../hwpx/rendered_session.zig").drop();
    if (read_scope) |*scope| scope.deinit();
    read_scope = null;
    read_scope_token = 0;
}
export fn hwpx_edit_read_scope_begin(section: u32) u32 {
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (last_read_scope_token == std.math.maxInt(u32)) return fail(error.ReadScopeTokenExhausted);
    read_scope = .{ .section = read_scopes.Scope.init(session, section) catch |err| return fail(err) };
    read_scope.?.section.attach() catch |err| {
        closeReadScope();
        return fail(err);
    };
    return issueReadScopeToken();
}
export fn hwpx_edit_read_scope_begin_document() u32 {
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (last_read_scope_token == std.math.maxInt(u32)) return fail(error.ReadScopeTokenExhausted);
    read_scope = .{ .document = read_scopes.DocumentScope.open(session) catch |err| return fail(err) };
    return issueReadScopeToken();
}
fn issueReadScopeToken() u32 {
    last_read_scope_token += 1;
    read_scope_token = last_read_scope_token;
    return read_scope_token;
}
export fn hwpx_edit_read_scope_end(token: u32) u32 {
    if (read_scope == null) return 1;
    if (token != read_scope_token) return fail(error.InvalidReadScopeToken);
    closeReadScope();
    return 1;
}
var active: ?editor.Session = null;
var history: ?histories.History = null;
var output: ?[]u8 = null;
const picture_crop_edit = @import("hwpx_picture_crop_edit_bridge.zig");
var picture_crop_edit_leases: picture_crop_edit.Store = .{};
const chart_delete_wire = @import("chart_object_delete_wire.zig");
const picture_delete = @import("../hwpx/picture_delete.zig");
const PictureDeleteLease = struct { key: u64, view: u64, binding: picture_delete.Binding };
const equation_delete = @import("../hwpx/equation_delete.zig");
const equation_color = @import("../hwpx/equation_color.zig");
const equation_color_wire = @import("hwpx_equation_color_wire.zig");
const drawing_color = @import("../hwpx/drawing_color.zig");
const drawing_outline_width = @import("../hwpx/drawing_outline_width.zig");
const drawing_outline_width_wire = @import("drawing_outline_width_wire.zig");
const DrawingOutlineWidthLease = struct { key: u64, view: u64, binding: drawing_outline_width.Binding };
var drawing_outline_width_lease: ?DrawingOutlineWidthLease = null;
const drawing_outline_style = @import("../hwpx/drawing_outline_style.zig");
const drawing_outline_style_wire = @import("drawing_outline_style_wire.zig");
const DrawingOutlineStyleLease = struct { key: u64, view: u64, binding: drawing_outline_style.Binding };
var drawing_outline_style_lease: ?DrawingOutlineStyleLease = null;
const DrawingColorLease = struct { key: u64, view: u64, binding: drawing_color.Binding };
var drawing_outline_color_lease: ?DrawingColorLease = null;
var drawing_fill_color_lease: ?DrawingColorLease = null;
var equation_color_lease: ?EquationDeleteLease = null;
const EquationDeleteLease = struct { key: u64, view: u64, binding: equation_delete.Binding };
const drawing_delete = @import("../hwpx/drawing_delete.zig");
const textbox_inner_insets = @import("../hwpx/textbox_inner_insets.zig");
const TextboxInnerInsetsLease = struct { key: u64, view: u64, binding: textbox_inner_insets.Binding };
var textbox_inner_insets_lease: ?TextboxInnerInsetsLease = null;
const DrawingDeleteLease = struct { key: u64, view: u64, binding: drawing_delete.Binding };
var shape_lease_serial: u64 = 0;
var picture_delete_lease: ?PictureDeleteLease = null;
var equation_delete_lease: ?EquationDeleteLease = null;
var drawing_delete_lease: ?DrawingDeleteLease = null;
const chart_delete = @import("../hwpx/chart_delete.zig");
const ChartDeleteLease = struct { key: u64, view: u64, binding: chart_delete.Binding };
var chart_delete_serial: u64 = 0;
var chart_delete_lease: ?ChartDeleteLease = null;
const original_table_delete = @import("../hwpx/original_table_delete.zig");
const table_caption_side = @import("../hwpx/table_caption_side.zig");
const table_caption_side_wire = @import("hwpx_table_caption_side_wire.zig");
const TableCaptionSideLease = struct { key: u64, view: u64, binding: table_caption_side.Binding };
var table_caption_side_lease: ?TableCaptionSideLease = null;
var table_caption_lateral_lease: ?TableCaptionSideLease = null;
const table_caption_lateral_wire = @import("table_caption_lateral_wire.zig");
var table_delete_serial: u64 = 0;
var table_delete_lease: ?struct {
    key: u64,
    view: u64,
    binding: original_table_delete.Binding,
} = null;
const created_table_delete_session = @import("../hwpx/created_table_delete_session.zig");
var created_table_delete_serial: u64 = 0;
var created_table_delete_lease: ?struct {
    key: u64,
    view: u64,
    binding: created_table_delete_session.Binding,
} = null;
const chart_series_structure = @import("hwpx_chart_series_structure_bridge.zig");
var chart_line_area_grouping_leases: chart_series_structure.Store = .{};
var chart_bar_grouping_leases: chart_series_structure.Store = .{};
var chart_bar_direction_leases: chart_series_structure.Store = .{};
var chart_kind_3d_leases: chart_series_structure.Store = .{};
var chart_kind_leases: chart_series_structure.Store = .{};
var chart_right_axis_leases: chart_series_structure.Store = .{};
var chart_xy_point_leases: chart_series_structure.Store = .{};
var chart_category_structure_leases: chart_series_structure.Store = .{};
var chart_series_structure_leases: chart_series_structure.Store = .{};
const page_restart_capabilities = @import("page_restart_capabilities.zig");
const page_restart_wire = @import("page_restart_wire.zig");
var page_restart_leases: page_restart_capabilities.HXStore = .{};
var formatting_lifetime: @import("../model/formatting_binding.zig").State = .{};
var document_text_generation: @import("../model/document_text_read_generation.zig").State = .{};

// Optional capability: generated LF is serialized as hp:lineBreak.
export fn hwpx_edit_created_cell_soft_line_breaks() u32 {
    return 1;
}

/// Every change of the session starts here.
fn enterMutation() !void {
    @import("../hwpx/checked_save.zig").drop();
    @import("../hwpx/rendered_session.zig").drop();
    try document_text_generation.enterMutation();
}
fn fail(err: anyerror) u32 {
    @import("../hwpx/checked_save.zig").drop();
    _ = errors.fail(err);
    return 0;
}
export fn hwpx_edit_output_free() void {
    if (output) |bytes| a.free(bytes);
    output = null;
}
export fn hwpx_edit_output_ptr() usize {
    return if (output) |bytes| @intFromPtr(bytes.ptr) else 0;
}
export fn hwpx_edit_output_len() usize {
    return if (output) |bytes| bytes.len else 0;
}
export fn hwpx_edit_save_for_display() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/editor_display_save.zig").save(session) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_creation_resources() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var resources = @import("../hwpx/created_table_resource_options.zig").read(session) catch |err| return fail(err);
    defer resources.deinit(a);
    output = std.json.Stringify.valueAlloc(a, resources, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_close() void {
    chart_delete_lease = null;
    picture_delete_lease = null;
    equation_delete_lease = null;
    equation_color_lease = null;
    drawing_outline_color_lease = null;
    drawing_outline_width_lease = null;
    drawing_outline_style_lease = null;
    drawing_fill_color_lease = null;
    drawing_delete_lease = null;
    textbox_inner_insets_lease = null;
    table_delete_lease = null;
    table_caption_side_lease = null;
    table_caption_lateral_lease = null;
    created_table_delete_lease = null;
    chart_series_structure_leases.clear();
    chart_category_structure_leases.clear();
    chart_xy_point_leases.clear();
    chart_right_axis_leases.clear();
    chart_kind_leases.clear();
    chart_kind_3d_leases.clear();
    chart_bar_direction_leases.clear();
    chart_bar_grouping_leases.clear();
    chart_line_area_grouping_leases.clear();
    picture_crop_edit_leases.clear(a);
    clearOriginalCellInsetsLease();
    original_table_default_insets_lease = null;
    created_table_default_insets_lease = null;
    page_restart_leases.clear(a);
    clearOriginalCellLease();
    clearOriginalCellBlockLease();
    document_text_generation.invalidate();
    dropDocumentTextReading();
    closeReadScope();
    formatting_lifetime.close();
    @import("../hwpx/checked_save.zig").drop();
    hwpx_edit_output_free();
    if (history) |*value| value.deinit();
    history = null;
    if (active) |*session| session.deinit();
    active = null;
}
export fn hwpx_edit_open(ptr: [*]const u8, size: usize) u32 {
    return openWithChartPolicy(ptr, size, false);
}
export fn hwpx_edit_open_with_chart_ole_policy(ptr: [*]const u8, size: usize, allow_observed_deviations: u32) u32 {
    if (allow_observed_deviations > 1) return fail(error.InvalidChartOlePolicy);
    return openWithChartPolicy(ptr, size, allow_observed_deviations == 1);
}
fn openWithChartPolicy(ptr: [*]const u8, size: usize, allow_observed_deviations: bool) u32 {
    if (size > 64 * 1024 * 1024) return fail(error.LimitExceeded);
    const next = editor.open(a, ptr[0..size], .{ .allow_observed_chart_ole_deviations = allow_observed_deviations }) catch |err| return fail(err);
    const next_formatting = formatting_lifetime.next() catch |err| {
        var rejected = next;
        rejected.deinit();
        return fail(err);
    };
    hwpx_edit_close();
    formatting_lifetime = next_formatting;
    active = next;
    @import("../hwpx/checked_save.zig").enabled = true;
    @import("../hwpx/rendered_session.zig").enabled = true;
    @import("../hwpx/display_resource_generation.zig").openOwned(&active.?);
    @import("../hwpx/tree_source_reads.zig").attach(&active.?);
    return 1;
}
// Optional independent document capability; existing exports/signatures remain unchanged.
// 새 선택 기능이다. 기존 provenance 및 이력 출력은 변경하지 않는다.
export fn hwpx_edit_display_resource_receipt_v1() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const bytes = a.alloc(u8, 24) catch |err| return fail(err);
    @import("../hwpx/display_resource_generation.zig").write(session, bytes[0..24]);
    output = bytes;
    return 1;
}
export fn hwpx_edit_document_provenance() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/document_provenance.zig").encode(a, session) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_section_count() u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return std.math.maxInt(u32);
    };
    return @intCast(session.sections.len);
}
export fn hwpx_edit_form_source_nodes(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const nodes = @import("../hwpx/form_source_nodes.zig").read(a, &session.sections[section].tree, 100000) catch |err| return fail(err);
    defer a.free(nodes);
    output = std.json.Stringify.valueAlloc(a, .{ .sourceOnly = true, .nodes = nodes }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_inline_string_sources() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/inline_string_source_report.zig").read(a, session) catch |err| return fail(err);
    defer report.deinit();
    output = std.json.Stringify.valueAlloc(a, .{ .sourceOnly = true, .controls = report.controls, .texts = report.texts }, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
fn dutmalKind(value: u32) !@import("../hwpx/dutmal_text_session.zig").Kind {
    return switch (value) {
        0 => .main_text,
        1 => .sub_text,
        else => error.InvalidDutmalTextKind,
    };
}
export fn hwpx_edit_dutmal_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const sites = @import("../hwpx/dutmal_display_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(sites);
    output = std.json.Stringify.valueAlloc(a, sites, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_character_compositions(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/character_composition_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer report.deinit();
    output = std.json.Stringify.valueAlloc(a, report.items, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_dutmal_display_text(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/dutmal_display_sites.zig").text(session, section, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_field_label_display_text(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/field_label_display_text.zig").read(session, section, paragraph) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_dutmal_text_max_bytes() u32 {
    return @intCast((editor.Options{}).max_text_bytes);
}
export fn hwpx_edit_equation_script_max_bytes() u32 {
    return @intCast((@import("../hwpx/equation.zig").Options{}).max_script_bytes);
}
export fn hwpx_edit_equation_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/equation_script_sources.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_equation_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/equation_display_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_equation_styles(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/equation_display_styles.zig").read(a, session, section) catch |err| return fail(err);
    defer report.deinit();
    output = std.json.Stringify.valueAlloc(a, report.rows, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_equation_scripts(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/equation_script_snapshot.zig").read(a, session, section, .{}) catch |err| return fail(err);
    defer report.deinit();
    output = std.json.Stringify.valueAlloc(a, .{ .rows = report.rows, .script_bytes = report.script_bytes }, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_equation_script(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = session.equationScript(section, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_equation_script(section: u32, node: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > hwpx_edit_equation_script_max_bytes()) return fail(error.LimitExceeded);
    apply(.{ .kind = .equation_script, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = ptr[0..size], .equation_node = node }) catch |err| return fail(err);
    return 1;
}
/// The text of an equation with the frame that it makes, as one step of the history.
export fn hwpx_edit_set_equation(section: u32, node: u32, ptr: [*]const u8, size: usize, width: u32, height: u32, base_line: u32) u32 {
    if (size > hwpx_edit_equation_script_max_bytes()) return fail(error.LimitExceeded);
    const line = std.math.cast(u8, base_line) orelse return fail(error.InvalidEquationBox);
    apply(.{ .kind = .equation_script, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = ptr[0..size], .equation_node = node, .equation_box = .{ .width = width, .height = height, .base_line = line } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_dutmal_text(section: u32, node: u32, kind: u32) u32 {
    hwpx_edit_output_free();
    const selected = dutmalKind(kind) catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = session.dutmalText(section, node, selected) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_dutmal_text(section: u32, node: u32, kind: u32, ptr: [*]const u8, size: usize) u32 {
    const selected = dutmalKind(kind) catch |err| return fail(err);
    if (size > hwpx_edit_dutmal_text_max_bytes()) return fail(error.LimitExceeded);
    apply(.{ .kind = .dutmal_text, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = ptr[0..size], .dutmal_node = node, .dutmal_kind = selected }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_form_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const sites = @import("../hwpx/form_display_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(sites);
    output = std.json.Stringify.valueAlloc(a, sites, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_form_empty_static_display(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const empty = @import("../hwpx/form_empty_static_display.zig").read(a, session, section, node) catch |err| return fail(err);
    return if (empty) 1 else 2;
}
export fn hwpx_edit_form_default_static_display(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const value = @import("../hwpx/form_empty_static_display.zig").readDefault(a, session, section, node) catch |err| return fail(err);
    output = value orelse return 2;
    return 1;
}
export fn hwpx_edit_form_source_attributes(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var value = @import("../hwpx/form_attribute_values.zig").read(a, &session.sections[section].tree, node, .{}) catch |err| return fail(err);
    defer value.deinit(a);
    output = @import("hwpx_form_attributes_wire.zig").encode(a, value) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_form_source_layout(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const value = @import("../hwpx/form_source_layout.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_radio_state(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const state = s.radioButtonState(section, node) catch |err| return fail(err);
    output = a.dupe(u8, @import("../hwpx/form_attribute_values.zig").stateText(state)) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_select_form_radio(section: u32, node: u32) u32 {
    apply(.{ .kind = .form_radio_select, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .form_node = node }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_form_text(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = s.formText(section, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_form_text(section: u32, node: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > @import("../hwpx/form_text_source.zig").max_bytes) return fail(error.LimitExceeded);
    apply(.{ .kind = .form_text, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = ptr[0..size], .form_node = node }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_form_text_retains_layout_flags() u32 {
    return 1;
}
export fn hwpx_edit_radio_unnamed_singleton() u32 {
    return 1;
}
export fn hwpx_edit_checkbox_state(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const state = session.checkBoxState(section, node) catch |err| return fail(err);
    output = a.dupe(u8, @import("../hwpx/form_attribute_values.zig").stateText(state)) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_checkbox_state(section: u32, node: u32, ptr: [*]const u8, length: usize) u32 {
    if (length > 32) return fail(error.LimitExceeded);
    const state = @import("../hwpx/form_attribute_values.zig").parseButtonState(ptr[0..length]) catch |err| return fail(err);
    apply(.{ .kind = .check_box_state, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .form_node = node, .checkbox_state = state }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_source_table_grid(section: u32, table_node: u32, rows: u32, columns: u32, action: u32, index: u32, layout: u32) u32 {
    if (layout != 0) return fail(error.InvalidSourceTableGridLayout);
    const command = @import("created_table_grid_request.zig").decode(action, index) catch |err| return fail(err);
    _ = @import("../model/table_grid_edit_plan.zig").create(rows, columns, command, 4096) catch |err| return fail(err);
    apply(.{ .kind = .source_table_grid, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .source_grid_node = table_node, .source_grid_expected_rows = rows, .source_grid_expected_columns = columns, .source_grid_action = command }) catch |err| return fail(err);
    return 1;
}
// Use the existing document binding (open epoch, History revision, mutation serial).
export fn hwpx_edit_source_table_merge_existing_spans_version() u32 {
    return 1;
}
export fn hwpx_edit_merge_source_table_cells(section: u32, table_node: u32, rows: u32, columns: u32, top: u32, left: u32, bottom: u32, right: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32) u32 {
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const epoch = @as(u64, epoch_hi) << 32 | epoch_lo;
    const serial = @as(u64, serial_hi) << 32 | serial_lo;
    if (!formatting_lifetime.opened or formatting_lifetime.epoch != epoch or
        h.revision() != revision or session.mutation_serial != serial)
        return fail(error.StaleSourceTableMergeBinding);
    const rectangle: @import("../hwpx/source_table_grid_session.zig").Rectangle = .{ .top = top, .left = left, .bottom = bottom, .right = right };
    rectangle.validate(rows, columns, 4096) catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{
        .kind = .source_table_cell_merge,
        .section = section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .source_grid_node = table_node,
        .source_grid_expected_rows = rows,
        .source_grid_expected_columns = columns,
        .source_merge_rectangle = rectangle,
    }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}
export fn hwpx_edit_split_source_table_cells(section: u32, table_node: u32, rows: u32, columns: u32, top: u32, left: u32, bottom: u32, right: u32, selected: u32, split_rows: u32, split_columns: u32, mode: u32, equalize: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32) u32 {
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (mode > 1 or equalize > 1) return fail(error.InvalidSourceTableSplit);
    const epoch = @as(u64, epoch_hi) << 32 | epoch_lo;
    const serial = @as(u64, serial_hi) << 32 | serial_lo;
    if (!formatting_lifetime.opened or formatting_lifetime.epoch != epoch or
        h.revision() != revision or session.mutation_serial != serial)
        return fail(error.StaleSourceTableSplitBinding);
    const settings: @import("../hwpx/source_table_cell_split.zig").Options = .{
        .rectangle = .{ .top = top, .left = left, .bottom = bottom, .right = right },
        .selected_cells = selected,
        .rows = split_rows,
        .columns = split_columns,
        .mode = if (mode == 0) .each else .merge_then_split,
        .equalize_rows = equalize == 1,
    };
    settings.validate(rows, columns, 4096) catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{
        .kind = .source_table_cell_split,
        .section = section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .source_grid_node = table_node,
        .source_grid_expected_rows = rows,
        .source_grid_expected_columns = columns,
        .source_split_options = settings,
    }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}
export fn hwpx_edit_created_table_grid(section: u32, low: u32, high: u32, action: u32, index: u32) u32 {
    hwpx_edit_output_free();
    const request = @import("created_table_grid_request.zig");
    const identity = request.identity(low, high) catch |err| return fail(err);
    const command = request.decode(action, index) catch |err| return fail(err);
    apply(.{ .kind = .created_table_grid, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_table_identity = identity, .created_grid = command }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_created_cell_text(section: u32, low: u32, high: u32, row: u32, column: u32, ptr: [*]const u8, length: usize) u32 {
    if (length > 64 * 1024 * 1024) return fail(error.LimitExceeded);
    const identity = (@as(u64, high) << 32) | low;
    apply(.{ .kind = .created_cell_text, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = ptr[0..length], .created_table_identity = identity, .created_cell = .{ row, column } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_insert_table(section: u32, paragraph: u32, unit: u32, rows: u32, columns: u32, width: u32, row_height: u32, para: u32, character: u32, style: u32, border: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var table = @import("../hwpx/created_table_prepare.zig").prepare(session, section, paragraph, unit, rows, columns, width, row_height, .{ .paragraph = para, .character = character, .style = style, .border_fill = border }) catch |err| return fail(err);
    defer table.deinit(a);
    const identity = std.fmt.allocPrint(a, "{d}", .{table.identity}) catch |err| return fail(err);
    defer a.free(identity);
    const result = std.json.Stringify.valueAlloc(a, identity, .{}) catch |err| return fail(err);
    apply(.{ .kind = .created_table_stage, .section = section, .paragraph = paragraph, .start = unit, .deleted = 0, .inserted = "", .created_table = &table }) catch |err| {
        a.free(result);
        return fail(err);
    };
    output = result;
    return 1;
}
export fn hwpx_edit_insert_table_with_texts(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var prepared = @import("../hwpx/created_table_initial_text.zig").prepare(session, ptr[0..size]) catch |err| return fail(err);
    defer prepared.deinit(a);
    const identity = std.fmt.allocPrint(a, "{d}", .{prepared.table.identity}) catch |err| return fail(err);
    defer a.free(identity);
    const result = std.json.Stringify.valueAlloc(a, identity, .{}) catch |err| return fail(err);
    apply(prepared.command()) catch |err| {
        a.free(result);
        return fail(err);
    };
    output = result;
    return 1;
}
/// The new table is part of the source at once. The reply names its TABLE
/// element and the paragraph of its first cell instead of a pending identity.
export fn hwpx_edit_insert_source_table(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (active == null) return fail(error.EditorNotOpen);
    const parsed = @import("../hwpx/created_table_initial_text.zig").parseAny(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const r = &parsed.value;
    var placed: @import("../hwpx/source_table_insert.zig").Placed = .{};
    const replies = @import("source_table_insert_reply.zig");
    const reply = replies.reserve(a) catch |err| return fail(err);
    apply(.{ .kind = .source_table_insert, .section = r.section, .paragraph = r.paragraph, .start = r.unit, .deleted = 0, .inserted = "", .source_table_insert = r, .source_table_placed = &placed }) catch |err| {
        a.free(reply);
        return fail(err);
    };
    output = replies.write(reply, placed.table_node, placed.paragraph);
    return 1;
}
export fn hwpx_edit_table_bindings(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const bindings = @import("../hwpx/table_display_bindings.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(bindings);
    output = @import("hwpx_table_bindings_wire.zig").encode(a, bindings) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_placements(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/table_display_placements.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = @import("table_placements_wire.zig").encode(a, rows) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_drawing_text_bindings(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/drawing_text_bindings.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_drawing_text_snapshot(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const value = @import("../hwpx/drawing_text_snapshot.zig").read(a, session, section, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_drawing_text_requested_max_nodes() u32 {
    return @import("drawing_text_requested_wire.zig").max_nodes;
}
export fn hwpx_edit_drawing_text_requested(section: u32, ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const wire = @import("drawing_text_requested_wire.zig");
    if (size > wire.max_bytes) return fail(error.LimitExceeded);
    const nodes = wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    defer a.free(nodes);
    var report = @import("../hwpx/drawing_text_requested.zig").read(a, session, section, nodes) catch |err| return fail(err);
    defer report.deinit(a);
    output = wire.encode(a, &report) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_drawing_text_snapshots(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/drawing_text_snapshots.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_container_source_snapshot(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var value = @import("../hwpx/container_source_snapshot.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    defer value.deinit(a);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_rectangle_rendering_source(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var source = @import("../hwpx/rectangle_rendering_source.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    var colors: @import("../hwpx/drawing_source_colors.zig").Colors = .{ .session = session };
    colors.stroke(&source.stroke) catch |err| return fail(err);
    colors.shadow(&source.paint) catch |err| return fail(err);
    const owner = @import("../hwpx/rectangle_display_host.zig").read(a, session, section, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, .{ .rectangle_node = node, .source = source, .owner = owner }, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_rectangle_rendering_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/rectangle_rendering_sources.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_ellipse_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/ellipse_sources.zig").encode(a, session, section) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_polygon_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/polygon_sources.zig").encode(a, session, section) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_object_details(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/object_detail_sources.zig").encode(a, session, section) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_curve_geometry(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/curve_geometry_source.zig").encode(a, session, section, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_curve_owner(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/curve_display_owner.zig").encode(a, session, section, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_created_tables(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshots = @import("../hwpx/created_table_snapshot.zig");
    const rows = snapshots.read(a, session, section) catch |err| return fail(err);
    defer snapshots.deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_rectangle_nodes(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var nodes: std.ArrayList(usize) = .empty;
    defer nodes.deinit(a);
    for (session.sections[section].tree.elements, 0..) |element, node| {
        if (element.is(@import("../hwpx/document_xml.zig").paragraph_uri, "rect")) nodes.append(a, node) catch |err| return fail(err);
    }
    output = std.json.Stringify.valueAlloc(a, nodes.items, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_section_fill_brushes(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var report = @import("../hwpx/fill_brush.zig").inspectSections(a, &.{session.sections[section].tree}, .{}) catch |err| return fail(err);
    defer report.deinit(a);
    var colors: @import("../hwpx/drawing_source_colors.zig").Colors = .{ .session = session };
    colors.fills(a, &report) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, report, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_ole_bytes(section: u32, node: u32, allow_external_copy: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (allow_external_copy > 1) return fail(error.InvalidOleSourceOptions);
    var value = @import("../hwpx/ole_source_bytes.zig").read(a, session, section, node, .{
        .allow_external_packaged_copy = allow_external_copy == 1,
        .max_bytes = @min(64 * 1024 * 1024, session.options.max_output_bytes -| 1),
    }) catch |err| return fail(err);
    defer value.deinit(a);
    if (session.options.max_output_bytes == 0) return fail(error.LimitExceeded);
    const framed = a.alloc(u8, value.bytes.len + 1) catch |err| return fail(err);
    framed[0] = @intFromBool(value.declared_external);
    @memcpy(framed[1..], value.bytes);
    output = framed;
    return 1;
}
export fn hwpx_edit_ole_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/ole_display_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_ole_source(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var value = @import("../hwpx/ole_source_values.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    defer value.deinit(a);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_picture_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/picture_display_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = @import("hwpx_picture_sites_wire.zig").encode(a, rows) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_owners(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/picture_owner_batch_report.zig").encode(a, session, section) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_line_nodes(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const nodes = @import("../hwpx/line_display_snapshot.zig").nodes(a, session, section) catch |err| return fail(err);
    defer a.free(nodes);
    output = @import("hwpx_line_display_wire.zig").encodeNodes(a, nodes) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_connector_nodes(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const nodes = @import("../hwpx/connector_geometry_source.zig").nodes(a, &session.sections[section].tree, 100000) catch |err| return fail(err);
    defer a.free(nodes);
    output = std.json.Stringify.valueAlloc(a, nodes, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_connector_geometry_source(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    output = @import("../hwpx/connector_geometry_source.zig").encode(a, &session.sections[section].tree, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_connector_owner(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const value = @import("../hwpx/connector_owner_snapshot.zig").read(a, session, section, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_drawing_stroke_source(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    output = @import("../hwpx/drawing_stroke_source.zig").encode(a, &session.sections[section].tree, node, @import("../hwpx/document_provenance.zig").profile(session) catch |err| return fail(err)) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_line_geometry(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const geometry = @import("../hwpx/line_display_snapshot.zig").readGeometry(a, session, section, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, .{ .current = true, .coordinateSpace = "renderingInfo", .paintable = false, .geometry = geometry }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_line_display_batch_max_nodes() u32 {
    return @import("line_display_batch.zig").max_nodes;
}
export fn hwpx_edit_line_display_batch(section: u32, ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const wire = @import("line_display_batch.zig");
    if (size > wire.max_bytes) return fail(error.LimitExceeded);
    const nodes = wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    defer a.free(nodes);
    var report = @import("../hwpx/line_display_snapshots.zig").read(a, session, section, nodes) catch |err| return fail(err);
    defer report.deinit(a);
    output = wire.encode(a, &report) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_connector_rendering_source(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    output = @import("../hwpx/connector_geometry_source.zig").encodeRendering(a, &session.sections[section].tree, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_connector_placement_source(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    output = @import("hwpx_connector_placement_wire.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_page_number_display_source() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/page_number_display_source.zig").encode(a, session) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_page_border(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const border = @import("../hwpx/page_border.zig").read(a, session, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, border, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_section_settings(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const settings = @import("../hwpx/section_settings.zig").read(a, session, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, settings, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_reference_sources() u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    // Only a file has the styles that this session gave its paragraphs.
    const bytes = session.save() catch |err| return fail(err);
    defer a.free(bytes);
    var current = @import("../hwpx/editor_session.zig").open(a, bytes, session.options) catch |err| return fail(err);
    defer current.deinit();
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const reader = @import("../hwpx/reference_sources.zig");
    var sources = reader.read(arena.allocator(), session) catch |err| return fail(err);
    const saved = reader.read(arena.allocator(), &current) catch |err| return fail(err);
    sources.styles = saved.styles;
    // Text that was typed beside a reference moved it, which only the file tells. The session tells
    // the paragraph.
    if (saved.references.len == sources.references.len) {
        const references = arena.allocator().dupe(@TypeOf(saved.references[0]), saved.references) catch |err| return fail(err);
        for (references, sources.references) |*to, from| to.paragraph = from.paragraph;
        sources.references = references;
    }
    output = std.json.Stringify.valueAlloc(a, sources, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_document_info() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const info = @import("../hwpx/document_info.zig").read(arena.allocator(), session) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, info, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_master_pages(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const pages = @import("../hwpx/master_page_edit.zig").read(arena.allocator(), session, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, pages, .{}) catch |err| return fail(err);
    return 1;
}
/// Zero without master pages, and otherwise another number whenever they change.
export fn hwpx_edit_master_page_stamp() u32 {
    const session = if (active) |*value| value else return 0;
    return @import("../hwpx/master_page_edit.zig").stamp(a, session) catch 0;
}
export fn hwpx_edit_page_settings() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/page_settings_snapshot.zig").read(a, session) catch |err| return fail(err);
    defer report.deinit(a);
    output = std.json.Stringify.valueAlloc(a, report.pages, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_note_shapes() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/note_shapes_snapshot.zig").read(a, session) catch |err| return fail(err);
    defer report.deinit(a);
    output = std.json.Stringify.valueAlloc(a, report, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_paragraph_flow(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/paragraph_flow_snapshot.zig").read(a, session, section) catch |err| return fail(err);
    defer @import("../hwpx/paragraph_flow_snapshot.zig").free(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_pagination(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/table_pagination_snapshot.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_border_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/table_border_sources.zig").read(a, session, section) catch |err| return fail(err);
    defer report.deinit(a);
    output = std.json.Stringify.valueAlloc(a, .{ .sourceOnly = true, .cells = report.cells, .styles = report.styles, .zones = report.zones }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_border_sources_batch_max_sections() u32 {
    return @import("table_border_sources_batch.zig").max_sections;
}
export fn hwpx_edit_table_border_sources_batch(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const wire = @import("table_border_sources_batch.zig");
    if (size > wire.max_bytes) return fail(error.LimitExceeded);
    const sections = wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    defer a.free(sections);
    var report = @import("../hwpx/table_border_sources_batch.zig").read(a, session, sections) catch |err| return fail(err);
    defer report.deinit(a);
    output = std.json.Stringify.valueAlloc(a, wire.Json{ .report = &report }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_geometry(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const value = @import("../hwpx/table_geometry_values.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_caption(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const value = @import("../hwpx/table_caption_values.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_caption(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const value = @import("../hwpx/table_caption_values.zig").readPicture(a, &session.sections[section].tree, node) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_caption_bindings(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const bindings = @import("../hwpx/picture_caption_bindings.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(bindings);
    output = std.json.Stringify.valueAlloc(a, bindings, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_container_caption_bindings(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const bindings = @import("../hwpx/container_caption_bindings.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(bindings);
    output = std.json.Stringify.valueAlloc(a, bindings, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_automatic_number_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var snapshot = @import("../hwpx/automatic_number_snapshot.zig").read(a, &session.sections[section].tree) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = std.json.Stringify.valueAlloc(a, snapshot.rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_automatic_number_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const sites = @import("../hwpx/automatic_number_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(sites);
    output = std.json.Stringify.valueAlloc(a, sites, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_note_reference_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const sites = @import("../hwpx/note_reference_sites.zig").readShown(a, session, section) catch |err| return fail(err);
    defer a.free(sites);
    output = std.json.Stringify.valueAlloc(a, sites, .{}) catch |err| return fail(err);
    return 1;
}
// Optional read-only control-axis batch. Plain snapshot below retains its
// original contract. No edit admission, enableHistory, save or normalization.
export fn hwpx_edit_paragraph_control_text_snapshot(section: u32) u32 {
    return controlTextSnapshot(section, false);
}
export fn hwpx_edit_paragraph_control_text_snapshot_current(section: u32) u32 {
    return controlTextSnapshot(section, true);
}
fn controlTextSnapshot(section: u32, current_wire: bool) u32 {
    hwpx_edit_output_free();
    const live = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= live.sections.len) return fail(error.InvalidSectionIndex);
    const epoch = formatting_lifetime.epoch;
    const read_generation: ?u64 = if (current_wire) (document_text_generation.current() catch |err| return fail(err)) else null;
    const serial = live.mutation_serial;
    const source_pointer = live.source.ptr;
    const sections_pointer = live.sections.ptr;
    const transaction_active = live.history_transaction_active;
    var current = @import("../hwpx/display_current_paragraphs.zig").read(a, &live.sections[section], live.options) catch |err| return fail(err);
    defer current.deinit(a);
    const read_options = @import("../hwpx/editor_session.zig").siteOptions(live.options);
    const limits: @import("../hwpx/control_text_read_context.zig").Limits = .{
        .max_bytes = live.options.max_output_bytes,
        .max_attribute_bytes = read_options.max_attribute_bytes,
        .branch_policy = read_options.branch_policy,
    };
    var context = @import("../hwpx/control_text_read_context.zig").Context.init(a, &live.sections[section].tree, current.paragraphs, limits) catch |err| return fail(err);
    defer context.deinit();
    const session_id = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(session_id);
    var serial_buffer: [32]u8 = undefined;
    const serial_text = std.fmt.bufPrint(&serial_buffer, "{d}", .{read_generation orelse serial}) catch unreachable;
    // Native current ordinals are assigned here by the Session, not by the
    // pure projection kernel or a JS category/display index.
    const rows = @import("control_text_read_reply.zig").rows(a, live.sections[section].first_paragraph, &context) catch |err| return fail(err);
    defer a.free(rows);
    if (!formatting_lifetime.opened or formatting_lifetime.epoch != epoch or live.mutation_serial != serial or
        live.source.ptr != source_pointer or live.sections.ptr != sections_pointer or live.history_transaction_active != transaction_active)
        return fail(error.StaleParagraphReadScope);
    if (read_generation) |captured| document_text_generation.assertCurrent(captured) catch |err| return fail(err);
    output = (if (current_wire)
        @import("control_text_read_reply.zig").writeCurrent(a, section, session_id, serial_text, rows, @min(live.options.max_output_bytes, 128 * 1024 * 1024))
    else
        @import("control_text_read_reply.zig").write(a, section, session_id, serial_text, rows, @min(live.options.max_output_bytes, 128 * 1024 * 1024))) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_control_text_read_identity(section: u32) u32 {
    hwpx_edit_output_free();
    const live = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= live.sections.len) return fail(error.InvalidSectionIndex);
    const epoch = formatting_lifetime.epoch;
    const captured = document_text_generation.current() catch |err| return fail(err);
    const source_pointer = live.source.ptr;
    const sections_pointer = live.sections.ptr;
    var physical = @import("../hwpx/display_current_paragraphs.zig").read(a, &live.sections[section], live.options) catch |err| return fail(err);
    defer physical.deinit(a);
    const first = live.sections[section].first_paragraph;
    if (first == 0 or first > std.math.maxInt(u32) or physical.paragraphs.len > 100000 or
        physical.paragraphs.len > std.math.maxInt(u32) - first + 1) return fail(error.SourceBindingMismatch);
    if (!formatting_lifetime.opened or formatting_lifetime.epoch != epoch or live.source.ptr != source_pointer or live.sections.ptr != sections_pointer)
        return fail(error.StaleParagraphReadScope);
    document_text_generation.assertCurrent(captured) catch |err| return fail(err);
    const id = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(id);
    var epoch_buffer: [20]u8 = undefined;
    var serial_buffer: [20]u8 = undefined;
    const epoch_text = std.fmt.bufPrint(&epoch_buffer, "{d}", .{epoch}) catch unreachable;
    const serial_text = std.fmt.bufPrint(&serial_buffer, "{d}", .{captured}) catch unreachable;
    output = @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = @as(u32, 1),
        .scope = "native-control-text-identity",
        .executionAuthority = false,
        .section = section,
        .firstParagraph = @as(u32, @intCast(first)),
        .paragraphCount = @as(u32, @intCast(physical.paragraphs.len)),
        .readBinding = .{ .session = id, .epoch = epoch_text, .serial = serial_text },
    }, 2048) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_paragraph_text_snapshot(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/paragraph_text_snapshot.zig").read(a, session, section) catch |err| return fail(err);
    defer @import("../hwpx/paragraph_text_snapshot.zig").free(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_formula_field_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const trees = a.alloc(@import("../hwpx/xml_part_tree.zig").Tree, session.sections.len) catch |err| return fail(err);
    defer a.free(trees);
    for (session.sections, trees) |source, *tree| tree.* = source.tree;
    var snapshot = @import("../hwpx/formula_field_snapshot.zig").read(a, trees, section) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = std.json.Stringify.valueAlloc(a, snapshot.rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_caption_bindings(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const bindings = @import("../hwpx/table_caption_bindings.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(bindings);
    output = std.json.Stringify.valueAlloc(a, bindings, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_formula_sources(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var snapshot = @import("../hwpx/formula_source_snapshot.zig").read(a, &session.sections[section].tree) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = std.json.Stringify.valueAlloc(a, snapshot.rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_formula_current(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var snapshot = @import("../hwpx/formula_current_snapshot.zig").read(a, session, section) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = std.json.Stringify.valueAlloc(a, snapshot.rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_cell_margin(section: u32, list: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const value = @import("../hwpx/table_cell_margin_values.zig").readList(a, &session.sections[section].tree, list) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_line_display(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const row = @import("../hwpx/line_display_snapshot.zig").read(a, session, section, node) catch |err| return fail(err);
    output = @import("hwpx_line_display_wire.zig").encode(a, row) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_line_placement(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    output = @import("hwpx_line_placement_wire.zig").read(a, &session.sections[section].tree, node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_bytes(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/picture_source_bytes.zig").read(a, session, section, picture, 64 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_table_background_bytes(section: u32, list_node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/table_background_source_bytes.zig").read(a, session, section, list_node, 64 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_owner(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const owner = @import("../hwpx/picture_owner.zig").read(a, session, section, picture) catch |err| return fail(err);
    output = @import("hwpx_picture_owner_wire.zig").encode(a, owner) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_position(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const values = @import("../hwpx/picture_position_values.zig").read(a, &session.sections[section].tree, picture) catch |err| return fail(err);
    output = @import("hwpx_picture_position_wire.zig").encode(a, values) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_flow(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const values = @import("../hwpx/picture_flow_values.zig").read(a, &session.sections[section].tree, picture) catch |err| return fail(err);
    output = @import("hwpx_picture_flow_wire.zig").encode(a, values) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_rendering_corners(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const corners = @import("../hwpx/picture_rendering_corners.zig").readCurrent(a, &session.sections[section].tree, picture, &session.sections[section].picture_matrices, 1024) catch |err| return fail(err);
    output = @import("hwpx_picture_corners_wire.zig").encode(a, corners) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_geometry(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const tree = &session.sections[section].tree;
    const current = &session.sections[section];
    const values = @import("../hwpx/picture_current_geometry.zig").read(a, tree, &current.picture_dimensions, &current.picture_frames, picture) catch |err| return fail(err);
    output = @import("hwpx_picture_geometry_wire.zig").encode(a, values) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_size_protection(section: u32, picture: u32) u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 3;
    };
    if (section >= session.sections.len) {
        _ = fail(error.InvalidSectionIndex);
        return 3;
    }
    const value = @import("../hwpx/picture_dimension_values.zig").protection(a, &session.sections[section].tree, picture) catch |err| {
        _ = fail(err);
        return 3;
    };
    return if (value) |protected| if (protected) 2 else 1 else 0;
}
export fn hwpx_edit_picture_crop(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const values = @import("../hwpx/picture_crop_values.zig").read(a, &session.sections[section].tree, picture) catch |err| return fail(err);
    output = @import("hwpx_picture_crop_wire.zig").encode(a, values) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_transform(section: u32, picture: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    var values = @import("../hwpx/picture_transform_values.zig").readCurrent(a, &session.sections[section].tree, picture, &session.sections[section].picture_matrices, 1024) catch |err| return fail(err);
    defer values.deinit(a);
    output = @import("hwpx_picture_transform_wire.zig").encode(a, &values) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_history_revision() u32 {
    if (history) |*value| return value.revision();
    _ = fail(error.HistoryNotEnabled);
    return std.math.maxInt(u32);
}
export fn hwpx_edit_history_revision_count() u32 {
    if (history) |*value| return @intCast(value.revisionCount());
    _ = fail(error.HistoryNotEnabled);
    return std.math.maxInt(u32);
}
export fn hwpx_edit_history_revision_at(index: u32) u32 {
    if (history) |*value| return value.revisionAt(index) orelse {
        _ = fail(error.InvalidHistoryRevisionIndex);
        return std.math.maxInt(u32);
    };
    _ = fail(error.HistoryNotEnabled);
    return std.math.maxInt(u32);
}
export fn hwpx_edit_history_enable_options(ptr: [*]const u8, size: usize) u32 {
    requireNoReadScope() catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (history != null) return fail(error.HistoryAlreadyEnabled);
    const options = @import("../model/history_policy.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    // Protocol2 owns the live Native serial/watch ticket used by atomic services.
    // Legacy history_enable stays on its existing V1 path.
    enterMutation() catch |err| return fail(err);
    const previous_managed = s.history_delta_managed;
    s.history_delta_managed = true;
    history = histories.History.initV2(s, options) catch |err| {
        s.history_delta_managed = previous_managed;
        return fail(err);
    };
    return 1;
}
export fn hwpx_edit_history_stats() u32 {
    hwpx_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    output = std.json.Stringify.valueAlloc(a, h.stats(), .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_history_enable(entries: u32, checkpoint_bytes: u32) u32 {
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (history != null) return fail(error.HistoryAlreadyEnabled);
    if (@as(u64, entries) * checkpoint_bytes > 128 * 1024 * 1024) return fail(error.LimitExceeded);
    enterMutation() catch |err| return fail(err);
    history = histories.History.init(session, entries, checkpoint_bytes) catch |err| return fail(err);
    return 1;
}
fn travel(redo: bool) u32 {
    enterMutation() catch |err| {
        _ = fail(err);
        return 2;
    };
    requireNoReadScope() catch |err| {
        _ = fail(err);
        return 2;
    };
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    const value = if (history) |*h| h else {
        _ = fail(error.HistoryNotEnabled);
        return 2;
    };
    const changed = (if (redo) value.redo(session) else value.undo(session)) catch |err| {
        @import("../hwpx/display_resource_generation.zig").pauseReceipt(session);
        _ = fail(err);
        return 2;
    };
    @import("../hwpx/display_resource_generation.zig").afterTravel(session, changed);
    return @intFromBool(changed);
}
export fn hwpx_edit_undo() u32 {
    return travel(false);
}
export fn hwpx_edit_redo() u32 {
    return travel(true);
}
fn apply(command: histories.Command) !void {
    try enterMutation();
    try requireNoReadScope();
    const session = if (active) |*value| value else return error.EditorNotOpen;
    errdefer @import("../hwpx/display_resource_generation.zig").pauseReceipt(session);
    if (history == null) @import("../hwpx/display_resource_generation.zig").block(session);
    if (history) |*value| {
        _ = try @import("../hwpx/display_resource_generation.zig").applyOwned(value, session, &.{command});
    } else switch (command.kind) {
        // Independent source-axis batches require the existing owned History.
        .object_ranges, .original_table_default_insets, .original_cell_insets, .cell_vertical_alignment, .cell_vertical_alignment_block, .created_table_default_insets, .created_table_delete, .created_cell_properties, .page_restart, .page_settings, .object_geometry, .object_order, .section_rewrite, .object_outer_margins, .textbox_inner_insets, .object_body_flow, .bullet_definition, .paragraph_bullet, .independent_text, .document_text, .insert_document, .source_table_insert, .equation_insert, .chart_create, .chart_delete, .picture_delete, .equation_delete, .equation_color, .drawing_color, .drawing_outline_width, .drawing_outline_style, .drawing_delete, .chart_title_presence, .original_table_delete, .table_caption_side, .chart_series_structure, .image_insert, .picture_replace, .picture_crop, .note_delete, .note_create, .control_insert, .field_remove, .paragraph_move, .named_field_rename, .named_field_create, .named_field_parameters, .hyperlink_insert, .hyperlink_retarget, .source_table_cell_merge, .source_table_cell_split, .splice_created_cell => return error.HistoryNotEnabled,
        .source_table_grid => {
            _ = try @import("../hwpx/source_table_grid_session.zig").apply(session, .{ .section = command.section, .node = command.source_grid_node, .expected_rows = command.source_grid_expected_rows, .expected_columns = command.source_grid_expected_columns, .action = command.source_grid_action });
        },

        .created_table_grid => {
            _ = try @import("../hwpx/created_table_grid_session.zig").apply(session, command.section, command.created_table_identity, command.created_grid);
        },
        .created_cell_text => {
            _ = try @import("../hwpx/created_cell_text_session.zig").set(session, command.section, command.created_table_identity, command.created_cell[0], command.created_cell[1], command.inserted);
        },
        .created_table_stage => {
            _ = try @import("../hwpx/created_table_session.zig").stage(session, command.section, command.paragraph, command.start, command.created_table orelse return error.InvalidCreatedTableCommand);
        },
        .character_font_name => {
            const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
            _ = try session.setCharacterFontName(command.section, command.paragraph, command.start, end, command.font_language, command.font_name);
        },
        .formula_definition => {
            _ = try session.setFormulaDefinition(command.section, command.begin_element, command.inserted);
        },
        .formula_result_override => {
            if (command.start != 0 or command.deleted != 0) return error.InvalidFormulaResultCommand;
            _ = try session.setManualFormulaResult(command.section, command.begin_element, command.inserted);
        },
        .formula_result_splice => {
            _ = try session.spliceManualFormulaResult(command.section, command.begin_element, command.start, command.deleted, command.inserted);
        },
        .chart_series_text => {
            if (command.start != 0 or command.deleted != 0) return error.InvalidChartSeriesTextCommand;
            _ = try session.setChartSeriesText(command.section, command.chart_node, command.chart_text, command.inserted);
        },
        .chart_rich_text => {
            if (command.start != 0 or command.deleted != 0) return error.InvalidChartRichTextCommand;
            _ = try session.setChartRichText(command.section, command.chart_node, command.chart_text, command.inserted);
        },
        .chart_numeric_point, .chart_point => {
            if (command.start != 0 or command.deleted != 0) return error.InvalidChartPointCommand;
            _ = if (command.kind == .chart_point) try session.setChartPoint(command.section, command.chart_node, command.chart_point, command.inserted) else try session.setChartNumericPoint(command.section, command.chart_node, command.chart_point, command.inserted);
        },
        .chart_points => {
            if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidChartPointCommand;
            _ = try session.setChartPoints(command.section, command.chart_node, command.chart_points);
        },
        .character_properties => {
            if (command.inserted.len != 0) return error.InvalidFormatCommand;
            const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
            _ = try session.setCharacterProperties(command.section, command.paragraph, command.start, end, command.character_properties);
        },
        .paragraph_flags => {
            if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
            _ = try @import("../hwpx/paragraph_flags_session.zig").apply(session, command.section, command.paragraph, command.paragraph_flags);
        },
        .paragraph_shape => {
            if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
            _ = try @import("../hwpx/paragraph_shape_change.zig").apply(session, command.section, command.paragraph, command.paragraph_shape);
        },
        .paragraph_border_fill => {
            if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
            _ = try @import("../hwpx/paragraph_border_fill_session.zig").apply(session, command.section, command.paragraph, command.paragraph_border_fill, command.paragraph_flags);
        },
        .paragraph_spacing => {
            _ = try session.setParagraphSpacing(command.section, command.paragraph, command.paragraph_spacing);
        },
        .paragraph_margins => {
            _ = try session.setParagraphMargins(command.section, command.paragraph, command.paragraph_margins);
        },
        .paragraph_alignment => {
            _ = try session.setParagraphAlignment(command.section, command.paragraph, command.paragraph_alignment);
        },
        .paragraph_style => {
            _ = try session.setParagraphStyle(command.section, command.paragraph, command.paragraph_style);
        },
        .paragraph_format => {
            _ = try session.setParagraphFormat(command.section, command.paragraph, command.paragraph_shape_id);
        },
        .cell_size => {
            _ = try session.setCellSizeForList(command.section, command.list_node, command.cell_size);
        },
        .cell_borders => {
            _ = try session.applyCellBorders(command.cell_borders);
        },
        .cell_fills => {
            _ = try session.setCellFills(command.cell_fills);
        },
        .cell_styles => {
            _ = try session.setCellStyles(command.cell_styles);
        },
        .cell_border => {
            _ = try session.setCellBorder(command.section, command.table_node, command.list_node, command.cell_border_edges, command.cell_border_style, command.cell_border_width, command.cell_border_color);
        },
        .cell_background => {
            _ = try session.setCellBackground(command.section, command.table_node, command.list_node, command.cell_background_color);
        },
        .picture_dimensions => {
            _ = try session.setPictureDimensions(command.section, command.picture_node, command.picture_dimensions);
        },
        .form_radio_select => {
            _ = try session.selectRadioButton(command.section, command.form_node);
        },
        .form_text => {
            _ = try session.setFormText(command.section, command.form_node, command.inserted);
        },
        .check_box_state => {
            _ = try session.setCheckBoxState(command.section, command.form_node, command.checkbox_state);
        },
        .dutmal_text => {
            _ = try session.setDutmalText(command.section, command.dutmal_node, command.dutmal_kind, command.inserted);
        },
        .equation_script => {
            _ = try session.setEquation(command.section, command.equation_node, command.inserted, command.equation_box);
        },
        .picture_resize => {
            _ = if (command.picture_resize_anchor) |intent| try session.resizePictureAnchored(command.section, command.picture_node, command.picture_size, intent) else try session.resizePicture(command.section, command.picture_node, command.picture_size);
        },
        .format => {
            const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
            _ = try session.setCharacterFormat(command.section, command.paragraph, command.start, end, command.char_shape_id);
        },
        .plain => {
            _ = try session.splice(command.section, command.paragraph, command.start, command.deleted, command.inserted);
        },
        .anchored => {
            _ = try session.spliceAnchored(command.section, command.paragraph, command.start, command.deleted, command.inserted);
        },
        .field => {
            _ = try session.spliceFieldLabel(command.section, command.paragraph, command.begin_element, command.start, command.deleted, command.inserted);
        },
        .split => {
            _ = if (command.break_before) |intent| try session.splitParagraphWithBreak(command.section, command.paragraph, command.start, command.deleted, intent) else try session.splitParagraph(command.section, command.paragraph, command.start, command.deleted);
        },
        .split_anchored => {
            if (command.inserted.len != 0) return error.InvalidStructureCommand;
            _ = try session.splitParagraphAnchored(command.section, command.paragraph, command.start, command.deleted);
        },
        .merge => {
            _ = if (command.right_paragraph) |right| try session.mergeParagraphPair(command.section, command.paragraph, right) else try session.mergeParagraph(command.section, command.paragraph);
        },
    }
}
export fn hwpx_edit_set_cell_sizes(ptr: [*]const u8, length: usize) u32 {
    const wire = @import("cell_size_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = wire.build(.hwpx, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_styles(border_ptr: [*]const u8, border_len: usize, fill_ptr: [*]const u8, fill_len: usize) u32 {
    const wire = @import("cell_style_batch.zig");
    const fw = @import("cell_fill_batch.zig");
    if (border_len > wire.max_cells * wire.border_stride or fill_len > fw.max_cells * fw.stride) return fail(error.LimitExceeded);
    const s: *editor.Session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const requests = wire.build(.hwpx, a, border_ptr[0..border_len], fill_ptr[0..fill_len]) catch |err| return fail(err);
    defer a.free(requests);
    if (requests.len != 0) applyBatch(s, &.{.{ .kind = .cell_styles, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .cell_styles = requests }}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_styles_v2(border_ptr: [*]const u8, border_len: usize, fill_ptr: [*]const u8, fill_len: usize, diagonal_ptr: [*]const u8, diagonal_len: usize) u32 {
    const wire = @import("cell_style_batch.zig");
    const fw = @import("cell_fill_batch.zig");
    const dw = @import("cell_diagonal_batch.zig");
    if (border_len > wire.max_cells * wire.border_stride or fill_len > fw.max_cells * fw.stride or diagonal_len > dw.max_cells * dw.stride) return fail(error.LimitExceeded);
    const s: *editor.Session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const requests = wire.buildV2(.hwpx, a, border_ptr[0..border_len], fill_ptr[0..fill_len], diagonal_ptr[0..diagonal_len]) catch |err| return fail(err);
    defer a.free(requests);
    if (requests.len != 0) applyBatch(s, &.{.{ .kind = .cell_styles, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .cell_styles = requests }}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_fills(ptr: [*]const u8, length: usize) u32 {
    const wire = @import("cell_fill_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    const s: *editor.Session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const fills = wire.build(.hwpx, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(fills);
    if (fills.len != 0) applyBatch(s, &.{.{ .kind = .cell_fills, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .cell_fills = fills }}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_appearance(ptr: [*]const u8, length: usize, has_background: u32, section: u32, table_node: u32, list_node: u32, color: u32) u32 {
    const wire = @import("cell_border_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    if (has_background > 1) return fail(error.InvalidCellAppearance);
    if (has_background == 1) @import("../model/rgb_color.zig").validate(color) catch |err| return fail(err);
    const s: *editor.Session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const cells = wire.build(.hwpx, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(cells);
    var commands: [2]histories.Command = undefined;
    var count: usize = 0;
    if (cells.len != 0) {
        commands[count] = .{ .kind = .cell_borders, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .cell_borders = cells };
        count += 1;
    }
    if (has_background == 1) {
        commands[count] = .{ .kind = .cell_background, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .table_node = table_node, .list_node = list_node, .cell_background_color = color };
        count += 1;
    }
    if (count != 0) applyBatch(s, commands[0..count]) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_borders(ptr: [*]const u8, length: usize) u32 {
    const wire = @import("cell_border_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    const cells = wire.build(.hwpx, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(cells);
    apply(.{ .kind = .cell_borders, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .cell_borders = cells }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_border(section: u32, table_node: u32, list_node: u32, edges: u32, style: u32, width: u32, color: u32) u32 {
    const value = @import("cell_border.zig").parse(edges, style, width, color) catch |err| return fail(err);
    apply(.{ .kind = .cell_border, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .table_node = table_node, .cell_border_edges = value.edges, .cell_border_style = value.style, .cell_border_width = value.width, .cell_border_color = value.color, .list_node = list_node }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_background(section: u32, table_node: u32, list_node: u32, color: u32) u32 {
    @import("../model/rgb_color.zig").validate(color) catch |err| return fail(err);
    apply(.{ .kind = .cell_background, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .table_node = table_node, .list_node = list_node, .cell_background_color = color }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_cell_size(section: u32, list_node: u32, width: u32, height: u32) u32 {
    apply(.{ .kind = .cell_size, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .list_node = list_node, .cell_size = .{ .width = width, .height = height } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_resize_picture(section: u32, picture_node: u32, width: u32, height: u32) u32 {
    apply(.{ .kind = .picture_resize, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .picture_node = picture_node, .picture_size = .{ width, height } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_resize_anchor_version() u32 {
    return @import("hwpx_picture_anchor_wire.zig").version;
}
export fn hwpx_edit_picture_resize_anchor_query(section: u32, picture_node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const expected = @import("../hwpx/picture_anchored_resize.zig").observe(session, section, picture_node) catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{expected.serial}) catch unreachable;
    const frame: @import("hwpx_picture_anchor_wire.zig").Expected = .{ .section = section, .pictureNode = picture_node, .size = expected.size, .offsets = expected.offsets, .sourceSha256 = expected.source_sha256, .serial = serial };
    output = std.json.Stringify.valueAlloc(a, .{ .profileVersion = @as(u32, 1), .expected = frame, .binding = .{ .session = epoch, .revision = h.revision() } }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_resize_anchor_set(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len > 16384) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const parsed = @import("hwpx_picture_anchor_wire.zig").parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const value = parsed.value;
    formatting_lifetime.check(.{ .session = value.binding.session, .revision = value.binding.revision }, h.revision()) catch return fail(error.StaleAnchoredPictureResize);
    const expected = value.expected.native() catch |err| return fail(err);
    const intent: @import("../hwpx/picture_anchored_resize.zig").Intent = .{ .anchor = value.anchor, .expected = expected };
    _ = @import("../hwpx/picture_anchored_resize.zig").build(session, value.section, value.pictureNode, .{ value.width, value.height }, intent) catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .picture_resize, .section = value.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .picture_node = value.pictureNode, .picture_size = .{ value.width, value.height }, .picture_resize_anchor = intent }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}
export fn hwpx_edit_group_picture_resize_available(section: u32, picture_node: u32) u32 {
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const plan = @import("../hwpx/picture_resize_plan.zig").build(session, section, picture_node, .{ 1, 1 }) catch |err| return fail(err);
    if (!plan.grouped) return fail(error.NotGroupedPictureResize);
    return 1;
}
export fn hwpx_edit_set_picture_dimensions(section: u32, picture_node: u32, mask: u32, display_width: u32, display_height: u32, original_width: u32, original_height: u32, current_width: u32, current_height: u32) u32 {
    const update = @import("hwpx_picture_dimension_args.zig").parse(mask, .{ display_width, display_height, original_width, original_height, current_width, current_height }) catch |err| return fail(err);
    apply(.{ .kind = .picture_dimensions, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .picture_node = picture_node, .picture_dimensions = update }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_properties(section: u32, paragraph: u32, start: u32, end: u32, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (mask & ~@as(u32, 7) != 0 or (mask & 2 != 0 and bold > 1) or (mask & 4 != 0 and italic > 1)) return fail(error.InvalidCharacterProperties);
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{
        .size = if (mask & 1 != 0) size else null,
        .bold = if (mask & 2 != 0) bold != 0 else null,
        .italic = if (mask & 4 != 0) italic != 0 else null,
    } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_properties_ranges(ptr: [*]const u8, length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    if (mask & ~@as(u32, 7) != 0 or (mask & 2 != 0 and bold > 1) or (mask & 4 != 0 and italic > 1)) return fail(error.InvalidCharacterProperties);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{
        .size = if (mask & 1 != 0) size else null,
        .bold = if (mask & 2 != 0) bold != 0 else null,
        .italic = if (mask & 4 != 0) italic != 0 else null,
    }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
fn applyBatch(s: *editor.Session, commands: []const histories.Command) !void {
    try enterMutation();
    try requireNoReadScope();
    errdefer @import("../hwpx/display_resource_generation.zig").pauseReceipt(s);
    if (history == null) @import("../hwpx/display_resource_generation.zig").block(s);
    if (history) |*value| {
        _ = try @import("../hwpx/display_resource_generation.zig").applyOwned(value, s, commands);
    } else {
        var temporary = try histories.History.init(s, 1, 128 * 1024 * 1024);
        defer temporary.deinit();
        _ = try temporary.applyBatch(s, commands);
    }
}
export fn hwpx_edit_set_character_font_ranges(ptr: [*]const u8, length: usize, language: u32, id: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const ids = @import("character_font_args.zig").decode(language, id) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{ .font_ids = ids }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_strike_ranges(ptr: [*]const u8, length: usize, value: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    if (value > 1) return fail(error.InvalidCharacterProperties);
    const s = if (active) |*value_session| value_session else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{ .strike_enabled = value == 1 }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_underline_ranges(ptr: [*]const u8, length: usize, value: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const kind = @import("character_underline_args.zig").decode(value) catch |err| return fail(err);
    const s = if (active) |*current| current else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{ .underline_kind = kind }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_text_color_ranges(ptr: [*]const u8, length: usize, color: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    @import("../model/rgb_color.zig").validate(color) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{ .text_color = color }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_shade_ranges(ptr: [*]const u8, length: usize, kind: u32, color: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const intent = @import("character_shade_args.zig").decode(kind, color) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{ .shade = intent }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_effect_ranges(ptr: [*]const u8, length: usize, kind: u32, enabled: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const patch = @import("character_effect_args.zig").decode(kind, enabled) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_effect_ranges_exclusive(ptr: [*]const u8, length: usize, kind: u32, enabled: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const patch = @import("character_effect_args.zig").decodeExclusive(kind, enabled) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_outline_ranges(ptr: [*]const u8, length: usize, kind: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const value = @import("character_outline_args.zig").decode(kind) catch |err| return fail(err);
    const s = if (active) |*session| session else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").build(.hwpx, a, ptr[0..length], .{ .outline_kind = value }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_replace_paragraph_ranges_font_name(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, language: u32, name_ptr: [*]const u8, name_length: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024 or name_length > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const replacement = @import("paragraph_replace_request.zig").prepare(.hwpx, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer replacement.deinit(a);
    const commands = @import("named_font_replacement_commands.zig").build(.hwpx, a, replacement.commands, @fromBackingInt(@intCast(language)), name_ptr[0..name_length]) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
/// A selection that may hold objects, notes and whole fields. Other text edits keep them.
export fn hwpx_edit_replace_object_ranges(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, language: u32, name_ptr: [*]const u8, name_length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024 or name_length > 4096) return fail(error.LimitExceeded);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const style: @import("object_range_request.zig").Style = .{ .language = language, .name = name_ptr[0..name_length], .mask = mask, .size = size, .bold = bold, .italic = italic };
    @import("object_range_request.zig").apply(.hwpx, a, s, ptr[0..length], text_ptr[0..text_length], style, applyBatch) catch |err| return fail(err);
    return 1;
}
/// The same edit with a look for each run and each line of the text.
export fn hwpx_edit_replace_styled_ranges(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, look_ptr: [*]const u8, look_length: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    var look = @import("styled_paste_request.zig").decode(a, look_ptr[0..look_length]) catch |err| return fail(err);
    defer look.deinit();
    const refusal = if (replaceStyled(s, ptr[0..length], text_ptr[0..text_length], &look, true)) |_| return 1 else |err| err;
    switch (refusal) {
        error.OutOfMemory, error.LimitExceeded, error.HistoryNotEnabled => return fail(refusal),
        else => {},
    }
    // Text beside an object or a field writes the section anew, and the shared inventories of the
    // styles do not outlive that. Each style then reads its own.
    replaceStyled(s, ptr[0..length], text_ptr[0..text_length], &look, false) catch |err| return fail(if (err == error.OutOfMemory) err else refusal);
    return 1;
}
fn replaceStyled(s: anytype, ranges: []const u8, text: []const u8, look: anytype, shared: bool) !void {
    var batch: @import("../hwpx/formatting_batch_context.zig").Context = .{};
    if (shared) try s.beginFormattingBatch(&batch);
    defer if (shared) s.endFormattingBatch(&batch);
    try @import("object_range_request.zig").apply(.hwpx, a, s, ranges, text, look, applyBatch);
}
/// Empties groups of neighbouring paragraphs, such as the cells of a block, as one change.
export fn hwpx_edit_empty_paragraph_groups(ptr: [*]const u8, length: usize, counts_ptr: [*]const u8, counts_length: usize) u32 {
    const limit = @import("character_range_batch.zig").max_ranges;
    if (length > limit * 16 or counts_length > limit * 4) return fail(error.LimitExceeded);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    @import("paragraph_group_request.zig").apply(.hwpx, a, s, ptr[0..length], counts_ptr[0..counts_length], applyBatch) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_replace_paragraph_ranges(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const plan = @import("paragraph_replace_request.zig").prepare(.hwpx, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer plan.deinit(a);
    applyBatch(s, plan.commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_replace_paragraph_ranges_properties(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const replacement = @import("paragraph_replace_request.zig").prepare(.hwpx, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer replacement.deinit(a);
    const commands = @import("character_property_replacement_commands.zig").build(.hwpx, a, replacement.commands, patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_replace_paragraph_ranges_font_name_properties(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, language: u32, name_ptr: [*]const u8, name_length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024 or name_length > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const replacement = @import("paragraph_replace_request.zig").prepare(.hwpx, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer replacement.deinit(a);
    const commands = @import("character_property_replacement_commands.zig").buildWithFont(.hwpx, a, replacement.commands, @fromBackingInt(@intCast(language)), name_ptr[0..name_length], patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_strike(section: u32, paragraph: u32, start: u32, end: u32, value: u32) u32 {
    if (value > 1) return fail(error.InvalidCharacterProperties);
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .strike_enabled = value == 1 } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_underline(section: u32, paragraph: u32, start: u32, end: u32, value: u32) u32 {
    const kind = @import("character_underline_args.zig").decode(value) catch |err| return fail(err);
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .underline_kind = kind } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_underline_color(section: u32, paragraph: u32, start: u32, end: u32, color: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .underline_color = color } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_strike_color(section: u32, paragraph: u32, start: u32, end: u32, color: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .strike_color = color } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_text_color(section: u32, paragraph: u32, start: u32, end: u32, color: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .text_color = color } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_shade(section: u32, paragraph: u32, start: u32, end: u32, kind: u32, color: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    const intent = @import("character_shade_args.zig").decode(kind, color) catch |err| return fail(err);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .shade = intent } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_effect(section: u32, paragraph: u32, start: u32, end: u32, kind: u32, enabled: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    const patch = @import("character_effect_args.zig").decode(kind, enabled) catch |err| return fail(err);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = patch }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_effect_exclusive(section: u32, paragraph: u32, start: u32, end: u32, kind: u32, enabled: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    const patch = @import("character_effect_args.zig").decodeExclusive(kind, enabled) catch |err| return fail(err);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = patch }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_outline(section: u32, paragraph: u32, start: u32, end: u32, kind: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    const value = @import("character_outline_args.zig").decode(kind) catch |err| return fail(err);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .outline_kind = value } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_font(section: u32, paragraph: u32, start: u32, end: u32, language: u32, id: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    const ids = @import("character_font_args.zig").decode(language, id) catch |err| return fail(err);
    apply(.{ .kind = .character_properties, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .character_properties = .{ .font_ids = ids } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_font_name(section: u32, paragraph: u32, start: u32, end: u32, language: u32, ptr: [*]const u8, size: usize) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    if (size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    apply(.{ .kind = .character_font_name, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .font_language = @fromBackingInt(@intCast(language)), .font_name = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice_font_name(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, language: u32, name_ptr: [*]const u8, name_size: usize) u32 {
    return spliceFontName(section, paragraph, start, end, text_ptr, text_size, language, name_ptr, name_size, 0, 0);
}
export fn hwpx_edit_splice_character_properties(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    return spliceCharacterProperties(section, paragraph, start, end, text_ptr, text_size, mask, size, bold, italic, 0, 0);
}
export fn hwpx_edit_splice_font_name_properties(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, language: u32, name_ptr: [*]const u8, name_size: usize, mask: u32, size: i32, bold: u32, italic: u32, kind: u32, begin: u32) u32 {
    if (kind > 2) return fail(error.InvalidTextKind);
    if (text_size > 4 * 1024 * 1024 or name_size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_property_text_commands.zig").buildWithFont(.hwpx, .{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size], .language = @fromBackingInt(@intCast(language)), .name = name_ptr[0..name_size], .text_kind = @fromBackingInt(@intCast(kind)), .begin_element = begin }, patch) catch |err| return fail(err);
    applyBatch(s, &commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice_character_properties_protected(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, mask: u32, size: i32, bold: u32, italic: u32, kind: u32, begin: u32) u32 {
    return spliceCharacterProperties(section, paragraph, start, end, text_ptr, text_size, mask, size, bold, italic, kind, begin);
}
fn spliceCharacterProperties(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, mask: u32, size: i32, bold: u32, italic: u32, kind: u32, begin: u32) u32 {
    if (kind > 2) return fail(error.InvalidTextKind);
    if (text_size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_property_text_commands.zig").build(.hwpx, .{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size], .kind = @fromBackingInt(@intCast(kind)), .begin_element = begin }, patch) catch |err| return fail(err);
    applyBatch(s, &commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice_font_name_protected(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, language: u32, name_ptr: [*]const u8, name_size: usize, kind: u32, begin: u32) u32 {
    return spliceFontName(section, paragraph, start, end, text_ptr, text_size, language, name_ptr, name_size, kind, begin);
}
fn spliceFontName(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, language: u32, name_ptr: [*]const u8, name_size: usize, kind: u32, begin: u32) u32 {
    if (kind > 2) return fail(error.InvalidTextKind);
    if (text_size > 4 * 1024 * 1024 or name_size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("named_font_text_commands.zig").build(.hwpx, .{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size], .language = @fromBackingInt(@intCast(language)), .name = name_ptr[0..name_size], .text_kind = @fromBackingInt(@intCast(kind)), .begin_element = begin }) catch |err| return fail(err);
    applyBatch(s, &commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_character_font_name_ranges(ptr: [*]const u8, length: usize, language: u32, name_ptr: [*]const u8, name_size: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or name_size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const commands = @import("character_range_commands.zig").buildFontName(.hwpx, a, ptr[0..length], @fromBackingInt(@intCast(language)), name_ptr[0..name_size]) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_paragraph_format(section: u32, paragraph: u32, id: u32) u32 {
    apply(.{ .kind = .paragraph_format, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .paragraph_shape_id = id }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_paragraph_alignment(section: u32, paragraph: u32, value: u32) u32 {
    const Alignment = @import("../hwpx/paragraph_resource_clone.zig").Alignment;
    if (value >= @import("../reflection.zig").fields(Alignment).len) return fail(error.InvalidParagraphAlignment);
    apply(.{ .kind = .paragraph_alignment, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .paragraph_alignment = @fromBackingInt(@intCast(value)) }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_paragraph_margins(section: u32, paragraph: u32, mask: u32, left: i32, right: i32, indent: i32, before: i32, after: i32) u32 {
    if (mask & ~@as(u32, 31) != 0) return fail(error.InvalidParagraphMargins);
    apply(.{ .kind = .paragraph_margins, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .paragraph_margins = .{
        .left = if (mask & 1 != 0) left else null,
        .right = if (mask & 2 != 0) right else null,
        .indent = if (mask & 4 != 0) indent else null,
        .before = if (mask & 8 != 0) before else null,
        .after = if (mask & 16 != 0) after else null,
    } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_paragraph_spacing(section: u32, paragraph: u32, kind: u32, value: i32) u32 {
    apply(.{ .kind = .paragraph_spacing, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .paragraph_spacing = .{ .kind = kind, .value = value } }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_paragraph_shape_ids() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const ids = session.paragraphShapeIds() catch |err| return fail(err);
    defer a.free(ids);
    const bytes = a.alloc(u8, ids.len * 4) catch |err| return fail(err);
    for (ids, 0..) |id, index| std.mem.writeInt(u32, bytes[index * 4 ..][0..4], id, .little);
    output = bytes;
    return 1;
}
export fn hwpx_edit_paragraph_shape_id(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const id = session.paragraphShapeId(section, paragraph) catch |err| return fail(err);
    const bytes = a.alloc(u8, 4) catch |err| return fail(err);
    std.mem.writeInt(u32, bytes[0..4], id, .little);
    output = bytes;
    return 1;
}
export fn hwpx_edit_paragraph_shape_refs(section_index: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section_index >= session.sections.len) return fail(error.InvalidSectionIndex);
    const section = &session.sections[section_index];
    var view = @import("../hwpx/display_current_paragraphs.zig").read(a, section, session.options) catch |err| return fail(err);
    defer view.deinit(a);
    const bytes = a.alloc(u8, 8 + view.paragraphs.len * 4) catch |err| return fail(err);
    var installed = false;
    defer if (!installed) a.free(bytes);
    std.mem.writeInt(u32, bytes[0..4], @intCast(section.first_paragraph), .little);
    std.mem.writeInt(u32, bytes[4..8], @intCast(view.paragraphs.len), .little);
    for (view.paragraphs, 0..) |paragraph, index| {
        const id = paragraph.paragraph_shape_id orelse (@import("../hwpx/paragraph_format_session.zig").sourceId(a, &section.tree, paragraph.template_element) catch |err| return fail(err));
        std.mem.writeInt(u32, bytes[8 + index * 4 ..][0..4], id, .little);
    }
    output = bytes;
    installed = true;
    return 1;
}
export fn hwpx_edit_split(section: u32, paragraph: u32, start: u32, deleted: u32) u32 {
    apply(.{ .kind = .split, .section = section, .paragraph = paragraph, .start = start, .deleted = deleted, .inserted = "" }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_split_with_break(section: u32, paragraph: u32, start: u32, deleted: u32, kind: u32) u32 {
    const intent = @import("paragraph_break.zig").decode(kind) catch |err| return fail(err);
    apply(.{ .kind = .split, .section = section, .paragraph = paragraph, .start = start, .deleted = deleted, .inserted = "", .break_before = intent }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_split_anchored(section: u32, paragraph: u32, start: u32, deleted: u32) u32 {
    apply(.{ .kind = .split_anchored, .section = section, .paragraph = paragraph, .start = start, .deleted = deleted, .inserted = "" }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_merge(section: u32, paragraph: u32) u32 {
    apply(.{ .kind = .merge, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "" }) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_merge_pair(section: u32, paragraph: u32, right: u32) u32 {
    apply(.{ .kind = .merge, .section = section, .paragraph = paragraph, .right_paragraph = right, .start = 0, .deleted = 0, .inserted = "" }) catch |err| return fail(err);
    return 1;
}

/// 2 when the paragraph is one of the body and holds nothing at all, 1 when it holds something.
export fn hwpx_edit_empty_line_eligible(section: u32, paragraph: u32) u32 {
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    return if (@import("../hwpx/paragraph_flow_snapshot.zig").emptyLine(a, session, section, paragraph) catch |err| return fail(err)) 2 else 1;
}

export fn hwpx_edit_paragraph_neighbors(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidSectionIndex);
    const source = &session.sections[section];
    var view = @import("../hwpx/display_current_paragraphs.zig").read(a, source, session.options) catch |err| return fail(err);
    defer view.deinit(a);
    const values: @import("../hwpx/paragraph_structure_values.zig").Values = .{ .paragraphs = @constCast(view.paragraphs) };
    const length = std.math.add(usize, 8, std.math.mul(usize, view.paragraphs.len, 4) catch return fail(error.LimitExceeded)) catch return fail(error.LimitExceeded);
    const bytes = a.alloc(u8, length) catch |err| return fail(err);
    var installed = false;
    defer if (!installed) a.free(bytes);
    std.mem.writeInt(u32, bytes[0..4], std.math.cast(u32, source.first_paragraph) orelse return fail(error.LimitExceeded), .little);
    std.mem.writeInt(u32, bytes[4..8], @intCast(view.paragraphs.len), .little);
    for (view.paragraphs, 0..) |_, index| {
        const next = @import("../hwpx/paragraph_current_neighbor.zig").next(&source.tree, &values, index) catch |err| switch (err) {
            error.InvalidParagraphAdjacency => null,
            else => return fail(err),
        };
        const ordinal = if (next) |selected| std.math.add(usize, source.first_paragraph, selected) catch return fail(error.LimitExceeded) else 0;
        std.mem.writeInt(u32, bytes[8 + index * 4 ..][0..4], std.math.cast(u32, ordinal) orelse return fail(error.LimitExceeded), .little);
    }
    output = bytes;
    installed = true;
    return 1;
}
export fn hwpx_edit_set_character_format(section: u32, paragraph: u32, start: u32, end: u32, id: u32) u32 {
    if (end < start) return fail(error.InvalidTextPosition);
    apply(.{ .kind = .format, .section = section, .paragraph = paragraph, .start = start, .deleted = end - start, .inserted = "", .char_shape_id = id }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_shape_ids() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const ids = @import("../hwpx/character_style_resources.zig").ids(session) catch |err| return fail(err);
    defer a.free(ids);
    const length = std.math.mul(usize, ids.len, 4) catch return fail(error.LimitExceeded);
    const bytes = a.alloc(u8, length) catch |err| return fail(err);
    for (ids, 0..) |id, index| std.mem.writeInt(u32, bytes[index * 4 ..][0..4], id, .little);
    output = bytes;
    return 1;
}
export fn hwpx_edit_paragraph_shapes() u32 {
    return paragraphShapes(false);
}
export fn hwpx_edit_paragraph_layout_shapes() u32 {
    return paragraphShapes(true);
}
fn paragraphShapes(layout: bool) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = (if (layout) @import("../hwpx/paragraph_display_resources.zig").readLayout(session) else session.paragraphShapes()) catch |err| return fail(err);
    defer @import("../hwpx/paragraph_display_resources.zig").deinit(a, shapes);
    output = std.json.Stringify.valueAlloc(a, shapes, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_paragraph_border_sources() u32 {
    return borderSources(.paragraph);
}
export fn hwpx_edit_character_border_sources() u32 {
    return borderSources(.character);
}
fn borderSources(owner: @import("../hwpx/paragraph_border_sources.zig").Owner) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var report = @import("../hwpx/paragraph_border_sources.zig").read(a, session, owner) catch |err| return fail(err);
    defer report.deinit(a);
    output = std.json.Stringify.valueAlloc(a, .{ .shapes = report.shapes, .styles = report.styles }, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_bullet_definitions() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshot = @import("../hwpx/bullet_definitions.zig").read(a, session) catch |err| return fail(err);
    defer a.free(snapshot.declarations);
    output = std.json.Stringify.valueAlloc(a, snapshot, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_paragraph_numbering_source() u32 {
    hwpx_edit_output_free();
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const source = @import("../hwpx/paragraph_numbering_source.zig").read(arena.allocator(), s) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, source, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_shapes() u32 {
    return characterShapesOutput(false);
}
export fn hwpx_edit_character_shapes_with_font_space() u32 {
    return characterShapesOutput(true);
}
fn characterShapesOutput(comptime include_font_space: bool) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    output = @import("character_shapes_wire.zig").encodeShapes(a, shapes, include_font_space) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_font_faces() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshot = @import("../hwpx/font_face_snapshot.zig");
    const rows = @import("../hwpx/font_creation.zig").list(session) catch |err| return fail(err);
    defer snapshot.deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_font_face_metadata() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/font_creation.zig").metadata(session) catch |err| return fail(err);
    defer @import("../hwpx/font_face_metadata.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, .{ .version = @as(u32, 1), .fonts = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_font_metrics() u32 {
    hwpx_edit_output_free();
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/character_font_metrics.zig").list(s) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, .{ .version = @as(u32, 1), .format = "hwpx", .shapes = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_text_colors() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_color_snapshot.zig").Row;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id.?, .color = shape.text_color };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_shades() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const snapshot = @import("../model/character_shade_snapshot.zig");
    const rows = a.alloc(snapshot.Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = snapshot.row(shape.id.?, shape.shade);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_effects() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const snapshot = @import("../model/character_effect_snapshot.zig");
    const rows = a.alloc(snapshot.Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = snapshot.row(shape.id.?, shape.effects);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
// Optional: only the shapes that have a mark.
export fn hwpx_edit_character_emphasis_marks() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_emphasis_mark.zig").Row;
    var rows: std.ArrayList(Row) = .empty;
    defer rows.deinit(a);
    for (shapes) |shape| if (shape.emphasis != .none) rows.append(a, .{ .id = shape.id.?, .mark = shape.emphasis }) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows.items, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_outlines() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_outline_snapshot.zig").Row;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id.?, .state = if (shape.outline) |value| switch (value) {
        .none => .none,
        .solid => .solid,
        .unknown => .unknown,
    } else .absent, .rawKind = null };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_shadows() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const shadow = @import("../model/character_shadow.zig");
    var rows: std.ArrayList(shadow.Row) = .empty;
    defer rows.deinit(a);
    for (shapes) |shape| if (shadow.shownPatch(shape.shadow)) |value| rows.append(a, shadow.row(shape.id.?, value)) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows.items, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_font_references() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const shapes = @import("../hwpx/character_style_resources.zig").displayShapes(session) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = struct { id: u32, fontIds: ?@import("../hwpx/character_font_references.zig").Values };
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id.?, .fontIds = shape.font_ids };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_strike_styles() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshot = @import("../hwpx/character_strike_styles.zig");
    const rows = snapshot.read(session) catch |err| return fail(err);
    defer snapshot.deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_strikes() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/character_strike_snapshot.zig").read(session) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_underlines() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/character_underline_snapshot.zig").read(session) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_underline_styles() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshot = @import("../hwpx/character_underline_snapshot.zig");
    const full = snapshot.readFull(session) catch |err| return fail(err);
    defer snapshot.deinit(a, full);
    const Row = @import("../model/character_underline_snapshot.zig").StyleRow;
    const rows = a.alloc(Row, full.len) catch |err| return fail(err);
    defer a.free(rows);
    for (full, rows) |value, *row| row.* = .{ .id = value.id, .shape = value.shape, .color = value.color };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_character_ranges(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const spans = @import("../hwpx/character_style_snapshot.zig").read(session, section, paragraph) catch |err| return fail(err);
    defer a.free(spans);
    output = @import("../hwpx/character_style_wire.zig").encode(a, spans) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_tab_sources(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshot = @import("../hwpx/tab_display_snapshot.zig");
    const rows = snapshot.read(session, section, paragraph) catch |err| return fail(err);
    defer snapshot.deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, .{ .section = section, .paragraph = paragraph, .rows = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_tab_definitions() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/tab_definition_snapshot.zig").encode(a, session) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_section_grids() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/section_grid_snapshot.zig").encode(a, session) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_section_tabs() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/section_tab_snapshot.zig").encode(a, session) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice(section: u32, paragraph: u32, start: u32, deleted: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    apply(.{ .section = section, .paragraph = paragraph, .start = start, .deleted = deleted, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice_anchored(section: u32, paragraph: u32, start: u32, deleted: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    apply(.{ .kind = .anchored, .section = section, .paragraph = paragraph, .start = start, .deleted = deleted, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_anchor_text(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = session.anchorText(section, paragraph) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice_field_label(section: u32, paragraph: u32, begin_element: u32, start: u32, deleted: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    apply(.{ .kind = .field, .section = section, .paragraph = paragraph, .begin_element = begin_element, .start = start, .deleted = deleted, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_formula_definition(section: u32, begin_element: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > 4096) return fail(error.LimitExceeded);
    apply(.{ .kind = .formula_definition, .section = section, .paragraph = 0, .begin_element = begin_element, .start = 0, .deleted = 0, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_manual_formula_result_max_bytes() u32 {
    return @import("../hwpx/formula_result_sites.zig").max_display_bytes;
}
export fn hwpx_edit_chart_points(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var snapshot = @import("../hwpx/chart_current_snapshot.zig").read(a, session, section, wrapper) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = std.json.Stringify.valueAlloc(a, snapshot, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_chart_nodes(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const nodes = @import("../hwpx/chart_current_snapshot.zig").nodes(a, session, section) catch |err| return fail(err);
    defer a.free(nodes);
    output = std.json.Stringify.valueAlloc(a, nodes, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_chart_series_text(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var values = @import("../hwpx/chart_series_text_session.zig").read(a, session, section, wrapper) catch |err| return fail(err);
    defer values.deinit(a);
    output = std.json.Stringify.valueAlloc(a, .{ .kind = "direct_series", .values = values.items }, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_chart_rich_text(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var values = @import("../hwpx/chart_rich_text_session.zig").read(a, session, section, wrapper) catch |err| return fail(err);
    defer values.deinit(a);
    output = std.json.Stringify.valueAlloc(a, .{ .kind = "rich_text", .values = values.items }, .{}) catch |err| return fail(err);
    if (output.?.len > session.options.max_output_bytes) {
        hwpx_edit_output_free();
        return fail(error.LimitExceeded);
    }
    return 1;
}
export fn hwpx_edit_chart_display(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    var snapshot = @import("../hwpx/chart_display_snapshot.zig").read(a, session, section, wrapper) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = @import("../hwpx/chart_display_wire.zig").encode(a, &snapshot, session.options.max_output_bytes) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_chart_rich_text_max_bytes() u32 {
    return @import("../hwpx/chart_rich_text_values.zig").default_max_value_bytes;
}
export fn hwpx_edit_set_chart_rich_text(section: u32, wrapper: u32, ordinal: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > hwpx_edit_chart_rich_text_max_bytes()) return fail(error.LimitExceeded);
    apply(.{ .kind = .chart_rich_text, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .chart_node = wrapper, .chart_text = ordinal, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_chart_series_text_max_bytes() u32 {
    return @import("../hwpx/chart_series_text_values.zig").default_max_value_bytes;
}
export fn hwpx_edit_set_chart_series_text(section: u32, wrapper: u32, ordinal: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > hwpx_edit_chart_series_text_max_bytes()) return fail(error.LimitExceeded);
    apply(.{ .kind = .chart_series_text, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .chart_node = wrapper, .chart_text = ordinal, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
const chart_series_rename = @import("../hwpx/chart_series_rename.zig");

fn guardedChartTextFrame() !chart_series_rename.Frame {
    try requireNoReadScope();
    const session = if (active) |*value| value else return error.EditorNotOpen;
    if (!formatting_lifetime.opened) return error.EditorNotOpen;
    const h = try requireManagedHistory();
    if (!h.ownsSession(session)) return error.SourceBindingMismatch;
    return .{
        .instance = formatting_lifetime.epoch,
        .view = try document_text_generation.current(),
        .revision = h.revision(),
    };
}

fn observeChartSeriesRename(target: chart_series_rename.Target) !chart_series_rename.Observation {
    const frame = try guardedChartTextFrame();
    return chart_series_rename.observe(a, &active.?, frame, target);
}

export fn hwpx_edit_chart_series_rename_version() u32 {
    return chart_series_rename.version;
}

export fn hwpx_edit_chart_series_rename_capture(section: u32, wrapper: u32, plot: u32, series: u32) u32 {
    hwpx_edit_output_free();
    const observed = observeChartSeriesRename(.{ .section = section, .wrapper = wrapper, .plot = plot, .series = series }) catch |err| return fail(err);
    defer observed.deinit(a);
    var witness: [chart_series_rename.digest_bytes]u32 = undefined;
    for (&witness, observed.digest) |*word, byte| word.* = byte;
    output = @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = chart_series_rename.version,
        .name = observed.name,
        .witness = witness,
    }, 6 * chart_series_rename.max_name_bytes + 512) catch |err| return fail(err);
    return 1;
}

/// 0 refused, 1 changed, 2 validated unchanged, 3 publication uncertain.
export fn hwpx_edit_chart_series_rename_apply(section: u32, wrapper: u32, plot: u32, series: u32, witness: [*]const u8, witness_len: usize, text: [*]const u8, text_len: usize) u32 {
    hwpx_edit_output_free();
    if (witness_len != chart_series_rename.digest_bytes) return fail(error.InvalidChartSeriesRenameWitness);
    if (text_len > chart_series_rename.max_name_bytes) return fail(error.LimitExceeded);
    const value = text[0..text_len];
    if (!std.unicode.utf8ValidateSlice(value)) return fail(error.InvalidUtf8);
    const observed = observeChartSeriesRename(.{ .section = section, .wrapper = wrapper, .plot = plot, .series = series }) catch |err| return fail(err);
    defer observed.deinit(a);
    observed.validate(witness[0..chart_series_rename.digest_bytes]) catch |err| return fail(err);
    if (std.mem.eql(u8, observed.name, value)) return 2;
    apply(.{
        .kind = .chart_series_text,
        .section = section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .chart_node = wrapper,
        .chart_text = observed.ordinal,
        .inserted = value,
    }) catch |err| {
        _ = fail(err);
        const h = if (history) |*current| current else return 0;
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

const chart_title_edit = @import("../hwpx/chart_title_edit.zig");

export fn hwpx_edit_chart_title_version() u32 {
    return chart_title_edit.version;
}

fn observeChartTitle(section: u32, wrapper: u32) !chart_title_edit.Observation {
    const frame = try guardedChartTextFrame();
    return chart_title_edit.observe(a, &active.?, frame, section, wrapper);
}

export fn hwpx_edit_chart_title_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const observed = observeChartTitle(section, wrapper) catch |err| return fail(err);
    defer observed.deinit(a);
    var witness: [chart_title_edit.digest_bytes]u32 = undefined;
    for (&witness, observed.digest) |*word, byte| word.* = byte;
    output = @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = chart_title_edit.version,
        .title = observed.title,
        .witness = witness,
    }, 6 * chart_title_edit.max_title_bytes + 512) catch |err| return fail(err);
    return 1;
}

/// 0 refused, 1 changed, 2 validated unchanged, 3 publication uncertain.
export fn hwpx_edit_chart_title_apply(section: u32, wrapper: u32, witness: [*]const u8, witness_len: usize, text: [*]const u8, text_len: usize) u32 {
    hwpx_edit_output_free();
    if (witness_len != chart_title_edit.digest_bytes) return fail(error.InvalidChartTitleWitness);
    if (text_len > chart_title_edit.max_title_bytes) return fail(error.LimitExceeded);
    const value = text[0..text_len];
    if (!std.unicode.utf8ValidateSlice(value)) return fail(error.InvalidUtf8);
    const observed = observeChartTitle(section, wrapper) catch |err| return fail(err);
    defer observed.deinit(a);
    if (!std.mem.eql(u8, &observed.digest, witness[0..witness_len])) return fail(error.StaleChartTitle);
    if (std.mem.eql(u8, observed.title, value)) return 2;
    apply(.{
        .kind = .chart_rich_text,
        .section = section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .chart_node = wrapper,
        .chart_text = observed.ordinal,
        .inserted = value,
    }) catch |err| {
        _ = fail(err);
        const h = if (history) |*current| current else return 0;
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

const chart_title_presence = @import("../hwpx/chart_title_presence.zig");

export fn hwpx_edit_chart_title_presence_version() u32 {
    return chart_title_presence.version;
}

fn observeChartTitlePresence(section: u32, wrapper: u32) !chart_title_presence.Observation {
    const frame = try guardedChartTextFrame();
    return chart_title_presence.observe(a, &active.?, frame, section, wrapper);
}

export fn hwpx_edit_chart_title_presence_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const observed = observeChartTitlePresence(section, wrapper) catch |err| return fail(err);
    defer observed.deinit(a);
    var witness: [chart_title_presence.digest_bytes]u32 = undefined;
    for (&witness, observed.witness) |*word, byte| word.* = byte;
    output = @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = chart_title_presence.version,
        .title = observed.title,
        .witness = witness,
    }, 6 * chart_title_presence.max_title_bytes + 512) catch |err| return fail(err);
    return 1;
}

/// 0 refused, 1 changed, 2 validated unchanged, 3 publication uncertain.
export fn hwpx_edit_chart_title_presence_apply(section: u32, wrapper: u32, witness: [*]const u8, witness_len: usize, request: [*]const u8, request_len: usize) u32 {
    hwpx_edit_output_free();
    if (witness_len != chart_title_presence.digest_bytes) return fail(error.InvalidChartTitlePresenceWitness);
    const wire = @import("chart_title_presence_wire.zig");
    if (request_len > wire.max_bytes) return fail(error.LimitExceeded);
    var parsed = wire.parse(a, request[0..request_len]) catch |err| return fail(err);
    defer parsed.deinit();
    const observed = observeChartTitlePresence(section, wrapper) catch |err| return fail(err);
    defer observed.deinit(a);
    if (!std.mem.eql(u8, &observed.witness, witness[0..witness_len]) or !chart_title_presence.same(observed.title, parsed.expected))
        return fail(error.StaleChartTitlePresence);
    if (chart_title_presence.same(parsed.expected, parsed.value)) return 2;
    const presence_request: chart_title_presence.Request = .{ .binding = observed.binding, .expected = parsed.expected, .value = parsed.value };
    const command: histories.Command = if (parsed.expected != null and parsed.value != null) blk: {
        const replacement = observeChartTitle(section, wrapper) catch |err| return fail(err);
        defer replacement.deinit(a);
        if (!chart_title_presence.same(replacement.title, parsed.expected)) return fail(error.StaleChartTitlePresence);
        break :blk .{
            .kind = .chart_rich_text,
            .section = section,
            .paragraph = 0,
            .start = 0,
            .deleted = 0,
            .chart_node = wrapper,
            .chart_text = replacement.ordinal,
            .inserted = parsed.value.?,
        };
    } else .{
        .kind = .chart_title_presence,
        .section = section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .chart_title_presence = &presence_request,
    };
    apply(command) catch |err| {
        _ = fail(err);
        const h = if (history) |*current| current else return 0;
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_chart_sites(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const sites = @import("../hwpx/chart_display_sites.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(sites);
    output = std.json.Stringify.valueAlloc(a, sites, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_chart_numeric_point(section: u32, wrapper: u32, point: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > @import("../hwpx/chart_point_write.zig").max_value_bytes) return fail(error.LimitExceeded);
    apply(.{ .kind = .chart_numeric_point, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .chart_node = wrapper, .chart_point = point, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_chart_point_max_bytes() u32 {
    return @import("../hwpx/chart_point_write.zig").max_value_bytes;
}
export fn hwpx_edit_chart_point_batch_max_bytes() u32 {
    return @import("chart_point_batch.zig").max_bytes;
}
export fn hwpx_edit_chart_point_batch_max_edits() u32 {
    return @import("chart_point_batch.zig").max_edits;
}
export fn hwpx_edit_set_chart_points(section: u32, wrapper: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > hwpx_edit_chart_point_batch_max_bytes()) return fail(error.LimitExceeded);
    const edits = @import("chart_point_batch.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer a.free(edits);
    apply(.{ .kind = .chart_points, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .chart_node = wrapper, .chart_points = edits }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_chart_point(section: u32, wrapper: u32, point: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > @import("../hwpx/chart_point_write.zig").max_value_bytes) return fail(error.LimitExceeded);
    apply(.{ .kind = .chart_point, .section = section, .paragraph = 0, .start = 0, .deleted = 0, .chart_node = wrapper, .chart_point = point, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_manual_formula_result(section: u32, begin_element: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > @import("../hwpx/formula_result_sites.zig").max_display_bytes) return fail(error.LimitExceeded);
    apply(.{ .kind = .formula_result_override, .section = section, .paragraph = 0, .begin_element = begin_element, .start = 0, .deleted = 0, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_splice_manual_formula_result(section: u32, begin_element: u32, start: u32, deleted: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > @import("../hwpx/formula_result_sites.zig").max_display_bytes) return fail(error.LimitExceeded);
    apply(.{ .kind = .formula_result_splice, .section = section, .paragraph = 0, .begin_element = begin_element, .start = start, .deleted = deleted, .inserted = ptr[0..size] }) catch |err| return fail(err);
    return 1;
}
// Pending-table mode query only; not paragraph/range edit authorization.
export fn hwpx_edit_created_table_host_mode(section: u32, anchored: u32) u32 {
    if (anchored > 1) {
        _ = fail(error.InvalidEditCommand);
        return 2;
    }
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    return @intFromBool(@import("../hwpx/created_table_host_splice.zig").supportsMode(session, section, anchored == 1) catch |err| {
        _ = fail(err);
        return 2;
    });
}

export fn hwpx_edit_created_table_field_label_mode(section: u32) u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    return @intFromBool(@import("../hwpx/created_table_host_splice.zig").supportsFieldLabelMode(session, section) catch |err| {
        _ = fail(err);
        return 2;
    });
}

export fn hwpx_edit_can_edit(section: u32, paragraph: u32) u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    return @intFromBool(session.canEdit(section, paragraph) catch |err| {
        _ = fail(err);
        return 2;
    });
}
export fn hwpx_edit_can_split(section: u32, paragraph: u32, start: u32, deleted: u32) u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    return @intFromBool(session.canSplitParagraph(section, paragraph, start, deleted) catch |err| {
        _ = fail(err);
        return 2;
    });
}
export fn hwpx_edit_can_split_anchored(section: u32, paragraph: u32, start: u32, deleted: u32) u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    return @intFromBool(session.canSplitParagraphAnchored(section, paragraph, start, deleted) catch |err| {
        _ = fail(err);
        return 2;
    });
}
export fn hwpx_edit_can_edit_outside_field(section: u32, paragraph: u32, start: u32, end: u32) u32 {
    const session = if (active) |*value| value else {
        _ = fail(error.EditorNotOpen);
        return 2;
    };
    return @intFromBool(@import("../hwpx/field_outside_query.zig").canEdit(session, section, paragraph, start, end) catch |err| {
        _ = fail(err);
        return 2;
    });
}
export fn hwpx_edit_save() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = session.save() catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_named_field_parameters(section: u32, paragraph: u32, element: u32, name_ptr: [*]const u8, name_len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    if (name_len == 0 or name_len > @import("../hwpx/named_field_rename.zig").max_name_bytes)
        return fail(error.InvalidNamedFieldName);
    output = @import("../hwpx/named_field_parameters.zig").query(session, section, paragraph, element, name_ptr[0..name_len]) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_named_field_parameters(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const parameters = @import("../hwpx/named_field_parameters.zig");
    if (len == 0 or len > parameters.max_request_bytes) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(parameters.Request, a, ptr[0..len], .{
        .allocate = .alloc_always,
        .ignore_unknown_fields = false,
    }) catch |err| return fail(err);
    defer parsed.deinit();
    const value = parsed.value;
    if (value.expectedName.len == 0 or value.expectedName.len > @import("../hwpx/named_field_rename.zig").max_name_bytes)
        return fail(error.InvalidNamedFieldName);
    const update: parameters.Update = .{ .expected = value.expected, .direction = value.direction, .memo = value.memo };
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{
        .kind = .named_field_parameters,
        .section = value.section,
        .paragraph = value.paragraph,
        .begin_element = value.beginElement,
        .expected_field_name = value.expectedName,
        .field_parameters = &update,
        .start = 0,
        .deleted = 0,
        .inserted = "",
    }}) catch |err| return fail(err);
    return if (changed) 1 else 2;
}
export fn hwpx_edit_create_named_field(section: u32, paragraph: u32, start: u32, end: u32, expected_ptr: [*]const u8, expected_len: usize, name_ptr: [*]const u8, name_len: usize, direction_ptr: [*]const u8, direction_len: usize, memo_ptr: [*]const u8, memo_len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (end < start) return fail(error.InvalidTextPosition);
    const creation = @import("../hwpx/named_field_create.zig");
    if (expected_len > session.options.max_text_bytes or name_len > creation.max_name_bytes or
        direction_len > creation.max_parameter_bytes or memo_len > creation.max_parameter_bytes)
        return fail(error.LimitExceeded);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{
        .kind = .named_field_create,
        .section = section,
        .paragraph = paragraph,
        .start = start,
        .deleted = end - start,
        .expected_field_creation_text = expected_ptr[0..expected_len],
        .inserted = name_ptr[0..name_len],
        .field_creation_parameters = .{ .direction = direction_ptr[0..direction_len], .memo = memo_ptr[0..memo_len] },
    }}) catch |err| return fail(err);
    return if (changed) 1 else 2;
}
export fn hwpx_edit_rename_named_field(section: u32, paragraph: u32, begin_element: u32, expected_ptr: [*]const u8, expected_len: usize, name_ptr: [*]const u8, name_len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    const limit = @import("../hwpx/named_field_rename.zig").max_name_bytes;
    if (expected_len > limit or name_len > limit) return fail(error.LimitExceeded);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{
        .kind = .named_field_rename,
        .section = section,
        .paragraph = paragraph,
        .begin_element = begin_element,
        .start = 0,
        .deleted = 0,
        .expected_field_name = expected_ptr[0..expected_len],
        .inserted = name_ptr[0..name_len],
    }}) catch |err| return fail(err);
    return if (changed) 1 else 2;
}
export fn hwpx_edit_named_fields() u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    output = @import("../hwpx/named_fields.zig").encode(session) catch |err| return fail(err);
    return 1;
}
/// The bookmarks of the document in the order of its text.
export fn hwpx_edit_bookmarks() u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const rows = @import("../hwpx/bookmarks.zig").read(arena.allocator(), session) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_field_labels(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const targets = session.fieldLabels(section, paragraph) catch |err| return fail(err);
    defer a.free(targets);
    return publishFieldTargets(targets);
}
export fn hwpx_edit_field_range_target(section: u32, paragraph: u32, start: u32, end: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const target = @import("../hwpx/field_label_range_target.zig").select(session, section, paragraph, start, end) catch |err| return fail(err);
    return if (target) |value| publishFieldTargets(&.{value}) else publishFieldTargets(&.{});
}
fn publishFieldTargets(targets: []const @import("../hwpx/field_label_targets.zig").Target) u32 {
    const bytes = a.alloc(u8, 4 + targets.len * 12) catch |err| return fail(err);
    std.mem.writeInt(u32, bytes[0..4], @intCast(targets.len), .little);
    for (targets, 0..) |target, index| {
        const offset = 4 + index * 12;
        std.mem.writeInt(u32, bytes[offset..][0..4], target.begin_element, .little);
        std.mem.writeInt(u32, bytes[offset + 4 ..][0..4], target.start, .little);
        std.mem.writeInt(u32, bytes[offset + 8 ..][0..4], target.end, .little);
    }
    output = bytes;
    return 1;
}
export fn hwpx_edit_manual_formula_result_targets(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const targets = @import("../hwpx/formula_result_targets.zig").list(session, section, paragraph) catch |err| return fail(err);
    defer a.free(targets);
    return publishFieldTargets(targets);
}
export fn hwpx_edit_manual_formula_result_paragraphs(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const paragraphs = @import("../hwpx/formula_result_paragraphs.zig").list(session, section) catch |err| return fail(err);
    defer a.free(paragraphs);
    output = std.json.Stringify.valueAlloc(a, paragraphs, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_page_area_declarations(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const rows = @import("../hwpx/page_area_declaration_snapshot.zig").read(a, session, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_manual_formula_result_display_snapshot(section: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const snapshot = @import("../hwpx/formula_result_display_snapshot.zig");
    const rows = snapshot.read(session, section) catch |err| return fail(err);
    defer snapshot.free(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_manual_formula_result_range_target(section: u32, paragraph: u32, start: u32, end: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const target = @import("../hwpx/formula_result_targets.zig").select(session, section, paragraph, start, end) catch |err| return fail(err);
    return if (target) |value| publishFieldTargets(&.{value}) else publishFieldTargets(&.{});
}
export fn hwpx_edit_manual_formula_result_display_text(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    output = @import("../hwpx/formula_result_projection.zig").readText(session, section, paragraph) catch |err| return fail(err);
    return 1;
}

const Formatting = @import("formatting_service.zig").Service(.hwpx);
fn formattingService() !Formatting {
    const current = if (active) |*value| value else return error.EditorNotOpen;
    return .{ .backend = .{ .session = current, .allocator = a }, .lifetime = &formatting_lifetime, .history = if (history) |*h| h else null };
}
export fn hwpx_edit_formatting_capabilities() u32 {
    hwpx_edit_output_free();
    const service = formattingService() catch |err| return fail(err);
    output = service.capabilities(a) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_query_formatting(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (size > @import("../model/formatting_patch.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = formattingService() catch |err| return fail(err);
    var request = @import("formatting_query_request.zig").decode(a, ptr[0..size], &@import("../model/formatting_projection.zig").fields) catch |err| return fail(err);
    defer request.deinit();
    output = service.query(a, request.value) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_apply_formatting_patch(ptr: [*]const u8, size: usize) u32 {
    requireNoReadScope() catch |err| return fail(err);
    hwpx_edit_output_free();
    if (size > @import("../model/formatting_patch.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = formattingService() catch |err| return fail(err);
    var request = @import("formatting_patch_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, request.value) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };

    return if (changed) 1 else 2;
}

const TextTransaction = @import("../hwpx/text_transaction.zig").Service;
const DocumentTextReading = @import("../hwpx/document_text_reading.zig").Reading;
/// The last reading of the text, used again while the document, its history and its generation stay.
var document_text_reading: ?DocumentTextReading = null;
fn dropDocumentTextReading() void {
    if (document_text_reading) |*reading| reading.deinit();
    document_text_reading = null;
}
fn documentTextReading(live: *const editor.Session, revision: ?u32, serial: u64) !*DocumentTextReading {
    const stamp: @import("../model/document_text_read_binding.zig").Stamp = .{ .epoch = formatting_lifetime.epoch, .serial = serial };
    if (document_text_reading) |*reading|
        if (reading.isCurrent(live, formatting_lifetime, revision, stamp)) return reading;
    dropDocumentTextReading();
    document_text_reading = try DocumentTextReading.open(a, live, formatting_lifetime, revision, stamp);
    return &document_text_reading.?;
}
export fn hwpx_edit_document_text_read_binding() u32 {
    hwpx_edit_output_free();
    _ = if (active) |*value| value else return fail(error.EditorNotOpen);
    const serial = document_text_generation.current() catch |err| return fail(err);
    output = @import("../model/document_text_read_binding.zig").encode(a, .hwpx, formatting_lifetime, serial) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_document_text_anchor(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const observed_read_generation = document_text_generation.current() catch |err| return fail(err);
    var request = @import("document_text_anchor_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    const revision: ?u32 = if (history) |*h| revision: {
        const service: TextTransaction = .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
        break :revision service.currentRevision() catch |err| return fail(err);
    } else null;
    @import("../model/document_text_read_binding.zig").assertCurrent(request.read_binding, formatting_lifetime, observed_read_generation, revision) catch |err| return fail(err);
    var response = (if (request.value.read_stamp != null)
        @import("../hwpx/document_text_anchor.zig").queryReading(a, current, documentTextReading(current, revision, observed_read_generation) catch |err| return fail(err), request.value)
    else
        @import("../hwpx/document_text_anchor.zig").query(a, current, formatting_lifetime, revision, request.value)) catch |err| return fail(err);
    defer response.deinit();
    document_text_generation.assertCurrent(observed_read_generation) catch |err| return fail(err);
    output = response.encode(a) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_document_text_selection(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const observed_read_generation = document_text_generation.current() catch |err| return fail(err);
    var request = @import("document_text_selection_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    const revision: ?u32 = if (history) |*h| revision: {
        const service: TextTransaction = .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
        break :revision service.currentRevision() catch |err| return fail(err);
    } else null;
    @import("../model/document_text_read_binding.zig").assertCurrent(request.read_binding, formatting_lifetime, observed_read_generation, revision) catch |err| return fail(err);
    var response = (if (request.value.read_stamp != null)
        @import("../hwpx/document_text_selection.zig").queryReading(a, current, documentTextReading(current, revision, observed_read_generation) catch |err| return fail(err), request.value)
    else
        @import("../hwpx/document_text_selection.zig").query(a, current, formatting_lifetime, revision, request.value)) catch |err| return fail(err);
    defer response.deinit();
    document_text_generation.assertCurrent(observed_read_generation) catch |err| return fail(err);
    output = response.encode(a) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_document_text_snapshot() u32 {
    hwpx_edit_output_free();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const observed_read_generation = document_text_generation.current() catch |err| return fail(err);
    const revision: ?u32 = if (history) |*h| revision: {
        const service: TextTransaction = .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
        break :revision service.currentRevision() catch |err| return fail(err);
    } else null;
    const reading = documentTextReading(current, revision, observed_read_generation) catch |err| return fail(err);
    document_text_generation.assertCurrent(observed_read_generation) catch |err| return fail(err);
    output = reading.observation.snapshot.encode(a) catch |err| return fail(err);
    return 1;
}
fn textTransactionService() !TextTransaction {
    const current = if (active) |*value| value else return error.EditorNotOpen;
    const h = if (history) |*value| value else return error.HistoryNotEnabled;
    return .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
}
export fn hwpx_edit_replace_document_text(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const base = textTransactionService() catch |err| return fail(err);
    const service: @import("../hwpx/document_replace_all.zig").Service = .{
        .session = base.session,
        .history = base.history,
        .lifetime = base.lifetime,
    };
    var request = @import("document_replace_all_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, request.value) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    return if (changed) 1 else 2;
}
export fn hwpx_edit_text_transaction_capabilities() u32 {
    hwpx_edit_output_free();
    const service = textTransactionService() catch |err| return fail(err);
    const revision = service.currentRevision() catch |err| return fail(err);
    const id = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(id);
    output = @import("text_transaction_reply.zig").capabilities(a, .hwpx, .{ .session = id, .revision = revision }, true) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_query_text_transaction(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = textTransactionService() catch |err| return fail(err);
    var request = @import("text_transaction_query_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    var snapshot = service.query(a, request.value.binding, request.value.owners) catch |err| return fail(err);
    defer snapshot.deinit();
    output = @import("text_transaction_reply.zig").query(a, snapshot.binding, snapshot.coverage, snapshot.rows) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_apply_text_transaction(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = textTransactionService() catch |err| return fail(err);
    var request = @import("text_transaction_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    // Hx uses the existing owned Native mutation serial, not a transport epoch.
    // Check exhaustion before write; History reserves/bump-checks it again.
    _ = service.currentRevision() catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, request.value) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_splice_rich_character(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, request_ptr: [*]const u8, request_size: usize, kind: u32, begin: u32) u32 {
    requireNoReadScope() catch |err| return fail(err);
    if (kind > 2) return fail(error.InvalidTextKind);
    const wire = @import("rich_typing_request.zig");
    if (text_size > @import("../model/text_transaction.zig").limits.inserted_bytes or request_size > wire.max_bytes) return fail(error.LimitExceeded);
    var request = wire.decode(a, request_ptr[0..request_size]) catch |err| return fail(err);
    defer request.deinit();
    const changed = applyRichCharacter(.{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size], .kind = @fromBackingInt(@intCast(kind)), .begin_element = begin }, request) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    return if (changed) 1 else 2;
}

fn applyRichCharacter(input: @import("text_transaction_commands.zig").Input, request: @import("rich_typing_request.zig").Request) !bool {
    const service = try textTransactionService();
    const revision = try service.currentRevision();
    try formatting_lifetime.check(request.binding, revision);
    const commands = try @import("character_property_text_commands.zig").buildRich(.hwpx, a, input, request.patch);
    defer a.free(commands);
    var batch: @import("../hwpx/formatting_batch_context.zig").Context = .{};
    try service.session.beginFormattingBatch(&batch);
    defer service.session.endFormattingBatch(&batch);
    try enterMutation();
    return @import("../hwpx/display_resource_generation.zig").applyOwned(service.history, service.session, commands);
}

// Optional source-package insertion. These exports never run through the
// named-field or ordinary text mutation adapters.
const document_insert_bytes = @import("../hwpx/document_insert.zig").max_source_bytes;
var document_insert_behind: usize = 0;

fn requireManagedHistory() !*histories.History {
    const h = if (history) |*value| value else return error.HistoryNotEnabled;
    const managed = h.owned orelse return error.HistoryProtocol2Required;
    if (!managed.managed) return error.HistoryProtocol2Required;
    if (managed.poisoned) return error.HistoryMutationUncertain;
    return h;
}

export fn hwpx_edit_document_insert_capabilities() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var serial_buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&serial_buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 3),
        .sourceProfile = "hwpx-body",
        .binding = .{ .session = epoch, .revision = h.revision(), .serial = serial },
        .maxSourceBytes = document_insert_bytes,
    }, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_insert_document(section: u32, paragraph: u32, unit: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > document_insert_bytes) return fail(error.LimitExceeded);
    return insertDocument(section, paragraph, unit, revision, epoch_lo, epoch_hi, serial_lo, serial_hi, ptr, size, null);
}

/// One object of the document instead of its text. Its paragraph counts through the document, from one.
export fn hwpx_edit_paste_object(section: u32, paragraph: u32, unit: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32, from_section: u32, from_paragraph: u32, from_unit: u32, ptr: [*]const u8, size: usize) u32 {
    if (size > @import("../hwpx/object_paste.zig").max_source_bytes) return fail(error.LimitExceeded);
    return insertDocument(section, paragraph, unit, revision, epoch_lo, epoch_hi, serial_lo, serial_hi, ptr, size, .{ .section = from_section, .paragraph = from_paragraph, .unit = from_unit });
}
fn insertDocument(section: u32, paragraph: u32, unit: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32, ptr: [*]const u8, size: usize, object: ?@import("../hwpx/object_paste.zig").Selector) u32 {
    requireNoReadScope() catch |err| return fail(err);
    if (size == 0) return fail(error.LimitExceeded);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const epoch = @as(u64, epoch_hi) << 32 | epoch_lo;
    const serial = @as(u64, serial_hi) << 32 | serial_lo;
    if (!formatting_lifetime.opened or formatting_lifetime.epoch != epoch or
        h.revision() != revision or session.mutation_serial != serial)
        return fail(error.StaleDocumentInsertBinding);
    enterMutation() catch |err| return fail(err);
    const changed = h.apply(session, .{
        .kind = .insert_document,
        .section = section,
        .paragraph = paragraph,
        .start = unit,
        .deleted = 0,
        .inserted = ptr[0..size],
        .document_behind = &document_insert_behind,
        .document_object = object,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

/// The paragraph behind the document that came in last, from one.
export fn hwpx_edit_document_insert_behind() u32 {
    return std.math.cast(u32, document_insert_behind) orelse 0;
}

/// Optional resource editor. Returns 1 changed, 2 known no-op, 0 error.
export fn hwpx_edit_bullet_definition_write(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (len > 4096) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(@import("../hwpx/bullet_definition_write.zig").Request, a, ptr[0..len], .{ .allocate = .alloc_always, .ignore_unknown_fields = false }) catch |err| return fail(err);
    defer parsed.deinit();
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .bullet_definition, .bullet_definition = &parsed.value, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| return fail(err);
    return if (changed) 1 else 2;
}

// Optional exact-owner page editor. Public WASM ABI stays 6; history protocol is 2.
export fn hwpx_edit_page_settings_capabilities() u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    const owners = @import("../hwpx/page_settings_edit_owners.zig").observe(a, session) catch |err| return fail(err);
    defer a.free(owners);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .format = "hwpx", .binding = .{ .session = epoch, .revision = h.revision(), .serial = serial }, .sections = owners }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_write_page_settings(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (len > 512 * 1024) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(@import("../hwpx/page_settings_write.zig").Request, a, ptr[0..len], .{ .allocate = .alloc_always, .ignore_unknown_fields = false }) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.value;
    formatting_lifetime.check(.{ .session = request.binding.session, .revision = request.binding.revision }, h.revision()) catch return fail(error.StalePageSettingsBinding);
    const serial = @import("../model/formatting_binding.zig").decimal(request.binding.serial) catch |err| return fail(err);
    if (serial != session.mutation_serial) return fail(error.StalePageSettingsBinding);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .page_settings, .page_settings = &request, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

// Owned-history publication remains the sole source replacement boundary.
const inline_placement = @import("../hwpx/inline_object_placement.zig");
export fn hwpx_edit_inline_object_placement_version() u32 {
    return 1;
}

export fn hwpx_edit_inline_object_owner(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    if (size == 0 or size > 4096) return fail(error.LimitExceeded);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const kinds = std.json.parseFromSlice(std.json.Value, a, ptr[0..size], .{ .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer kinds.deinit();
    const root = kinds.value;
    if (root != .object or root.object.count() != 2) return fail(error.InvalidInlineObjectOwner);
    inline_placement.wireUnsigned(root.object.get("section") orelse return fail(error.InvalidSectionIndex)) catch |err| return fail(err);
    if (root.object.get("paragraph")) |paragraph| {
        inline_placement.wireUnsigned(paragraph) catch |err| return fail(err);
        if (paragraph.integer == 0) return fail(error.InvalidParagraphIndex);
    } else {
        const cell = root.object.get("created_cell") orelse return fail(error.InvalidInlineObjectOwner);
        if (cell != .object or cell.object.count() != 3) return fail(error.InvalidInlineObjectOwner);
        const identity = cell.object.get("identity") orelse return fail(error.InvalidCreatedTableIdentity);
        if (identity != .string) return fail(error.InvalidCreatedTableIdentity);
        _ = @import("../model/formatting_binding.zig").decimal(identity.string) catch |err| return fail(err);
        inline_placement.wireUnsigned(cell.object.get("row") orelse return fail(error.InvalidTableCellIndex)) catch |err| return fail(err);
        inline_placement.wireUnsigned(cell.object.get("column") orelse return fail(error.InvalidTableCellIndex)) catch |err| return fail(err);
    }
    const parsed = std.json.parseFromSlice(inline_placement.Selector, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    var observed = inline_placement.current(session, parsed.value, .{ .session = epoch, .revision = h.revision(), .serial = serial }) catch |err| return fail(err);
    defer observed.deinit(a);
    const owner = observed.owner;
    output = switch (owner.kind) {
        .body => std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .section = parsed.value.section, .paragraph = parsed.value.paragraph.?, .expected_text = observed.text, .owner = .{ .kind = "body", .binding = owner.binding } }, .{}),
        .sourceCell => std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .section = parsed.value.section, .paragraph = parsed.value.paragraph.?, .expected_text = observed.text, .owner = .{ .kind = "sourceCell", .binding = owner.binding, .table_node = owner.table_node.?, .list_node = owner.list_node.? } }, .{}),
        .createdCell => std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .section = parsed.value.section, .expected_text = observed.text, .owner = .{ .kind = "createdCell", .binding = owner.binding, .identity = owner.identity.?, .row = owner.row.?, .column = owner.column.? } }, .{}),
    } catch |err| return fail(err);
    return 1;
}

fn checkInlineInsertBinding(target: @import("../hwpx/inline_object_insert.zig").Target) !void {
    const owner = target.owner orelse return;
    const session = if (active) |*value| value else return error.EditorNotOpen;
    const h = try requireManagedHistory();
    try formatting_lifetime.check(.{ .session = owner.binding.session, .revision = owner.binding.revision }, h.revision());
    if (try @import("../model/formatting_binding.zig").decimal(owner.binding.serial) != session.mutation_serial) return error.StaleInlineObjectOwner;
    try inline_placement.checkCurrent(session, target.section, target.paragraph, owner, target.expected_text);
}

fn inlineInsertSourceDigest() ![32]u8 {
    try requireNoReadScope();
    const session = if (active) |*value| value else return error.EditorNotOpen;
    _ = try requireManagedHistory();
    const current = try session.save();
    defer a.free(current);
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(current, &digest, .{});
    return digest;
}
export fn hwpx_edit_insert_equation(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    if (size == 0 or size > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const digest = inlineInsertSourceDigest() catch |err| return fail(err);
    var parsed = @import("../hwpx/equation_insert.zig").parseRequest(a, ptr[0..size], digest) catch |err| return fail(err);
    defer parsed.deinit();
    const target = parsed.request.target;
    checkInlineInsertBinding(target) catch |err| return fail(err);
    apply(.{ .kind = .equation_insert, .section = target.section, .paragraph = target.paragraph, .start = target.unit, .deleted = 0, .inserted = "", .equation_insert = &parsed.request }) catch |err| return fail(err);
    return 1;
}
// Optional pure version query. No session/history/output allocation or mutation.
// This is candidate source, not a claim about the currently deployed engine.
export fn hwpx_edit_chart_create_profile_version() u32 {
    return @import("../hwpx/chart_create_profile.zig").wire_version;
}
// Pure optional capability query for the additive combination request.
export fn hwpx_edit_chart_create_combo_version() u32 {
    return @import("../hwpx/chart_create_combination.zig").wire_version;
}
// Optional pure capability for a title on the existing create request.
export fn hwpx_edit_chart_create_title_version() u32 {
    return @import("../hwpx/chart_create_title.zig").version;
}
export fn hwpx_edit_create_chart(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    if (size == 0 or size > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const digest = inlineInsertSourceDigest() catch |err| return fail(err);
    var parsed = @import("../hwpx/chart_create.zig").parseRequest(a, ptr[0..size], digest) catch |err| return fail(err);
    defer parsed.deinit();
    const target = parsed.request.target;
    checkInlineInsertBinding(target) catch |err| return fail(err);
    apply(.{ .kind = .chart_create, .section = target.section, .paragraph = target.paragraph, .start = target.unit, .deleted = 0, .inserted = "", .chart_create = &parsed.request }) catch |err| return fail(err);
    return 1;
}

// Optional v1 live picture insertion. Independent file insertion ABI stays unchanged.
export fn hwpx_edit_image_insert_version() u32 {
    return 1;
}
export fn hwpx_edit_cell_image_insert_version() u32 {
    return 1;
}
export fn hwpx_edit_created_cell_image_insert_version() u32 {
    return 1;
}
export fn hwpx_edit_insert_image(ptr: [*]const u8, size: u32, image_ptr: [*]const u8, image_size: u32) u32 {
    hwpx_edit_output_free();
    if (image_size == 0 or image_size > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const digest = inlineInsertSourceDigest() catch |err| return fail(err);
    var parsed = @import("../hwpx/image_insert_request.zig").parse(a, ptr[0..size], image_ptr[0..image_size], digest) catch |err| return fail(err);
    defer parsed.deinit();
    const target = parsed.request.target;
    checkInlineInsertBinding(target) catch |err| return fail(err);
    apply(.{ .kind = .image_insert, .section = target.section, .paragraph = target.paragraph, .start = target.unit, .deleted = 0, .inserted = "", .image_insert = &parsed.request }) catch |err| {
        const uncertain = if (history) |*h| h.stats().poisoned else false;
        _ = fail(err);
        return if (uncertain or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_created_cell_typing_version() u32 {
    return 1;
}
export fn hwpx_edit_splice_created_cell(section: u32, low: u32, high: u32, row: u32, column: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, request_ptr: [*]const u8, request_size: usize) u32 {
    requireNoReadScope() catch |err| return fail(err);
    const wire = @import("rich_typing_request.zig");
    if (text_size > @import("../model/text_transaction.zig").limits.inserted_bytes or request_size > wire.max_bytes) return fail(error.LimitExceeded);
    var request = wire.decodeCreatedCell(a, request_ptr[0..request_size]) catch |err| return fail(err);
    defer request.deinit();
    const identity = (@as(u64, high) << 32) | low;
    const value: @import("../model/created_cell_typing.zig").Edit = .{ .section = section, .identity = identity, .row = row, .column = column, .start = start, .end = end, .text = text_ptr[0..text_size], .insertion = request.patch };
    @import("../model/created_cell_typing.zig").validate(value) catch |err| return fail(err);
    const changed = applyCreatedCellTyping(value, request.binding) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    return if (changed) 1 else 2;
}
fn applyCreatedCellTyping(value: @import("../model/created_cell_typing.zig").Edit, binding: @import("../model/formatting_patch.zig").Binding) !bool {
    const service = try textTransactionService();
    _ = try requireManagedHistory();
    try formatting_lifetime.check(binding, try service.currentRevision());
    var batch: @import("../hwpx/formatting_batch_context.zig").Context = .{};
    try service.session.beginFormattingBatch(&batch);
    defer service.session.endFormattingBatch(&batch);
    return @import("../hwpx/display_resource_generation.zig").applyOwned(service.history, service.session, &.{.{ .kind = .splice_created_cell, .section = value.section, .paragraph = 0, .start = value.start, .deleted = value.end - value.start, .inserted = value.text, .created_table_identity = value.identity, .created_cell = .{ value.row, value.column }, .created_cell_insertion = &value.insertion }});
}

// Optional source-bound textbox body flow. No geometry or margin mutation.
export fn hwpx_edit_object_body_flow_version() u32 {
    return 1;
}
export fn hwpx_edit_object_body_flow(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    var value = @import("../hwpx/object_body_flow.zig").observe(a, session, .{ .kind = .drawing, .section = section, .node = node }, h.revision(), .{ .session = epoch, .serial = serial }) catch |err| return fail(err);
    defer value.deinit(a);
    output = @import("hwpx_object_body_flow_wire.zig").encode(a, value) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_object_body_flow(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len > 16384) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    var parsed = @import("../model/object_body_flow.zig").parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.json.value;
    if (request.geometry.historyRevision != h.revision()) return fail(error.StaleObjectGeometryBinding);
    formatting_lifetime.check(.{ .session = request.geometry.binding.session, .revision = @as(u32, @intCast(request.geometry.historyRevision)) }, h.revision()) catch return fail(error.StaleObjectGeometryBinding);
    const serial = @import("../model/formatting_binding.zig").decimal(request.geometry.binding.serial) catch |err| return fail(err);
    if (serial != session.mutation_serial) return fail(error.StaleObjectGeometryBinding);
    @import("../hwpx/object_body_flow.zig").validate(a, session, request) catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .object_body_flow, .object_body_flow = &request, .section = request.geometry.selector.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

// Optional independent margins scope; geometry V1 remains unchanged.
export fn hwpx_edit_object_outer_margins_version() u32 {
    return 1;
}
export fn hwpx_edit_object_outer_margins(section: u32, node: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    var value = @import("../hwpx/object_outer_margins.zig").observe(a, session, .{ .kind = .drawing, .section = section, .node = node }, h.revision(), .{ .session = epoch, .serial = serial }) catch |err| return fail(err);
    defer value.deinit(a);
    output = @import("hwpx_object_outer_margins_wire.zig").encode(a, value) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_object_outer_margins(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len > 16384) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    var parsed = @import("../model/object_outer_margins.zig").parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.json.value;
    if (request.geometry.historyRevision != h.revision()) return fail(error.StaleObjectGeometryBinding);
    formatting_lifetime.check(.{ .session = request.geometry.binding.session, .revision = @as(u32, @intCast(request.geometry.historyRevision)) }, h.revision()) catch return fail(error.StaleObjectGeometryBinding);
    const serial = @import("../model/formatting_binding.zig").decimal(request.geometry.binding.serial) catch |err| return fail(err);
    if (serial != session.mutation_serial) return fail(error.StaleObjectGeometryBinding);
    @import("../hwpx/object_outer_margins.zig").validate(a, session, request) catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .object_outer_margins, .object_outer_margins = &request, .section = request.geometry.selector.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

// Exact source-frame geometry: lifetime and serial fences precede owner validation.
export fn hwpx_edit_object_geometry(section: u32, node: u32, kind: u32) u32 {
    hwpx_edit_output_free();
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const selected = std.enums.fromInt(@import("../model/object_geometry.zig").Kind, kind) orelse return fail(error.InvalidObjectGeometryTarget);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    var value = @import("../hwpx/object_geometry_owner.zig").observe(a, session, .{ .kind = selected, .section = section, .node = node }, h.revision(), .{ .session = epoch, .serial = serial }) catch |err| return fail(err);
    defer value.deinit(a);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_set_object_geometry(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len > 16384) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    var parsed = @import("../model/object_geometry.zig").parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.json.value;
    if (request.historyRevision != h.revision()) return fail(error.StaleObjectGeometryBinding);
    formatting_lifetime.check(.{ .session = request.binding.session, .revision = @as(u32, @intCast(request.historyRevision)) }, h.revision()) catch return fail(error.StaleObjectGeometryBinding);
    const serial = @import("../model/formatting_binding.zig").decimal(request.binding.serial) catch |err| return fail(err);
    if (serial != session.mutation_serial) return fail(error.StaleObjectGeometryBinding);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .object_geometry, .object_geometry = &request, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

/// The place of an object among those of its section, from one. Zero without such an object.
export fn hwpx_edit_object_ordinal(section: u32, node: u32) u32 {
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len) return fail(error.InvalidObjectOrderTarget);
    const place = @import("../hwpx/object_order.zig").ordinal(a, &session.sections[section].tree, node) catch |err| return fail(err);
    return @intCast((place orelse return fail(error.InvalidObjectOrderTarget)) + 1);
}
/// The node at such a place in the current source, from one.
export fn hwpx_edit_object_node(section: u32, place: u32) u32 {
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (section >= session.sections.len or place == 0) return fail(error.InvalidObjectOrderTarget);
    const node = @import("../hwpx/object_order.zig").nodeAt(a, &session.sections[section].tree, place - 1) catch |err| return fail(err);
    return @intCast((node orelse return fail(error.InvalidObjectOrderTarget)) + 1);
}
/// Moves a floating object in the order in which objects cover each other. `past` can name the
/// object that a single step goes past, or 0xffffffff.
export fn hwpx_edit_set_object_order(section: u32, node: u32, place: u32, past: u32, revision: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const order = @import("../model/object_order.zig");
    const request: order.Request = .{ .section = section, .node = node, .place = std.enums.fromInt(order.Place, place) orelse return fail(error.InvalidObjectOrderPlace), .past = if (past == std.math.maxInt(u32)) null else past, .revision = revision };
    if (revision != h.revision()) return fail(error.StaleObjectOrderTarget);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .object_order, .object_order = &request, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

/// Divides or joins tables, turns an object, and makes or takes apart a group. The request is JSON.
export fn hwpx_edit_rewrite_section(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const rewrite = @import("../model/section_rewrite.zig");
    if (len == 0 or len > 65536) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(rewrite.Request, a, ptr[0..len], .{}) catch return fail(error.InvalidSectionRewrite);
    defer parsed.deinit();
    rewrite.validate(parsed.value) catch |err| return fail(err);
    if (parsed.value.revision != h.revision()) return fail(error.StaleObjectOrderTarget);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{ .kind = .section_rewrite, .section_rewrite = &parsed.value, .section = 0, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

// Optional note creation; public ABI never accepts internal leases or receipts.
export fn hwpx_edit_note_create_version() u32 {
    return 1;
}
export fn hwpx_edit_insert_note(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const parsed = @import("../hwpx/note_create_wire.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const wire = parsed.value;
    const external = wire.target.native();
    checkInlineInsertBinding(external) catch |err| return fail(err);
    const owner = wire.target.owner;
    const selector: inline_placement.Selector = .{
        .section = external.section,
        .paragraph = if (owner.kind == .createdCell) null else external.paragraph,
        .created_cell = if (owner.kind == .createdCell) .{ .identity = owner.identity.?, .row = owner.row.?, .column = owner.column.? } else null,
    };
    var observed = @import("../hwpx/note_create_owner.zig").observe(session, selector, external.unit, h.revision()) catch |err| return fail(err);
    defer observed.deinit(a);
    if (!std.mem.eql(u8, observed.placement.text, external.expected_text)) return fail(error.SourceBindingMismatch);
    var receipt: @import("../hwpx/note_create_caret.zig").Receipt = undefined;
    const request: @import("../hwpx/note_create.zig").Request = .{ .lease = observed.lease, .target = observed.target(), .kind = wire.kind, .resources = wire.resources, .format = wire.format, .body = wire.body, .body_paragraphs = wire.body_paragraphs, .initial_policies = wire.initial_policies, .receipt_out = &receipt };
    // One normal owned History transaction issues the receipt only after commit.
    apply(.{ .kind = .note_create, .section = request.target.section, .paragraph = request.target.paragraph, .start = request.target.unit, .deleted = 0, .inserted = "", .note_create = &request }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    const caret = @import("../hwpx/note_create_caret.zig").observe(session, receipt, h.revision()) catch |err| {
        _ = fail(err);
        return 3;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .caret = .{ .section = receipt.section, .paragraph = caret.paragraph, .unit = caret.unit, .coordinateSpace = "plain" } }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional creation of a drawing, a header or a footer at the caret.
export fn hwpx_edit_control_insert_version() u32 {
    return 1;
}
export fn hwpx_edit_insert_control(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const parsed = @import("../hwpx/control_insert_wire.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const external = parsed.value.target.native();
    checkInlineInsertBinding(external) catch |err| return fail(err);
    const owner = parsed.value.target.owner;
    const selector: inline_placement.Selector = .{
        .section = external.section,
        .paragraph = if (owner.kind == .createdCell) null else external.paragraph,
        .created_cell = if (owner.kind == .createdCell) .{ .identity = owner.identity.?, .row = owner.row.?, .column = owner.column.? } else null,
    };
    var observed = @import("../hwpx/note_create_owner.zig").observe(session, selector, external.unit, h.revision()) catch |err| return fail(err);
    defer observed.deinit(a);
    if (!std.mem.eql(u8, observed.placement.text, external.expected_text)) return fail(error.SourceBindingMismatch);
    const control = @import("../hwpx/control_insert.zig");
    var receipt: control.Receipt = undefined;
    const request: control.Request = .{ .lease = observed.lease, .target = observed.target(), .value = parsed.value.value(), .receipt_out = &receipt };
    apply(.{ .kind = .control_insert, .section = request.target.section, .paragraph = request.target.paragraph, .start = request.target.unit, .deleted = 0, .inserted = "", .control_insert = &request }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    const placed = control.observe(session, receipt) catch |err| {
        _ = fail(err);
        return 3;
    };
    const Caret = struct { section: usize, paragraph: usize, unit: u32 = 0, coordinateSpace: []const u8 = "plain" };
    const caret: ?Caret = if (placed.paragraph) |paragraph| .{ .section = receipt.section, .paragraph = paragraph.index } else null;
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .caret = caret }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional removal of the memo around a paragraph, or of the link that holds a range of its text.
export fn hwpx_edit_field_remove_version() u32 {
    return 1;
}
export fn hwpx_edit_remove_field(kind: u32, section: u32, paragraph: u32, start: u32, end: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const model = @import("../model/field_removal.zig");
    const wanted = model.Kind.parse(kind) catch |err| return fail(err);
    const begin = @import("../hwpx/field_remove.zig").find(session, wanted, section, paragraph, start, end) catch |err| return fail(err);
    var place: model.Place = undefined;
    apply(.{ .kind = .field_remove, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .begin_element = begin, .field_place = &place }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .place = place }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional exchange of paragraphs with the one beside them in their list.
export fn hwpx_edit_paragraph_move_version() u32 {
    return 1;
}
export fn hwpx_edit_move_paragraphs(section: u32, paragraph: u32, count: u32, down: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    if (active == null) return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    var placed: usize = 0;
    apply(.{ .kind = .paragraph_move, .section = section, .paragraph = paragraph, .start = 0, .deleted = 0, .inserted = "", .paragraph_move = .{ .count = count, .down = down != 0, .placed = &placed } }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .paragraph = placed }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional delete-at-reference ABI. The internal request is never deserialized.
export fn hwpx_edit_note_delete_version() u32 {
    return 1;
}
export fn hwpx_edit_delete_note(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const parsed = @import("../hwpx/note_delete_wire.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const target = parsed.value.target.native();
    checkInlineInsertBinding(target) catch |err| return fail(err);
    const request = @import("../hwpx/note_delete_current.zig").observe(session, target, h.revision()) catch |err| return fail(err);
    apply(.{ .kind = .note_delete, .section = request.selector.section, .paragraph = request.paragraph, .start = std.math.cast(u32, request.anchor_unit) orelse return fail(error.LimitExceeded), .deleted = 0, .inserted = "", .note_delete = &request }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

// Optional generated-cell properties v1; existing exports are unchanged.
// Optional generated-cell alignment; ordinary property version stays at 1.
export fn hwpx_edit_created_cell_vertical_alignment_write_version() u32 {
    return 1;
}
export fn hwpx_edit_created_cell_vertical_alignment_projection() u32 {
    hwpx_edit_output_free();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    output = @import("../hwpx/created_cell_vertical_alignment_projection.zig").read(a, current) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_created_cell_insets_projection() u32 {
    hwpx_edit_output_free();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(current)) return fail(error.SourceBindingMismatch);
    output = @import("../hwpx/created_cell_insets_projection.zig").read(a, current) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_created_cell_properties_version() u32 {
    const h = if (history) |*value| value else return 0;
    return if (h.owned != null and !h.stats().poisoned) 1 else 0;
}
export fn hwpx_edit_created_cell_diagonal_write_version() u32 {
    return hwpx_edit_created_cell_properties_version();
}
export fn hwpx_edit_created_cell_properties_ticket() u32 {
    hwpx_edit_output_free();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    output = @import("created_cell_properties_wire.zig").ticketJSON(a, current.createdCellPropertiesTicket() catch |err| return fail(err)) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_created_cell_insets_version() u32 {
    return hwpx_edit_created_cell_properties_version();
}

const generated_defaults_session = @import("../hwpx/created_cell_properties_session.zig");
const generated_defaults_wire = @import("created_table_default_insets_wire.zig");
var created_table_default_insets_serial: u64 = 0;
var created_table_default_insets_lease: ?struct {
    id: u64,
    revision: u32,
    target: generated_defaults_wire.Address,
    ticket: @import("../model/history_mutation_epoch.zig").Ticket,
    margins: [4]u32,
} = null;

export fn hwpx_edit_created_table_default_insets_version() u32 {
    return hwpx_edit_created_cell_insets_version();
}

export fn hwpx_edit_created_table_default_insets(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    created_table_default_insets_lease = null;
    if (hwpx_edit_created_table_default_insets_version() != 1) return fail(error.CreatedTableDefaultInsetsUnavailable);
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const target = generated_defaults_wire.address(a, ptr[0..size]) catch |err| return fail(err);
    const before = generated_defaults_session.observeTableDefaults(current, target.section, target.identity) catch |err| return fail(err);
    const revision = history.?.revision();
    const id = std.math.add(u64, created_table_default_insets_serial, 1) catch return fail(error.CreatedTableDefaultInsetsScopeExhausted);
    output = generated_defaults_wire.observation(a, "hwpx", target, before, id, revision) catch |err| return fail(err);
    created_table_default_insets_serial = id;
    created_table_default_insets_lease = .{ .id = id, .revision = revision, .target = target, .ticket = before.ticket, .margins = before.margins };
    return 1;
}

export fn hwpx_edit_set_created_table_default_insets(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (hwpx_edit_created_table_default_insets_version() != 1) return fail(error.CreatedTableDefaultInsetsUnavailable);
    const request = generated_defaults_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = created_table_default_insets_lease orelse return fail(error.StaleCreatedTableDefaultInsetsLease);
    if (lease.id != request.lease) return fail(error.StaleCreatedTableDefaultInsetsLease);
    created_table_default_insets_lease = null;
    const h = &history.?;
    const revision = h.revision();
    if (lease.revision != revision) return fail(error.StaleCreatedTableDefaultInsetsLease);
    const change: generated_defaults_session.TableDefaultsRequest = .{
        .section = lease.target.section,
        .identity = lease.target.identity,
        .expected_ticket = lease.ticket,
        .expected = lease.margins,
        .patch = request.patch,
    };
    apply(.{ .kind = .created_table_default_insets, .section = lease.target.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_table_default_insets = &change }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

export fn hwpx_edit_created_cell_insets_observe(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const session_value = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (hwpx_edit_created_cell_insets_version() != 1) return fail(error.CreatedCellInsetsUnavailable);
    const wire = @import("created_cell_properties_wire.zig");
    const address = wire.decodeInsetsAddress(a, ptr[0..size]) catch |err| return fail(err);
    const result = @import("../hwpx/created_cell_properties_session.zig").observeInsets(session_value, address) catch |err| return fail(err);
    output = wire.insetsObservation(a, result) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_set_created_cell_properties(ptr: [*]const u8, size: usize) u32 {
    return setCreatedCellProperties(ptr[0..size], false);
}

export fn hwpx_edit_set_created_cell_insets(ptr: [*]const u8, size: usize) u32 {
    return setCreatedCellProperties(ptr[0..size], true);
}

fn setCreatedCellProperties(bytes: []const u8, insets_only: bool) u32 {
    hwpx_edit_output_free();
    if (active == null) return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const wire = @import("created_cell_properties_wire.zig");
    const request = (if (insets_only) wire.decodeInsets(a, bytes) else wire.decode(a, bytes)) catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .kind = .created_cell_properties, .section = request.address.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "", .created_cell_properties = &request }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != before) 1 else 2;
}

export fn hwpx_edit_created_cell_properties_projection() u32 {
    hwpx_edit_output_free();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const styles = current.createdCellPropertyStyles(a) catch |err| return fail(err);
    defer @import("../model/created_cell_properties_projection.zig").deinit(a, styles);
    const Section = struct { section: u32, tables: []@import("../hwpx/created_table_snapshot.zig").Row };
    const sections = a.alloc(Section, current.sections.len) catch |err| return fail(err);
    var copied: usize = 0;
    defer {
        for (sections[0..copied]) |part| @import("../hwpx/created_table_snapshot.zig").deinit(a, part.tables);
        a.free(sections);
    }
    for (sections, 0..) |*part, section| {
        const tables = @import("../hwpx/created_table_snapshot.zig").read(a, current, section) catch |err| return fail(err);
        part.* = .{ .section = @intCast(section), .tables = tables };
        copied += 1;
    }
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .format = "hwpx", .sections = sections, .styles = styles }, .{}) catch |err| return fail(err);
    return 1;
}

// Optional live picture replacement; publishes only through managed parked History.
export fn hwpx_edit_picture_replace_version() u32 {
    return 1;
}
export fn hwpx_edit_picture_replace_owner(section: u32, picture_node: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{s.mutation_serial}) catch unreachable;
    var owner = @import("../hwpx/picture_replacement_current.zig").observe(a, s, section, picture_node, h.revision(), .{ .session = epoch, .serial = serial }) catch |err| return fail(err);
    defer owner.deinit(a);
    output = std.json.Stringify.valueAlloc(a, owner, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_replace_picture(ptr: [*]const u8, size: usize, image_ptr: [*]const u8, image_size: usize) u32 {
    hwpx_edit_output_free();
    @import("live_picture_replace_range.zig").validate(ptr, size, image_ptr, image_size) catch |err| return fail(err);
    requireNoReadScope() catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    var parsed = @import("../model/picture_replacement.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const owner = parsed.value;
    if (owner.format != .hwpx or owner.historyRevision != h.revision()) return fail(error.StalePictureReplacementOwner);
    formatting_lifetime.check(.{ .session = owner.binding.session, .revision = owner.historyRevision }, h.revision()) catch return fail(error.StalePictureReplacementOwner);
    const serial = @import("../model/formatting_binding.zig").decimal(owner.binding.serial) catch |err| return fail(err);
    if (serial != s.mutation_serial) return fail(error.StalePictureReplacementOwner);
    const request: @import("../model/picture_replacement.zig").Request = .{ .owner = owner, .image = image_ptr[0..image_size] };
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, s, &.{.{ .kind = .picture_replace, .picture_replace = &request, .section = owner.section, .paragraph = 0, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (changed) 1 else 2;
}

// Optional original physical-cell alignment. This lease never accepts a caller witness.
const original_cell_wire = @import("original_cell_vertical_alignment_wire.zig");
var original_cell_lease_serial: u64 = 0;
var original_cell_lease: ?struct { id: u64, request: @import("../hwpx/cell_vertical_alignment_history.zig").Request } = null;
fn clearOriginalCellLease() void {
    if (original_cell_lease) |*lease| lease.request.before.deinit(a);
    original_cell_lease = null;
}
export fn hwpx_edit_original_cell_vertical_alignment_version() u32 {
    const h = if (history) |*value| value else return 0;
    return if (h.owned != null and !h.stats().poisoned) 1 else 0;
}
export fn hwpx_edit_original_cell_vertical_alignment(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    clearOriginalCellLease();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    var before = h.cellVerticalAlignment(current, a, section, paragraph) catch |err| return fail(err);
    const token = std.math.add(u64, original_cell_lease_serial, 1) catch {
        before.deinit(a);
        return fail(error.CellVerticalAlignmentScopeExhausted);
    };
    const bytes = original_cell_wire.observation(a, "hwpx", section, paragraph, @intCast(before.table_node), @intCast(before.list_node), token, h.revision(), before.value, before.read_only or (before.raw != null and before.value == null)) catch |err| {
        before.deinit(a);
        return fail(err);
    };
    original_cell_lease_serial = token;
    original_cell_lease = .{ .id = token, .request = .{ .section = section, .paragraph = paragraph, .revision = h.revision(), .before = before, .value = .top } };
    output = bytes;
    return 1;
}
export fn hwpx_edit_set_original_cell_vertical_alignment(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const request = original_cell_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_cell_lease orelse return fail(error.StaleOriginalCellLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalCellLease);
    defer clearOriginalCellLease();
    var changed = lease.request;
    changed.value = request.value;
    const revision = h.revision();
    apply(.{ .kind = .cell_vertical_alignment, .section = changed.section, .paragraph = changed.paragraph, .start = 0, .deleted = 0, .inserted = "", .cell_vertical_alignment = &changed }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

// Optional original physical-cell BLOCK alignment. Single-cell v1 is unchanged.
const original_cell_block_wire = @import("original_cell_vertical_alignment_batch_wire.zig");
var original_cell_block_serial: u64 = 0;
var original_cell_block_lease: ?struct { id: u64, before: @import("../hwpx/cell_vertical_alignment_batch_plan.zig").Observation, revision: u32 } = null;
fn clearOriginalCellBlockLease() void {
    if (original_cell_block_lease) |*lease| lease.before.deinit(a);
    original_cell_block_lease = null;
}
export fn hwpx_edit_original_cell_vertical_alignment_batch_version() u32 {
    const h = if (history) |*value| value else return 0;
    const owned = h.owned orelse return 0;
    return if (owned.managed and !h.stats().poisoned) 1 else 0;
}
export fn hwpx_edit_original_cell_vertical_alignment_batch(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    clearOriginalCellBlockLease();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwpx_edit_original_cell_vertical_alignment_batch_version() != 1) return fail(error.HistoryProtocol2Required);
    var query = original_cell_block_wire.decodeQuery(a, ptr[0..len]) catch |err| return fail(err);
    defer query.deinit(a);
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    var before = h.cellVerticalAlignmentBlock(current, a, .{ .section = query.section, .table_node = query.table_node, .selection = query.selection }) catch |err| return fail(err);
    const token = std.math.add(u64, original_cell_block_serial, 1) catch {
        before.deinit(a);
        return fail(error.CellVerticalAlignmentScopeExhausted);
    };
    const bytes = original_cell_block_wire.observation(a, .hwpx, before, token, h.revision()) catch |err| {
        before.deinit(a);
        return fail(err);
    };
    original_cell_block_serial = token;
    original_cell_block_lease = .{ .id = token, .before = before, .revision = h.revision() };
    output = bytes;
    return 1;
}
export fn hwpx_edit_set_original_cell_vertical_alignment_batch(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwpx_edit_original_cell_vertical_alignment_batch_version() != 1) return fail(error.HistoryProtocol2Required);
    const request = original_cell_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_cell_block_lease orelse return fail(error.StaleOriginalCellLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalCellLease);
    defer clearOriginalCellBlockLease();
    if (lease.revision != h.revision()) return fail(error.StaleCellVerticalAlignment);
    const revision = h.revision();
    const changed: @import("../hwpx/cell_vertical_alignment_batch_plan.zig").Request = .{ .before = lease.before, .revision = lease.revision, .value = request.value };
    apply(.{ .kind = .cell_vertical_alignment_block, .section = changed.before.section, .paragraph = changed.before.entries[0].paragraphs[0], .start = 0, .deleted = 0, .inserted = "", .cell_vertical_alignment_block = &changed }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

// Optional original physical-cell insets. This lease never accepts a caller witness.
const original_cell_insets_wire = @import("original_cell_insets_wire.zig");
var original_cell_insets_lease_serial: u64 = 0;
var original_cell_insets_lease: ?struct { id: u64, request: @import("../hwpx/original_cell_insets_history.zig").Request } = null;
fn clearOriginalCellInsetsLease() void {
    if (original_cell_insets_lease) |*lease| lease.request.before.deinit(a);
    original_cell_insets_lease = null;
}
export fn hwpx_edit_original_cell_insets_version() u32 {
    const h = if (history) |*value| value else return 0;
    const owned = h.owned orelse return 0;
    return if (owned.managed and !h.stats().poisoned) 1 else 0;
}
export fn hwpx_edit_original_cell_insets(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    clearOriginalCellInsetsLease();
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwpx_edit_original_cell_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    var before = h.originalCellInsets(current, a, section, paragraph) catch |err| return fail(err);
    _ = @import("../model/original_cell_insets.zig").effective(before.source, before.frame) catch |err| {
        before.deinit(a);
        return fail(err);
    };
    const token: ?u64 = if (before.read_only) null else std.math.add(u64, original_cell_insets_lease_serial, 1) catch {
        before.deinit(a);
        return fail(error.OriginalCellInsetsScopeExhausted);
    };
    const bytes = original_cell_insets_wire.observation(a, "hwpx", section, paragraph, @intCast(before.table_node), @intCast(before.list_node), token, h.revision(), before.source, before.frame, before.read_only) catch |err| {
        before.deinit(a);
        return fail(err);
    };
    if (token) |id| {
        original_cell_insets_lease_serial = id;
        original_cell_insets_lease = .{ .id = id, .request = .{ .section = section, .paragraph = paragraph, .revision = h.revision(), .before = before, .value = .inherit } };
    } else before.deinit(a);
    output = bytes;
    return 1;
}
export fn hwpx_edit_set_original_cell_insets(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwpx_edit_original_cell_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const request = original_cell_insets_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_cell_insets_lease orelse return fail(error.StaleOriginalCellLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalCellLease);
    defer clearOriginalCellInsetsLease();
    var changed = lease.request;
    changed.value = request.patch;
    if (changed.revision != h.revision()) return fail(error.StaleOriginalCellLease);
    const revision = h.revision();
    apply(.{ .kind = .original_cell_insets, .section = changed.section, .paragraph = changed.paragraph, .start = 0, .deleted = 0, .inserted = "", .original_cell_insets = &changed }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

const original_table_default_insets_wire = @import("original_table_default_insets_wire.zig");
const original_table_default_insets = @import("../hwpx/original_table_default_insets_history.zig");
var original_table_default_insets_serial: u64 = 0;
var original_table_default_insets_lease: ?struct { id: u64, before: original_table_default_insets.Observation } = null;

export fn hwpx_edit_original_table_default_insets_version() u32 {
    return hwpx_edit_original_cell_insets_version();
}

export fn hwpx_edit_original_table_default_insets(section: u32, paragraph: u32) u32 {
    hwpx_edit_output_free();
    original_table_default_insets_lease = null;
    const current = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (hwpx_edit_original_table_default_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const h = &history.?;
    const before = h.originalTableDefaultInsets(current, a, section, paragraph) catch |err| return fail(err);
    const token: ?u64 = if (before.readOnly) null else std.math.add(u64, original_table_default_insets_serial, 1) catch return fail(error.OriginalTableDefaultInsetsScopeExhausted);
    const bytes = original_table_default_insets_wire.observation(a, "hwpx", section, paragraph, @intCast(before.tableNode), before.rows, before.columns, before.margins, token, before.historyRevision, before.readOnly) catch |err| return fail(err);
    if (token) |id| {
        original_table_default_insets_serial = id;
        original_table_default_insets_lease = .{ .id = id, .before = before };
    }
    output = bytes;
    return 1;
}

export fn hwpx_edit_set_original_table_default_insets(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    if (hwpx_edit_original_table_default_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const h = &history.?;
    const request = original_table_default_insets_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_table_default_insets_lease orelse return fail(error.StaleOriginalTableDefaultInsetsLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalTableDefaultInsetsLease);
    original_table_default_insets_lease = null;
    const revision = h.revision();
    if (revision != lease.before.historyRevision) return fail(error.StaleOriginalTableDefaultInsetsLease);
    const change: original_table_default_insets.Request = .{ .before = lease.before, .value = request.patch };
    apply(.{
        .kind = .original_table_default_insets,
        .section = lease.before.section,
        .paragraph = lease.before.paragraph,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .original_table_default_insets = &change,
    }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

export fn hwpx_edit_page_restart_capabilities() u32 {
    page_restart_leases.clear(a);
    hwpx_edit_output_free();
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var revision_buffer: [20]u8 = undefined;
    var serial_buffer: [20]u8 = undefined;
    const binding: page_restart_wire.Binding = .{
        .session = epoch,
        .revision = std.fmt.bufPrint(&revision_buffer, "{d}", .{h.revision()}) catch unreachable,
        .serial = std.fmt.bufPrint(&serial_buffer, "{d}", .{s.mutation_serial}) catch unreachable,
    };
    output = page_restart_capabilities.hx(a, s, h, &page_restart_leases, binding) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_write_page_restart(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const s = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (len == 0 or len > 65536) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(page_restart_wire.Request, a, ptr[0..len], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.value;
    if (request.number == 0) return fail(error.InvalidPageRestartNumber);
    const revision = page_restart_wire.revision(request.before.revision) catch |err| return fail(err);
    formatting_lifetime.check(.{ .session = request.before.session, .revision = revision }, h.revision()) catch return fail(error.StalePageRestartBinding);
    const serial = page_restart_wire.decimal(request.before.serial) catch |err| return fail(err);
    if (serial != s.mutation_serial) return fail(error.StalePageRestartBinding);
    const observed = page_restart_leases.take(request.before.lease) catch |err| return fail(err);
    const native_request: @import("../hwpx/page_restart_history.zig").Request = .{ .before = observed, .number = request.number };
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, s, &.{.{ .kind = .page_restart, .page_restart = &native_request, .section = observed.target.section, .paragraph = observed.paragraph, .start = 0, .deleted = 0, .inserted = "" }}) catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain or err == error.MutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

// Optional source-only picture crop editing; the existing HPC1 reader is unchanged.
fn pictureCropEditContext() !picture_crop_edit.Context {
    const current = if (active) |*value| value else return error.EditorNotOpen;
    if (!formatting_lifetime.opened) return error.EditorNotOpen;
    return .{ .session = current, .history = try requireManagedHistory(), .generation = &document_text_generation, .instance_epoch = formatting_lifetime.epoch, .read_scope_active = read_scope != null };
}
export fn hwpx_edit_picture_crop_edit_version() u32 {
    return @import("hwpx_picture_crop_edit_wire.zig").version;
}
export fn hwpx_edit_picture_crop_edit_capture(section: u32, picture_node: u32) u32 {
    picture_crop_edit_leases.clear(a);
    hwpx_edit_output_free();
    const context = pictureCropEditContext() catch |err| return fail(err);
    output = picture_crop_edit.capture(a, &picture_crop_edit_leases, context, section, picture_node) catch |err| return fail(err);
    return 1;
}
export fn hwpx_edit_picture_crop_edit_commit(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    const limit = @import("hwpx_picture_crop_edit_wire.zig").max_request_bytes;
    if (len == 0 or len > limit) {
        picture_crop_edit_leases.clear(a);
        return fail(error.LimitExceeded);
    }
    const context = pictureCropEditContext() catch |err| {
        picture_crop_edit_leases.clear(a);
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const changed = picture_crop_edit.commit(a, &picture_crop_edit_leases, context, ptr[0..len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}
export fn hwpx_edit_picture_crop_edit_release(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    const limit = @import("hwpx_picture_crop_edit_wire.zig").max_request_bytes;
    if (len == 0 or len > limit) return fail(error.LimitExceeded);
    const released = picture_crop_edit.release(a, &picture_crop_edit_leases, ptr[0..len]) catch |err| return fail(err);
    if (!released) return fail(error.StalePictureCropLease);
    return 1;
}

export fn hwpx_edit_chart_delete_version() u32 {
    return 1;
}

export fn hwpx_edit_chart_delete_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_delete_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, chart_delete_serial, 1) catch return fail(error.ChartDeleteCaptureExhausted);
    const binding = chart_delete.observe(a, session, h.revision(), section, wrapper) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    chart_delete_serial = key;
    chart_delete_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_delete_chart(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = chart_delete_lease orelse return fail(error.StaleChartDeleteCapture);
    if (lease.key != key) return fail(error.StaleChartDeleteCapture);
    chart_delete_lease = null;
    const h = requireManagedHistory() catch |err| return fail(err);
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StaleChartDeleteCapture);
    apply(.{
        .kind = .chart_delete,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .chart_delete = &lease.binding,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_picture_delete_version() u32 {
    return 1;
}

export fn hwpx_edit_picture_delete_capture(section: u32, picture_node: u32) u32 {
    hwpx_edit_output_free();
    picture_delete_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.PictureDeleteCaptureExhausted);
    const binding = h.capturePictureDelete(session, a, section, picture_node) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    shape_lease_serial = key;
    picture_delete_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_delete_picture(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidPictureDeleteRequest);
    const lease = picture_delete_lease orelse return fail(error.StalePictureDeleteCapture);
    if (lease.key != key) return fail(error.StalePictureDeleteCapture);
    picture_delete_lease = null;
    const h = requireManagedHistory() catch |err| return fail(err);
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StalePictureDeleteCapture);
    apply(.{
        .kind = .picture_delete,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .picture_delete = &lease.binding,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_picture_delete_release(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidPictureDeleteRequest);
    const lease = picture_delete_lease orelse return fail(error.StalePictureDeleteCapture);
    if (lease.key != key) return fail(error.StalePictureDeleteCapture);
    picture_delete_lease = null;
    return 1;
}

export fn hwpx_edit_equation_delete_version() u32 {
    return 1;
}

export fn hwpx_edit_equation_delete_capture(section: u32, equation_node: u32) u32 {
    hwpx_edit_output_free();
    equation_delete_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.EquationDeleteCaptureExhausted);
    const binding = h.captureEquationDelete(session, a, section, equation_node) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    shape_lease_serial = key;
    equation_delete_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_delete_equation(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidEquationDeleteRequest);
    const lease = equation_delete_lease orelse return fail(error.StaleEquationDeleteCapture);
    if (lease.key != key) return fail(error.StaleEquationDeleteCapture);
    equation_delete_lease = null;
    const h = requireManagedHistory() catch |err| return fail(err);
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StaleEquationDeleteCapture);
    apply(.{
        .kind = .equation_delete,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .equation_delete = &lease.binding,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_equation_delete_release(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidEquationDeleteRequest);
    const lease = equation_delete_lease orelse return fail(error.StaleEquationDeleteCapture);
    if (lease.key != key) return fail(error.StaleEquationDeleteCapture);
    equation_delete_lease = null;
    return 1;
}

export fn hwpx_edit_drawing_delete_version() u32 {
    return 1;
}

export fn hwpx_edit_drawing_delete_capture(section: u32, drawing_node: u32) u32 {
    hwpx_edit_output_free();
    drawing_delete_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.DrawingDeleteCaptureExhausted);
    const binding = h.captureDrawingDelete(session, a, section, drawing_node) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    shape_lease_serial = key;
    drawing_delete_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_delete_drawing(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidDrawingDeleteRequest);
    const lease = drawing_delete_lease orelse return fail(error.StaleDrawingDeleteCapture);
    if (lease.key != key) return fail(error.StaleDrawingDeleteCapture);
    drawing_delete_lease = null;
    const h = requireManagedHistory() catch |err| return fail(err);
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StaleDrawingDeleteCapture);
    apply(.{
        .kind = .drawing_delete,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .drawing_delete = &lease.binding,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_drawing_delete_release(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidDrawingDeleteRequest);
    const lease = drawing_delete_lease orelse return fail(error.StaleDrawingDeleteCapture);
    if (lease.key != key) return fail(error.StaleDrawingDeleteCapture);
    drawing_delete_lease = null;
    return 1;
}

export fn hwpx_edit_table_delete_version() u32 {
    return 1;
}

export fn hwpx_edit_table_delete_capture(section: u32, table_node: u32) u32 {
    hwpx_edit_output_free();
    table_delete_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, table_delete_serial, 1) catch return fail(error.TableDeleteCaptureExhausted);
    const binding = original_table_delete.observe(a, session, h.revision(), section, table_node) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    table_delete_serial = key;
    table_delete_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_delete_table(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidTableDeleteRequest);
    const lease = table_delete_lease orelse return fail(error.StaleTableDeleteCapture);
    if (lease.key != key) return fail(error.StaleTableDeleteCapture);
    table_delete_lease = null;
    const h = requireManagedHistory() catch |err| return fail(err);
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StaleTableDeleteCapture);
    apply(.{
        .kind = .original_table_delete,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .original_table_delete = &lease.binding,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_created_table_delete_version() u32 {
    return 1;
}

export fn hwpx_edit_created_table_delete_capture(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    created_table_delete_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, created_table_delete_serial, 1) catch return fail(error.CreatedTableDeleteCaptureExhausted);
    const target = generated_defaults_wire.address(a, ptr[0..size]) catch |err| return fail(err);
    const binding = created_table_delete_session.observe(session, h.revision(), target.section, target.identity) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    created_table_delete_serial = key;
    created_table_delete_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_delete_created_table(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidCreatedTableDeleteRequest);
    const lease = created_table_delete_lease orelse return fail(error.StaleCreatedTableDeleteCapture);
    if (lease.key != key) return fail(error.StaleCreatedTableDeleteCapture);
    created_table_delete_lease = null;
    const h = requireManagedHistory() catch |err| return fail(err);
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StaleCreatedTableDeleteCapture);
    apply(.{
        .kind = .created_table_delete,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .created_table_delete = &lease.binding,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return 1;
}

fn chartSeriesStructureContext() !chart_series_structure.Context {
    const current = if (active) |*value| value else return error.EditorNotOpen;
    if (!formatting_lifetime.opened) return error.EditorNotOpen;
    return .{
        .session = current,
        .history = try requireManagedHistory(),
        .generation = &document_text_generation,
        .instance_epoch = formatting_lifetime.epoch,
        .read_scope_active = read_scope != null,
    };
}

export fn hwpx_edit_chart_series_structure_version() u32 {
    return chart_series_structure.version;
}

export fn hwpx_edit_chart_series_structure_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_series_structure_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.capture(a, &chart_series_structure_leases, context, section, wrapper) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_series_structure_xy_version() u32 {
    return chart_series_structure.xy_version;
}

export fn hwpx_edit_chart_series_structure_xy_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureXY(a, &chart_series_structure_leases, context, section, wrapper) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_series_plot_version() u32 {
    return chart_series_structure.plot_version;
}

export fn hwpx_edit_chart_series_plot_discover(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.discoverPlot(a, context, section, wrapper) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_series_plot_capture(section: u32, wrapper: u32, plot_node: u32, sha_ptr: [*]const u8, sha_len: usize) u32 {
    hwpx_edit_output_free();
    chart_series_structure_leases.clear();
    if (sha_len != 32) return fail(error.InvalidChartPlotSelection);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.capturePlot(a, &chart_series_structure_leases, context, section, wrapper, .{
        .node = plot_node,
        .chart_sha256 = sha_ptr[0..32].*,
    }) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_series_structure_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_series_structure_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_body_bytes)
        return fail(error.LimitExceeded);
    chart_series_structure.apply(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_chart_series_structure_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_series_structure_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_category_structure_version() u32 {
    return chart_series_structure.category_version;
}

export fn hwpx_edit_chart_category_structure_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_category_structure_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureCategories(a, &chart_category_structure_leases, context, section, wrapper) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_category_structure_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_category_structure_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_body_bytes)
        return fail(error.LimitExceeded);
    chart_series_structure.applyCategory(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_chart_category_structure_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_category_structure_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_xy_point_version() u32 {
    return chart_series_structure.xy_point_version;
}

export fn hwpx_edit_chart_xy_point_capture(section: u32, wrapper: u32, series_idx: u32) u32 {
    hwpx_edit_output_free();
    chart_xy_point_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureXYPoints(a, &chart_xy_point_leases, context, section, wrapper, series_idx) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_xy_point_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_xy_point_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_xy_point_body_bytes)
        return fail(error.LimitExceeded);
    chart_series_structure.applyXYPoint(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return 1;
}

export fn hwpx_edit_chart_xy_point_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_xy_point_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_right_axis_bounds_version() u32 {
    return chart_series_structure.right_axis_version;
}

export fn hwpx_edit_chart_right_axis_bounds_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_right_axis_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureRightAxis(a, &chart_right_axis_leases, context, section, wrapper) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_right_axis_bounds_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_right_axis_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_right_axis_body_bytes)
        return fail(error.LimitExceeded);
    const changed = chart_series_structure.applyRightAxis(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_chart_right_axis_bounds_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_right_axis_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_line_area_grouping_version() u32 {
    return chart_series_structure.line_area_grouping_version;
}

export fn hwpx_edit_chart_line_area_grouping_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_line_area_grouping_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureLineAreaGrouping(a, &chart_line_area_grouping_leases, context, section, wrapper) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_line_area_grouping_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_line_area_grouping_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_line_area_grouping_body_bytes)
        return fail(error.LimitExceeded);
    const changed = chart_series_structure.applyLineAreaGrouping(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_chart_line_area_grouping_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_line_area_grouping_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_bar_grouping_version() u32 {
    return chart_series_structure.bar_grouping_version;
}

export fn hwpx_edit_chart_bar_grouping_capture(section: u32, wrapper: u32) u32 {
    return captureChartBarGrouping(section, wrapper, false);
}

export fn hwpx_edit_chart_bar_grouping_capture_v2(section: u32, wrapper: u32) u32 {
    return captureChartBarGrouping(section, wrapper, true);
}

fn captureChartBarGrouping(section: u32, wrapper: u32, allow_standard: bool) u32 {
    hwpx_edit_output_free();
    chart_bar_grouping_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureGrouping(a, &chart_bar_grouping_leases, context, section, wrapper, allow_standard) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_bar_grouping_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_bar_grouping_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_bar_grouping_body_bytes)
        return fail(error.LimitExceeded);
    const changed = chart_series_structure.applyGrouping(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_chart_bar_grouping_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_bar_grouping_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_bar_direction_version() u32 {
    return chart_series_structure.bar_direction_version;
}

export fn hwpx_edit_chart_bar_direction_capture(section: u32, wrapper: u32) u32 {
    return captureChartBarDirection(section, wrapper, false);
}

export fn hwpx_edit_chart_bar_direction_capture_v2(section: u32, wrapper: u32) u32 {
    return captureChartBarDirection(section, wrapper, true);
}

fn captureChartBarDirection(section: u32, wrapper: u32, allow_standard: bool) u32 {
    hwpx_edit_output_free();
    chart_bar_direction_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureDirection(a, &chart_bar_direction_leases, context, section, wrapper, allow_standard) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_bar_direction_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_bar_direction_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_bar_direction_body_bytes)
        return fail(error.LimitExceeded);
    const changed = chart_series_structure.applyDirection(a, lease, context, body_ptr[0..body_len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_chart_bar_direction_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_bar_direction_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_kind_version() u32 {
    return chart_series_structure.chart_kind_version;
}

export fn hwpx_edit_chart_kind_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_kind_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureKind(a, &chart_kind_leases, context, section, wrapper, .flat) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_kind_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_kind_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_chart_kind_body_bytes)
        return fail(error.LimitExceeded);
    const changed = chart_series_structure.applyKind(a, lease, context, body_ptr[0..body_len], .flat) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_chart_kind_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_kind_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_kind_3d_version() u32 {
    return chart_series_structure.chart_kind_3d_version;
}

export fn hwpx_edit_chart_kind_3d_capture(section: u32, wrapper: u32) u32 {
    hwpx_edit_output_free();
    chart_kind_3d_leases.clear();
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    output = chart_series_structure.captureKind(a, &chart_kind_3d_leases, context, section, wrapper, .depth) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_chart_kind_3d_apply(key_ptr: [*]const u8, key_len: usize, body_ptr: [*]const u8, body_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_kind_3d_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (body_len == 0 or body_len > @import("../hwpx/chart_series_structure_wire.zig").max_chart_kind_body_bytes)
        return fail(error.LimitExceeded);
    const changed = chart_series_structure.applyKind(a, lease, context, body_ptr[0..body_len], .depth) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or context.history.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_chart_kind_3d_release(key_ptr: [*]const u8, key_len: usize) u32 {
    defer hwpx_edit_output_free();
    if (key_len == 0 or key_len > chart_series_structure.max_key_bytes) return fail(error.InvalidChartSeriesCapture);
    const lease = chart_kind_3d_leases.take(key_ptr[0..key_len]) catch |err| return fail(err);
    const context = chartSeriesStructureContext() catch |err| return fail(err);
    chart_series_structure.release(lease, context) catch |err| return fail(err);
    return 1;
}

const hyperlink_wire = @import("hwpx_hyperlink_wire.zig");

export fn hwpx_edit_hyperlink_version() u32 {
    return hyperlink_wire.version;
}

export fn hwpx_edit_locate_hyperlink(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len == 0 or len > hyperlink_wire.max_request_bytes) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    _ = requireManagedHistory() catch |err| return fail(err);
    const parsed = std.json.parseFromSlice(hyperlink_wire.Selection, a, ptr[0..len], .{
        .ignore_unknown_fields = false,
    }) catch |err| return fail(err);
    defer parsed.deinit();
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const located = hyperlink_wire.locate(arena.allocator(), session, parsed.value) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, located, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_hyperlink_options(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len == 0 or len > hyperlink_wire.max_request_bytes) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    const h = requireManagedHistory() catch |err| return fail(err);
    const parsed = std.json.parseFromSlice(hyperlink_wire.Selector, a, ptr[0..len], .{
        .allocate = .alloc_always,
        .ignore_unknown_fields = false,
    }) catch |err| return fail(err);
    defer parsed.deinit();
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var serial_buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&serial_buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const witness = hyperlink_wire.observe(arena.allocator(), session, parsed.value, h.revision(), .{
        .session = epoch,
        .serial = serial,
    }) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, witness, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwpx_edit_apply_hyperlink(ptr: [*]const u8, len: usize) u32 {
    hwpx_edit_output_free();
    if (len == 0 or len > hyperlink_wire.max_request_bytes) return fail(error.LimitExceeded);
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    if (session.history_transaction_active) return fail(error.MutationInProgress);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const parsed = std.json.parseFromSlice(hyperlink_wire.Request, a, ptr[0..len], .{
        .allocate = .alloc_always,
        .ignore_unknown_fields = false,
    }) catch |err| return fail(err);
    defer parsed.deinit();
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var serial_buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&serial_buffer, "{d}", .{session.mutation_serial}) catch unreachable;
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const command = hyperlink_wire.command(arena.allocator(), session, parsed.value, h.revision(), .{
        .session = epoch,
        .serial = serial,
    }) catch |err| return fail(err);
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{command}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_textbox_inner_insets_version() u32 {
    return 1;
}

export fn hwpx_edit_textbox_inner_insets_capture(section: u32, drawing_node: u32) u32 {
    hwpx_edit_output_free();
    textbox_inner_insets_lease = null;
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.TextboxInnerInsetsCaptureExhausted);
    const binding = h.captureTextboxInnerInsets(session, a, section, drawing_node) catch |err| return fail(err);
    var buffer: [20]u8 = undefined;
    const key_text = std.fmt.bufPrint(&buffer, "{d}", .{key}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 1),
        .leaseKey = key_text,
        .margins = binding.margins,
        .width = binding.width,
        .height = binding.height,
    }, .{}) catch |err| return fail(err);
    shape_lease_serial = key;
    textbox_inner_insets_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

export fn hwpx_edit_set_textbox_inner_insets(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const values = @import("textbox_inner_insets_wire.zig").parse(a, ptr[0..size]) catch return fail(error.InvalidTextboxInnerInsetsRequest);
    const lease = textbox_inner_insets_lease orelse return fail(error.StaleTextboxInnerInsets);
    if (lease.key != values.key) return fail(error.StaleTextboxInnerInsets);
    textbox_inner_insets_lease = null;
    document_text_generation.assertCurrent(lease.view) catch return fail(error.StaleTextboxInnerInsets);
    const h = requireManagedHistory() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const request: textbox_inner_insets.Request = .{ .binding = lease.binding, .expected = values.expected, .margins = values.margins };
    enterMutation() catch |err| return fail(err);
    const changed = @import("../hwpx/display_resource_generation.zig").applyOwned(h, session, &.{.{
        .kind = .textbox_inner_insets,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .textbox_inner_insets = &request,
    }}) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (changed) 1 else 2;
}

export fn hwpx_edit_textbox_inner_insets_release(ptr: [*]const u8, size: u32) u32 {
    hwpx_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidTextboxInnerInsetsRequest);
    const lease = textbox_inner_insets_lease orelse return fail(error.StaleTextboxInnerInsets);
    if (lease.key != key) return fail(error.StaleTextboxInnerInsets);
    textbox_inner_insets_lease = null;
    return 1;
}

export fn hwpx_edit_equation_color_version() u32 {
    return 1;
}

export fn hwpx_edit_equation_color_capture(section: u32, equation_node: u32) u32 {
    equation_color_lease = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.EquationColorLeaseExhausted);
    const binding = h.captureEquationDelete(session, a, section, equation_node) catch |err| return fail(err);
    const color = equation_color.current(a, session, binding) catch |err| return fail(err);
    output = equation_color_wire.capture(a, key, binding.section, binding.equation_node, binding.revision, color) catch |err| return fail(err);
    shape_lease_serial = key;
    equation_color_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn requireEquationColorLease(lease: EquationDeleteLease, key: u64, h: *histories.History) !*editor.Session {
    const session = if (active) |*value| value else return error.EditorNotOpen;
    if (key != lease.key or !h.ownsSession(session) or lease.binding.revision != h.revision() or lease.binding.serial != session.mutation_serial)
        return error.StaleEquationColorLease;
    document_text_generation.assertCurrent(lease.view) catch return error.StaleEquationColorLease;
    return session;
}

export fn hwpx_edit_equation_color_apply(ptr: [*]const u8, size: usize) u32 {
    const retained = equation_color_lease;
    equation_color_lease = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const lease = retained orelse return fail(error.StaleEquationColorLease);
    const value = equation_color_wire.parseApply(a, ptr[0..size]) catch |err| return fail(err);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    _ = requireEquationColorLease(lease, value.lease, h) catch |err| return fail(err);
    const request: equation_color.Request = .{ .before = lease.binding, .expected_color_rgb = value.expected_color_rgb, .color_rgb = value.color_rgb };
    const revision = h.revision();
    apply(.{
        .kind = .equation_color,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .equation_color = &request,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwpx_edit_equation_color_release(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const key = equation_color_wire.parseRelease(a, ptr[0..size]) catch |err| return fail(err);
    const lease = equation_color_lease orelse return fail(error.StaleEquationColorLease);
    const h = requireManagedHistory() catch |err| return fail(err);
    _ = requireEquationColorLease(lease, key, h) catch |err| return fail(err);
    equation_color_lease = null;
    return 1;
}

export fn hwpx_edit_table_caption_side_version() u32 {
    return 1;
}

export fn hwpx_edit_table_caption_side_capture(section: u32, table_node: u32) u32 {
    return captureTableCaptionPlacement(.vertical, &table_caption_side_lease, section, table_node);
}

export fn hwpx_edit_table_caption_lateral_version() u32 {
    return 1;
}

export fn hwpx_edit_table_caption_lateral_capture(section: u32, table_node: u32) u32 {
    return captureTableCaptionPlacement(.lateral, &table_caption_lateral_lease, section, table_node);
}

fn captureTableCaptionPlacement(comptime axis: table_caption_side.Axis, slot: *?TableCaptionSideLease, section: u32, table_node: u32) u32 {
    slot.* = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, table_delete_serial, 1) catch return fail(error.TableCaptionSideLeaseExhausted);
    const binding = (switch (axis) {
        .vertical => h.captureTableCaptionSide(session, a, section, table_node),
        .lateral => h.captureTableCaptionLateral(session, a, section, table_node),
    }) catch |err| return fail(err);
    output = (switch (axis) {
        .vertical => table_caption_side_wire.capture(a, key, binding),
        .lateral => table_caption_lateral_wire.capture(a, key, binding.section, binding.table_node, binding.caption_node, binding.revision, if (binding.side == .left) .left else .right),
    }) catch |err| return fail(err);
    table_delete_serial = key;
    slot.* = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn validateTableCaptionSideLease(lease: TableCaptionSideLease, key: u64, h: *histories.History) !void {
    const session = if (active) |*value| value else return error.EditorNotOpen;
    if (key != lease.key or !h.ownsSession(session) or lease.binding.revision != h.revision() or lease.binding.serial != session.mutation_serial)
        return error.StaleTableCaptionSideLease;
    document_text_generation.assertCurrent(lease.view) catch return error.StaleTableCaptionSideLease;
}

export fn hwpx_edit_table_caption_side_apply(ptr: [*]const u8, size: usize) u32 {
    return applyTableCaptionPlacement(.vertical, &table_caption_side_lease, ptr[0..size]);
}

export fn hwpx_edit_table_caption_lateral_apply(ptr: [*]const u8, size: usize) u32 {
    return applyTableCaptionPlacement(.lateral, &table_caption_lateral_lease, ptr[0..size]);
}

fn applyTableCaptionPlacement(comptime axis: table_caption_side.Axis, slot: *?TableCaptionSideLease, bytes: []const u8) u32 {
    const retained = slot.*;
    slot.* = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const lease = retained orelse return fail(error.StaleTableCaptionSideLease);
    const values: table_caption_side_wire.Apply = switch (axis) {
        .vertical => table_caption_side_wire.parseApply(a, bytes) catch |err| return fail(err),
        .lateral => blk: {
            const lateral = table_caption_lateral_wire.parseApply(a, bytes) catch |err| return fail(err);
            break :blk .{
                .lease = lateral.lease,
                .expected = if (lateral.expected == .left) .left else .right,
                .side = if (lateral.side == .left) .left else .right,
            };
        },
    };
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateTableCaptionSideLease(lease, values.lease, h) catch |err| return fail(err);
    const request: table_caption_side.Request = .{ .binding = lease.binding, .expected = values.expected, .side = values.side };
    const revision = h.revision();
    apply(.{
        .kind = .table_caption_side,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .table_caption_side = &request,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwpx_edit_table_caption_side_release(ptr: [*]const u8, size: usize) u32 {
    return releaseTableCaptionPlacement(.vertical, &table_caption_side_lease, ptr[0..size]);
}

export fn hwpx_edit_table_caption_lateral_release(ptr: [*]const u8, size: usize) u32 {
    return releaseTableCaptionPlacement(.lateral, &table_caption_lateral_lease, ptr[0..size]);
}

fn releaseTableCaptionPlacement(comptime axis: table_caption_side.Axis, slot: *?TableCaptionSideLease, bytes: []const u8) u32 {
    hwpx_edit_output_free();
    const key = (switch (axis) {
        .vertical => table_caption_side_wire.parseRelease(a, bytes),
        .lateral => table_caption_lateral_wire.parseRelease(a, bytes),
    }) catch |err| return fail(err);
    const lease = slot.* orelse return fail(error.StaleTableCaptionSideLease);
    const h = requireManagedHistory() catch |err| return fail(err);
    validateTableCaptionSideLease(lease, key, h) catch |err| return fail(err);
    slot.* = null;
    return 1;
}

export fn hwpx_edit_drawing_outline_color_version() u32 {
    return 1;
}

export fn hwpx_edit_drawing_outline_color_capture(section: u32, drawing_node: u32) u32 {
    return captureDrawingColor(.outline, &drawing_outline_color_lease, section, drawing_node);
}

export fn hwpx_edit_drawing_fill_color_version() u32 {
    return 1;
}

export fn hwpx_edit_drawing_fill_color_capture(section: u32, drawing_node: u32) u32 {
    return captureDrawingColor(.fill, &drawing_fill_color_lease, section, drawing_node);
}

fn captureDrawingColor(comptime part: drawing_color.Part, slot: *?DrawingColorLease, section: u32, drawing_node: u32) u32 {
    slot.* = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(if (part == .outline) error.DrawingOutlineColorLeaseExhausted else error.DrawingFillColorLeaseExhausted);
    const binding = (switch (part) {
        .outline => h.captureDrawingOutlineColor(session, a, section, drawing_node),
        .fill => h.captureDrawingFillColor(session, a, section, drawing_node),
    }) catch |err| return fail(err);
    if (binding.revision == std.math.maxInt(u32)) return fail(error.HistoryRevisionExhausted);
    var buffer: [20]u8 = undefined;
    const token = std.fmt.bufPrint(&buffer, "{d}", .{key}) catch unreachable;
    output = @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = @as(u32, 1),
        .lease = token,
        .section = binding.section,
        .drawingNode = binding.node,
        .historyRevision = binding.revision,
        .colorRgb = binding.color_rgb,
    }, equation_color_wire.max_request_bytes) catch |err| return fail(err);
    shape_lease_serial = key;
    slot.* = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn validateDrawingColorLease(lease: DrawingColorLease, key: u64, h: *histories.History) !void {
    const session = if (active) |*value| value else return error.EditorNotOpen;
    if (key != lease.key or !h.ownsSession(session) or lease.binding.revision != h.revision() or lease.binding.serial != session.mutation_serial)
        return lease.binding.part.stale();
    document_text_generation.assertCurrent(lease.view) catch return lease.binding.part.stale();
}

fn drawingColorWireError(part: drawing_color.Part, err: anyerror) anyerror {
    return switch (err) {
        error.InvalidEquationColorWire, error.InvalidEquationColorLease => if (part == .outline) error.InvalidDrawingOutlineColorRequest else error.InvalidDrawingFillColorRequest,
        else => err,
    };
}

export fn hwpx_edit_drawing_outline_color_apply(ptr: [*]const u8, size: usize) u32 {
    return applyDrawingColor(.outline, &drawing_outline_color_lease, ptr[0..size]);
}

export fn hwpx_edit_drawing_fill_color_apply(ptr: [*]const u8, size: usize) u32 {
    return applyDrawingColor(.fill, &drawing_fill_color_lease, ptr[0..size]);
}

fn applyDrawingColor(comptime part: drawing_color.Part, slot: *?DrawingColorLease, bytes: []const u8) u32 {
    const retained = slot.*;
    slot.* = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const lease = retained orelse return fail(part.stale());
    const values = equation_color_wire.parseApply(a, bytes) catch |err| return fail(drawingColorWireError(part, err));
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateDrawingColorLease(lease, values.lease, h) catch |err| return fail(err);
    const request: drawing_color.Request = .{ .binding = lease.binding, .expected_color_rgb = values.expected_color_rgb, .color_rgb = values.color_rgb };
    const revision = h.revision();
    apply(.{
        .kind = .drawing_color,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .drawing_color = &request,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwpx_edit_drawing_outline_color_release(ptr: [*]const u8, size: usize) u32 {
    return releaseDrawingColor(.outline, &drawing_outline_color_lease, ptr[0..size]);
}

export fn hwpx_edit_drawing_fill_color_release(ptr: [*]const u8, size: usize) u32 {
    return releaseDrawingColor(.fill, &drawing_fill_color_lease, ptr[0..size]);
}

fn releaseDrawingColor(comptime part: drawing_color.Part, slot: *?DrawingColorLease, bytes: []const u8) u32 {
    hwpx_edit_output_free();
    const key = equation_color_wire.parseRelease(a, bytes) catch |err| return fail(drawingColorWireError(part, err));
    const lease = slot.* orelse return fail(part.stale());
    const h = requireManagedHistory() catch |err| return fail(err);
    validateDrawingColorLease(lease, key, h) catch |err| return fail(err);
    slot.* = null;
    return 1;
}

export fn hwpx_edit_drawing_outline_width_version() u32 {
    return 1;
}

export fn hwpx_edit_drawing_outline_width_capture(section: u32, drawing_node: u32) u32 {
    drawing_outline_width_lease = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.DrawingOutlineWidthLeaseExhausted);
    const binding = h.captureDrawingOutlineWidth(session, a, section, drawing_node) catch |err| return fail(err);
    output = drawing_outline_width_wire.capture(a, key, binding.section, binding.node, binding.revision, binding.width, binding.max_width) catch |err| return fail(err);
    shape_lease_serial = key;
    drawing_outline_width_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn validateDrawingOutlineWidthLease(lease: DrawingOutlineWidthLease, key: u64, h: *histories.History) !void {
    const session = if (active) |*value| value else return error.EditorNotOpen;
    if (key != lease.key or !h.ownsSession(session) or lease.binding.revision != h.revision() or lease.binding.serial != session.mutation_serial)
        return error.StaleDrawingOutlineWidthLease;
    document_text_generation.assertCurrent(lease.view) catch return error.StaleDrawingOutlineWidthLease;
}

export fn hwpx_edit_drawing_outline_width_apply(ptr: [*]const u8, size: usize) u32 {
    const retained = drawing_outline_width_lease;
    drawing_outline_width_lease = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const lease = retained orelse return fail(error.StaleDrawingOutlineWidthLease);
    const values = drawing_outline_width_wire.parseApply(a, ptr[0..size]) catch |err| return fail(err);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateDrawingOutlineWidthLease(lease, values.lease, h) catch |err| return fail(err);
    const request: drawing_outline_width.Request = .{ .binding = lease.binding, .expected_width = values.expected_width, .width = values.width };
    const revision = h.revision();
    apply(.{
        .kind = .drawing_outline_width,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .drawing_outline_width = &request,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwpx_edit_drawing_outline_width_release(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const key = drawing_outline_width_wire.parseRelease(a, ptr[0..size]) catch |err| return fail(err);
    const lease = drawing_outline_width_lease orelse return fail(error.StaleDrawingOutlineWidthLease);
    const h = requireManagedHistory() catch |err| return fail(err);
    validateDrawingOutlineWidthLease(lease, key, h) catch |err| return fail(err);
    drawing_outline_width_lease = null;
    return 1;
}

export fn hwpx_edit_drawing_outline_style_version() u32 {
    return 1;
}

export fn hwpx_edit_drawing_outline_style_capture(section: u32, drawing_node: u32) u32 {
    drawing_outline_style_lease = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const session = if (active) |*value| value else return fail(error.EditorNotOpen);
    const h = requireManagedHistory() catch |err| return fail(err);
    if (!h.ownsSession(session)) return fail(error.SourceBindingMismatch);
    const view = document_text_generation.current() catch |err| return fail(err);
    const key = std.math.add(u64, shape_lease_serial, 1) catch return fail(error.DrawingOutlineStyleLeaseExhausted);
    const binding = h.captureDrawingOutlineStyle(session, a, section, drawing_node) catch |err| return fail(err);
    output = drawing_outline_style_wire.capture(a, key, binding.section, binding.node, binding.revision, binding.style) catch |err| return fail(err);
    shape_lease_serial = key;
    drawing_outline_style_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn validateDrawingOutlineStyleLease(lease: DrawingOutlineStyleLease, key: u64, h: *histories.History) !void {
    const session = if (active) |*value| value else return error.EditorNotOpen;
    if (key != lease.key or !h.ownsSession(session) or lease.binding.revision != h.revision() or lease.binding.serial != session.mutation_serial)
        return error.StaleDrawingOutlineStyleLease;
    document_text_generation.assertCurrent(lease.view) catch return error.StaleDrawingOutlineStyleLease;
}

export fn hwpx_edit_drawing_outline_style_apply(ptr: [*]const u8, size: usize) u32 {
    const retained = drawing_outline_style_lease;
    drawing_outline_style_lease = null;
    hwpx_edit_output_free();
    requireNoReadScope() catch |err| return fail(err);
    const lease = retained orelse return fail(error.StaleDrawingOutlineStyleLease);
    const values = drawing_outline_style_wire.parseApply(a, ptr[0..size]) catch |err| return fail(err);
    const h = requireManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateDrawingOutlineStyleLease(lease, values.lease, h) catch |err| return fail(err);
    const request: drawing_outline_style.Request = .{ .binding = lease.binding, .expected_style = values.expected_style, .style = values.style };
    const revision = h.revision();
    apply(.{
        .kind = .drawing_outline_style,
        .section = lease.binding.section,
        .paragraph = 0,
        .start = 0,
        .deleted = 0,
        .inserted = "",
        .drawing_outline_style = &request,
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwpx_edit_drawing_outline_style_release(ptr: [*]const u8, size: usize) u32 {
    hwpx_edit_output_free();
    const key = drawing_outline_style_wire.parseRelease(a, ptr[0..size]) catch |err| return fail(err);
    const lease = drawing_outline_style_lease orelse return fail(error.StaleDrawingOutlineStyleLease);
    const h = requireManagedHistory() catch |err| return fail(err);
    validateDrawingOutlineStyleLease(lease, key, h) catch |err| return fail(err);
    drawing_outline_style_lease = null;
    return 1;
}
