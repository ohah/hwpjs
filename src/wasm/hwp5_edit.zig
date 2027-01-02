//! Optional experimental editing ABI. One native session per WASM instance.
const std = @import("std");
const a = @import("memory.zig").allocator;
const errors = @import("cfb.zig");
const edit = @import("../hwp5/edit/style_preservation.zig");
const Session = edit.Session;
const History = @import("../hwp5/edit/editor_history.zig").History;
const ReceiptMarker = struct { before_epoch: u64, epoch: u64, before_revision: u32, revision: u32 };
var last_delta: ?ReceiptMarker = null;
const StrictLayout = @import("../hwp5/edit/strict_plain_layout.zig");
var strict_layout: ?StrictLayout.Snapshot = null;
var active: ?*Session = null;
var history: ?History = null;
var output: ?[]u8 = null;
const page_restart_capabilities = @import("page_restart_capabilities.zig");
const page_restart_wire = @import("page_restart_wire.zig");
var page_restart_leases: page_restart_capabilities.H5Store = .{};
var formatting_lifetime: @import("../model/formatting_binding.zig").State = .{};
var document_text_generation: @import("../model/document_text_read_generation.zig").State = .{};
var reflow: bool = false;
var normalization: ?@import("../cfb/observed_repairs.zig").Deviations = null;
var available_section_copy: ?@import("../hwp5/edit/available_section_copy.zig").Report = null;
var view_epoch: @import("editor_view_epoch.zig").Epoch = .{};
const chart_delete_wire = @import("chart_object_delete_wire.zig");
const ChartDeleteLease = struct {
    key: u64,
    view: u64,
    request: @import("../hwp5/chart/delete_request.zig").Request,
};
var chart_delete_serial: u64 = 0;
var chart_delete_lease: ?ChartDeleteLease = null;
var picture_delete_serial: u64 = @as(u64, 1) << 63;
var picture_delete_lease: ?struct {
    key: u64,
    view: u64,
    request: @import("../hwp5/edit/picture_delete_session.zig").Observation,
} = null;
var equation_delete_serial: u64 = @as(u64, 1) << 62;
var equation_delete_lease: ?struct {
    key: u64,
    view: u64,
    request: @import("../hwp5/edit/equation_delete_session.zig").Observation,
} = null;
var drawing_delete_serial: u64 = @as(u64, 3) << 62;
var drawing_delete_lease: ?struct {
    key: u64,
    view: u64,
    request: @import("../hwp5/edit/drawing_delete_session.zig").Observation,
} = null;
const drawing_outline_color = @import("../hwp5/edit/drawing_outline_color.zig");
const DrawingPaintColorLease = struct { key: u64, view: u64, revision: u32, binding: drawing_outline_color.Binding };
var drawing_paint_color_serial: u64 = 0;
const drawing_outline_width_wire = @import("drawing_outline_width_wire.zig");
const DrawingOutlineWidthLease = struct { key: u64, view: u64, revision: u32, binding: drawing_outline_color.WidthBinding };
var drawing_outline_width_lease: ?DrawingOutlineWidthLease = null;
const drawing_outline_style_wire = @import("drawing_outline_style_wire.zig");
const DrawingOutlineStyleLease = struct { key: u64, view: u64, revision: u32, binding: drawing_outline_color.StyleBinding };
var drawing_outline_style_lease: ?DrawingOutlineStyleLease = null;
var drawing_outline_color_lease: ?DrawingPaintColorLease = null;
var drawing_fill_color_lease: ?DrawingPaintColorLease = null;

const table_caption_side = @import("../hwp5/edit/table_caption_side.zig");
const table_caption_side_wire = @import("hwpx_table_caption_side_wire.zig");
const table_caption_lateral_wire = @import("table_caption_lateral_wire.zig");
const TableCaptionSideLease = struct { key: u64, view: u64, revision: u32, binding: table_caption_side.Binding };
var table_caption_side_serial: u64 = 0;
var table_caption_side_lease: ?TableCaptionSideLease = null;
var table_caption_lateral_lease: ?TableCaptionSideLease = null;

var table_delete_serial: u64 = 0;
var table_delete_lease: ?struct {
    key: u64,
    view: u64,
    request: @import("../hwp5/edit/table_delete_session.zig").Observation,
} = null;
var created_table_delete_serial: u64 = 0;
var created_table_delete_lease: ?struct {
    key: u64,
    view: u64,
    request: @import("../hwp5/edit/table_delete_created_session.zig").Observation,
} = null;
const chart_series_wire = @import("hwp5_chart_series_structure_wire.zig");
const ChartSeriesLease = struct {
    key: u64,
    view: u64,
    binding: @import("../hwp5/chart/series_structure.zig").Binding,
};
var chart_series_serial: u64 = 0;
var chart_series_lease: ?ChartSeriesLease = null;

const chart_category_wire = @import("hwp5_chart_category_structure_wire.zig");
const ChartCategoryLease = struct {
    key: u64,
    view: u64,
    binding: @import("../hwp5/chart/category_structure.zig").Binding,
};
var chart_category_serial: u64 = 0;
var chart_category_lease: ?ChartCategoryLease = null;

const chart_point_wire = @import("hwp5_chart_point_structure_wire.zig");
const ChartPointLease = struct {
    key: u64,
    view: u64,
    binding: @import("../hwp5/chart/category_structure.zig").Binding,
};
var chart_point_serial: u64 = 0;
var chart_point_lease: ?ChartPointLease = null;

const textbox_inner_insets = @import("../hwp5/edit/textbox_inner_insets.zig");
const TextboxInnerInsetsLease = struct { key: u64, view: u64, binding: textbox_inner_insets.Binding };
var textbox_inner_insets_lease: ?TextboxInnerInsetsLease = null;
var textbox_inner_insets_serial: u64 = 0;

const equation_script_lease = @import("hwp5_equation_script_edit_lease.zig");
var equation_script_leases: equation_script_lease.Store = .{};
var equation_color_leases: equation_script_lease.Store = .{};
const equation_color_wire = @import("hwp5_equation_color_wire.zig");
const picture_crop_bridge = @import("hwp5_picture_crop_edit_bridge.zig");
var picture_crop_leases: picture_crop_bridge.Store = .{};

fn fail(err: anyerror) u32 {
    _ = errors.fail(err);
    return 0;
}
fn session() !*Session {
    return active orelse error.EditorNotOpen;
}
export fn hwp5_edit_validate_text_source_policy(section_index: u32) u32 {
    const s = session() catch |err| return fail(err);
    s.validateTextSourcePolicy(section_index) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_text_source_protection(section_index: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var snapshot = s.textSourceProtection(a, section_index) catch |err| return fail(err);
    defer snapshot.deinit(a);
    output = std.json.Stringify.valueAlloc(a, snapshot, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_output_free() void {
    if (output) |bytes| a.free(bytes);
    output = null;
    reflow = false;
}
export fn hwp5_edit_output_ptr() usize {
    return if (output) |bytes| @intFromPtr(bytes.ptr) else 0;
}
export fn hwp5_edit_output_len() usize {
    return if (output) |bytes| bytes.len else 0;
}
export fn hwp5_edit_reflow() u32 {
    return @intFromBool(reflow);
}
export fn hwp5_edit_close() void {
    chart_delete_lease = null;
    picture_delete_lease = null;
    equation_delete_lease = null;
    drawing_delete_lease = null;
    table_delete_lease = null;
    table_caption_side_lease = null;
    drawing_outline_color_lease = null;
    drawing_outline_width_lease = null;
    drawing_outline_style_lease = null;
    drawing_fill_color_lease = null;
    table_caption_lateral_lease = null;
    created_table_delete_lease = null;
    chart_series_lease = null;
    chart_category_lease = null;
    chart_point_lease = null;
    equation_script_leases.clear();
    equation_color_leases.clear();
    textbox_inner_insets_lease = null;
    picture_crop_leases.clear();
    clearOriginalCellInsetsLease();
    original_table_default_insets_lease = null;
    created_table_default_insets_lease = null;
    page_restart_leases.clear(a);
    clearOriginalCellLease();
    clearOriginalCellBlockLease();
    anchored_picture_lease = null;
    document_text_generation.invalidate();
    hwp5_edit_strict_layout_cancel();
    formatting_lifetime.close();
    last_delta = null;
    view_epoch.invalidate();
    hwp5_edit_output_free();
    if (history) |*value| value.deinit();
    history = null;
    if (active) |s| s.close();
    active = null;
    normalization = null;
    available_section_copy = null;
}
export fn hwp5_edit_open_available_section_copy(ptr: [*]const u8, size: usize) u32 {
    if (size > 64 * 1024 * 1024) return fail(error.LimitExceeded);
    const next = @import("../hwp5/edit/available_section_copy.zig").open(a, ptr[0..size]) catch |err| return fail(err);
    // Commit only after the entire candidate session has opened successfully.
    const next_formatting = formatting_lifetime.next() catch |err| {
        next.session.close();
        return fail(err);
    };
    hwp5_edit_close();
    formatting_lifetime = next_formatting;
    active = next.session;
    active.?.enableHistoryDelta();
    available_section_copy = next.report;
    return 1;
}
export fn hwp5_edit_available_section_copy_info() u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, available_section_copy, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_open_normalized(ptr: [*]const u8, size: usize) u32 {
    return openNormalizedMode(ptr, size, false);
}
export fn hwp5_edit_open_observed_docinfo(ptr: [*]const u8, size: usize, normalize_cfb: u32) u32 {
    if (normalize_cfb > 1) return fail(error.InvalidNormalizationOption);
    if (size > 64 * 1024 * 1024) return fail(error.LimitExceeded);
    if (normalize_cfb == 1) {
        const next = @import("../hwp5/edit/normalized_open.zig").openRetainingObservedDocInfo(a, ptr[0..size]) catch |err| return fail(err);
        const next_formatting = formatting_lifetime.next() catch |err| {
            next.session.close();
            return fail(err);
        };
        hwp5_edit_close();
        formatting_lifetime = next_formatting;
        active = next.session;
        active.?.enableHistoryDelta();
        normalization = next.deviations;
    } else {
        const next = Session.openRetainingObservedDocInfo(a, ptr[0..size]) catch |err| return fail(err);
        const next_formatting = formatting_lifetime.next() catch |err| {
            next.close();
            return fail(err);
        };
        hwp5_edit_close();
        formatting_lifetime = next_formatting;
        active = next;
        active.?.enableHistoryDelta();
    }
    return 1;
}
export fn hwp5_edit_observed_docinfo_diagnostics() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, s.observedDocInfoDiagnostics(), .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_open_normalized_distribution(ptr: [*]const u8, size: usize) u32 {
    return openNormalizedMode(ptr, size, true);
}
fn openNormalizedMode(ptr: [*]const u8, size: usize, distribution: bool) u32 {
    if (size > 64 * 1024 * 1024) return fail(error.LimitExceeded);
    const normalized = @import("../hwp5/edit/normalized_open.zig");
    const next = (if (distribution) normalized.openDistribution(a, ptr[0..size]) else normalized.open(a, ptr[0..size])) catch |err| return fail(err);
    const next_formatting = formatting_lifetime.next() catch |err| {
        next.session.close();
        return fail(err);
    };
    hwp5_edit_close();
    formatting_lifetime = next_formatting;
    active = next.session;
    active.?.enableHistoryDelta();
    normalization = next.deviations;
    return 1;
}
export fn hwp5_edit_normalization_info() u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    // Legacy metadata must never mislabel this baseline as the original input.
    if (available_section_copy != null) return fail(error.AvailableSectionCopyBaseline);
    output = std.json.Stringify.valueAlloc(a, normalization, .{ .emit_nonportable_numbers_as_strings = true }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_open(ptr: [*]const u8, size: usize) u32 {
    return openMode(ptr, size, false);
}
export fn hwp5_edit_open_distribution(ptr: [*]const u8, size: usize) u32 {
    return openMode(ptr, size, true);
}
fn openMode(ptr: [*]const u8, size: usize, distribution: bool) u32 {
    if (size > 64 * 1024 * 1024) return fail(error.LimitExceeded);
    const next = (if (distribution) Session.openDistribution(a, ptr[0..size]) else Session.open(a, ptr[0..size])) catch |err| return fail(err);
    const next_formatting = formatting_lifetime.next() catch |err| {
        next.close();
        return fail(err);
    };
    hwp5_edit_close();
    formatting_lifetime = next_formatting;
    active = next;
    active.?.enableHistoryDelta();
    return 1;
}
export fn hwp5_edit_history_enable_options(ptr: [*]const u8, size: usize) u32 {
    const s = session() catch |err| return fail(err);
    if (history != null) return fail(error.HistoryAlreadyEnabled);
    const options = @import("../model/history_policy.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    document_text_generation.enterMutation() catch |err| return fail(err);
    history = History.initV2(a, s, options) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_history_stats() u32 {
    hwp5_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    output = std.json.Stringify.valueAlloc(a, h.stats(), .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_history_enable(entries: u32, checkpoint_bytes: u32) u32 {
    const s = session() catch |err| return fail(err);
    if (history != null) return fail(error.HistoryAlreadyEnabled);
    if (@as(u64, entries) * checkpoint_bytes > 128 * 1024 * 1024) return fail(error.LimitExceeded);
    document_text_generation.enterMutation() catch |err| return fail(err);
    history = History.init(a, s, entries, checkpoint_bytes) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_history_revision() u32 {
    if (history) |*value| return value.revision();
    _ = fail(error.HistoryNotEnabled);
    return std.math.maxInt(u32);
}
export fn hwp5_edit_history_revision_count() u32 {
    if (history) |*value| return @intCast(value.revisionCount());
    _ = fail(error.HistoryNotEnabled);
    return std.math.maxInt(u32);
}
export fn hwp5_edit_history_revision_at(index: u32) u32 {
    if (history) |*value| return value.revisionAt(index) orelse {
        _ = fail(error.InvalidHistoryRevisionIndex);
        return std.math.maxInt(u32);
    };
    _ = fail(error.HistoryNotEnabled);
    return std.math.maxInt(u32);
}
fn travel(redo: bool) u32 {
    document_text_generation.enterMutation() catch |err| {
        _ = fail(err);
        return 2;
    };
    last_delta = null;
    const s = session() catch |err| {
        _ = fail(err);
        return 2;
    };
    const value = if (history) |*h| h else {
        _ = fail(error.HistoryNotEnabled);
        return 2;
    };
    const next_epoch = view_epoch.next() catch |err| {
        _ = fail(err);
        return 2;
    };
    const changed = (if (redo) value.redo(s) else value.undo(s)) catch |err| {
        _ = fail(err);
        return 2;
    };
    if (changed) view_epoch.value = next_epoch;
    return @intFromBool(changed);
}
export fn hwp5_edit_undo() u32 {
    return travel(false);
}
export fn hwp5_edit_redo() u32 {
    return travel(true);
}
fn apply(command: edit.Command) !void {
    try document_text_generation.enterMutation();
    last_delta = null;
    const s = try session();
    const before_epoch = try view_epoch.current();
    const next_epoch = try view_epoch.next();
    if (history) |*value| {
        const before_revision = value.revision();
        const deltas = if (value.owned) |h| h.counters.delta else 0;
        if (try value.apply(s, command)) {
            view_epoch.value = next_epoch;
            if (value.owned) |h| {
                if (h.counters.delta == deltas + 1) last_delta = .{ .before_epoch = before_epoch, .epoch = next_epoch, .before_revision = before_revision, .revision = value.revision() };
            }
        }
    } else {
        try s.apply(command);
        view_epoch.value = next_epoch;
    }
}
// Allocates only on explicit post-commit read. Failure never re-applies mutation.
export fn hwp5_edit_last_text_delta_receipt() u32 {
    hwp5_edit_output_free();
    const marker = last_delta orelse return fail(error.NoExclusiveTextDelta);
    if (marker.epoch != (view_epoch.current() catch |err| return fail(err))) return fail(error.StaleCurrentReference);
    const wrapper = if (history) |*h| h else return fail(error.HistoryNotEnabled);
    if (wrapper.revision() != marker.revision) return fail(error.StaleCurrentReference);
    const h = wrapper.owned orelse return fail(error.NoExclusiveTextDelta);
    const d = switch (h.stack.current.value) {
        .delta => |*d| d,
        else => return fail(error.NoExclusiveTextDelta),
    };
    var before_buf: [20]u8 = undefined;
    var after_buf: [20]u8 = undefined;
    const before_epoch = std.fmt.bufPrint(&before_buf, "{d}", .{marker.before_epoch}) catch unreachable;
    const epoch = std.fmt.bufPrint(&after_buf, "{d}", .{marker.epoch}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{ .version = @as(u32, 1), .exclusive = true, .beforeEpoch = before_epoch, .epoch = epoch, .beforeRevision = marker.before_revision, .revision = marker.revision, .section = d.section, .paragraph = d.paragraph, .sourceNode = d.after.source_node, .parentNode = d.after.parent_node, .startUnit = d.record.range.start, .removed = d.record.removed, .inserted = d.record.inserted, .totalUnits = d.after.declared_units, .runs = d.after.runs }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_live_text_counters() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, s.liveTextCounters(), .{}) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_current_references(section: u32, first: u32, count: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    output = @import("hwp5_current_snapshot.zig").write(a, s, epoch, section, first, count) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_current_source_references(section: u32, first: u32, count: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    output = @import("hwp5_current_snapshot.zig").writeSources(a, s, epoch, section, first, count) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_copy_current_text(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ptr[0..size], epoch) catch |err| return fail(err);
    const section = switch (reference) {
        .source => |r| r.section,
        .created_cell => |r| r.section,
    };
    output = s.copyCurrentParagraphTextUtf16(a, section, reference) catch |err| return fail(err);
    return 1;
}

// optional bounded read API. 기존 full snapshot ABI/권한/저장 동작은 그대로다.
export fn hwp5_edit_copy_current_text_window(ptr: [*]const u8, size: usize, start: u32, end: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const ref = @import("hwp5_current_reference.zig").decode(a, ptr[0..size], epoch) catch |err| return fail(err);
    const source = switch (ref) {
        .source => |v| v,
        else => return fail(error.UnsupportedTextWindowReference),
    };
    var window = s.copySourceTextWindowUtf16(a, source.section, source.host, start, end) catch |err| return fail(err);
    defer window.deinit(a);
    output = @import("hwp5_text_window_wire.zig").encode(a, epoch, @intCast(source.section), window) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_splice_current(ref_ptr: [*]const u8, ref_size: usize, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    if (text_size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const section = switch (reference) {
        .source => |r| r.section,
        .created_cell => |r| r.section,
    };
    apply(.{ .splice_current_paragraph = .{ .section = section, .reference = reference, .start_unit = start, .end_unit = end, .utf8 = text_ptr[0..text_size] } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_created_table_grid(section: u32, low: u32, high: u32, action: u32, index: u32) u32 {
    hwp5_edit_output_free();
    const request = @import("created_table_grid_request.zig");
    const identity = request.identity(low, high) catch |err| return fail(err);
    const command = request.decode(action, index) catch |err| return fail(err);
    apply(.{ .edit_created_table_grid = .{ .section = section, .table = identity, .command = command } }) catch |err| return fail(err);
    return 1;
}
fn sourceCellSplitService() !@import("../hwp5/edit/source_table_cell_split_service.zig").Service {
    const current = try session();
    const h = if (history) |*value| value else return error.HistoryNotEnabled;
    return .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
}
export fn hwp5_edit_source_table_cell_split_capabilities() u32 {
    hwp5_edit_output_free();
    const service = sourceCellSplitService() catch |err| return fail(err);
    const revision = service.currentRevision() catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    const ticket = service.session.historyTicket() catch |err| return fail(err);
    var serial_buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&serial_buffer, "{d}", .{ticket.epoch}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 1),
        .format = "hwp5",
        .sourceProfile = "single-source-cell-with-spans",
        .maxSelectedCells = @as(u32, 1),
        .supportsMergedInput = true,
        .supportsMergeThenSplit = false,
        .supportsPreserveRowHeights = false,
        .maxAxis = @as(u32, 63),
        .maxGridCells = @as(u32, 4096),
        .binding = .{ .session = epoch, .revision = revision, .serial = serial },
    }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_split_source_table_cells(section: u32, table_node: u32, rows: u32, columns: u32, top: u32, left: u32, bottom: u32, right: u32, selected: u32, split_rows: u32, split_columns: u32, mode: u32, equalize: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32) u32 {
    hwp5_edit_output_free();
    const service = sourceCellSplitService() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const current = service.currentRevision() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const ticket = service.session.historyTicket() catch |err| return fail(err);
    const epoch = @as(u64, epoch_hi) << 32 | epoch_lo;
    const serial = @as(u64, serial_hi) << 32 | serial_lo;
    if (formatting_lifetime.epoch != epoch or current != revision or ticket.epoch != serial)
        return fail(error.StaleSourceTableSplitBinding);
    if (selected != 1 or bottom <= top or right <= left)
        return fail(error.UnsupportedSourceTableSplitSelection);
    if (mode != 0) return fail(error.UnsupportedSourceTableSplitMode);
    if (equalize != 1) return fail(error.UnsupportedSourceTableSplitHeights);
    const next_view_epoch = view_epoch.next() catch |err| return fail(err);
    const target = service.captureWithSpans(a, section, table_node, top, left) catch |err| return fail(err);
    if (target.expected_rows != rows or target.expected_columns != columns or target.row_span != bottom - top or target.column_span != right - left) return fail(error.SourceBindingMismatch);
    document_text_generation.enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, target, split_rows, split_columns) catch |err| {
        const poisoned = service.history.stats().poisoned;
        _ = fail(err);
        return if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (changed) {
        view_epoch.value = next_view_epoch;
        reflow = true;
    }
    return if (changed) 1 else 2;
}
export fn hwp5_edit_merge_source_table_cells(section: u32, table_node: u32, rows: u32, columns: u32, top: u32, left: u32, bottom: u32, right: u32, revision: u32, epoch_lo: u32, epoch_hi: u32, serial_lo: u32, serial_hi: u32) u32 {
    hwp5_edit_output_free();
    const service = sourceCellSplitService() catch |err| return fail(err);
    const current = service.currentRevision() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const ticket = service.session.historyTicket() catch |err| return fail(err);
    const epoch = @as(u64, epoch_hi) << 32 | epoch_lo;
    const serial = @as(u64, serial_hi) << 32 | serial_lo;
    if (formatting_lifetime.epoch != epoch or current != revision or ticket.epoch != serial)
        return fail(error.StaleSourceTableMergeBinding);
    if (bottom <= top or right <= left or bottom > rows or right > columns or rows > 65535 or columns > 65535 or
        @as(u64, rows) * columns > 100_000 or (bottom - top == 1 and right - left == 1))
        return fail(error.InvalidSourceTableCellMerge);
    apply(.{ .edit_source_table_grid = .{
        .section = section,
        .table_node = table_node,
        .expected_rows = rows,
        .expected_columns = columns,
        .layout = .observed8,
        .merge = .{
            .row = @intCast(top),
            .last_row = @intCast(bottom - 1),
            .first_column = @intCast(left),
            .last_column = @intCast(right - 1),
        },
    } }) catch |err| {
        const poisoned = service.history.stats().poisoned;
        _ = fail(err);
        return if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    reflow = true;
    return 1;
}
export fn hwp5_edit_source_table_grid(section: u32, table_node: u32, rows: u32, columns: u32, action: u32, index: u32, layout: u32) u32 {
    hwp5_edit_output_free();
    const command = @import("created_table_grid_request.zig").decode(action, index) catch |err| return fail(err);
    if (layout > 1) return fail(error.InvalidSourceTableGridLayout);
    _ = @import("../model/table_grid_edit_plan.zig").create(rows, columns, command, 100_000) catch |err| return fail(err);
    apply(.{ .edit_source_table_grid = .{
        .section = section,
        .table_node = table_node,
        .expected_rows = rows,
        .expected_columns = columns,
        .command = command,
        .layout = if (layout == 0) .spec6 else .observed8,
    } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_insert_table(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var prepared = @import("hwp5_table_creation_request.zig").prepare(a, s, ptr[0..size]) catch |err| return fail(err);
    defer prepared.deinit(a);
    // Prepare the reply before commit: no allocation failure after mutation.
    const identity = std.fmt.allocPrint(a, "{d}", .{prepared.table.identity}) catch |err| return fail(err);
    defer a.free(identity);
    const response = std.json.Stringify.valueAlloc(a, .{ .identity = identity }, .{}) catch |err| return fail(err);
    apply(prepared.command()) catch |err| {
        a.free(response);
        return fail(err);
    };
    output = response;
    return 1;
}
/// The new table is part of the section source at once. The reply names its
/// TABLE record and the paragraph of its first cell instead of a pending identity.
export fn hwp5_edit_insert_source_table(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var prepared = @import("hwp5_table_creation_request.zig").prepare(a, s, ptr[0..size]) catch |err| return fail(err);
    defer prepared.deinit(a);
    var placed: @import("../hwp5/edit/created_table_stage.zig").Placed = .{};
    var command = prepared.command();
    command.stage_table.placed = &placed;
    const replies = @import("source_table_insert_reply.zig");
    const reply = replies.reserve(a) catch |err| return fail(err);
    apply(command) catch |err| {
        a.free(reply);
        return fail(err);
    };
    output = replies.write(reply, placed.table_node, placed.paragraph);
    return 1;
}
// Additive capability: old WASM must never silently discard initial cell text.
export fn hwp5_edit_insert_table_with_texts(ptr: [*]const u8, size: usize) u32 {
    return hwp5_edit_insert_table(ptr, size);
}
export fn hwp5_edit_created_tables(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.createdTables(a, section) catch |err| return fail(err);
    defer @import("../hwp5/edit/created_table_snapshot.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_table_creation_resources() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    output = @import("hwp5_table_creation_resources.zig").write(a, s.createdTableResources()) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_current_text_preview() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    output = s.currentTextPreview(a) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_formula_definition(section: u32, source_node: u32, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../hwp5/edit/formula_definition_command.zig").max_expression_bytes) return fail(error.LimitExceeded);
    apply(.{ .set_formula_definition = .{ .section = section, .source_node = source_node, .formula = ptr[0..size] } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_select_form_radio(section: u32, form_node: u32) u32 {
    hwp5_edit_output_free();
    apply(.{ .select_form_radio = .{ .section = section, .form_node = form_node } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_radio_unnamed_singleton() u32 {
    return 1;
}
export fn hwp5_edit_form_text_retains_layout_flags() u32 {
    return 1;
}
export fn hwp5_edit_set_form_choice(section: u32, form_node: u32, state: u32) u32 {
    hwp5_edit_output_free();
    if (state > 2) return fail(error.InvalidFormChoiceState);
    apply(.{ .set_form_choice = .{ .section = section, .form_node = form_node, .state = @intCast(state) } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_form_text(section: u32, form_node: u32, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > 196605) return fail(error.LimitExceeded);
    apply(.{ .set_form_text = .{ .section = section, .form_node = form_node, .text = ptr[0..size] } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_formula_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.formulaSources(a, section) catch |err| return fail(err);
    defer @import("../hwp5/edit/formula_snapshot.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_field_spans(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.fieldSpans(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_named_fields() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    if (available_section_copy != null or normalization != null) return fail(error.NamedFieldsUnavailable);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    output = s.namedFields(a) catch |err| return fail(err);
    return 1;
}
/// The bookmarks of the document in the order of its text.
export fn hwp5_edit_bookmarks() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    if (available_section_copy != null or normalization != null) return fail(error.BookmarksUnavailable);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const rows = s.bookmarks(arena.allocator()) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_field_topology(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var report = s.fieldTopology(a, section) catch |err| return fail(err);
    defer report.deinit(a);
    output = std.json.Stringify.valueAlloc(a, report, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_section_count() u32 {
    const s = session() catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    };
    return @intCast(s.sectionCount());
}
export fn hwp5_edit_paragraph_count(section: u32) u32 {
    const s = session() catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    };
    return @intCast(s.paragraphCount(section) catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    });
}
export fn hwp5_edit_char_shape_count() u32 {
    const s = session() catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    };
    return @intCast(s.characterShapeCount());
}
export fn hwp5_edit_para_shape_count() u32 {
    const s = session() catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    };
    return @intCast(s.paragraphShapeCount());
}
export fn hwp5_edit_para_shape_id(section: u32, paragraph: u32) u32 {
    const s = session() catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    };
    return s.paragraphShapeId(section, paragraph) catch |err| {
        _ = fail(err);
        return std.math.maxInt(u32);
    };
}
export fn hwp5_edit_set_paragraph_format(section: u32, paragraph: u32, id: u32) u32 {
    apply(.{ .set_paragraph_format = .{ .section = section, .paragraph = paragraph, .para_shape_id = id } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_paragraph_alignment(section: u32, paragraph: u32, alignment: u32) u32 {
    apply(.{ .set_paragraph_alignment = .{ .section = section, .paragraph = paragraph, .alignment = alignment } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_paragraph_margins(section: u32, paragraph: u32, mask: u32, left: i32, right: i32, indent: i32, before: i32, after: i32) u32 {
    if (mask & ~@as(u32, 31) != 0) return fail(error.InvalidParagraphMargins);
    apply(.{ .set_paragraph_margins = .{ .section = section, .paragraph = paragraph, .margins = .{
        .left = if (mask & 1 != 0) left else null,
        .right = if (mask & 2 != 0) right else null,
        .indent = if (mask & 4 != 0) indent else null,
        .before = if (mask & 8 != 0) before else null,
        .after = if (mask & 16 != 0) after else null,
    } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_paragraph_spacing(section: u32, paragraph: u32, kind: u32, value: i32) u32 {
    apply(.{ .set_paragraph_spacing = .{ .section = section, .paragraph = paragraph, .spacing = .{ .kind = kind, .value = value } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_copy_text(section: u32, paragraph: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    output = s.copyText(a, section, paragraph) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_paragraph_shapes() u32 {
    return paragraphShapes(.shapes);
}

export fn hwp5_edit_paragraph_border_sources() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.paragraphBorderSources(a) catch |err| return fail(err);
    defer a.free(shapes);
    output = std.json.Stringify.valueAlloc(a, shapes, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_character_border_sources() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterBorderSources(a) catch |err| return fail(err);
    defer a.free(shapes);
    output = std.json.Stringify.valueAlloc(a, shapes, .{}) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_paragraph_shapes_with_heading() u32 {
    return paragraphShapes(.heading);
}

export fn hwp5_edit_paragraph_shapes_with_marker_placement() u32 {
    return paragraphShapes(.placement);
}

export fn hwp5_edit_paragraph_shapes_with_page_flow() u32 {
    return paragraphShapes(.page_flow);
}

export fn hwp5_edit_paragraph_shapes_with_tabs() u32 {
    return paragraphShapes(.tabs);
}

export fn hwp5_edit_paragraph_shapes_with_attributes() u32 {
    return paragraphShapes(.attributes);
}

export fn hwp5_edit_paragraph_shapes_with_second_attributes() u32 {
    return paragraphShapes(.second_attributes);
}

export fn hwp5_edit_paragraph_shapes_with_heading_picture() u32 {
    return paragraphShapes(.heading_picture);
}

fn paragraphShapes(version: @import("paragraph_shapes_wire.zig").Version) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.paragraphShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    output = @import("paragraph_shapes_wire.zig").encode(a, shapes, version) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_tab_definitions() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const definitions = s.tabDefinitions(arena.allocator()) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, definitions, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_paragraph_numbering_definitions() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const definitions = s.paragraphNumberingDefinitions(arena.allocator()) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, definitions, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_shapes() u32 {
    return characterShapesOutput(false);
}
export fn hwp5_edit_character_shapes_with_font_space() u32 {
    return characterShapesOutput(true);
}
fn characterShapesOutput(comptime include_font_space: bool) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    output = @import("character_shapes_wire.zig").encodeShapes(a, shapes, include_font_space) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_font_metrics() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    output = @import("../hwp5/edit/character_font_metrics.zig").encode(a, shapes) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_text_colors() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_color_snapshot.zig").Row;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id, .color = if (shape.text_color_raw <= 0xffffff) @import("../model/rgb_color.zig").hwp5(shape.text_color_raw) else null };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_shades() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const snapshot = @import("../model/character_shade_snapshot.zig");
    const rows = a.alloc(snapshot.Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = snapshot.row(shape.id, @import("../model/shade_color.zig").hwp5(shape.shade_color_raw));
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_effects() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const snapshot = @import("../model/character_effect_snapshot.zig");
    const rows = a.alloc(snapshot.Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = snapshot.row(shape.id, shape.effects);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
// Optional: only the shapes that have a mark.
export fn hwp5_edit_character_emphasis_marks() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_emphasis_mark.zig").Row;
    var rows: std.ArrayList(Row) = .empty;
    defer rows.deinit(a);
    for (shapes) |shape| if (shape.emphasis != .none) rows.append(a, .{ .id = shape.id, .mark = shape.emphasis }) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows.items, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_outlines() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_outline_snapshot.zig").Row;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id, .state = switch (shape.outline_kind_raw) {
        0 => .none,
        1 => .solid,
        7 => .unknown,
        else => .other,
    }, .rawKind = shape.outline_kind_raw };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_shadows() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const shadow = @import("../model/character_shadow.zig");
    var rows: std.ArrayList(shadow.Row) = .empty;
    defer rows.deinit(a);
    for (shapes) |shape| if (shadow.shown(shape.shadow)) |value| rows.append(a, shadow.row(shape.id, value)) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows.items, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_equation_boxes(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.equationBoxes(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = 1, .rows = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_font_references() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = struct { id: u32, fontIds: ?@import("../model/character_fonts.zig").Values };
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| {
        var ids: @import("../model/character_fonts.zig").Values = @splat(null);
        for (shape.font_ids, 0..) |id, language| ids[language] = id;
        row.* = .{ .id = shape.id, .fontIds = ids };
    }
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_font_faces() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.fontFaces(a) catch |err| return fail(err);
    defer @import("../model/font_face_value.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_font_face_metadata() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.fontFaceMetadata(a) catch |err| return fail(err);
    defer {
        for (rows) |*row| row.deinit(a);
        a.free(rows);
    }
    output = std.json.Stringify.valueAlloc(a, .{ .version = @as(u32, 1), .fonts = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_strike_styles() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_strike_snapshot.zig").StyleRow;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| {
        const effective = @import("../hwp5/edit/character_decoration_compat.zig").resolve(shape);
        row.* = .{ .id = shape.id, .raw_style = effective.strike_style, .raw_color = effective.strike_color };
    }
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_strikes() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_strike_snapshot.zig").Row;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id, .enabled = @import("../hwp5/edit/character_decoration_compat.zig").resolve(shape).strike_enabled };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_underlines() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_underline_snapshot.zig").Row;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id, .kind = switch (@import("../hwp5/edit/character_decoration_compat.zig").resolve(shape).underline_kind) {
        0 => .none,
        1 => .bottom,
        3 => .top,
        2 => null,
    } };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_underline_styles() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const shapes = s.characterShapes(a) catch |err| return fail(err);
    defer a.free(shapes);
    const Row = @import("../model/character_underline_snapshot.zig").StyleRow;
    const rows = a.alloc(Row, shapes.len) catch |err| return fail(err);
    defer a.free(rows);
    for (shapes, rows) |shape, *row| row.* = .{ .id = shape.id, .raw_style = shape.underline_style_raw, .raw_color = shape.underline_color_raw };
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_ranges(section: u32, paragraph: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const spans = s.characterRanges(a, section, paragraph) catch |err| return fail(err);
    defer a.free(spans);
    output = @import("character_ranges_wire.zig").encode(a, spans) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_table_bindings(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const bindings = s.tableBindings(a, section) catch |err| return fail(err);
    defer a.free(bindings);
    output = @import("table_bindings_wire.zig").encode(a, bindings) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_sizes(ptr: [*]const u8, length: usize) u32 {
    const wire = @import("cell_size_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    const s = session() catch |err| return fail(err);
    const commands = wire.build(.hwp5, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_styles(border_ptr: [*]const u8, border_len: usize, fill_ptr: [*]const u8, fill_len: usize) u32 {
    const wire = @import("cell_style_batch.zig");
    const fw = @import("cell_fill_batch.zig");
    if (border_len > wire.max_cells * wire.border_stride or fill_len > fw.max_cells * fw.stride) return fail(error.LimitExceeded);
    const s: *Session = if (active) |value| value else return fail(error.EditorNotOpen);
    const requests = wire.build(.hwp5, a, border_ptr[0..border_len], fill_ptr[0..fill_len]) catch |err| return fail(err);
    defer a.free(requests);
    if (requests.len != 0) applyBatch(s, &.{.{ .set_cell_styles = requests }}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_styles_v2(border_ptr: [*]const u8, border_len: usize, fill_ptr: [*]const u8, fill_len: usize, diagonal_ptr: [*]const u8, diagonal_len: usize) u32 {
    const wire = @import("cell_style_batch.zig");
    const fw = @import("cell_fill_batch.zig");
    const dw = @import("cell_diagonal_batch.zig");
    if (border_len > wire.max_cells * wire.border_stride or fill_len > fw.max_cells * fw.stride or diagonal_len > dw.max_cells * dw.stride) return fail(error.LimitExceeded);
    const s: *Session = if (active) |value| value else return fail(error.EditorNotOpen);
    const requests = wire.buildV2(.hwp5, a, border_ptr[0..border_len], fill_ptr[0..fill_len], diagonal_ptr[0..diagonal_len]) catch |err| return fail(err);
    defer a.free(requests);
    if (requests.len != 0) applyBatch(s, &.{.{ .set_cell_styles = requests }}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_fills(ptr: [*]const u8, length: usize) u32 {
    const wire = @import("cell_fill_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    const s: *Session = if (active) |value| value else return fail(error.EditorNotOpen);
    const fills = wire.build(.hwp5, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(fills);
    if (fills.len != 0) applyBatch(s, &.{.{ .set_cell_fills = fills }}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_appearance(ptr: [*]const u8, length: usize, has_background: u32, section: u32, table_node: u32, list_node: u32, color: u32) u32 {
    const wire = @import("cell_border_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    if (has_background > 1) return fail(error.InvalidCellAppearance);
    if (has_background == 1) @import("../model/rgb_color.zig").validate(color) catch |err| return fail(err);
    const s: *Session = if (active) |value| value else return fail(error.EditorNotOpen);
    const cells = wire.build(.hwp5, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(cells);
    var commands: [2]edit.Command = undefined;
    var count: usize = 0;
    if (cells.len != 0) {
        commands[count] = .{ .set_cell_borders = cells };
        count += 1;
    }
    if (has_background == 1) {
        commands[count] = .{ .set_cell_background = .{ .section = section, .table_node = table_node, .list_node = list_node, .color = color } };
        count += 1;
    }
    if (count != 0) applyBatch(s, commands[0..count]) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_borders(ptr: [*]const u8, length: usize) u32 {
    const wire = @import("cell_border_batch.zig");
    if (length > wire.max_cells * wire.stride) return fail(error.LimitExceeded);
    const cells = wire.build(.hwp5, a, ptr[0..length]) catch |err| return fail(err);
    defer a.free(cells);
    apply(.{ .set_cell_borders = cells }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_border(section: u32, table_node: u32, list_node: u32, edges: u32, style: u32, width: u32, color: u32) u32 {
    const value = @import("cell_border.zig").parse(edges, style, width, color) catch |err| return fail(err);
    apply(.{ .set_cell_border = .{ .section = section, .table_node = table_node, .list_node = list_node, .edges = value.edges, .style = value.style, .width_hundredth_mm = value.width, .color = value.color } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_background(section: u32, table_node: u32, list_node: u32, color: u32) u32 {
    @import("../model/rgb_color.zig").validate(color) catch |err| return fail(err);
    apply(.{ .set_cell_background = .{ .section = section, .table_node = table_node, .list_node = list_node, .color = color } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_cell_size(section: u32, list_node: u32, width: u32, height: u32) u32 {
    apply(.{ .set_cell_size = .{ .section = section, .list_node = list_node, .width = width, .height = height } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_picture_current_size(section: u32, picture_node: u32, width: u32, height: u32) u32 {
    apply(.{ .set_picture_current_size = .{ .section = section, .picture_node = picture_node, .width = width, .height = height } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_resize_picture(section: u32, picture_node: u32, width: u32, height: u32) u32 {
    apply(.{ .resize_picture = .{ .section = section, .picture_node = picture_node, .width = width, .height = height } }) catch |err| return fail(err);
    return 1;
}
const anchored_picture_wire = @import("hwp5_picture_anchor_wire.zig");
const AnchoredPicture = @import("../hwp5/edit/picture_anchored_resize.zig");
var anchored_picture_serial: u64 = 0;
var anchored_picture_lease: ?struct { id: u64, revision: u32, observation: AnchoredPicture.Observation } = null;

export fn hwp5_edit_picture_resize_anchor_version() u32 {
    const h = if (history) |*value| value else return 0;
    const owned = h.owned orelse return 0;
    return if (owned.managed and !h.stats().poisoned) anchored_picture_wire.version else 0;
}

export fn hwp5_edit_picture_resize_anchor_query(section: u32, picture_node: u32) u32 {
    hwp5_edit_output_free();
    anchored_picture_lease = null;
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwp5_edit_picture_resize_anchor_version() != anchored_picture_wire.version) return fail(error.HistoryProtocol2Required);
    const current = session() catch |err| return fail(err);
    const before = current.anchoredPictureGeometry(.{ .section = section, .kind = .picture, .node = picture_node }) catch |err| return fail(err);
    const id = std.math.add(u64, anchored_picture_serial, 1) catch return fail(error.AnchoredPictureScopeExhausted);
    const revision = h.revision();
    const bytes = anchored_picture_wire.observation(a, before, id, revision) catch |err| return fail(err);
    anchored_picture_serial = id;
    anchored_picture_lease = .{ .id = id, .revision = revision, .observation = before };
    output = bytes;
    return 1;
}

export fn hwp5_edit_picture_resize_anchor_set(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwp5_edit_picture_resize_anchor_version() != anchored_picture_wire.version) return fail(error.HistoryProtocol2Required);
    const request = anchored_picture_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = anchored_picture_lease orelse return fail(error.StaleAnchoredPictureLease);
    if (lease.id != request.lease) return fail(error.StaleAnchoredPictureLease);
    anchored_picture_lease = null;
    if (lease.revision != h.revision()) return fail(error.StaleAnchoredPictureLease);
    const revision = h.revision();
    apply(.{ .resize_picture_anchored = .{
        .target = lease.observation.target,
        .expected = lease.observation.frame,
        .width = request.width,
        .height = request.height,
        .anchor = request.anchor,
    } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

export fn hwp5_edit_table_placements(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const placements = s.tablePlacements(a, section) catch |err| return fail(err);
    defer a.free(placements);
    output = @import("table_placements_wire.zig").encodeHwp5(a, placements) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_table_layout_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.tableLayoutSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_cell_layout_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.cellLayoutSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_border_fill_sources() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.borderFillSources(a) catch |err| return fail(err);
    defer @import("../hwp5/edit/border_fill_sources.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_table_anchors(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.tableAnchors(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_structural_anchors(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.structuralAnchors(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_note_shape_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.noteShapeSources(a, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_caption_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.captionSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_equation_sites(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const sites = s.equationSites(a, section) catch |err| return fail(err);
    defer a.free(sites);
    output = @import("hwp5_equation_sources.zig").encodeSites(a, sites) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_equation_inline_print_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const nodes = s.equationInlinePrintSources(a, section) catch |err| return fail(err);
    defer a.free(nodes);
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = 1, .nodes = nodes }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_equation_cell_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.equationCellSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    // Keep the original wire contract for readers which require a single
    // first control and a strictly increasing LIST per equation.
    const Legacy = struct { node: u32, paragraph_node: u32, table_node: u32, list_node: u32 };
    const legacy = a.alloc(Legacy, rows.len) catch |err| return fail(err);
    defer a.free(legacy);
    var count: usize = 0;
    for (rows, 0..) |row, i| {
        if (row.node != row.paragraph_node + 4 or
            (i > 0 and rows[i - 1].list_node == row.list_node) or
            (i + 1 < rows.len and rows[i + 1].list_node == row.list_node)) continue;
        legacy[count] = .{ .node = row.node, .paragraph_node = row.paragraph_node, .table_node = row.table_node, .list_node = row.list_node };
        count += 1;
    }
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = 1, .rows = legacy[0..count] }, .{}) catch |err| return fail(err);
    return 1;
}

// Optional mixed-cell profile. The caller joins these rows to EQEDIT sites
// by physical node and computes the display unit from the source offsets.
export fn hwp5_edit_equation_cell_frames(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.equationCellSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = 1, .rows = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_equation_floating_print_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.equationFloatingPrintSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = 1, .rows = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_equation_snapshot(section: u32, selected_layout: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const layout = @import("hwp5_equation_sources.zig").layout(selected_layout) catch |err| return fail(err);
    output = s.equationSnapshot(a, section, layout) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_form_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.formSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_form_anchors(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.formAnchors(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_form_properties(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.formProperties(a, section) catch |err| return fail(err);
    defer @import("../hwp5/edit/form_property_snapshot.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_object_extras(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingObjectExtras(a, section) catch |err| return fail(err);
    defer @import("../hwp5/edit/drawing_object_extras.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_component_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingComponentSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_anchors(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingAnchors(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_list_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingListSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_list_print_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingListPrintSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = 1, .rows = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_matrix_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingMatrixSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_local_transforms(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingLocalTransforms(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_rectangle_corners(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingRectangleCorners(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_curve_points(section: u32, layout_id: u32) u32 {
    hwp5_edit_output_free();
    const layout: @import("../hwp5/body/shape_curve.zig").Layout = switch (layout_id) {
        0 => .specified_i16_axes,
        1 => .observed_i32_points,
        else => return fail(error.InvalidCurvePointLayout),
    };
    const s = session() catch |err| return fail(err);
    const rows = s.drawingCurvePoints(a, section, layout) catch |err| return fail(err);
    defer @import("../hwp5/edit/drawing_curve_points.zig").free(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_polygon_points(section: u32, layout_id: u32) u32 {
    hwp5_edit_output_free();
    const layout: @import("../hwp5/body/shape_polygon.zig").Layout = switch (layout_id) {
        0 => .specified_i16_axes,
        1 => .observed_i32_points,
        else => return fail(error.InvalidPolygonLayout),
    };
    const s = session() catch |err| return fail(err);
    const rows = s.drawingPolygonPoints(a, section, layout) catch |err| return fail(err);
    defer @import("../hwp5/edit/drawing_polygon_points.zig").free(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_object_details(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.objectDetails(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_line_endpoints(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingLineEndpoints(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_connector_paths(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingConnectorPaths(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = @import("../json/bounded_stringify.zig").encode(a, rows, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_ellipse_points(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.drawingEllipsePoints(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = @import("../json/bounded_stringify.zig").encode(a, rows, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_drawing_style_sources(section: u32, border_layout: u32, tail_layout: u32) u32 {
    hwp5_edit_output_free();
    const border: @import("../hwp5/body/shape_border.zig").Layout = switch (border_layout) {
        0 => .spec11,
        1 => .observed13,
        else => return fail(error.InvalidDrawingStyleLayout),
    };
    const tail: @import("../hwp5/body/drawing_style.zig").TailLayout = switch (tail_layout) {
        0 => .fill_only,
        1 => .alpha_shadow,
        2 => .alpha_shadow_metadata,
        else => return fail(error.InvalidDrawingStyleLayout),
    };
    const s = session() catch |err| return fail(err);
    const rows = s.drawingStyleSources(a, section, .{ .border = border, .tail = tail }) catch |err| return fail(err);
    defer @import("../hwp5/edit/drawing_style_sources.zig").deinit(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_file_version() u32 {
    const s = session() catch |err| return fail(err);
    return s.fileVersion();
}
export fn hwp5_edit_picture_sources(section: u32, prefix_value: u32) u32 {
    hwp5_edit_output_free();
    const prefix: @import("../hwp5/body/shape_picture.zig").Prefix = switch (prefix_value) {
        0 => .base73,
        1 => .with_opacity74,
        2 => .with_instance78,
        else => return fail(error.InvalidPicturePrefix),
    };
    const s = session() catch |err| return fail(err);
    const rows = s.pictureSources(a, section, prefix) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_binary_resource(ordinal: u32, limit: u32) u32 {
    hwp5_edit_output_free();
    if (ordinal > 65535) return fail(error.InvalidBinaryResourceOrdinal);
    const s = session() catch |err| return fail(err);
    output = s.binaryResource(a, @intCast(ordinal), limit) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_picture_tail_sources(section: u32, layout: u32) u32 {
    hwp5_edit_output_free();
    const additional: ?@import("../hwp5/body/picture_additional.zig").Layout = switch (layout) {
        0 => null,
        1 => .dimensions8,
        2 => .with_alpha9,
        else => return fail(error.InvalidPictureTailLayout),
    };
    const s = session() catch |err| return fail(err);
    const rows = s.pictureTailSources(a, section, additional) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_note_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.noteSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_automatic_number_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.automaticNumberSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_document_properties() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const value = s.documentProperties(a) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_master_page_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.masterPageSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
// Optional: the master pages as lines, as `hwpx_edit_master_pages` tells them.
export fn hwp5_edit_master_page_lines(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const pages = s.masterPageLines(arena.allocator(), section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, pages, .{}) catch |err| return fail(err);
    return 1;
}
/// Zero without master pages, and otherwise another number whenever they change.
export fn hwp5_edit_master_page_stamp() u32 {
    const s = session() catch return 0;
    return s.masterPageStamp(a) catch 0;
}
// Optional: the master pages as documents of their own.
export fn hwp5_edit_master_pages(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const report = s.masterPages(arena.allocator(), section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, report, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_master_page_document(section: u32, page: u32, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    if (size > 256) return fail(error.LimitExceeded);
    output = s.masterPageDocument(a, section, page, ptr[0..size]) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_page_area_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.pageAreaSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_page_control_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.pageControlSources(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_character_overlaps(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var report = s.characterOverlapSources(a, section) catch |err| return fail(err);
    defer report.deinit();
    output = std.json.Stringify.valueAlloc(a, report.items, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_ruby_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var report = s.rubySources(a, section) catch |err| return fail(err);
    defer report.deinit();
    output = std.json.Stringify.valueAlloc(a, report.items, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_page_border(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const border = s.pageBorder(a, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, border, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_page_settings(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const setting = s.pageSettings(a, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, setting, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_reference_sources() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    if (available_section_copy != null or normalization != null) return fail(error.BookmarksUnavailable);
    if (history) |*h| if (h.stats().poisoned) return fail(error.HistoryReloadRequired);
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const sources = s.referenceSources(arena.allocator()) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, sources, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_document_info() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    var arena: std.heap.ArenaAllocator = .init(a);
    defer arena.deinit();
    const info = s.documentInfo(arena.allocator()) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, info, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_section_settings(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const value = s.sectionSettings(a, section) catch |err| return fail(err);
    output = std.json.Stringify.valueAlloc(a, value, .{ .emit_strings_as_arrays = true }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_paragraph_flow(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.paragraphFlow(a, section) catch |err| return fail(err);
    defer a.free(rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_column_sources(section: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const rows = s.columnSources(a, section) catch |err| return fail(err);
    defer @import("../hwp5/edit/column_sources_snapshot.zig").free(a, rows);
    output = std.json.Stringify.valueAlloc(a, rows, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_splice(section: u32, paragraph: u32, start: u32, end: u32, ptr: [*]const u8, size: usize, policy: u32) u32 {
    if (policy > 1) return fail(error.InvalidRangePolicy);
    if (size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    apply(.{ .splice_text = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .utf8 = ptr[0..size], .range_policy = if (policy == 1) .half_open else .reject } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_split(section: u32, paragraph: u32, at: u32) u32 {
    apply(.{ .split_paragraph = .{ .section = section, .paragraph = paragraph, .at_unit = at } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_split_range(section: u32, paragraph: u32, start: u32, end: u32) u32 {
    apply(.{ .split_paragraph = .{ .section = section, .paragraph = paragraph, .at_unit = start, .end_unit = end } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_split_with_break(section: u32, paragraph: u32, start: u32, end: u32, kind: u32) u32 {
    const intent = @import("paragraph_break.zig").decode(kind) catch |err| return fail(err);
    apply(.{ .split_paragraph = .{ .section = section, .paragraph = paragraph, .at_unit = start, .end_unit = end, .break_before = intent } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_format(section: u32, paragraph: u32, start: u32, end: u32, id: u32) u32 {
    apply(.{ .set_character_format = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .char_shape_id = id } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_properties(section: u32, paragraph: u32, start: u32, end: u32, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (mask & ~@as(u32, 7) != 0 or (mask & 2 != 0 and bold > 1) or (mask & 4 != 0 and italic > 1)) return fail(error.InvalidCharacterProperties);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{
        .size = if (mask & 1 != 0) size else null,
        .bold = if (mask & 2 != 0) bold == 1 else null,
        .italic = if (mask & 4 != 0) italic == 1 else null,
    } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_properties_ranges(ptr: [*]const u8, length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    if (mask & ~@as(u32, 7) != 0 or (mask & 2 != 0 and bold > 1) or (mask & 4 != 0 and italic > 1)) return fail(error.InvalidCharacterProperties);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{
        .size = if (mask & 1 != 0) size else null,
        .bold = if (mask & 2 != 0) bold != 0 else null,
        .italic = if (mask & 4 != 0) italic != 0 else null,
    }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
fn applyBatch(s: *Session, commands: []const edit.Command) !void {
    try document_text_generation.enterMutation();
    last_delta = null;
    const next_epoch = try view_epoch.next();
    if (history) |*value| {
        if (try value.applyBatch(s, commands)) view_epoch.value = next_epoch;
    } else {
        var temporary = try History.init(a, s, 1, 128 * 1024 * 1024);
        defer temporary.deinit();
        if (try temporary.applyBatch(s, commands)) view_epoch.value = next_epoch;
    }
}
export fn hwp5_edit_set_character_font_ranges(ptr: [*]const u8, length: usize, language: u32, id: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const ids = @import("character_font_args.zig").decode(language, id) catch |err| return fail(err);
    @import("../model/character_fonts.zig").validateHwp5(ids) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{ .font_ids = ids }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_strike_ranges(ptr: [*]const u8, length: usize, value: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    if (value > 1) return fail(error.InvalidCharacterProperties);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{ .strike_enabled = value == 1 }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_underline_ranges(ptr: [*]const u8, length: usize, value: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const kind = @import("character_underline_args.zig").decode(value) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{ .underline_kind = kind }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_text_color_ranges(ptr: [*]const u8, length: usize, color: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    @import("../model/rgb_color.zig").validate(color) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{ .text_color = color }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_shade_ranges(ptr: [*]const u8, length: usize, kind: u32, color: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const intent = @import("character_shade_args.zig").decode(kind, color) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{ .shade = intent }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_effect_ranges(ptr: [*]const u8, length: usize, kind: u32, enabled: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const patch = @import("character_effect_args.zig").decode(kind, enabled) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_effect_ranges_exclusive(ptr: [*]const u8, length: usize, kind: u32, enabled: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const patch = @import("character_effect_args.zig").decodeExclusive(kind, enabled) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_outline_ranges(ptr: [*]const u8, length: usize, kind: u32) u32 {
    return setOutlineRanges(ptr, length, kind, false);
}
export fn hwp5_edit_set_character_outline_ranges_extended(ptr: [*]const u8, length: usize, kind: u32) u32 {
    return setOutlineRanges(ptr, length, kind, true);
}
fn setOutlineRanges(ptr: [*]const u8, length: usize, kind: u32, extended: bool) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16) return fail(error.LimitExceeded);
    const args = @import("character_outline_args.zig");
    const value = (if (extended) args.decodeHwp5(kind) else args.decode(kind)) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").build(.hwp5, a, ptr[0..length], .{ .outline_kind = value }) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_replace_paragraph_ranges_font_name(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, language: u32, name_ptr: [*]const u8, name_length: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024 or name_length > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const replacement = @import("paragraph_replace_request.zig").prepare(.hwp5, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer replacement.deinit(a);
    const commands = @import("named_font_replacement_commands.zig").build(.hwp5, a, replacement.commands, @fromBackingInt(@intCast(language)), name_ptr[0..name_length]) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
/// A selection that may hold objects, notes and whole fields. Other text edits keep them.
export fn hwp5_edit_replace_object_ranges(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, language: u32, name_ptr: [*]const u8, name_length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024 or name_length > 4096) return fail(error.LimitExceeded);
    const s = session() catch |err| return fail(err);
    const style: @import("object_range_request.zig").Style = .{ .language = language, .name = name_ptr[0..name_length], .mask = mask, .size = size, .bold = bold, .italic = italic };
    @import("object_range_request.zig").apply(.hwp5, a, s, ptr[0..length], text_ptr[0..text_length], style, applyBatch) catch |err| return fail(err);
    return 1;
}
/// The same edit with a look for each run and each line of the text.
export fn hwp5_edit_replace_styled_ranges(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, look_ptr: [*]const u8, look_length: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const s = session() catch |err| return fail(err);
    var look = @import("styled_paste_request.zig").decode(a, look_ptr[0..look_length]) catch |err| return fail(err);
    defer look.deinit();
    @import("object_range_request.zig").apply(.hwp5, a, s, ptr[0..length], text_ptr[0..text_length], &look, applyBatch) catch |err| return fail(err);
    return 1;
}
/// Empties groups of neighbouring paragraphs, such as the cells of a block, as one change.
export fn hwp5_edit_empty_paragraph_groups(ptr: [*]const u8, length: usize, counts_ptr: [*]const u8, counts_length: usize) u32 {
    const limit = @import("character_range_batch.zig").max_ranges;
    if (length > limit * 16 or counts_length > limit * 4) return fail(error.LimitExceeded);
    const s = session() catch |err| return fail(err);
    @import("paragraph_group_request.zig").apply(.hwp5, a, s, ptr[0..length], counts_ptr[0..counts_length], applyBatch) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_replace_paragraph_ranges(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const s = session() catch |err| return fail(err);
    const plan = @import("paragraph_replace_request.zig").prepare(.hwp5, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer plan.deinit(a);
    applyBatch(s, plan.commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_replace_paragraph_ranges_properties(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const replacement = @import("paragraph_replace_request.zig").prepare(.hwp5, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer replacement.deinit(a);
    const commands = @import("character_property_replacement_commands.zig").build(.hwp5, a, replacement.commands, patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_replace_paragraph_ranges_font_name_properties(ptr: [*]const u8, length: usize, text_ptr: [*]const u8, text_length: usize, language: u32, name_ptr: [*]const u8, name_length: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or text_length > 4 * 1024 * 1024 or name_length > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const replacement = @import("paragraph_replace_request.zig").prepare(.hwp5, a, s, ptr[0..length], text_ptr[0..text_length]) catch |err| return fail(err);
    defer replacement.deinit(a);
    const commands = @import("character_property_replacement_commands.zig").buildWithFont(.hwp5, a, replacement.commands, @fromBackingInt(@intCast(language)), name_ptr[0..name_length], patch) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_strike(section: u32, paragraph: u32, start: u32, end: u32, value: u32) u32 {
    if (value > 1) return fail(error.InvalidCharacterProperties);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .strike_enabled = value == 1 } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_underline(section: u32, paragraph: u32, start: u32, end: u32, value: u32) u32 {
    const kind = @import("character_underline_args.zig").decode(value) catch |err| return fail(err);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .underline_kind = kind } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_underline_color(section: u32, paragraph: u32, start: u32, end: u32, color: u32) u32 {
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .underline_color = color } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_strike_color(section: u32, paragraph: u32, start: u32, end: u32, color: u32) u32 {
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .strike_color = color } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_text_color(section: u32, paragraph: u32, start: u32, end: u32, color: u32) u32 {
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .text_color = color } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_shade(section: u32, paragraph: u32, start: u32, end: u32, kind: u32, color: u32) u32 {
    const intent = @import("character_shade_args.zig").decode(kind, color) catch |err| return fail(err);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .shade = intent } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_effect(section: u32, paragraph: u32, start: u32, end: u32, kind: u32, enabled: u32) u32 {
    const patch = @import("character_effect_args.zig").decode(kind, enabled) catch |err| return fail(err);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = patch } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_effect_exclusive(section: u32, paragraph: u32, start: u32, end: u32, kind: u32, enabled: u32) u32 {
    const patch = @import("character_effect_args.zig").decodeExclusive(kind, enabled) catch |err| return fail(err);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = patch } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_outline(section: u32, paragraph: u32, start: u32, end: u32, kind: u32) u32 {
    const value = @import("character_outline_args.zig").decode(kind) catch |err| return fail(err);
    return setOutline(section, paragraph, start, end, value);
}
export fn hwp5_edit_set_character_outline_extended(section: u32, paragraph: u32, start: u32, end: u32, kind: u32) u32 {
    const value = @import("character_outline_args.zig").decodeHwp5(kind) catch |err| return fail(err);
    return setOutline(section, paragraph, start, end, value);
}
fn setOutline(section: u32, paragraph: u32, start: u32, end: u32, value: @import("../model/character_outline_kind.zig").Kind) u32 {
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .outline_kind = value } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_font(section: u32, paragraph: u32, start: u32, end: u32, language: u32, id: u32) u32 {
    const ids = @import("character_font_args.zig").decode(language, id) catch |err| return fail(err);
    apply(.{ .set_character_properties = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .properties = .{ .font_ids = ids } } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_font_name(section: u32, paragraph: u32, start: u32, end: u32, language: u32, ptr: [*]const u8, size: usize) u32 {
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    if (size > 4096) return fail(error.LimitExceeded);
    apply(.{ .set_character_font_name = .{ .section = section, .paragraph = paragraph, .start_unit = start, .end_unit = end, .language = @fromBackingInt(@intCast(language)), .name = ptr[0..size] } }) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_splice_font_name(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, language: u32, name_ptr: [*]const u8, name_size: usize) u32 {
    if (text_size > 4 * 1024 * 1024 or name_size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("named_font_text_commands.zig").build(.hwp5, .{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size], .language = @fromBackingInt(@intCast(language)), .name = name_ptr[0..name_size] }) catch |err| return fail(err);
    applyBatch(s, &commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_splice_character_properties(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (text_size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_property_text_commands.zig").build(.hwp5, .{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size] }, patch) catch |err| return fail(err);
    applyBatch(s, &commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_splice_font_name_properties(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, language: u32, name_ptr: [*]const u8, name_size: usize, mask: u32, size: i32, bold: u32, italic: u32) u32 {
    if (text_size > 4 * 1024 * 1024 or name_size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const patch = @import("character_property_args.zig").decode(mask, size, bold, italic) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_property_text_commands.zig").buildWithFont(.hwp5, .{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size], .language = @fromBackingInt(@intCast(language)), .name = name_ptr[0..name_size] }, patch) catch |err| return fail(err);
    applyBatch(s, &commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_character_font_name_ranges(ptr: [*]const u8, length: usize, language: u32, name_ptr: [*]const u8, name_size: usize) u32 {
    if (length > @import("character_range_batch.zig").max_ranges * 16 or name_size > 4096) return fail(error.LimitExceeded);
    _ = @import("character_font_args.zig").decode(language, 0) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const commands = @import("character_range_commands.zig").buildFontName(.hwp5, a, ptr[0..length], @fromBackingInt(@intCast(language)), name_ptr[0..name_size]) catch |err| return fail(err);
    defer a.free(commands);
    applyBatch(s, commands) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_merge(section: u32, paragraph: u32) u32 {
    apply(.{ .merge_paragraph = .{ .section = section, .paragraph = paragraph } }) catch |err| return fail(err);
    return 1;
}
/// Trusted browser host ABI, not a certificate for arbitrary client JSON.
/// Only one owned snapshot exists; close/cancel/reprepare destroys it.
export fn hwp5_edit_strict_layout_cancel() void {
    if (strict_layout) |*snapshot| snapshot.deinit();
    strict_layout = null;
}
export fn hwp5_edit_strict_layout_prepare() u32 {
    hwp5_edit_output_free();
    hwp5_edit_strict_layout_cancel();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    var snapshot = h.prepareStrictLayout(s, a) catch |err| return fail(err);
    const wire = std.json.Stringify.valueAlloc(a, snapshot.wire, .{}) catch |err| {
        snapshot.deinit();
        return fail(err);
    };
    strict_layout = snapshot;
    output = wire;
    return 1;
}
export fn hwp5_edit_strict_layout_save(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    // Every commit attempt consumes its snapshot, including malformed packets.
    defer hwp5_edit_strict_layout_cancel();
    if (size > 16 * 1024 * 1024) return fail(error.LayoutLimitExceeded);
    const snapshot = if (strict_layout) |*value| value else return fail(error.LayoutSourceChanged);
    const parsed = std.json.parseFromSlice([]StrictLayout.Line, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error", .max_value_len = 16 * 1024 * 1024 }) catch |err| return fail(err);
    defer parsed.deinit();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    const saved = h.saveStrictLayout(s, a, .{ .snapshot = snapshot, .lines = parsed.value }) catch |err| return fail(err);
    output = saved.bytes;
    reflow = saved.layout_requires_reflow;
    return 1;
}
export fn hwp5_edit_save(allow_stale_layout: u32) u32 {
    hwp5_edit_output_free();
    if (allow_stale_layout > 1) return fail(error.InvalidSavePolicy);
    const s = session() catch |err| return fail(err);
    const saved = s.save(a, .{ .allow_stale_layout = allow_stale_layout == 1 }) catch |err| return fail(err);
    output = saved.bytes;
    reflow = saved.layout_requires_reflow;
    return 1;
}

const Formatting = @import("formatting_service.zig").Service(.hwp5);
fn formattingService() !Formatting {
    const current = try session();
    return .{ .backend = .{ .session = current, .allocator = a }, .lifetime = &formatting_lifetime, .history = if (history) |*h| h else null };
}
export fn hwp5_edit_formatting_capabilities() u32 {
    hwp5_edit_output_free();
    const service = formattingService() catch |err| return fail(err);
    output = service.capabilities(a) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_query_formatting(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/formatting_patch.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = formattingService() catch |err| return fail(err);
    var request = @import("formatting_query_request.zig").decode(a, ptr[0..size], &@import("../model/formatting_projection.zig").fields) catch |err| return fail(err);
    defer request.deinit();
    output = service.query(a, request.value) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_apply_formatting_patch(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/formatting_patch.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = formattingService() catch |err| return fail(err);
    var request = @import("formatting_patch_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    // Reserve before mutation; update transport epoch only on commit.
    const next_view_epoch = view_epoch.next() catch |err| return fail(err);
    document_text_generation.enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, request.value) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    if (changed) {
        view_epoch.value = next_view_epoch;
        reflow = true;
    }
    return if (changed) 1 else 2;
}

const TextTransaction = @import("../hwp5/edit/text_transaction.zig").Service;
export fn hwp5_edit_document_text_read_binding() u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const serial = document_text_generation.current() catch |err| return fail(err);
    output = @import("../model/document_text_read_binding.zig").encode(a, .hwp5, formatting_lifetime, serial) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_document_text_anchor(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const current = session() catch |err| return fail(err);
    const observed_read_generation = document_text_generation.current() catch |err| return fail(err);
    var request = @import("document_text_anchor_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    const revision: ?u32 = if (history) |*h| revision: {
        const service: TextTransaction = .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
        break :revision service.currentRevision() catch |err| return fail(err);
    } else null;
    @import("../model/document_text_read_binding.zig").assertCurrent(request.read_binding, formatting_lifetime, observed_read_generation, revision) catch |err| return fail(err);
    var response = current.documentTextAnchor(a, formatting_lifetime, revision, request.value) catch |err| return fail(err);
    defer response.deinit();
    document_text_generation.assertCurrent(observed_read_generation) catch |err| return fail(err);
    output = response.encode(a) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_document_text_selection(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const current = session() catch |err| return fail(err);
    const observed_read_generation = document_text_generation.current() catch |err| return fail(err);
    var request = @import("document_text_selection_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    const revision: ?u32 = if (history) |*h| revision: {
        const service: TextTransaction = .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
        break :revision service.currentRevision() catch |err| return fail(err);
    } else null;
    @import("../model/document_text_read_binding.zig").assertCurrent(request.read_binding, formatting_lifetime, observed_read_generation, revision) catch |err| return fail(err);
    var response = current.documentTextSelection(a, formatting_lifetime, revision, request.value) catch |err| return fail(err);
    defer response.deinit();
    document_text_generation.assertCurrent(observed_read_generation) catch |err| return fail(err);
    output = response.encode(a) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_document_text_snapshot() u32 {
    hwp5_edit_output_free();
    const current = session() catch |err| return fail(err);
    const observed_read_generation = document_text_generation.current() catch |err| return fail(err);
    const revision: ?u32 = if (history) |*h| revision: {
        const service: TextTransaction = .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
        break :revision service.currentRevision() catch |err| return fail(err);
    } else null;
    var snapshot = current.documentTextSnapshot(a, formatting_lifetime, revision) catch |err| return fail(err);
    defer snapshot.deinit();
    document_text_generation.assertCurrent(observed_read_generation) catch |err| return fail(err);
    snapshot.bindReadStamp(.{ .epoch = formatting_lifetime.epoch, .serial = observed_read_generation }) catch |err| return fail(err);
    output = snapshot.encode(a) catch |err| return fail(err);
    return 1;
}
fn textTransactionService() !TextTransaction {
    const current = try session();
    const h = if (history) |*value| value else return error.HistoryNotEnabled;
    return .{ .session = current, .history = h, .lifetime = &formatting_lifetime };
}
export fn hwp5_edit_replace_document_text(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const base = textTransactionService() catch |err| return fail(err);
    const service: @import("../hwp5/edit/document_replace_all.zig").Service = .{ .session = base.session, .history = base.history, .lifetime = base.lifetime };
    var request = @import("document_replace_all_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    const next_view_epoch = view_epoch.next() catch |err| return fail(err);
    document_text_generation.enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, request.value) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    if (changed) {
        view_epoch.value = next_view_epoch;
        reflow = true;
    }
    return if (changed) 1 else 2;
}
export fn hwp5_edit_text_transaction_capabilities() u32 {
    hwp5_edit_output_free();
    const service = textTransactionService() catch |err| return fail(err);
    const revision = service.currentRevision() catch |err| return fail(err);
    const id = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(id);
    output = @import("text_transaction_reply.zig").capabilities(a, .hwp5, .{ .session = id, .revision = revision }, true) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_query_text_transaction(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = textTransactionService() catch |err| return fail(err);
    var request = @import("text_transaction_query_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    var snapshot = service.query(a, request.value.binding, request.value.owners) catch |err| return fail(err);
    defer snapshot.deinit();
    output = @import("text_transaction_reply.zig").query(a, snapshot.binding, snapshot.coverage, snapshot.rows) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_apply_text_transaction(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../model/text_transaction.zig").limits.request_bytes) return fail(error.LimitExceeded);
    const service = textTransactionService() catch |err| return fail(err);
    var request = @import("text_transaction_request.zig").decode(a, ptr[0..size]) catch |err| return fail(err);
    defer request.deinit();
    // Reserve before mutation. A normal rejection/no-op cannot consume viewEpoch.
    const next_view_epoch = view_epoch.next() catch |err| return fail(err);
    document_text_generation.enterMutation() catch |err| return fail(err);
    const changed = service.apply(a, request.value) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    if (changed) {
        view_epoch.value = next_view_epoch;
        reflow = true;
    }
    return if (changed) 1 else 2;
}

export fn hwp5_edit_splice_rich_character(section: u32, paragraph: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, request_ptr: [*]const u8, request_size: usize) u32 {
    const wire = @import("rich_typing_request.zig");
    if (text_size > @import("../model/text_transaction.zig").limits.inserted_bytes or request_size > wire.max_bytes) return fail(error.LimitExceeded);
    var request = wire.decode(a, request_ptr[0..request_size]) catch |err| return fail(err);
    defer request.deinit();
    const changed = applyRichCharacter(.{ .section = section, .paragraph = paragraph, .start = start, .end = end, .text = text_ptr[0..text_size] }, request) catch |err| {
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
    try document_text_generation.enterMutation();
    const service = try textTransactionService();
    const revision = try service.currentRevision();
    try formatting_lifetime.check(request.binding, revision);
    const commands = try @import("character_property_text_commands.zig").buildRich(.hwp5, a, input, request.patch);
    defer a.free(commands);
    const next_epoch = try view_epoch.next();
    var batch: edit.FormattingBatch = .{};
    try service.session.beginFormattingBatch(&batch);
    defer service.session.endFormattingBatch(&batch);
    const changed = try service.history.applyBatch(service.session, commands);
    if (changed) {
        last_delta = null;
        view_epoch.value = next_epoch;
        reflow = true;
    }
    return changed;
}

/// Optional current DocInfo full inventory; caller owns decoded JS DTO.
export fn hwp5_edit_bullet_definitions() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const result = s.bulletDefinitions(a) catch |err| return fail(err);
    defer a.free(result.declarations);
    output = std.json.Stringify.valueAlloc(a, result, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_bullet_definition_write(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (len > 4096) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(@import("../model/paragraph_bullet_definition.zig").Request, a, ptr[0..len], .{ .allocate = .alloc_always, .ignore_unknown_fields = false }) catch |err| return fail(err);
    defer parsed.deinit();
    const before = h.revision();
    apply(.{ .edit_bullet_definition = parsed.value }) catch |err| return fail(err);
    return if (h.revision() == before) 2 else 1;
}

export fn hwp5_edit_page_settings_capabilities() u32 {
    hwp5_edit_output_free();
    const session_value = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    const T = @import("../hwp5/edit/page_settings_types.zig");
    const Row = struct { section: usize, target: ?T.Target = null, reason: ?[]const u8 = null };
    if (session_value.sectionCount() > 512) return fail(error.LimitExceeded);
    const rows = a.alloc(Row, session_value.sectionCount()) catch |err| return fail(err);
    defer a.free(rows);
    for (rows, 0..) |*row, i| {
        row.* = .{ .section = i };
        const setting = session_value.pageSettings(a, i) catch |err| {
            row.reason = switch (err) {
                error.MissingPageDefinition, error.DuplicatePageDefinition, error.MissingSectionDefinition, error.DuplicateSectionDefinition, error.OrphanSectionRecord, error.MisplacedSectionDefinition, error.OrphanSectionDefinition, error.UnsupportedPageBinding => @errorName(err),
                else => return fail(err),
            };
            continue;
        };
        row.target = .{ .section = i, .expected = setting };
    }
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{view_epoch.current() catch |err| return fail(err)}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .format = "hwp5", .binding = .{ .session = epoch, .revision = h.revision(), .serial = serial }, .sections = rows }, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_write_page_settings(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (len > 512 * 1024) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(@import("../hwp5/edit/page_settings_types.zig").Request, a, ptr[0..len], .{ .allocate = .alloc_always, .ignore_unknown_fields = false }) catch |err| return fail(err);
    defer parsed.deinit();
    const r = parsed.value;
    formatting_lifetime.check(.{ .session = r.binding.session, .revision = r.binding.revision }, h.revision()) catch return fail(error.StalePageSettingsBinding);
    const serial = @import("../model/formatting_binding.zig").decimal(r.binding.serial) catch |err| return fail(err);
    if (serial != (view_epoch.current() catch |err| return fail(err))) return fail(error.StalePageSettingsBinding);
    const before = h.revision();
    apply(.{ .edit_page_settings = &r }) catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain or err == error.MutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == before) 2 else 1;
}

// Optional generated-cell typing contract v1. All state lives in the existing
// canonical paragraph/resources and the same owned Native History transaction.
export fn hwp5_edit_created_cell_typing_version() u32 {
    return 1;
}
export fn hwp5_edit_splice_created_cell(section: u32, low: u32, high: u32, row: u32, column: u32, start: u32, end: u32, text_ptr: [*]const u8, text_size: usize, request_ptr: [*]const u8, request_size: usize) u32 {
    const wire = @import("rich_typing_request.zig");
    if (text_size > @import("../model/text_transaction.zig").limits.inserted_bytes or request_size > wire.max_bytes) return fail(error.LimitExceeded);
    var request = wire.decodeCreatedCell(a, request_ptr[0..request_size]) catch |err| return fail(err);
    defer request.deinit();
    const changed = applyCreatedCellTyping(.{ .section = section, .identity = (@as(u64, high) << 32) | low, .row = row, .column = column, .start = start, .end = end, .text = text_ptr[0..text_size], .insertion = request.patch }, request.binding) catch |err| {
        const poisoned = if (history) |*h| h.stats().poisoned else false;
        if (poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) {
            _ = fail(error.MutationUncertain);
            return 3;
        }
        return fail(err);
    };
    return if (changed) 1 else 2;
}
fn applyCreatedCellTyping(edit_value: @import("../model/created_cell_typing.zig").Edit, binding: @import("../model/formatting_patch.zig").Binding) !bool {
    try @import("../model/created_cell_typing.zig").validate(edit_value);
    const service = try textTransactionService();
    if (service.history.stats().protocolVersion != 2) return error.HistoryProtocol2Required;
    try formatting_lifetime.check(binding, try service.currentRevision());
    const next_epoch = try view_epoch.next();
    var batch: edit.FormattingBatch = .{};
    try service.session.beginFormattingBatch(&batch);
    defer service.session.endFormattingBatch(&batch);
    const changed = try service.history.apply(service.session, .{ .splice_created_cell = edit_value });
    if (changed) {
        last_delta = null;
        view_epoch.value = next_epoch;
        reflow = true;
    }
    return changed;
}

export fn hwp5_edit_object_geometry(section: u32, node: u32, kind: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const selected = std.enums.fromInt(@import("../model/object_geometry.zig").Kind, kind) orelse return fail(error.InvalidObjectGeometryTarget);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{view_epoch.current() catch |err| return fail(err)}) catch unreachable;
    var observation = s.objectGeometry(a, .{ .kind = selected, .section = section, .node = node }, h.revision(), .{ .session = epoch, .serial = serial }) catch |err| return fail(err);
    defer observation.deinit(a);
    output = std.json.Stringify.valueAlloc(a, observation, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_object_geometry(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    if (len > 16384) return fail(error.LimitExceeded);
    _ = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) {
        _ = fail(error.HistoryMutationUncertain);
        return 3;
    }
    var parsed = @import("../model/object_geometry.zig").parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.json.value;
    if (request.historyRevision != h.revision()) return fail(error.StaleObjectGeometryBinding);
    formatting_lifetime.check(.{ .session = request.binding.session, .revision = @as(u32, @intCast(request.historyRevision)) }, h.revision()) catch return fail(error.StaleObjectGeometryBinding);
    const serial = @import("../model/formatting_binding.zig").decimal(request.binding.serial) catch |err| return fail(err);
    if (serial != (view_epoch.current() catch |err| return fail(err))) return fail(error.StaleObjectGeometryBinding);
    const before = h.revision();
    apply(.{ .edit_object_geometry = &request }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == before) 2 else 1;
}

/// Moves a floating object in the order in which objects cover each other. `past` can name the
/// object that a single step goes past, or 0xffffffff.
export fn hwp5_edit_set_object_order(section: u32, node: u32, place: u32, past: u32, revision: u32) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) {
        _ = fail(error.HistoryMutationUncertain);
        return 3;
    }
    const order = @import("../model/object_order.zig");
    const request: order.Request = .{ .section = section, .node = node, .place = std.enums.fromInt(order.Place, place) orelse return fail(error.InvalidObjectOrderPlace), .past = if (past == std.math.maxInt(u32)) null else past, .revision = revision };
    if (revision != h.revision()) return fail(error.StaleObjectOrderTarget);
    apply(.{ .edit_object_order = &request }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

/// Divides or joins tables, turns an object, and makes or takes apart a group. The request is JSON.
export fn hwp5_edit_rewrite_section(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) {
        _ = fail(error.HistoryMutationUncertain);
        return 3;
    }
    const rewrite = @import("../model/section_rewrite.zig");
    if (len == 0 or len > 65536) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(rewrite.Request, a, ptr[0..len], .{}) catch return fail(error.InvalidSectionRewrite);
    defer parsed.deinit();
    rewrite.validate(parsed.value) catch |err| return fail(err);
    const before = h.revision();
    if (parsed.value.revision != before) return fail(error.StaleObjectOrderTarget);
    apply(.{ .rewrite_section = &parsed.value }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == before) 2 else 1;
}

// Optional physical HWP5 chart queries. No existing required ABI or owner fence changes.
export fn hwp5_edit_chart_display_profile_version() u32 {
    return @import("../hwp5/chart/display_wire.zig").version;
}
export fn hwp5_edit_chart_candidates() u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const rows = s.hwp5ChartCandidatesForPreview(a, normalization != null) catch |err| return fail(err);
    defer a.free(rows);
    const revision: ?u32 = if (history) |*h| h.revision() else null;
    output = @import("../hwp5/chart/display_wire.zig").candidates(a, epoch, revision, rows, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_chart_display(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    var snapshot = s.hwp5ChartDisplayForPreview(a, section, control, normalization != null) catch |err| return fail(err);
    defer snapshot.deinit(a);
    const revision: ?u32 = if (history) |*h| h.revision() else null;
    output = @import("../hwp5/chart/display_wire.zig").display(a, epoch, revision, &snapshot, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}

// Optional authoring profile; absence keeps older engines unavailable.
export fn hwp5_edit_equation_insert_profile_version() u32 {
    return 1;
}
export fn hwp5_edit_cell_equation_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_merged_cell_equation_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_created_cell_equation_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_insert_equation(ref_ptr: [*]const u8, ref_size: usize, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (size == 0 or size > 1024 * 1024) return fail(error.LimitExceeded);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const Wire = struct { start: u32, script: []const u8, width: u32, height: u32, baseLine: i16, baseUnit: u32, version: []const u8, font: []const u8, colorRgb: u32, lineMode: bool };
    const parsed = std.json.parseFromSlice(Wire, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const w = parsed.value;
    const profile = @import("../hwp5/edit/equation_create_profile.zig");
    const tail = profile.tail(.observed_eq60_hyhwpEQ_zero_word);
    if (!std.mem.eql(u8, w.version, tail.version) or !std.mem.eql(u8, w.font, tail.font)) return fail(error.UnsupportedEquationCreateProfile);
    const binding = s.historyTicket() catch |err| return fail(err);
    const insert: edit.Command = switch (reference) {
        inline else => |target, kind| blk: {
            const equation = @import("../hwp5/edit/equation_create_request.zig");
            const T = if (kind == .source) equation.Request else equation.CreatedCellRequest;
            const request: T = .{
                .target = if (kind == .source) .{ .section = target.section, .anchor = .{ .host = target.host, .unit = w.start }, .binding = binding } else .{ .point = target, .unit = w.start, .binding = binding },
                .script = w.script,
                .font_size = w.baseUnit,
                .box = .{ .width = w.width, .height = w.height },
                .color_rgb = w.colorRgb,
                .baseline = w.baseLine,
                .line_mode = w.lineMode,
                .profile = .observed_eq60_hyhwpEQ_zero_word,
            };
            if (kind == .source) {
                _ = equation.validate(request) catch |err| return fail(err);
                break :blk .{ .insert_equation = request };
            }
            break :blk .{ .insert_created_cell_equation = request };
        },
    };
    apply(insert) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    return 1;
}

/// Versioned numbering scope for readers that previously admitted only one section.
export fn hwp5_edit_note_section_scope_version() u32 {
    return 1;
}

export fn hwp5_edit_note_insert_profile_version() u32 {
    return 1;
}

export fn hwp5_edit_insert_note(ref_ptr: [*]const u8, ref_size: usize, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (size == 0 or size > 2 * 1024 * 1024) return fail(error.LimitExceeded);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedNoteInsertOwner),
    };
    const Wire = struct {
        start: u32,
        kind: @import("../hwp5/body/note_control.zig").Kind,
        body: []const u8,
        resources: struct { paragraph: u16, character: u32, style: u8 },
    };
    const parsed = std.json.parseFromSlice(Wire, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const w = parsed.value;
    if (w.body.len > 1024 * 1024) return fail(error.LimitExceeded);
    apply(.{ .insert_note = .{
        .section = source.section,
        .anchor = .{ .host = source.host, .unit = w.start },
        .kind = w.kind,
        .body = w.body,
        .paragraph_shape = w.resources.paragraph,
        .character_shape = w.resources.character,
        .style = w.resources.style,
    } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    return 1;
}

// Optional creation of a drawing, a header or a footer at the caret.
export fn hwp5_edit_control_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_insert_control(ref_ptr: [*]const u8, ref_size: usize, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    // The picture behind the pages comes as text.
    if (size == 0 or size > 12 * 1024 * 1024) return fail(error.LimitExceeded);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedControlInsertOwner),
    };
    const values = @import("../model/control_insertion.zig");
    const Wire = struct { start: u32, kind: values.Kind, box: ?values.Box = null, area: ?values.Area = null, memo: ?values.Memo = null, page_number: ?values.PageNumber = null, new_number: ?values.NewNumber = null, page_hiding: ?values.PageHiding = null, caption: ?values.Caption = null, click_field: ?values.ClickField = null, bookmark: ?values.Bookmark = null, columns: ?values.Columns = null, page_border: ?@import("../model/page_border.zig").Values = null, cell_picture: ?@import("../model/page_border.zig").ImageChange = null, page_area_pages: ?values.PageAreaPages = null, paragraph_style: ?@import("../model/paragraph_style_definition.zig").Values = null, numbering: ?@import("../model/numbering_definition.zig").Values = null, tab_stop: ?@import("../model/tab_stop.zig").Values = null, document_info: ?@import("../model/document_info.zig").Values = null, section_settings: ?@import("../model/section_settings.zig").Values = null, reference: ?values.Reference = null, result_field: ?values.ResultField = null, dutmal: ?values.Dutmal = null, overlap: ?values.Overlap = null, field_texts: ?[]const @import("../model/field_text.zig").Value = null, master_page: ?@import("../model/master_page.zig").Values = null, resources: ?values.Resources = null };
    const parsed = std.json.parseFromSlice(Wire, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const w = parsed.value;
    const value: values.Values = .{ .kind = w.kind, .box = w.box, .area = w.area, .memo = w.memo, .page_number = w.page_number, .new_number = w.new_number, .page_hiding = w.page_hiding, .caption = w.caption, .click_field = w.click_field, .bookmark = w.bookmark, .columns = w.columns, .page_border = w.page_border, .cell_picture = w.cell_picture, .page_area_pages = w.page_area_pages, .paragraph_style = w.paragraph_style, .numbering = w.numbering, .tab_stop = w.tab_stop, .document_info = w.document_info, .section_settings = w.section_settings, .reference = w.reference, .result_field = w.result_field, .dutmal = w.dutmal, .overlap = w.overlap, .field_texts = w.field_texts, .master_page = w.master_page, .resources = w.resources };
    values.validate(value) catch |err| return fail(err);
    var placed: ?usize = null;
    apply(.{ .insert_control = .{ .section = source.section, .anchor = .{ .host = source.host, .unit = w.start }, .value = value, .placed = &placed } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .section = source.section + @intFromBool(w.kind == .section_break), .paragraph = placed }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional removal of the memo around a paragraph, or of the link at a place in its text.
export fn hwp5_edit_field_remove_version() u32 {
    return 1;
}
export fn hwp5_edit_remove_field(ref_ptr: [*]const u8, ref_size: usize, kind: u32, start: u32) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    const model = @import("../model/field_removal.zig");
    const wanted = model.Kind.parse(kind) catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedFieldRemovalOwner),
    };
    var place: ?model.Place = null;
    apply(.{ .remove_field = .{ .section = source.section, .anchor = .{ .host = source.host, .unit = start }, .kind = wanted, .place = &place } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .place = place }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional exchange of paragraphs with the one beside them in their list.
export fn hwp5_edit_paragraph_move_version() u32 {
    return 1;
}
export fn hwp5_edit_move_paragraphs(ref_ptr: [*]const u8, ref_size: usize, count: u32, down: u32) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedParagraphMoveOwner),
    };
    var placed: ?usize = null;
    apply(.{ .move_paragraphs = .{ .section = source.section, .anchor = .{ .host = source.host, .unit = 0 }, .count = count, .down = down != 0, .placed = &placed } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .paragraph = placed }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

// Optional insertion of another HWP5 document at a caret of the body, a cell, a box, a header or a footer.
export fn hwp5_edit_document_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_insert_document(ref_ptr: [*]const u8, ref_size: usize, start: u32, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../hwp5/edit/document_insert_session.zig").max_source_bytes) return fail(error.LimitExceeded);
    return insertDocument(ref_ptr, ref_size, start, ptr, size, null);
}

const body_order: u32 = 1 << 31;
/// The saved document behind three numbers that name one object in it: the section, the paragraph
/// and the unit. A paragraph of the body has the top bit and counts without those of tables and boxes.
export fn hwp5_edit_copy_object(ref_ptr: [*]const u8, ref_size: usize, start: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedPasteObject),
    };
    const paragraph = s.anchorParagraph(a, source.section, .{ .host = source.host, .unit = start }) catch |err| return fail(err);
    const order = s.savedOrder(source.section, paragraph, start) catch |err| return fail(err);
    const saved = s.save(a, .{ .allow_stale_layout = true }) catch |err| return fail(err);
    defer a.free(saved.bytes);
    const bytes = a.alloc(u8, 12 + saved.bytes.len) catch |err| return fail(err);
    std.mem.writeInt(u32, bytes[0..4], @intCast(source.section), .little);
    std.mem.writeInt(u32, bytes[4..8], @as(u32, @intCast(order.paragraph)) | if (order.body) body_order else 0, .little);
    std.mem.writeInt(u32, bytes[8..12], start, .little);
    @memcpy(bytes[12..], saved.bytes);
    output = bytes;
    return 1;
}
/// One object of a saved document at a caret, by the numbers of `hwp5_edit_copy_object`.
export fn hwp5_edit_paste_object(ref_ptr: [*]const u8, ref_size: usize, start: u32, from_section: u32, from_paragraph: u32, from_unit: u32, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (size > @import("../hwp5/edit/document_insert_session.zig").max_object_source_bytes) return fail(error.LimitExceeded);
    return insertDocument(ref_ptr, ref_size, start, ptr, size, .{ .section = from_section, .paragraph = from_paragraph & ~body_order, .body = from_paragraph & body_order != 0, .unit = from_unit });
}
fn insertDocument(ref_ptr: [*]const u8, ref_size: usize, start: u32, ptr: [*]const u8, size: usize, object: ?@import("../hwp5/edit/document_insert_source.zig").Selector) u32 {
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (size == 0) return fail(error.LimitExceeded);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedInsertCaretOwner),
    };
    const paragraph = s.anchorParagraph(a, source.section, .{ .host = source.host, .unit = start }) catch |err| return fail(err);
    var placed: ?usize = null;
    apply(.{ .insert_document = .{ .section = source.section, .paragraph = paragraph, .unit = start, .bytes = ptr[0..size], .object = object, .placed = &placed } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .section = source.section, .paragraph = placed }, .{}) catch |err| {
        _ = fail(err);
        return 3;
    };
    return 1;
}

export fn hwp5_edit_note_delete_profile_version() u32 {
    return 1;
}

export fn hwp5_edit_delete_note(ref_ptr: [*]const u8, ref_size: usize, start: u32) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], epoch) catch |err| return fail(err);
    const source = switch (reference) {
        .source => |value| value,
        else => return fail(error.UnsupportedNoteDeleteOwner),
    };
    apply(.{ .delete_note = .{ .section = source.section, .anchor = .{ .host = source.host, .unit = start } } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned) 3 else 0;
    };
    return 1;
}

// Optional current-caret authoring. Explicit experimental carrier; no inferred profile.
const chart_create_profile = @import("../hwp5/chart/create_profile.zig");
// Independent of the chart family catalogue. Existing engines create only in body paragraphs.
export fn hwp5_edit_cell_chart_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_merged_cell_chart_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_chart_create_profile_version() u32 {
    return chart_create_profile.version;
}
export fn hwp5_edit_chart_create_combo_version() u32 {
    return chart_create_profile.combo_version;
}
export fn hwp5_edit_chart_create_title_version() u32 {
    return @import("../hwpx/chart_create_title.zig").version;
}
fn checkChartCreateWire(bytes: []const u8, profile: chart_create_profile.Profile, title: ?[]const u8) !void {
    if (title) |text| try @import("../hwpx/chart_create_title.zig").validate(text);
    const raw = try std.json.parseFromSlice(std.json.Value, a, bytes, .{ .duplicate_field_behavior = .@"error" });
    defer raw.deinit();
    if (raw.value.object.get("title")) |value| {
        if (value != .string) return error.InvalidChartCreateTitle;
    }
    if (profile != chart_create_profile.combo_profile) return;
    try @import("../hwpx/chart_create_wire.zig").combinationData(raw.value.object.get("data") orelse return error.InvalidChartCreateRequest);
}
export fn hwp5_edit_chart_create_preview(ref_ptr: [*]const u8, ref_size: usize, ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.owned.?.poisoned) return fail(error.HistoryMutationUncertain);
    if (ref_size > 1024 or size == 0 or size > 4 * 1024 * 1024) return fail(error.LimitExceeded);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], view_epoch.current() catch |err| return fail(err)) catch |err| return fail(err);
    const section = switch (reference) {
        inline else => |r| r.section,
    };
    const witness = s.copyCurrentParagraphTextUtf16(a, section, reference) catch |err| return fail(err);
    defer a.free(witness);
    const Wire = struct { start: u32, profile: []const u8, data: @import("../hwpx/chart_create_data.zig").Data, title: ?[]const u8 = null };
    const parsed = std.json.parseFromSlice(Wire, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const profile = chart_create_profile.decode(parsed.value.profile) catch |err| return fail(err);
    checkChartCreateWire(ptr[0..size], profile, parsed.value.title) catch |err| return fail(err);
    // A paragraph without a text record still has its end mark.
    if (parsed.value.start >= @max(witness.len / 2, 1)) return fail(error.InvalidChartCreateCaret);
    output = @import("../hwp5/chart/create_preview.zig").writeForTitle(a, parsed.value.data, profile, parsed.value.title, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_create_chart_current(ref_ptr: [*]const u8, ref_size: usize, ptr: [*]const u8, size: usize, image_ptr: [*]const u8, image_size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*v| v else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.owned.?.poisoned) {
        _ = fail(error.HistoryMutationUncertain);
        return 3;
    }
    if (ref_size > 1024 or size == 0 or size > 16 * 1024 * 1024 or image_size == 0 or image_size > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], view_epoch.current() catch |err| return fail(err)) catch |err| return fail(err);
    const Wire = struct {
        start: u32,
        profile: []const u8,
        width: u32,
        height: u32,
        expected_text_utf16le: []const u8,
        data: @import("../hwpx/chart_create_data.zig").Data,
        title: ?[]const u8 = null,
        source_xml_sha256: [32]u8,
        pixel_width: u32,
        pixel_height: u32,
    };
    const parsed = std.json.parseFromSlice(Wire, a, ptr[0..size], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const w = parsed.value;
    const profile = chart_create_profile.decode(w.profile) catch |err| return fail(err);
    checkChartCreateWire(ptr[0..size], profile, w.title) catch |err| return fail(err);
    if (w.expected_text_utf16le.len > 1024 * 1024) return fail(error.ChartCreateExpectedTextLimit);
    if (w.width == 0 or w.height == 0 or w.width > std.math.maxInt(i32) or w.height > std.math.maxInt(i32)) return fail(error.InvalidChartCreateBox);
    const aspect_matches = if (w.width >= w.height)
        @as(u64, w.pixel_height) == (@as(u64, w.pixel_width) * w.height + w.width / 2) / w.width
    else
        @as(u64, w.pixel_width) == (@as(u64, w.pixel_height) * w.width + w.height / 2) / w.height;
    if (!aspect_matches) return fail(error.InvalidHwp5ChartPreviewAspect);
    const binding = s.historyTicket() catch |err| return fail(err);
    const insert: edit.Command = switch (reference) {
        inline else => |target, kind| blk: {
            const chart = @import("../hwp5/chart/create_request.zig");
            const T = if (kind == .source) chart.Request else chart.CreatedCellRequest;
            const request: T = .{
                .target = if (kind == .source) .{ .section = target.section, .anchor = .{ .host = target.host, .unit = w.start }, .binding = binding } else .{ .point = target, .unit = w.start, .binding = binding },
                .expected_text_utf16le = w.expected_text_utf16le,
                .box = .{ .width = w.width, .height = w.height },
                .data = w.data,
                .rendered = .{ .source_xml_sha256 = w.source_xml_sha256, .pixel_width = w.pixel_width, .pixel_height = w.pixel_height, .bytes = image_ptr[0..image_size] },
                .profile = profile,
                .ole_layout = .observed26,
                .title = w.title,
            };
            if (kind == .source) break :blk .{ .insert_chart = request };
            break :blk .{ .insert_created_cell_chart = request };
        },
    };
    apply(insert) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

// Optional native picture creation. No OLE/chart resource or source rebinding.
export fn hwp5_edit_image_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_cell_image_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_created_cell_image_insert_version() u32 {
    return 1;
}
export fn hwp5_edit_insert_image_current(ref_ptr: [*]const u8, ref_size: usize, ptr: [*]const u8, size: usize, image_ptr: [*]const u8, image_size: usize) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.owned.?.poisoned) {
        _ = fail(error.HistoryMutationUncertain);
        return 3;
    }
    if (ref_size == 0 or ref_size > 1024 or image_size == 0 or image_size > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const reference = @import("hwp5_current_reference.zig").decode(a, ref_ptr[0..ref_size], view_epoch.current() catch |err| return fail(err)) catch |err| return fail(err);
    const parsed = @import("live_image_insert_wire.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const section = switch (reference) {
        .source => |v| v.section,
        .created_cell => |v| v.section,
    };
    const raw = s.copyCurrentParagraphTextUtf16(a, section, reference) catch |err| return fail(err);
    defer a.free(raw);
    const binding = s.historyTicket() catch |err| return fail(err);
    const box: @import("../hwp5/edit/equation_create_request.zig").Box = .{ .width = parsed.value.width, .height = parsed.value.height };
    const command: edit.Command = switch (reference) {
        .source => |v| .{ .insert_image = .{
            .target = .{ .section = section, .anchor = .{ .host = v.host, .unit = parsed.value.start }, .binding = binding },
            .expected_text_utf16le = raw,
            .box = box,
            .image = image_ptr[0..image_size],
        } },
        .created_cell => |point| .{ .insert_created_cell_image = .{
            .point = point,
            .unit = parsed.value.start,
            .binding = binding,
            .expected_text_utf16le = raw,
            .box = box,
            .image = image_ptr[0..image_size],
        } },
    };
    apply(command) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return 1;
}

// Optional HWP5 script-only editing. The retained observation never leaves Native.
fn equationScriptEditHistory() !*History {
    const current = try session();
    const h = if (history) |*value| value else return error.HistoryNotEnabled;
    if (h.owned == null) return error.HistoryV2Required;
    if (h.stats().poisoned) return error.HistoryMutationUncertain;
    try h.owned.?.validateCurrentForLayout(current);
    return h;
}
export fn hwp5_edit_equation_script_edit_version() u32 {
    return 1;
}
/// A script edit can carry the frame of the equation.
export fn hwp5_edit_equation_box_edit_version() u32 {
    return 1;
}
export fn hwp5_edit_equation_script_edit_capture(section: u32, node: u32, selected_layout: u32) u32 {
    // Clear first: invalid layout/selector, closed session and allocation errors
    // must not leave a previous capture usable.
    equation_script_leases.clear();
    hwp5_edit_output_free();
    const layout = @import("hwp5_equation_sources.zig").layout(selected_layout) catch |err| return fail(err);
    const h = equationScriptEditHistory() catch |err| return fail(err);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    var captured = current.captureEquationScriptEdit(a, .{ .section = section, .equation_node = node, .layout = layout }) catch |err| return fail(err);
    defer captured.deinit(a);
    const frame: equation_script_lease.Frame = .{ .session = @intFromPtr(current), .view_epoch = view, .history_revision = h.revision() };
    const id = equation_script_leases.retain(captured.before, frame) catch |err| return fail(err);
    output = @import("hwp5_equation_script_edit_wire.zig").capture(a, id, section, node, layout, h.revision(), captured.script_units) catch |err| {
        equation_script_leases.clear();
        return fail(err);
    };
    return 1;
}
export fn hwp5_edit_equation_script_edit_commit(ptr: [*]const u8, size: usize) u32 {
    // Every attempt consumes the retained observation before parse/guards/no-op.
    const retained = equation_script_leases.take();
    hwp5_edit_output_free();
    const lease = retained orelse return fail(error.StaleEquationScriptLease);
    const wire = @import("hwp5_equation_script_edit_wire.zig");
    if (size == 0 or size > wire.max_request_bytes) return fail(error.LimitExceeded);
    const parsed = wire.parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const h = equationScriptEditHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    equation_script_lease.validate(lease, wire.leaseId(parsed.value.lease) catch |err| return fail(err), .{ .session = @intFromPtr(current), .view_epoch = view, .history_revision = h.revision() }, current.historyTicket() catch |err| return fail(err)) catch |err| return fail(err);
    const revision = h.revision();
    apply(.{ .edit_equation_script = .{
        .before = lease.before,
        .script = parsed.value.script,
        .box = if (parsed.value.box) |box| .{ .width = box.width, .height = box.height, .base_line = box.baseLine } else null,
    } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_equation_color_version() u32 {
    return 1;
}

export fn hwp5_edit_equation_color_capture(section: u32, node: u32, selected_layout: u32) u32 {
    equation_color_leases.clear();
    hwp5_edit_output_free();
    const layout = @import("hwp5_equation_sources.zig").layout(selected_layout) catch |err| return fail(err);
    const h = equationScriptEditHistory() catch |err| return fail(err);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const captured = current.observeEquationColorEdit(a, .{ .section = section, .equation_node = node, .layout = layout }) catch |err| return fail(err);
    const frame: equation_script_lease.Frame = .{ .session = @intFromPtr(current), .view_epoch = view, .history_revision = h.revision() };
    const id = equation_color_leases.retain(captured.before, frame) catch return fail(error.EquationColorLeaseExhausted);
    output = equation_color_wire.capture(a, id, section, node, layout, h.revision(), captured.color_rgb) catch |err| {
        equation_color_leases.clear();
        return fail(err);
    };
    return 1;
}

fn validateEquationColorLease(lease: equation_script_lease.Lease, id: u64, h: *const History) !void {
    const current = try session();
    const frame: equation_script_lease.Frame = .{ .session = @intFromPtr(current), .view_epoch = try view_epoch.current(), .history_revision = h.revision() };
    equation_script_lease.validate(lease, id, frame, try current.historyTicket()) catch |err| return switch (err) {
        error.StaleEquationScriptLease => error.StaleEquationColorLease,
        else => err,
    };
}

export fn hwp5_edit_equation_color_apply(ptr: [*]const u8, size: usize) u32 {
    // An apply attempt consumes the observation, including malformed input and no-op.
    const retained = equation_color_leases.take();
    hwp5_edit_output_free();
    const lease = retained orelse return fail(error.StaleEquationColorLease);
    const request = equation_color_wire.parseApply(a, ptr[0..size]) catch |err| return fail(err);
    const h = equationScriptEditHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateEquationColorLease(lease, request.lease, h) catch |err| return fail(err);
    const revision = h.revision();
    apply(.{ .edit_equation_color = .{
        .before = lease.before,
        .expected_color_rgb = request.expected_color_rgb,
        .color_rgb = request.color_rgb,
    } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_equation_color_release(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const id = equation_color_wire.parseRelease(a, ptr[0..size]) catch |err| return fail(err);
    const lease = equation_color_leases.retained orelse return fail(error.StaleEquationColorLease);
    const h = equationScriptEditHistory() catch |err| return fail(err);
    validateEquationColorLease(lease, id, h) catch |err| return fail(err);
    equation_color_leases.clear();
    return 1;
}

// Optional fixed-shape chart literal editing. No existing export body is changed.
fn requireChartManagedHistory() !*History {
    _ = try session();
    const h = if (history) |*value| value else return error.HistoryNotEnabled;
    if (h.owned == null) return error.HistoryV2Required;
    if (h.owned.?.poisoned) return error.HistoryMutationUncertain;
    try h.owned.?.validateCurrentForLayout(try session());
    return h;
}
export fn hwp5_edit_table_caption_side_version() u32 {
    return 1;
}

export fn hwp5_edit_table_caption_lateral_version() u32 {
    return 1;
}

export fn hwp5_edit_table_caption_side_capture(section: u32, table_node: u32) u32 {
    return captureTableCaption(section, table_node, .vertical, &table_caption_side_lease);
}

export fn hwp5_edit_table_caption_lateral_capture(section: u32, table_node: u32) u32 {
    return captureTableCaption(section, table_node, .lateral, &table_caption_lateral_lease);
}

fn captureTableCaption(section: u32, table_node: u32, axis: table_caption_side.Axis, slot: *?TableCaptionSideLease) u32 {
    slot.* = null;
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const revision = h.revision();
    if (revision == std.math.maxInt(u32)) return fail(error.HistoryRevisionExhausted);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, table_caption_side_serial, 1) catch return fail(error.TableCaptionSideLeaseExhausted);
    const binding = (switch (axis) {
        .vertical => current.tableCaptionSide(section, table_node),
        .lateral => current.tableCaptionLateral(section, table_node),
    }) catch |err| return fail(err);
    output = (switch (axis) {
        .vertical => encodeVerticalTableCaption(key, revision, binding),
        .lateral => table_caption_lateral_wire.capture(a, key, section, table_node, binding.caption_node, revision, if (binding.side == .left) .left else .right),
    }) catch |err| return fail(err);
    table_caption_side_serial = key;
    slot.* = .{ .key = key, .view = view, .revision = revision, .binding = binding };
    return 1;
}

fn encodeVerticalTableCaption(key: u64, revision: u32, binding: table_caption_side.Binding) ![]u8 {
    var buffer: [20]u8 = undefined;
    const token = std.fmt.bufPrint(&buffer, "{d}", .{key}) catch unreachable;
    return @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = binding.section,
        .tableNode = binding.table_node,
        .captionNode = binding.caption_node,
        .historyRevision = revision,
        .side = @tagName(binding.side),
    }, 256);
}

fn validateTableCaptionSideLease(lease: TableCaptionSideLease, key: u64, h: *const History) !void {
    const current = try session();
    if (lease.key != key or lease.revision != h.revision() or lease.view != try view_epoch.current() or
        !std.meta.eql(lease.binding.ticket, try current.historyTicket()))
        return error.StaleTableCaptionSideLease;
}

const CaptionSideIntent = struct { lease: u64, expected: table_caption_side.Side, side: table_caption_side.Side };

fn parseCaptionSideIntent(axis: table_caption_side.Axis, bytes: []const u8) !CaptionSideIntent {
    switch (axis) {
        .vertical => {
            const request = try table_caption_side_wire.parseApply(a, bytes);
            return .{
                .lease = request.lease,
                .expected = if (request.expected == .top) .top else .bottom,
                .side = if (request.side == .top) .top else .bottom,
            };
        },
        .lateral => {
            const request = try table_caption_lateral_wire.parseApply(a, bytes);
            return .{
                .lease = request.lease,
                .expected = if (request.expected == .left) .left else .right,
                .side = if (request.side == .left) .left else .right,
            };
        },
    }
}

export fn hwp5_edit_table_caption_side_apply(ptr: [*]const u8, size: usize) u32 {
    return applyTableCaptionSide(ptr[0..size], .vertical, &table_caption_side_lease);
}

export fn hwp5_edit_table_caption_lateral_apply(ptr: [*]const u8, size: usize) u32 {
    return applyTableCaptionSide(ptr[0..size], .lateral, &table_caption_lateral_lease);
}

fn applyTableCaptionSide(bytes: []const u8, axis: table_caption_side.Axis, slot: *?TableCaptionSideLease) u32 {
    const retained = slot.*;
    slot.* = null;
    hwp5_edit_output_free();
    const lease = retained orelse return fail(error.StaleTableCaptionSideLease);
    const values = parseCaptionSideIntent(axis, bytes) catch |err| return fail(err);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateTableCaptionSideLease(lease, values.lease, h) catch |err| return fail(err);
    const revision = h.revision();
    apply(.{ .edit_table_caption_side = .{
        .binding = lease.binding,
        .expected = values.expected,
        .side = values.side,
    } }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_table_caption_side_release(ptr: [*]const u8, size: usize) u32 {
    return releaseTableCaptionSide(ptr[0..size], .vertical, &table_caption_side_lease);
}

export fn hwp5_edit_table_caption_lateral_release(ptr: [*]const u8, size: usize) u32 {
    return releaseTableCaptionSide(ptr[0..size], .lateral, &table_caption_lateral_lease);
}

fn releaseTableCaptionSide(bytes: []const u8, axis: table_caption_side.Axis, slot: *?TableCaptionSideLease) u32 {
    hwp5_edit_output_free();
    const key = (switch (axis) {
        .vertical => table_caption_side_wire.parseRelease(a, bytes),
        .lateral => table_caption_lateral_wire.parseRelease(a, bytes),
    }) catch |err| return fail(err);
    const lease = slot.* orelse return fail(error.StaleTableCaptionSideLease);
    const h = requireChartManagedHistory() catch |err| return fail(err);
    validateTableCaptionSideLease(lease, key, h) catch |err| return fail(err);
    slot.* = null;
    return 1;
}

export fn hwp5_edit_textbox_inner_insets_version() u32 {
    return 1;
}

export fn hwp5_edit_textbox_inner_insets_capture(section: u32, component_node: u32) u32 {
    hwp5_edit_output_free();
    textbox_inner_insets_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, textbox_inner_insets_serial, 1) catch return fail(error.TextboxInnerInsetsCaptureExhausted);
    const binding = current.textboxInnerInsets(.{ .section = section, .kind = .textbox, .node = component_node }) catch |err| return fail(err);
    var buffer: [20]u8 = undefined;
    const key_text = std.fmt.bufPrint(&buffer, "{d}", .{key}) catch unreachable;
    output = std.json.Stringify.valueAlloc(a, .{
        .schemaVersion = @as(u32, 1),
        .leaseKey = key_text,
        .margins = binding.margins,
        .width = binding.width,
        .height = binding.height,
    }, .{}) catch |err| return fail(err);
    textbox_inner_insets_serial = key;
    textbox_inner_insets_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn textboxInnerInsetsMargins(values: anytype) textbox_inner_insets.Margins {
    return .{ .left = values.left, .right = values.right, .top = values.top, .bottom = values.bottom };
}

export fn hwp5_edit_set_textbox_inner_insets(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const values = @import("textbox_inner_insets_wire.zig").parse(a, ptr[0..size]) catch return fail(error.InvalidTextboxInnerInsetsRequest);
    const lease = textbox_inner_insets_lease orelse return fail(error.StaleTextboxInnerInsets);
    if (lease.key != values.key) return fail(error.StaleTextboxInnerInsets);
    textbox_inner_insets_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StaleTextboxInnerInsets);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const revision = h.revision();
    apply(.{ .edit_textbox_inner_insets = .{
        .binding = lease.binding,
        .expected = textboxInnerInsetsMargins(values.expected),
        .margins = textboxInnerInsetsMargins(values.margins),
    } }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_textbox_inner_insets_release(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidTextboxInnerInsetsRequest);
    const lease = textbox_inner_insets_lease orelse return fail(error.StaleTextboxInnerInsets);
    if (lease.key != key) return fail(error.StaleTextboxInnerInsets);
    textbox_inner_insets_lease = null;
    return 1;
}

export fn hwp5_edit_drawing_outline_color_version() u32 {
    return 1;
}

export fn hwp5_edit_drawing_fill_color_version() u32 {
    return 1;
}

export fn hwp5_edit_drawing_outline_color_capture(section: u32, component_node: u32) u32 {
    return captureDrawingPaintColor(section, component_node, .outline, &drawing_outline_color_lease);
}

export fn hwp5_edit_drawing_fill_color_capture(section: u32, component_node: u32) u32 {
    return captureDrawingPaintColor(section, component_node, .fill, &drawing_fill_color_lease);
}

fn captureDrawingPaintColor(section: u32, component_node: u32, kind: drawing_outline_color.Kind, slot: *?DrawingPaintColorLease) u32 {
    slot.* = null;
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const revision = h.revision();
    if (revision == std.math.maxInt(u32)) return fail(error.HistoryRevisionExhausted);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, drawing_paint_color_serial, 1) catch
        return fail(if (kind == .outline) error.DrawingOutlineColorLeaseExhausted else error.DrawingFillColorLeaseExhausted);
    const binding = (switch (kind) {
        .outline => current.drawingOutlineColor(section, component_node),
        .fill => current.drawingFillColor(section, component_node),
    }) catch |err| return fail(err);
    var buffer: [20]u8 = undefined;
    const token = std.fmt.bufPrint(&buffer, "{d}", .{key}) catch unreachable;
    output = @import("../json/bounded_stringify.zig").encode(a, .{
        .schemaVersion = 1,
        .lease = token,
        .section = section,
        .drawingNode = component_node,
        .historyRevision = revision,
        .colorRgb = binding.color_rgb,
    }, equation_color_wire.max_request_bytes) catch |err| return fail(err);
    drawing_paint_color_serial = key;
    slot.* = .{ .key = key, .view = view, .revision = revision, .binding = binding };
    return 1;
}

fn validateDrawingPaintColorLease(lease: DrawingPaintColorLease, key: u64, h: *const History) !void {
    const current = try session();
    if (lease.key != key or lease.revision != h.revision() or lease.view != try view_epoch.current() or
        !std.meta.eql(lease.binding.ticket, try current.historyTicket()))
        return lease.binding.kind.stale();
}

fn drawingPaintColorWireError(kind: drawing_outline_color.Kind, err: anyerror) anyerror {
    return switch (err) {
        error.InvalidEquationColorWire, error.InvalidEquationColorLease => if (kind == .outline) error.InvalidDrawingOutlineColorRequest else error.InvalidDrawingFillColorRequest,
        else => err,
    };
}

export fn hwp5_edit_drawing_outline_color_apply(ptr: [*]const u8, size: usize) u32 {
    return applyDrawingPaintColor(ptr[0..size], .outline, &drawing_outline_color_lease);
}

export fn hwp5_edit_drawing_fill_color_apply(ptr: [*]const u8, size: usize) u32 {
    return applyDrawingPaintColor(ptr[0..size], .fill, &drawing_fill_color_lease);
}

fn applyDrawingPaintColor(bytes: []const u8, kind: drawing_outline_color.Kind, slot: *?DrawingPaintColorLease) u32 {
    const retained = slot.*;
    slot.* = null;
    hwp5_edit_output_free();
    const lease = retained orelse return fail(kind.stale());
    const request = equation_color_wire.parseApply(a, bytes) catch |err| return fail(drawingPaintColorWireError(kind, err));
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateDrawingPaintColorLease(lease, request.lease, h) catch |err| return fail(err);
    const revision = h.revision();
    const edit_request: drawing_outline_color.Request = .{
        .binding = lease.binding,
        .expected_color_rgb = request.expected_color_rgb,
        .color_rgb = request.color_rgb,
    };
    apply(switch (kind) {
        .outline => .{ .edit_drawing_outline_color = edit_request },
        .fill => .{ .edit_drawing_fill_color = edit_request },
    }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_drawing_outline_color_release(ptr: [*]const u8, size: usize) u32 {
    return releaseDrawingPaintColor(ptr[0..size], .outline, &drawing_outline_color_lease);
}

export fn hwp5_edit_drawing_fill_color_release(ptr: [*]const u8, size: usize) u32 {
    return releaseDrawingPaintColor(ptr[0..size], .fill, &drawing_fill_color_lease);
}

fn releaseDrawingPaintColor(bytes: []const u8, kind: drawing_outline_color.Kind, slot: *?DrawingPaintColorLease) u32 {
    hwp5_edit_output_free();
    const key = equation_color_wire.parseRelease(a, bytes) catch |err| return fail(drawingPaintColorWireError(kind, err));
    const lease = slot.* orelse return fail(kind.stale());
    const h = requireChartManagedHistory() catch |err| return fail(err);
    validateDrawingPaintColorLease(lease, key, h) catch |err| return fail(err);
    slot.* = null;
    return 1;
}

export fn hwp5_edit_drawing_outline_width_version() u32 {
    return 1;
}

export fn hwp5_edit_drawing_outline_width_capture(section: u32, component_node: u32) u32 {
    drawing_outline_width_lease = null;
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const revision = h.revision();
    if (revision == std.math.maxInt(u32)) return fail(error.HistoryRevisionExhausted);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, drawing_paint_color_serial, 1) catch return fail(error.DrawingOutlineWidthLeaseExhausted);
    const binding = current.drawingOutlineWidth(section, component_node) catch |err| return fail(err);
    output = drawing_outline_width_wire.capture(a, key, section, component_node, revision, binding.width, binding.max_width) catch |err| return fail(err);
    drawing_paint_color_serial = key;
    drawing_outline_width_lease = .{ .key = key, .view = view, .revision = revision, .binding = binding };
    return 1;
}

fn validateDrawingOutlineWidthLease(lease: DrawingOutlineWidthLease, key: u64, h: *const History) !void {
    const current = try session();
    if (lease.key != key or lease.revision != h.revision() or lease.view != try view_epoch.current() or
        !std.meta.eql(lease.binding.target.ticket, try current.historyTicket()))
        return error.StaleDrawingOutlineWidthLease;
}

export fn hwp5_edit_drawing_outline_width_apply(ptr: [*]const u8, size: usize) u32 {
    const retained = drawing_outline_width_lease;
    drawing_outline_width_lease = null;
    hwp5_edit_output_free();
    const lease = retained orelse return fail(error.StaleDrawingOutlineWidthLease);
    const request = drawing_outline_width_wire.parseApply(a, ptr[0..size]) catch |err| return fail(err);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateDrawingOutlineWidthLease(lease, request.lease, h) catch |err| return fail(err);
    const revision = h.revision();
    apply(.{ .edit_drawing_outline_width = .{
        .binding = lease.binding,
        .expected_width = request.expected_width,
        .width = request.width,
    } }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_drawing_outline_width_release(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const key = drawing_outline_width_wire.parseRelease(a, ptr[0..size]) catch |err| return fail(err);
    const lease = drawing_outline_width_lease orelse return fail(error.StaleDrawingOutlineWidthLease);
    const h = requireChartManagedHistory() catch |err| return fail(err);
    validateDrawingOutlineWidthLease(lease, key, h) catch |err| return fail(err);
    drawing_outline_width_lease = null;
    return 1;
}

export fn hwp5_edit_drawing_outline_style_version() u32 {
    return 1;
}

export fn hwp5_edit_drawing_outline_style_capture(section: u32, component_node: u32) u32 {
    drawing_outline_style_lease = null;
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const revision = h.revision();
    if (revision == std.math.maxInt(u32)) return fail(error.HistoryRevisionExhausted);
    const current = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, drawing_paint_color_serial, 1) catch return fail(error.DrawingOutlineStyleLeaseExhausted);
    const binding = current.drawingOutlineStyle(section, component_node) catch |err| return fail(err);
    output = drawing_outline_style_wire.capture(a, key, section, component_node, revision, binding.style) catch |err| return fail(err);
    drawing_paint_color_serial = key;
    drawing_outline_style_lease = .{ .key = key, .view = view, .revision = revision, .binding = binding };
    return 1;
}

fn validateDrawingOutlineStyleLease(lease: DrawingOutlineStyleLease, key: u64, h: *const History) !void {
    const current = try session();
    if (lease.key != key or lease.revision != h.revision() or lease.view != try view_epoch.current() or
        !std.meta.eql(lease.binding.target.ticket, try current.historyTicket()))
        return error.StaleDrawingOutlineStyleLease;
}

export fn hwp5_edit_drawing_outline_style_apply(ptr: [*]const u8, size: usize) u32 {
    const retained = drawing_outline_style_lease;
    drawing_outline_style_lease = null;
    hwp5_edit_output_free();
    const lease = retained orelse return fail(error.StaleDrawingOutlineStyleLease);
    const request = drawing_outline_style_wire.parseApply(a, ptr[0..size]) catch |err| return fail(err);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    validateDrawingOutlineStyleLease(lease, request.lease, h) catch |err| return fail(err);
    const revision = h.revision();
    apply(.{ .edit_drawing_outline_style = .{
        .binding = lease.binding,
        .expected_style = request.expected_style,
        .style = request.style,
    } }) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == revision) 2 else 1;
}

export fn hwp5_edit_drawing_outline_style_release(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const key = drawing_outline_style_wire.parseRelease(a, ptr[0..size]) catch |err| return fail(err);
    const lease = drawing_outline_style_lease orelse return fail(error.StaleDrawingOutlineStyleLease);
    const h = requireChartManagedHistory() catch |err| return fail(err);
    validateDrawingOutlineStyleLease(lease, key, h) catch |err| return fail(err);
    drawing_outline_style_lease = null;
    return 1;
}

export fn hwp5_edit_cell_chart_size_version() u32 {
    return 1;
}
export fn hwp5_edit_cell_chart_structure_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_right_axis_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_line_area_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_bar_grouping_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_direction_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_title_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_data_version() u32 {
    return 1;
}

export fn hwp5_edit_cell_chart_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_chart_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_chart_delete_capture(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    chart_delete_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, chart_delete_serial, 1) catch return fail(error.ChartDeleteCaptureExhausted);
    const request = s.hwp5ChartDeletionTarget(a, section, control) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    chart_delete_serial = key;
    chart_delete_lease = .{ .key = key, .view = view, .request = request };
    return 1;
}

export fn hwp5_edit_delete_chart(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = chart_delete_lease orelse return fail(error.StaleChartDeleteCapture);
    if (lease.key != key) return fail(error.StaleChartDeleteCapture);
    chart_delete_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StaleChartDeleteCapture);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .delete_chart = lease.request }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_picture_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_picture_delete_capture(section: u32, picture: u32) u32 {
    hwp5_edit_output_free();
    picture_delete_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, picture_delete_serial, 1) catch return fail(error.PictureDeleteCaptureExhausted);
    const request = s.hwp5PictureDeletionTarget(a, section, picture) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    picture_delete_serial = key;
    picture_delete_lease = .{ .key = key, .view = view, .request = request };
    return 1;
}

export fn hwp5_edit_delete_picture(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = picture_delete_lease orelse return fail(error.StalePictureDeleteCapture);
    if (lease.key != key) return fail(error.StalePictureDeleteCapture);
    picture_delete_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StalePictureDeleteCapture);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .delete_picture = lease.request }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_picture_delete_release(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = picture_delete_lease orelse return fail(error.StalePictureDeleteCapture);
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.key != key or lease.view != view) return fail(error.StalePictureDeleteCapture);
    picture_delete_lease = null;
    return 1;
}

export fn hwp5_edit_equation_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_equation_delete_capture(section: u32, equation: u32) u32 {
    hwp5_edit_output_free();
    equation_delete_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, equation_delete_serial, 1) catch return fail(error.EquationDeleteCaptureExhausted);
    const request = s.hwp5EquationDeletionTarget(a, section, equation) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    equation_delete_serial = key;
    equation_delete_lease = .{ .key = key, .view = view, .request = request };
    return 1;
}

export fn hwp5_edit_delete_equation(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = equation_delete_lease orelse return fail(error.StaleEquationDeleteCapture);
    if (lease.key != key) return fail(error.StaleEquationDeleteCapture);
    equation_delete_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StaleEquationDeleteCapture);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .delete_equation = lease.request }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_equation_delete_release(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = equation_delete_lease orelse return fail(error.StaleEquationDeleteCapture);
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.key != key or lease.view != view) return fail(error.StaleEquationDeleteCapture);
    equation_delete_lease = null;
    return 1;
}

export fn hwp5_edit_drawing_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_drawing_delete_capture(section: u32, component: u32) u32 {
    hwp5_edit_output_free();
    drawing_delete_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, drawing_delete_serial, 1) catch return fail(error.DrawingDeleteCaptureExhausted);
    const request = s.hwp5DrawingDeletionTarget(a, section, component) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    drawing_delete_serial = key;
    drawing_delete_lease = .{ .key = key, .view = view, .request = request };
    return 1;
}

export fn hwp5_edit_delete_drawing(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = drawing_delete_lease orelse return fail(error.StaleDrawingDeleteCapture);
    if (lease.key != key) return fail(error.StaleDrawingDeleteCapture);
    drawing_delete_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StaleDrawingDeleteCapture);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .delete_drawing = lease.request }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_drawing_delete_release(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = drawing_delete_lease orelse return fail(error.StaleDrawingDeleteCapture);
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.key != key or lease.view != view) return fail(error.StaleDrawingDeleteCapture);
    drawing_delete_lease = null;
    return 1;
}

export fn hwp5_edit_table_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_table_delete_capture(section: u32, table_node: u32) u32 {
    hwp5_edit_output_free();
    table_delete_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, table_delete_serial, 1) catch return fail(error.TableDeleteCaptureExhausted);
    const request = s.observeTableDeletion(a, section, table_node) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    table_delete_serial = key;
    table_delete_lease = .{ .key = key, .view = view, .request = request };
    return 1;
}

export fn hwp5_edit_delete_table(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidTableDeleteRequest);
    const lease = table_delete_lease orelse return fail(error.StaleTableDeleteCapture);
    if (lease.key != key) return fail(error.StaleTableDeleteCapture);
    table_delete_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StaleTableDeleteCapture);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .delete_table = lease.request }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_created_table_delete_version() u32 {
    return 1;
}

export fn hwp5_edit_created_table_delete_capture(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    created_table_delete_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, created_table_delete_serial, 1) catch return fail(error.CreatedTableDeleteCaptureExhausted);
    const target = generated_defaults_wire.address(a, ptr[0..size]) catch |err| return fail(err);
    const request = s.observeCreatedTableDeletion(a, target.section, target.identity) catch |err| return fail(err);
    output = chart_delete_wire.encodeKey(a, key) catch |err| return fail(err);
    created_table_delete_serial = key;
    created_table_delete_lease = .{ .key = key, .view = view, .request = request };
    return 1;
}

export fn hwp5_edit_delete_created_table(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    const key = chart_delete_wire.parseKey(a, ptr[0..size]) catch return fail(error.InvalidCreatedTableDeleteRequest);
    const lease = created_table_delete_lease orelse return fail(error.StaleCreatedTableDeleteCapture);
    if (lease.key != key) return fail(error.StaleCreatedTableDeleteCapture);
    created_table_delete_lease = null;
    const view = view_epoch.current() catch |err| return fail(err);
    if (lease.view != view) return fail(error.StaleCreatedTableDeleteCapture);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .delete_created_table = lease.request }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_chart_series_structure_version() u32 {
    return 1;
}

export fn hwp5_edit_chart_series_structure_xy_version() u32 {
    return 1;
}

export fn hwp5_edit_chart_series_structure_discover(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    var inventory = s.hwp5ChartSeriesStructureDiscover(a, section, control) catch |err| return fail(err);
    defer inventory.deinit();
    output = chart_series_wire.discover(a, &inventory) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_chart_series_structure_capture(section: u32, control: u32, plot_node: u32) u32 {
    hwp5_edit_output_free();
    chart_series_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, chart_series_serial, 1) catch return fail(error.ChartSeriesCaptureExhausted);
    const binding = s.hwp5ChartSeriesStructureCapture(a, section, control, plot_node) catch |err| return fail(err);
    output = chart_series_wire.capture(a, key, binding) catch |err| return fail(err);
    chart_series_serial = key;
    chart_series_lease = .{ .key = key, .view = view, .binding = binding };
    return 1;
}

fn chartSeriesLease(key: u64) !ChartSeriesLease {
    const lease = chart_series_lease orelse return error.StaleChartSeriesCapture;
    if (lease.key != key or lease.view != try view_epoch.current())
        return error.StaleChartSeriesCapture;
    return lease;
}

export fn hwp5_edit_chart_series_structure_preview(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const parsed = chart_series_wire.decode(a, ptr[0..size], false) catch |err| return fail(err);
    defer parsed.deinit();
    const lease = chartSeriesLease(parsed.key) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    output = s.hwp5ChartSeriesStructurePreview(a, lease.binding, parsed.change, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_chart_series_structure_commit(ptr: [*]const u8, size: u32, png_ptr: [*]const u8, png_len: u32) u32 {
    hwp5_edit_output_free();
    const parsed = chart_series_wire.decode(a, ptr[0..size], true) catch |err| return fail(err);
    defer parsed.deinit();
    const lease = chartSeriesLease(parsed.key) catch |err| return fail(err);
    chart_series_lease = null;
    if (png_len == 0 or png_len > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .edit_chart_series_structure = .{
        .binding = lease.binding,
        .change = parsed.change,
        .rendered = .{
            .source_xml_sha256 = parsed.digest.?,
            .pixel_width = lease.binding.pixel_width,
            .pixel_height = lease.binding.pixel_height,
            .bytes = png_ptr[0..png_len],
        },
    } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_chart_series_structure_release(ptr: [*]const u8, size: u32) u32 {
    const key = @import("chart_object_delete_wire.zig").parseKey(a, ptr[0..size]) catch |err| return fail(err);
    const lease = chart_series_lease orelse return fail(error.StaleChartSeriesCapture);
    if (lease.key != key) return fail(error.StaleChartSeriesCapture);
    chart_series_lease = null;
    return 1;
}

export fn hwp5_edit_chart_category_structure_version() u32 {
    return 1;
}

export fn hwp5_edit_chart_category_structure_capture(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    chart_category_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, chart_category_serial, 1) catch return fail(error.ChartCategoryCaptureExhausted);
    var observed = s.hwp5ChartCategoryStructureCapture(a, section, control) catch |err| return fail(err);
    defer observed.deinit();
    output = chart_category_wire.capture(a, key, &observed) catch |err| return fail(err);
    chart_category_serial = key;
    chart_category_lease = .{ .key = key, .view = view, .binding = observed.binding };
    return 1;
}

fn chartCategoryLease(key: u64) !ChartCategoryLease {
    const lease = chart_category_lease orelse return error.StaleChartCategoryCapture;
    if (lease.key != key or lease.view != try view_epoch.current())
        return error.StaleChartCategoryCapture;
    return lease;
}

export fn hwp5_edit_chart_category_structure_preview(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const parsed = chart_category_wire.decode(a, ptr[0..size], false) catch |err| return fail(err);
    defer parsed.deinit();
    const lease = chartCategoryLease(parsed.key) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    output = s.hwp5ChartCategoryStructurePreview(a, lease.binding, parsed.change, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_chart_category_structure_commit(ptr: [*]const u8, size: u32, png_ptr: [*]const u8, png_len: u32) u32 {
    hwp5_edit_output_free();
    const parsed = chart_category_wire.decode(a, ptr[0..size], true) catch |err| return fail(err);
    defer parsed.deinit();
    const lease = chartCategoryLease(parsed.key) catch |err| return fail(err);
    chart_category_lease = null;
    if (png_len == 0 or png_len > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .edit_chart_category_structure = .{
        .binding = lease.binding,
        .change = parsed.change,
        .rendered = .{
            .source_xml_sha256 = parsed.digest.?,
            .pixel_width = lease.binding.pixel_width,
            .pixel_height = lease.binding.pixel_height,
            .bytes = png_ptr[0..png_len],
        },
    } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_chart_category_structure_release(ptr: [*]const u8, size: u32) u32 {
    const key = @import("chart_object_delete_wire.zig").parseKey(a, ptr[0..size]) catch return fail(error.InvalidChartCategoryStructureWire);
    _ = chartCategoryLease(key) catch |err| return fail(err);
    chart_category_lease = null;
    return 1;
}

export fn hwp5_edit_chart_point_structure_version() u32 {
    return 1;
}

export fn hwp5_edit_chart_point_structure_capture(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    chart_point_lease = null;
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    const key = std.math.add(u64, chart_point_serial, 1) catch return fail(error.ChartPointCaptureExhausted);
    var observed = s.hwp5ChartPointStructureCapture(a, section, control) catch |err| return fail(err);
    defer observed.deinit();
    output = chart_point_wire.capture(a, key, &observed) catch |err| return fail(err);
    chart_point_serial = key;
    chart_point_lease = .{ .key = key, .view = view, .binding = observed.binding };
    return 1;
}

fn chartPointLease(key: u64) !ChartPointLease {
    const lease = chart_point_lease orelse return error.StaleChartPointCapture;
    if (lease.key != key or lease.view != try view_epoch.current())
        return error.StaleChartPointCapture;
    return lease;
}

export fn hwp5_edit_chart_point_structure_preview(ptr: [*]const u8, size: u32) u32 {
    hwp5_edit_output_free();
    _ = requireChartManagedHistory() catch |err| return fail(err);
    const parsed = chart_point_wire.decode(a, ptr[0..size], false) catch |err| return fail(err);
    defer parsed.deinit();
    const lease = chartPointLease(parsed.key) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    output = s.hwp5ChartPointStructurePreview(a, lease.binding, parsed.change, 16 * 1024 * 1024) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_chart_point_structure_commit(ptr: [*]const u8, size: u32, png_ptr: [*]const u8, png_len: u32) u32 {
    hwp5_edit_output_free();
    const parsed = chart_point_wire.decode(a, ptr[0..size], true) catch |err| return fail(err);
    defer parsed.deinit();
    const lease = chartPointLease(parsed.key) catch |err| return fail(err);
    chart_point_lease = null;
    if (png_len == 0 or png_len > 8 * 1024 * 1024) return fail(error.LimitExceeded);
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    apply(.{ .edit_chart_point_structure = .{
        .binding = lease.binding,
        .change = parsed.change,
        .rendered = .{
            .source_xml_sha256 = parsed.digest.?,
            .pixel_width = lease.binding.pixel_width,
            .pixel_height = lease.binding.pixel_height,
            .bytes = png_ptr[0..png_len],
        },
    } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return 1;
}

export fn hwp5_edit_chart_point_structure_release(ptr: [*]const u8, size: u32) u32 {
    const key = @import("chart_object_delete_wire.zig").parseKey(a, ptr[0..size]) catch return fail(error.InvalidChartPointStructureWire);
    _ = chartPointLease(key) catch |err| return fail(err);
    chart_point_lease = null;
    return 1;
}

export fn hwp5_edit_chart_literal_edit_profile_version() u32 {
    return @import("../hwp5/chart/literal_edit_profile.zig").capability_version;
}
export fn hwp5_edit_chart_literal_edit_lease(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const view = view_epoch.current() catch |err| return fail(err);
    var lease = s.hwp5ChartLiteralEditLease(a, section, control) catch |err| return fail(err);
    defer lease.deinit(a);
    output = @import("hwp5_chart_literal_edit_wire.zig").lease(a, &lease, view, h.revision()) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_chart_literal_edit_preview(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const wire = @import("hwp5_chart_literal_edit_wire.zig");
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    if (size == 0 or size > wire.max_request_bytes) return fail(error.LimitExceeded);
    const parsed = wire.parse(wire.Preview, a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const w = parsed.value;
    wire.validateFence(w.witness, s.historyTicket() catch |err| return fail(err), view_epoch.current() catch |err| return fail(err), h.revision()) catch |err| return fail(err);
    output = s.hwp5ChartLiteralEditPreviewBound(a, w.witness.plan(w.edits), w.witness.pixel_width, w.witness.pixel_height, wire.max_reply_bytes) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_chart_literal_edit_commit(ptr: [*]const u8, size: usize, image_ptr: [*]const u8, image_size: usize) u32 {
    hwp5_edit_output_free();
    const wire = @import("hwp5_chart_literal_edit_wire.zig");
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const s = session() catch |err| return fail(err);
    if (size == 0 or size > wire.max_request_bytes or image_size > wire.max_png_bytes) return fail(error.LimitExceeded);
    const parsed = wire.parse(wire.Commit, a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const w = parsed.value;
    wire.validateFence(w.witness, s.historyTicket() catch |err| return fail(err), view_epoch.current() catch |err| return fail(err), h.revision()) catch |err| return fail(err);
    const plan = w.witness.plan(w.edits);
    s.validateHwp5ChartLiteralEditLease(a, plan, w.witness.pixel_width, w.witness.pixel_height) catch |err| return fail(err);
    const raster = wire.rendered(w.rendered, image_ptr[0..image_size]) catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .edit_chart_literals = .{ .plan = plan, .rendered = raster } }) catch |err| {
        _ = fail(err);
        return if (h.owned.?.poisoned or err == error.HistoryMutationUncertain or err == error.MutationUncertain) 3 else 0;
    };
    return if (h.revision() == before) 2 else 1;
}

// Optional generated-cell properties v1; existing exports are unchanged.
// Optional generated-cell alignment; ordinary property version stays at 1.
export fn hwp5_edit_created_cell_vertical_alignment_write_version() u32 {
    return 1;
}
export fn hwp5_edit_created_cell_vertical_alignment_projection() u32 {
    hwp5_edit_output_free();
    const current = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    output = current.createdCellVerticalAlignmentProjection(a) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_created_cell_properties_version() u32 {
    const h = if (history) |*value| value else return 0;
    return if (h.owned != null and !h.stats().poisoned) 1 else 0;
}
export fn hwp5_edit_created_cell_diagonal_write_version() u32 {
    return hwp5_edit_created_cell_properties_version();
}
export fn hwp5_edit_created_cell_properties_ticket() u32 {
    hwp5_edit_output_free();
    const current = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    output = @import("created_cell_properties_wire.zig").ticketJSON(a, current.historyTicket() catch |err| return fail(err)) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_created_cell_insets_version() u32 {
    if (hwp5_edit_created_cell_properties_version() != 1) return 0;
    const current = session() catch return 0;
    return if (current.supportsHwp5CreatedCellInsets()) 1 else 0;
}

const generated_defaults_wire = @import("created_table_default_insets_wire.zig");
var created_table_default_insets_serial: u64 = 0;
var created_table_default_insets_lease: ?struct {
    id: u64,
    revision: u32,
    target: generated_defaults_wire.Address,
    ticket: @import("../model/history_mutation_epoch.zig").Ticket,
    margins: [4]u32,
} = null;

export fn hwp5_edit_created_table_default_insets_version() u32 {
    return hwp5_edit_created_cell_insets_version();
}

export fn hwp5_edit_created_table_default_insets(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    created_table_default_insets_lease = null;
    if (hwp5_edit_created_table_default_insets_version() != 1) return fail(error.CreatedTableDefaultInsetsUnavailable);
    const current = session() catch |err| return fail(err);
    const target = generated_defaults_wire.address(a, ptr[0..size]) catch |err| return fail(err);
    const before = current.hwp5CreatedTableDefaultInsets(.{ .section = target.section, .identity = target.identity }) catch |err| return fail(err);
    const revision = history.?.revision();
    const id = std.math.add(u64, created_table_default_insets_serial, 1) catch return fail(error.CreatedTableDefaultInsetsScopeExhausted);
    output = generated_defaults_wire.observation(a, "hwp5", target, before, id, revision) catch |err| return fail(err);
    created_table_default_insets_serial = id;
    created_table_default_insets_lease = .{ .id = id, .revision = revision, .target = target, .ticket = before.ticket, .margins = before.margins };
    return 1;
}

export fn hwp5_edit_set_created_table_default_insets(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (hwp5_edit_created_table_default_insets_version() != 1) return fail(error.CreatedTableDefaultInsetsUnavailable);
    const request = generated_defaults_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = created_table_default_insets_lease orelse return fail(error.StaleCreatedTableDefaultInsetsLease);
    if (lease.id != request.lease) return fail(error.StaleCreatedTableDefaultInsetsLease);
    created_table_default_insets_lease = null;
    const h = &history.?;
    const revision = h.revision();
    if (lease.revision != revision) return fail(error.StaleCreatedTableDefaultInsetsLease);
    apply(.{ .set_created_table_default_insets = .{
        .address = .{ .section = lease.target.section, .identity = lease.target.identity },
        .expected_ticket = lease.ticket,
        .expected = lease.margins,
        .patch = request.patch,
    } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

export fn hwp5_edit_created_cell_insets_observe(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (hwp5_edit_created_cell_insets_version() != 1) return fail(error.CreatedCellInsetsUnavailable);
    const current = session() catch |err| return fail(err);
    const wire = @import("created_cell_properties_wire.zig");
    const address = wire.decodeInsetsAddress(a, ptr[0..size]) catch |err| return fail(err);
    const result = current.hwp5CreatedCellInsets(address) catch |err| return fail(err);
    output = wire.insetsObservation(a, result) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_created_cell_insets_projection() u32 {
    hwp5_edit_output_free();
    if (hwp5_edit_created_cell_insets_version() != 1) return fail(error.CreatedCellInsetsUnavailable);
    const current = session() catch |err| return fail(err);
    output = current.hwp5CreatedCellInsetsProjection(a) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_set_created_cell_properties(ptr: [*]const u8, size: usize) u32 {
    return setCreatedCellProperties(ptr[0..size], false);
}

export fn hwp5_edit_set_created_cell_insets(ptr: [*]const u8, size: usize) u32 {
    if (hwp5_edit_created_cell_insets_version() != 1) {
        hwp5_edit_output_free();
        return fail(error.CreatedCellInsetsUnavailable);
    }
    return setCreatedCellProperties(ptr[0..size], true);
}

fn setCreatedCellProperties(bytes: []const u8, insets_only: bool) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const wire = @import("created_cell_properties_wire.zig");
    const request = (if (insets_only) wire.decodeInsets(a, bytes) else wire.decode(a, bytes)) catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .edit_created_cell_properties = request }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != before) 1 else 2;
}

export fn hwp5_edit_created_cell_properties_projection() u32 {
    hwp5_edit_output_free();
    const current = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryV2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const styles = current.createdCellPropertyStyles(a) catch |err| return fail(err);
    defer @import("../model/created_cell_properties_projection.zig").deinit(a, styles);
    const Section = struct { section: u32, tables: []@import("../hwp5/edit/created_table_snapshot.zig").Row };
    const sections = a.alloc(Section, current.sectionCount()) catch |err| return fail(err);
    var copied: usize = 0;
    defer {
        for (sections[0..copied]) |part| @import("../hwp5/edit/created_table_snapshot.zig").deinit(a, part.tables);
        a.free(sections);
    }
    for (sections, 0..) |*part, section| {
        const tables = current.createdTables(a, section) catch |err| return fail(err);
        part.* = .{ .section = @intCast(section), .tables = tables };
        copied += 1;
    }
    output = std.json.Stringify.valueAlloc(a, .{ .schemaVersion = @as(u32, 1), .format = "hwp5", .sections = sections, .styles = styles }, .{}) catch |err| return fail(err);
    return 1;
}

// Optional live picture replacement; independent file transform exports stay unchanged.
export fn hwp5_edit_picture_replace_version() u32 {
    return 1;
}
export fn hwp5_edit_picture_replace_owner(section: u32, picture_node: u32) u32 {
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    h.owned.?.validateCurrentForLayout(s) catch |err| return fail(err);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var buffer: [20]u8 = undefined;
    const serial = std.fmt.bufPrint(&buffer, "{d}", .{view_epoch.current() catch |err| return fail(err)}) catch unreachable;
    var owner = s.pictureReplacementOwner(a, section, picture_node, h.revision(), .{ .session = epoch, .serial = serial }) catch |err| return fail(err);
    defer owner.deinit(a);
    output = std.json.Stringify.valueAlloc(a, owner, .{}) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_replace_picture(ptr: [*]const u8, size: usize, image_ptr: [*]const u8, image_size: usize) u32 {
    hwp5_edit_output_free();
    const ranges = @import("live_picture_replace_range.zig");
    ranges.validate(ptr, size, image_ptr, image_size) catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) {
        _ = fail(error.HistoryMutationUncertain);
        return 3;
    }
    var parsed = @import("../model/picture_replacement.zig").parse(a, ptr[0..size]) catch |err| return fail(err);
    defer parsed.deinit();
    const owner = parsed.value;
    if (owner.format != .hwp5 or owner.historyRevision != h.revision()) return fail(error.StalePictureReplacementOwner);
    formatting_lifetime.check(.{ .session = owner.binding.session, .revision = owner.historyRevision }, h.revision()) catch return fail(error.StalePictureReplacementOwner);
    const serial = @import("../model/formatting_binding.zig").decimal(owner.binding.serial) catch |err| return fail(err);
    if (serial != (view_epoch.current() catch |err| return fail(err))) return fail(error.StalePictureReplacementOwner);
    const ticket = s.historyTicket() catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .replace_picture = .{ .owner = owner, .image = image_ptr[0..image_size], .ticket = ticket } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() == before) 2 else 1;
}

// Optional H5 outer margins. Generic geometry and HWPX exports are unchanged.
export fn hwp5_edit_object_outer_margins_version() u32 {
    const h = if (history) |*v| v else return 0;
    return if (h.owned != null and !h.stats().poisoned) 1 else 0;
}
export fn hwp5_edit_object_outer_margins(section: u32, node: u32, kind: u32) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const selected: @import("../hwp5/edit/object_outer_margins.zig").Kind = switch (kind) {
        0 => .picture,
        1 => .textbox,
        else => return fail(error.InvalidOuterMarginTarget),
    };
    const s = session() catch |err| return fail(err);
    const observation = s.objectOuterMargins(.{ .section = section, .node = node, .kind = selected }) catch |err| return fail(err);
    const wire = @import("hwp5_object_outer_margins_wire.zig");
    const value = wire.Observation.from(observation, view_epoch.current() catch |err| return fail(err), h.revision());
    output = @import("../json/bounded_stringify.zig").encode(a, value, wire.max_bytes) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_object_outer_margins(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const s = session() catch |err| return fail(err);
    const wire = @import("hwp5_object_outer_margins_wire.zig");
    var parsed = wire.parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.value.validate(s.historyTicket() catch |err| return fail(err), view_epoch.current() catch |err| return fail(err), h.revision()) catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .edit_object_outer_margins = request }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (before == h.revision()) 2 else 1;
}

// Separately negotiated observed raw1 vertical margins; no fallback to Square-v1.
export fn hwp5_edit_vertical_outer_margins_version() u32 {
    const h = if (history) |*v| v else return 0;
    return if (h.owned != null and !h.stats().poisoned) 1 else 0;
}
export fn hwp5_edit_vertical_outer_margins(section: u32, node: u32, kind: u32) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const selected: @import("../hwp5/edit/object_outer_margins.zig").Kind = switch (kind) {
        0 => .picture,
        1 => .textbox,
        else => return fail(error.InvalidOuterMarginTarget),
    };
    const s = session() catch |err| return fail(err);
    const observation = s.objectVerticalOuterMargins(.{ .section = section, .node = node, .kind = selected }) catch |err| return fail(err);
    const wire = @import("hwp5_vertical_outer_margins_wire.zig");
    const value = wire.Observation.from(observation, view_epoch.current() catch |err| return fail(err), h.revision());
    output = @import("../json/bounded_stringify.zig").encode(a, value, wire.max_bytes) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_vertical_outer_margins(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const s = session() catch |err| return fail(err);
    const wire = @import("hwp5_vertical_outer_margins_wire.zig");
    var parsed = wire.parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.value.validate(s.historyTicket() catch |err| return fail(err), view_epoch.current() catch |err| return fail(err), h.revision()) catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .edit_object_vertical_margins = request }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (before == h.revision()) 2 else 1;
}

// Optional fixed direct textbox body flow. Source raw1 remains read-only.
export fn hwp5_edit_textbox_body_flow_version() u32 {
    const h = if (history) |*v| v else return 0;
    return if (h.owned != null and !h.stats().poisoned) @import("hwp5_textbox_body_flow_wire.zig").version else 0;
}
export fn hwp5_edit_textbox_body_flow(section: u32, node: u32) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const observation = s.textboxBodyFlow(.{ .section = section, .node = node, .kind = .textbox }) catch |err| return fail(err);
    const wire = @import("hwp5_textbox_body_flow_wire.zig");
    const value = wire.Observation.from(observation, view_epoch.current() catch |err| return fail(err), h.revision());
    output = @import("../json/bounded_stringify.zig").encode(a, value, wire.max_bytes) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_set_textbox_body_flow(ptr: [*]const u8, len: usize) u32 {
    defer hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    const s = session() catch |err| return fail(err);
    const wire = @import("hwp5_textbox_body_flow_wire.zig");
    if (len == 0 or len > wire.max_bytes) return fail(error.LimitExceeded);
    var parsed = wire.parse(a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.value.validate(s.historyTicket() catch |err| return fail(err), view_epoch.current() catch |err| return fail(err), h.revision()) catch |err| return fail(err);
    const observed = s.textboxBodyFlow(request.target.selector) catch |err| return fail(err);
    if (observed.flags != parsed.value.witness.flags) return fail(error.StaleTextboxBodyFlow);
    const before = h.revision();
    apply(.{ .edit_textbox_body_flow = request }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (before == h.revision()) 2 else 1;
}

const web_hyperlink_wire = @import("hwp5_web_hyperlink_wire.zig");

export fn hwp5_edit_web_hyperlink_version() u32 {
    _ = requireChartManagedHistory() catch return 0;
    return web_hyperlink_wire.version;
}
export fn hwp5_edit_web_hyperlink(section: u32, control: u32) u32 {
    hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| return fail(err);
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const address = s.webHyperlinkAddress(a, .{ .section = section, .control_node = control }) catch |err| return fail(err);
    defer a.free(address);
    const value: web_hyperlink_wire.Observation = .{
        .section = section,
        .controlNode = control,
        .address = address,
        .viewEpoch = web_hyperlink_wire.Words.from(epoch),
        .historyRevision = h.revision(),
    };
    output = @import("../json/bounded_stringify.zig").encode(a, value, web_hyperlink_wire.max_bytes) catch |err| return fail(err);
    return 1;
}

export fn hwp5_edit_web_hyperlink_at_selection(ptr: [*]const u8, len: usize) u32 {
    const h = requireChartManagedHistory() catch |err| {
        hwp5_edit_output_free();
        return fail(err);
    };
    if (len == 0 or len > web_hyperlink_wire.max_bytes) {
        hwp5_edit_output_free();
        return fail(error.LimitExceeded);
    }
    var parsed = web_hyperlink_wire.parse(web_hyperlink_wire.Selection, a, ptr[0..len]) catch |err| {
        hwp5_edit_output_free();
        return fail(err);
    };
    defer parsed.deinit();
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const request = parsed.value;
    const ref = request.resolve(epoch) catch |err| return fail(err);
    const match = s.webHyperlinkAtSelection(a, ref, request.startUnit, request.endUnit) catch |err| return fail(err);
    var value: ?web_hyperlink_wire.Observation = null;
    defer if (match) |hit| a.free(hit.address);
    if (match) |hit| value = .{
        .section = request.reference.section,
        .controlNode = hit.control_node,
        .address = hit.address,
        .viewEpoch = web_hyperlink_wire.Words.from(epoch),
        .historyRevision = h.revision(),
    };
    output = @import("../json/bounded_stringify.zig").encode(a, value, web_hyperlink_wire.max_bytes) catch |err| return fail(err);
    return 1;
}

fn writeWebHyperlink(comptime Request: type, ptr: [*]const u8, len: usize) u32 {
    defer hwp5_edit_output_free();
    const h = requireChartManagedHistory() catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain) 3 else 0;
    };
    if (len == 0 or len > web_hyperlink_wire.max_bytes) return fail(error.LimitExceeded);
    const s = session() catch |err| return fail(err);
    const ticket = s.historyTicket() catch |err| return fail(err);
    const epoch = view_epoch.current() catch |err| return fail(err);
    const revision = h.revision();
    var parsed = web_hyperlink_wire.parse(Request, a, ptr[0..len]) catch |err| return fail(err);
    defer parsed.deinit();
    const command = parsed.value.command(ticket, epoch, revision) catch |err| return fail(err);
    const result = if (Request == web_hyperlink_wire.Insert) insert: {
        const request = command.insert_web_hyperlink;
        const paragraph = s.anchorParagraph(a, request.section, request.start) catch |err| return fail(err);
        const style = parsed.value.style(a, request.section, paragraph) catch |err| return fail(err);
        break :insert applyBatch(s, &.{ command, style });
    } else apply(command);
    result catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (revision == h.revision()) 2 else 1;
}
export fn hwp5_edit_retarget_web_hyperlink(ptr: [*]const u8, len: usize) u32 {
    return writeWebHyperlink(web_hyperlink_wire.Retarget, ptr, len);
}
export fn hwp5_edit_insert_web_hyperlink(ptr: [*]const u8, len: usize) u32 {
    return writeWebHyperlink(web_hyperlink_wire.Insert, ptr, len);
}

// Optional original physical-cell alignment. This lease never accepts a caller witness.
const original_cell_wire = @import("original_cell_vertical_alignment_wire.zig");
var original_cell_lease_serial: u64 = 0;
var original_cell_lease: ?struct { id: u64, before: @import("../hwp5/edit/cell_vertical_alignment_plan.zig").Observation } = null;
fn clearOriginalCellLease() void {
    original_cell_lease = null;
}
export fn hwp5_edit_original_cell_vertical_alignment_version() u32 {
    const h = if (history) |*value| value else return 0;
    return if (h.owned != null and !h.stats().poisoned) 1 else 0;
}
export fn hwp5_edit_original_cell_vertical_alignment(section: u32, paragraph: u32) u32 {
    hwp5_edit_output_free();
    clearOriginalCellLease();
    const current = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const bindings = current.tableBindings(a, section) catch |err| return fail(err);
    defer a.free(bindings);
    var selector: ?@import("../hwp5/edit/cell_vertical_alignment_plan.zig").Selector = null;
    for (bindings) |binding| if (binding.paragraph == paragraph) {
        if (selector != null) return fail(error.InvalidCellDisplayOwner);
        selector = .{ .section = section, .paragraph = paragraph, .table_node = @intCast(binding.table_node), .list_node = @intCast(binding.list_node) };
    };
    const before = current.cellVerticalAlignment(a, selector orelse return fail(error.InvalidCellDisplayOwner)) catch |err| return fail(err);
    const token = std.math.add(u64, original_cell_lease_serial, 1) catch return fail(error.CellVerticalAlignmentScopeExhausted);
    const bytes = original_cell_wire.observation(a, "hwp5", section, paragraph, before.selector.table_node, before.selector.list_node, token, h.revision(), before.value, before.read_only or before.value == null) catch |err| return fail(err);
    original_cell_lease_serial = token;
    original_cell_lease = .{ .id = token, .before = before };
    output = bytes;
    return 1;
}
export fn hwp5_edit_set_original_cell_vertical_alignment(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    const request = original_cell_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_cell_lease orelse return fail(error.StaleOriginalCellLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalCellLease);
    defer clearOriginalCellLease();
    const revision = h.revision();
    apply(.{ .set_cell_vertical_alignment = .{ .before = lease.before, .value = request.value } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

// Optional original physical-cell BLOCK alignment. Single-cell v1 is unchanged.
const original_cell_block_wire = @import("original_cell_vertical_alignment_batch_wire.zig");
var original_cell_block_serial: u64 = 0;
var original_cell_block_lease: ?struct { id: u64, before: @import("../hwp5/edit/cell_vertical_alignment_batch_plan.zig").Observation, revision: u32 } = null;
fn clearOriginalCellBlockLease() void {
    if (original_cell_block_lease) |*lease| lease.before.deinit(a);
    original_cell_block_lease = null;
}
export fn hwp5_edit_original_cell_vertical_alignment_batch_version() u32 {
    const h = if (history) |*value| value else return 0;
    const owned = h.owned orelse return 0;
    return if (owned.managed and !h.stats().poisoned) 1 else 0;
}
export fn hwp5_edit_original_cell_vertical_alignment_batch(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    clearOriginalCellBlockLease();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwp5_edit_original_cell_vertical_alignment_batch_version() != 1) return fail(error.HistoryProtocol2Required);
    var query = original_cell_block_wire.decodeQuery(a, ptr[0..len]) catch |err| return fail(err);
    defer query.deinit(a);
    const current = session() catch |err| return fail(err);
    var before = current.cellVerticalAlignmentBlock(a, .{ .section = query.section, .table_node = query.table_node, .selection = query.selection }) catch |err| return fail(err);
    const token = std.math.add(u64, original_cell_block_serial, 1) catch {
        before.deinit(a);
        return fail(error.CellVerticalAlignmentScopeExhausted);
    };
    const bytes = original_cell_block_wire.observation(a, .hwp5, before, token, h.revision()) catch |err| {
        before.deinit(a);
        return fail(err);
    };
    original_cell_block_serial = token;
    original_cell_block_lease = .{ .id = token, .before = before, .revision = h.revision() };
    output = bytes;
    return 1;
}
export fn hwp5_edit_set_original_cell_vertical_alignment_batch(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwp5_edit_original_cell_vertical_alignment_batch_version() != 1) return fail(error.HistoryProtocol2Required);
    const request = original_cell_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_cell_block_lease orelse return fail(error.StaleOriginalCellLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalCellLease);
    defer clearOriginalCellBlockLease();
    if (lease.revision != h.revision()) return fail(error.StaleCellVerticalAlignment);
    const revision = h.revision();
    apply(.{ .set_cell_vertical_alignment_block = .{ .before = lease.before, .value = request.value } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

// Optional original physical-cell insets. This lease never accepts a caller witness.
const original_cell_insets_wire = @import("original_cell_insets_wire.zig");
var original_cell_insets_lease_serial: u64 = 0;
var original_cell_insets_lease: ?struct { id: u64, before: @import("../hwp5/edit/cell_insets_plan.zig").Observation, revision: u32 } = null;
fn clearOriginalCellInsetsLease() void {
    original_cell_insets_lease = null;
}
export fn hwp5_edit_original_cell_insets_version() u32 {
    const h = if (history) |*value| value else return 0;
    const owned = h.owned orelse return 0;
    return if (owned.managed and !h.stats().poisoned) 1 else 0;
}
export fn hwp5_edit_original_cell_insets(section: u32, paragraph: u32) u32 {
    hwp5_edit_output_free();
    clearOriginalCellInsetsLease();
    const current = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwp5_edit_original_cell_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const bindings = current.tableBindings(a, section) catch |err| return fail(err);
    defer a.free(bindings);
    var selector: ?@import("../hwp5/edit/cell_insets_plan.zig").Selector = null;
    for (bindings) |binding| if (binding.paragraph == paragraph) {
        if (selector != null) return fail(error.InvalidCellDisplayOwner);
        selector = .{ .section = section, .paragraph = paragraph, .table_node = @intCast(binding.table_node), .list_node = @intCast(binding.list_node) };
    };
    const before = current.cellInsets(a, selector orelse return fail(error.InvalidCellDisplayOwner)) catch |err| return fail(err);
    _ = @import("../model/original_cell_insets.zig").effective(before.source, before.frame) catch |err| return fail(err);
    const token: ?u64 = if (before.read_only) null else std.math.add(u64, original_cell_insets_lease_serial, 1) catch return fail(error.OriginalCellInsetsScopeExhausted);
    const bytes = original_cell_insets_wire.observation(a, "hwp5", section, paragraph, before.selector.table_node, before.selector.list_node, token, h.revision(), before.source, before.frame, before.read_only) catch |err| return fail(err);
    if (token) |id| {
        original_cell_insets_lease_serial = id;
        original_cell_insets_lease = .{ .id = id, .before = before, .revision = h.revision() };
    }
    output = bytes;
    return 1;
}
export fn hwp5_edit_set_original_cell_insets(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.owned == null) return fail(error.HistoryProtocol2Required);
    if (h.stats().poisoned) return fail(error.HistoryMutationUncertain);
    if (hwp5_edit_original_cell_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const request = original_cell_insets_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_cell_insets_lease orelse return fail(error.StaleOriginalCellLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalCellLease);
    defer clearOriginalCellInsetsLease();
    if (lease.revision != h.revision()) return fail(error.StaleOriginalCellLease);
    const revision = h.revision();
    apply(.{ .set_cell_insets = .{ .before = lease.before, .patch = request.patch } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

// Optional HWP5 physical table defaults. Independent from the per-cell lease.
const original_table_default_insets_wire = @import("original_table_default_insets_wire.zig");
const table_default_insets_plan = @import("../hwp5/edit/table_default_insets_plan.zig");
var original_table_default_insets_serial: u64 = 0;
var original_table_default_insets_lease: ?struct { id: u64, before: table_default_insets_plan.Observation, revision: u32 } = null;

export fn hwp5_edit_original_table_default_insets_version() u32 {
    return hwp5_edit_original_cell_insets_version();
}

export fn hwp5_edit_original_table_default_insets(section: u32, paragraph: u32) u32 {
    hwp5_edit_output_free();
    original_table_default_insets_lease = null;
    const current = session() catch |err| return fail(err);
    if (hwp5_edit_original_table_default_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const h = &history.?;
    const bindings = current.tableBindings(a, section) catch |err| return fail(err);
    defer a.free(bindings);
    var selector: ?table_default_insets_plan.Selector = null;
    for (bindings) |binding| if (binding.paragraph == paragraph) {
        if (selector != null) return fail(error.InvalidCellDisplayOwner);
        selector = .{ .section = section, .paragraph = paragraph, .table_node = binding.table_node, .list_node = binding.list_node };
    };
    const before = current.tableDefaultInsets(a, selector orelse return fail(error.InvalidCellDisplayOwner)) catch |err| return fail(err);
    const token: ?u64 = if (before.read_only) null else std.math.add(u64, original_table_default_insets_serial, 1) catch return fail(error.OriginalTableDefaultInsetsScopeExhausted);
    const bytes = original_table_default_insets_wire.observation(a, "hwp5", section, paragraph, before.selector.table_node, before.rows, before.columns, before.margins, token, h.revision(), before.read_only) catch |err| return fail(err);
    if (token) |id| {
        original_table_default_insets_serial = id;
        original_table_default_insets_lease = .{ .id = id, .before = before, .revision = h.revision() };
    }
    output = bytes;
    return 1;
}

export fn hwp5_edit_set_original_table_default_insets(ptr: [*]const u8, size: usize) u32 {
    hwp5_edit_output_free();
    if (hwp5_edit_original_table_default_insets_version() != 1) return fail(error.HistoryProtocol2Required);
    const h = &history.?;
    const request = original_table_default_insets_wire.decode(a, ptr[0..size]) catch |err| return fail(err);
    const lease = original_table_default_insets_lease orelse return fail(error.StaleOriginalTableDefaultInsetsLease);
    if (lease.id != request.lease) return fail(error.StaleOriginalTableDefaultInsetsLease);
    original_table_default_insets_lease = null;
    if (lease.revision != h.revision()) return fail(error.StaleOriginalTableDefaultInsetsLease);
    const revision = h.revision();
    apply(.{ .set_table_default_insets = .{ .before = lease.before, .patch = request.patch } }) catch |err| {
        _ = fail(err);
        return if (h.stats().poisoned or err == error.MutationUncertain or err == error.HistoryMutationUncertain) 3 else 0;
    };
    return if (h.revision() != revision) 1 else 2;
}

// Optional existing PAGE restart edit. Captured Native observations never leave this instance.
export fn hwp5_edit_page_restart_capabilities() u32 {
    page_restart_leases.clear(a);
    hwp5_edit_output_free();
    const s = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    const epoch = formatting_lifetime.session(a) catch |err| return fail(err);
    defer a.free(epoch);
    var revision_buffer: [20]u8 = undefined;
    var serial_buffer: [20]u8 = undefined;
    const binding: page_restart_wire.Binding = .{
        .session = epoch,
        .revision = std.fmt.bufPrint(&revision_buffer, "{d}", .{h.revision()}) catch unreachable,
        .serial = std.fmt.bufPrint(&serial_buffer, "{d}", .{view_epoch.current() catch |err| return fail(err)}) catch unreachable,
    };
    output = page_restart_capabilities.h5(a, s, h, &page_restart_leases, binding) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_write_page_restart(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    _ = session() catch |err| return fail(err);
    const h = if (history) |*value| value else return fail(error.HistoryNotEnabled);
    if (h.stats().protocolVersion != 2) return fail(error.HistoryProtocol2Required);
    if (len == 0 or len > 65536) return fail(error.LimitExceeded);
    const parsed = std.json.parseFromSlice(page_restart_wire.Request, a, ptr[0..len], .{ .allocate = .alloc_always, .ignore_unknown_fields = false, .duplicate_field_behavior = .@"error" }) catch |err| return fail(err);
    defer parsed.deinit();
    const request = parsed.value;
    if (request.number == 0) return fail(error.InvalidPageRestartNumber);
    const revision = page_restart_wire.revision(request.before.revision) catch |err| return fail(err);
    formatting_lifetime.check(.{ .session = request.before.session, .revision = revision }, h.revision()) catch return fail(error.StalePageRestartBinding);
    const serial = page_restart_wire.decimal(request.before.serial) catch |err| return fail(err);
    if (serial != (view_epoch.current() catch |err| return fail(err))) return fail(error.StalePageRestartBinding);
    // Consume once before apply, including no-op and rejected/uncertain outcomes.
    const observed = page_restart_leases.take(request.before.lease) catch |err| return fail(err);
    const before = h.revision();
    apply(.{ .edit_page_restart = .{ .before = observed, .number = request.number } }) catch |err| {
        _ = fail(err);
        return if (err == error.HistoryMutationUncertain or err == error.MutationUncertain or h.stats().poisoned) 3 else 0;
    };
    return if (h.revision() == before) 2 else 1;
}

// Optional4 existing-picture source crop. Never accepts a caller-provided Native witness.
fn pictureCropEditContext() picture_crop_bridge.Context {
    return .{ .session = active, .history = if (history) |*h| h else null, .generation = &document_text_generation, .view = &view_epoch };
}
export fn hwp5_edit_picture_crop_edit_version() u32 {
    return picture_crop_bridge.version(pictureCropEditContext());
}
export fn hwp5_edit_picture_crop_edit_capture(section: u32, picture: u32) u32 {
    picture_crop_leases.clear();
    hwp5_edit_output_free();
    output = picture_crop_bridge.capture(a, &picture_crop_leases, pictureCropEditContext(), section, picture) catch |err| return fail(err);
    return 1;
}
export fn hwp5_edit_picture_crop_edit_commit(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    last_delta = null;
    const changed = picture_crop_bridge.commit(a, &picture_crop_leases, pictureCropEditContext(), ptr[0..len]) catch |err| {
        _ = fail(err);
        return if (err == error.MutationUncertain or err == error.HistoryMutationUncertain or (if (history) |*h| h.stats().poisoned else false)) 3 else 0;
    };
    return if (changed) 1 else 2;
}
export fn hwp5_edit_picture_crop_edit_release(ptr: [*]const u8, len: usize) u32 {
    hwp5_edit_output_free();
    const released = picture_crop_bridge.release(a, &picture_crop_leases, ptr[0..len]) catch |err| return fail(err);
    return if (released) 1 else fail(error.StalePictureCropLease);
}
