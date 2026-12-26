//! Bounded native edit history. No display text or serialized ZIP snapshots.
const std = @import("std");
const editor = @import("editor_session.zig");
const checkpoints = @import("editor_checkpoint.zig");
const Stacks = @import("../model/history_stack.zig").Stack(checkpoints.Checkpoint, release);

pub const Command = struct {
    kind: enum { plain, anchored, field, named_field_rename, named_field_create, named_field_parameters, hyperlink_insert, hyperlink_retarget, split, merge, format, character_properties, character_font_name, cell_size, cell_vertical_alignment, cell_vertical_alignment_block, cell_background, cell_border, cell_borders, cell_fills, cell_styles, paragraph_format, paragraph_style, paragraph_alignment, paragraph_bullet, bullet_definition, page_settings, object_geometry, object_order, section_rewrite, object_outer_margins, textbox_inner_insets, object_body_flow, paragraph_flags, paragraph_border_fill, paragraph_margins, paragraph_spacing, paragraph_shape, split_anchored, formula_definition, picture_dimensions, picture_resize, check_box_state, form_radio_select, form_text, created_table_stage, created_table_grid, created_table_delete, created_table_default_insets, created_cell_properties, source_table_insert, source_table_grid, source_table_cell_merge, source_table_cell_split, created_cell_text, splice_created_cell, formula_result_override, chart_numeric_point, chart_point, chart_points, chart_series_text, chart_rich_text, dutmal_text, equation_script, formula_result_splice, independent_text, document_text, insert_document, equation_insert, chart_create, chart_delete, picture_delete, equation_delete, equation_color, drawing_color, drawing_outline_width, drawing_outline_style, drawing_delete, chart_title_presence, original_table_delete, table_caption_side, chart_series_structure, image_insert, picture_replace, picture_crop, note_delete, note_create, control_insert, field_remove, paragraph_move, page_restart, original_cell_insets, original_table_default_insets, object_ranges } = .plain,
    document_text_intent: ?*const @import("document_replace_all.zig").Intent = null,
    /// The paragraph behind a document that came in, written before publication.
    document_behind: ?*usize = null,
    /// Only this object of the document comes in, into the paragraph of the caret.
    document_object: ?@import("object_paste.zig").Selector = null,
    independent_text_edits: []const @import("../model/independent_text_edits.zig").Edit = &.{},
    /// Borrowed only for the owned independent-text batch.
    independent_text_insertion: ?*const @import("../model/formatting_patch.zig").Patch = null,
    section: usize = 0,
    paragraph: usize,
    /// Borrowed for one selection that holds objects. The first range is the target.
    object_ranges: []const @import("../model/object_range.zig").Range = &.{},
    right_paragraph: ?usize = null,
    break_before: ?@import("../model/paragraph_break.zig").Kind = null,
    start: u32,
    deleted: u32,
    inserted: []const u8,
    begin_element: usize = 0,
    char_shape_id: u32 = 0,
    character_properties: @import("../model/document.zig").CharacterPropertyPatch = .{},
    font_language: @import("font_faces.zig").Language = .hangul,
    font_name: []const u8 = "",
    paragraph_shape_id: u32 = 0,
    paragraph_style: @import("../model/formatting_patch.zig").ResetResources = .{ .style_id = 0 },
    paragraph_alignment: @import("paragraph_resource_clone.zig").Alignment = .LEFT,
    object_geometry: ?*const @import("../model/object_geometry.zig").Request = null,
    object_order: ?*const @import("../model/object_order.zig").Request = null,
    section_rewrite: ?*const @import("../model/section_rewrite.zig").Request = null,
    textbox_inner_insets: ?*const @import("textbox_inner_insets.zig").Request = null,
    object_outer_margins: ?*const @import("../model/object_outer_margins.zig").Request = null,
    object_body_flow: ?*const @import("../model/object_body_flow.zig").Request = null,
    page_restart: ?*const @import("page_restart_history.zig").Request = null,
    page_settings: ?*const @import("page_settings_write.zig").Request = null,
    bullet_definition: ?*const @import("bullet_definition_write.zig").Request = null,
    paragraph_bullet: @import("../model/formatting_patch.zig").Bullet = .{ .id = null },
    paragraph_flags: @import("../model/paragraph_flags.zig").Patch = .{},
    paragraph_border_fill: @import("../model/border_fill_patch.zig").Patch = .{},
    paragraph_margins: @import("paragraph_margin_patch.zig").Patch = .{},
    paragraph_spacing: @import("paragraph_spacing_patch.zig").Spacing = .{ .kind = 0, .value = 160 },
    paragraph_shape: @import("paragraph_shape_change.zig").Change = .{},
    list_node: usize = 0,
    table_node: usize = 0,
    cell_background_color: u32 = 0,
    cell_styles: []const @import("hxcell_style_batch.zig").Request = &.{},
    cell_fills: []const @import("hxcell_fill_batch.zig").Request = &.{},
    cell_borders: []const @import("hxcell_border_batch.zig").Request = &.{},
    cell_border_edges: u8 = 0,
    cell_border_style: @import("../model/border_fill_patch.zig").Style = .NONE,
    cell_border_width: u16 = 10,
    cell_border_color: u32 = 0,
    cell_size: @import("table_cell_size_write.zig").Size = .{ .width = 0, .height = 0 },
    original_table_default_insets: ?*const @import("original_table_default_insets_history.zig").Request = null,
    original_cell_insets: ?*const @import("original_cell_insets_history.zig").Request = null,
    cell_vertical_alignment: ?*const @import("cell_vertical_alignment_history.zig").Request = null,
    cell_vertical_alignment_block: ?*const @import("cell_vertical_alignment_batch_plan.zig").Request = null,
    picture_node: usize = 0,
    picture_dimensions: @import("picture_dimension_write.zig").Update = .{},
    picture_size: [2]u32 = .{ 0, 0 },
    picture_resize_anchor: ?@import("picture_anchored_resize.zig").Intent = null,
    form_node: usize = 0,
    checkbox_state: @import("form_checkbox_state_session.zig").State = .unchecked,
    created_table: ?*const @import("../model/created_table.zig").Table = null,
    created_table_identity: u64 = 0,
    created_table_delete: ?*const @import("created_table_delete_session.zig").Binding = null,
    created_grid: @import("../model/created_table_grid.zig").Command = .{ .insert_row = 0 },
    created_table_default_insets: ?*const @import("created_cell_properties_session.zig").TableDefaultsRequest = null,
    created_cell_properties: ?*const @import("../model/created_cell_properties_values.zig").Request = null,
    source_grid_node: usize = 0,
    source_grid_expected_rows: u32 = 0,
    source_grid_expected_columns: u32 = 0,
    expected_field_name: []const u8 = "",
    source_split_options: ?@import("source_table_grid_session.zig").SplitOptions = null,
    source_merge_rectangle: ?@import("source_table_grid_session.zig").Rectangle = null,
    hyperlink_target: ?@import("hyperlink_edit.zig").Target = null,
    field_parameters: ?*const @import("named_field_parameters.zig").Update = null,
    expected_field_creation_text: []const u8 = "",
    field_creation_parameters: @import("named_field_create.zig").Parameters = .{},
    source_grid_action: @import("source_table_grid_session.zig").Command = .{ .insert_row = 0 },
    created_cell: [2]u32 = .{ 0, 0 },
    created_cell_insertion: ?*const @import("../model/formatting_patch.zig").Patch = null,
    chart_node: usize = 0,
    chart_point: usize = 0,
    chart_points: []const @import("chart_point_write.zig").Edit = &.{},
    chart_text: usize = 0,
    dutmal_node: usize = 0,
    equation_node: usize = 0,
    equation_box: ?@import("equation_script_write.zig").Box = null,
    source_table_insert: ?*const @import("source_table_insert.zig").Request = null,
    source_table_placed: ?*@import("source_table_insert.zig").Placed = null,
    equation_insert: ?*const @import("equation_insert.zig").Request = null,
    chart_create: ?*const @import("chart_create.zig").Request = null,
    table_caption_side: ?*const @import("table_caption_side.zig").Request = null,
    original_table_delete: ?*const @import("original_table_delete.zig").Binding = null,
    chart_title_presence: ?*const @import("chart_title_presence.zig").Request = null,
    picture_delete: ?*const @import("picture_delete.zig").Binding = null,
    drawing_outline_style: ?*const @import("drawing_outline_style.zig").Request = null,
    drawing_outline_width: ?*const @import("drawing_outline_width.zig").Request = null,
    drawing_color: ?*const @import("drawing_color.zig").Request = null,
    equation_color: ?*const @import("equation_color.zig").Request = null,
    equation_delete: ?*const @import("equation_delete.zig").Binding = null,
    drawing_delete: ?*const @import("drawing_delete.zig").Binding = null,
    chart_delete: ?*const @import("chart_delete.zig").Binding = null,
    chart_series_structure: ?*const @import("chart_series_structure_history.zig").Request = null,
    image_insert: ?*const @import("image_insert.zig").Request = null,
    picture_replace: ?*const @import("picture_replacement_current.zig").Request = null,
    picture_crop: ?*const @import("picture_crop_edit.zig").Request = null,
    note_delete: ?*const @import("note_delete.zig").Request = null,
    note_create: ?*const @import("note_create.zig").Request = null,
    control_insert: ?*const @import("control_insert.zig").Request = null,
    /// Written with the place of a removed field.
    field_place: ?*@import("../model/field_removal.zig").Place = null,
    paragraph_move: ?@import("paragraph_move.zig").Request = null,
    dutmal_kind: @import("dutmal_text_session.zig").Kind = .main_text,
};
pub const History = struct {
    allocator: std.mem.Allocator,
    source_pointer: [*]const u8,
    max_checkpoint_bytes: usize,
    stack: Stacks,
    owned: ?*@import("history_v2.zig").History = null,

    pub fn init(session: *const editor.Session, max_entries: usize, max_checkpoint_bytes: usize) !History {
        if (max_entries == 0 or max_checkpoint_bytes == 0) return error.LimitExceeded;
        _ = std.math.mul(usize, max_entries, max_checkpoint_bytes) catch return error.LimitExceeded;
        return .{ .allocator = session.allocator, .source_pointer = session.source.ptr, .max_checkpoint_bytes = max_checkpoint_bytes, .stack = try Stacks.init(session.allocator, max_entries) };
    }
    pub fn initV2(session: *editor.Session, options: @import("../model/history_policy.zig").Options) !History {
        const value = try @import("history_v2.zig").History.create(session.allocator, session, options);
        errdefer value.deinit();
        return .{ .allocator = session.allocator, .source_pointer = session.source.ptr, .max_checkpoint_bytes = value.stack.policy.max_checkpoint_bytes, .stack = try Stacks.init(session.allocator, 1), .owned = value };
    }
    pub fn revision(self: *const History) u32 {
        return if (self.owned) |h| h.stack.current.revision else self.stack.revision;
    }
    pub fn revisionCount(self: *const History) usize {
        return if (self.owned) |h| h.stack.revisionCount() else self.stack.revisionCount();
    }
    pub fn revisionAt(self: *const History, index: usize) ?u32 {
        return if (self.owned) |h| h.stack.revisionAt(index) else self.stack.revisionAt(index);
    }
    pub fn stats(self: *const History) @import("../model/history_stats.zig").Stats {
        const wire = @import("../model/history_stats.zig");
        return if (self.owned) |h| wire.v2(h) else wire.v1(self);
    }
    pub fn deinit(self: *History) void {
        if (self.owned) |h| h.deinit();
        self.stack.deinit();
        self.* = undefined;
    }
    pub fn ownsSession(self: *const History, session: *const editor.Session) bool {
        if (self.owned) |h| return h.ownsSession(session);
        return self.source_pointer == session.source.ptr and self.allocator.ptr == session.allocator.ptr and self.allocator.vtable == session.allocator.vtable;
    }
    fn bind(self: *const History, session: *const editor.Session) !void {
        if (self.source_pointer != session.source.ptr or self.allocator.ptr != session.allocator.ptr or self.allocator.vtable != session.allocator.vtable) return error.SourceBindingMismatch;
    }
    pub fn cellVerticalAlignmentBlock(self: *History, session: *editor.Session, a: std.mem.Allocator, witness: @import("cell_vertical_alignment_batch_plan.zig").Witness) !@import("cell_vertical_alignment_batch_plan.zig").Observation {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.cellVerticalAlignmentBlock(session, a, witness);
    }
    pub fn originalTableDefaultInsets(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, paragraph: usize) !@import("original_table_default_insets_history.zig").Observation {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.originalTableDefaultInsets(session, a, section, paragraph);
    }
    pub fn originalCellInsets(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, paragraph: usize) !@import("original_cell_insets_plan.zig").Observation {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.originalCellInsets(session, a, section, paragraph);
    }
    pub fn cellVerticalAlignment(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, paragraph: usize) !@import("cell_vertical_alignment_plan.zig").Observation {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.cellVerticalAlignment(session, a, section, paragraph);
    }
    pub fn pageRestartInventoryContext(self: *History, session: *editor.Session) !@import("page_restart_inventory.zig").Context {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.pageRestartInventoryContext(session);
    }
    pub fn pageRestartInventory(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize) ![]@import("page_restart_inventory.zig").Candidate {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.pageRestartInventory(session, a, section);
    }
    pub fn pageRestart(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, control: usize) !@import("page_restart_history.zig").Observation {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.pageRestart(session, a, section, control);
    }
    pub fn validatePictureCrop(self: *History, session: *editor.Session, request: @import("picture_crop_edit.zig").Request) !bool {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.validatePictureCrop(session, request);
    }
    pub fn pictureCrop(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, picture: u32) !@import("picture_crop_edit.zig").Observation {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.pictureCrop(session, a, section, picture);
    }
    pub fn capturePictureDelete(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("picture_delete.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.capturePictureDelete(session, a, section, node);
    }
    pub fn captureEquationDelete(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("equation_delete.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureEquationDelete(session, a, section, node);
    }
    pub fn captureDrawingOutlineColor(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_color.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureDrawingOutlineColor(session, a, section, node);
    }
    pub fn captureDrawingFillColor(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_color.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureDrawingFillColor(session, a, section, node);
    }
    pub fn captureDrawingOutlineWidth(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_outline_width.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureDrawingOutlineWidth(session, a, section, node);
    }
    pub fn captureDrawingOutlineStyle(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_outline_style.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureDrawingOutlineStyle(session, a, section, node);
    }
    pub fn captureDrawingDelete(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("drawing_delete.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureDrawingDelete(session, a, section, node);
    }
    pub fn captureTextboxInnerInsets(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("textbox_inner_insets.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureTextboxInnerInsets(session, a, section, node);
    }
    pub fn captureTableCaptionSide(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("table_caption_side.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureTableCaptionSide(session, a, section, node);
    }
    pub fn captureTableCaptionLateral(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, node: u32) !@import("table_caption_side.zig").Binding {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureTableCaptionLateral(session, a, section, node);
    }
    pub fn captureChartSeries(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartSeries(session, a, section, wrapper);
    }
    pub fn captureChartSeriesSelected(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize, selection: @import("chart_series_structure.zig").PlotSelection) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartSeriesSelected(session, a, section, wrapper, selection);
    }
    pub fn captureChartCategories(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartCategories(session, a, section, wrapper);
    }
    pub fn captureChartLineAreaGrouping(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartLineAreaGrouping(session, a, section, wrapper);
    }
    pub fn captureChartGrouping(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartGrouping(session, a, section, wrapper);
    }
    pub fn captureChartDirection(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartDirection(session, a, section, wrapper);
    }
    pub fn captureChartKind(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartKind(session, a, section, wrapper, .flat);
    }
    pub fn captureChartKind3D(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartKind(session, a, section, wrapper, .depth);
    }
    pub fn captureChartRightAxis(self: *History, session: *editor.Session, a: std.mem.Allocator, section: u32, wrapper: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartRightAxis(session, a, section, wrapper);
    }
    pub fn captureChartXYPoints(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize, idx: u32) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartXYPoints(session, a, section, wrapper, idx);
    }
    pub fn captureChartSeriesXY(self: *History, session: *editor.Session, a: std.mem.Allocator, section: usize, wrapper: usize) !@import("chart_series_structure_history.zig").Capture {
        const owned = self.owned orelse return error.HistoryProtocol2Required;
        return owned.captureChartSeriesXY(session, a, section, wrapper);
    }
    pub fn apply(self: *History, session: *editor.Session, command: Command) !bool {
        return self.applyBatch(session, &.{command});
    }
    pub fn applyBatch(self: *History, session: *editor.Session, commands: []const Command) !bool {
        errdefer if (session.formatting_batch) |context| context.invalidateSections();
        if (self.owned) |h| return h.applyBatch(session, commands);
        try self.bind(session);
        for (commands) |command| {
            if (command.picture_resize_anchor != null) return error.HistoryProtocol2Required;
            if (command.kind == .object_ranges or command.kind == .object_order or command.kind == .section_rewrite or command.kind == .note_delete or command.kind == .note_create or command.kind == .control_insert or command.kind == .field_remove or command.kind == .paragraph_move or command.kind == .document_text or command.kind == .insert_document or command.kind == .source_table_insert or command.kind == .equation_insert or command.kind == .chart_create or command.kind == .chart_delete or command.kind == .picture_delete or command.kind == .equation_delete or command.kind == .equation_color or command.kind == .drawing_color or command.kind == .drawing_outline_width or command.kind == .drawing_outline_style or command.kind == .drawing_delete or command.kind == .chart_title_presence or command.kind == .original_table_delete or command.kind == .table_caption_side or command.kind == .chart_series_structure or command.kind == .image_insert or command.kind == .picture_replace or command.kind == .picture_crop or command.kind == .bullet_definition or command.kind == .page_restart or command.kind == .page_settings or command.kind == .object_geometry or command.kind == .object_outer_margins or command.kind == .textbox_inner_insets or command.kind == .object_body_flow or command.kind == .named_field_create or command.kind == .hyperlink_insert or command.kind == .hyperlink_retarget or command.kind == .named_field_parameters or command.kind == .original_table_default_insets or command.kind == .created_table_default_insets or command.kind == .created_table_delete or command.kind == .original_cell_insets or command.kind == .cell_vertical_alignment or command.kind == .cell_vertical_alignment_block)
                return error.HistoryProtocol2Required;
        }
        for (commands) |command| if (command.break_before != null and command.kind != .split) return error.InvalidStructureCommand;
        var before = try checkpoints.capture(session, self.max_checkpoint_bytes);
        var transferred = false;
        defer if (!transferred) before.deinit();
        try self.stack.prepare();
        var changed = false;
        const property_batch = commands.len > 1 and for (commands) |command| {
            if (command.kind != .character_properties) break false;
        } else true;
        changed = applySequence(session, commands, property_batch) catch |err| {
            try before.rollback(session);
            return err;
        };
        if (!changed) {
            session.display_resource_trusted = false;
            return false;
        }
        if (property_batch or session.formatting_batch != null or hasIndependent(commands)) {
            const saved = session.save() catch |err| {
                try before.rollback(session);
                return err;
            };
            session.allocator.free(saved);
        }
        _ = checkpoints.size(session, self.max_checkpoint_bytes) catch |err| {
            try before.rollback(session);
            return err;
        };
        @import("display_resource_generation.zig").afterCommands(session, commands, true);
        self.stack.commit(before);
        transferred = true;
        return true;
    }
    /// V2 leaves all rollback to the common transaction owner. Never roll back twice.
    pub fn applyCommandsUnchecked(session: *editor.Session, commands: []const Command, limit: usize) !bool {
        errdefer if (session.formatting_batch) |context| context.invalidateSections();
        for (commands) |command| if (command.kind == .document_text and commands.len != 1) return error.InvalidDocumentTextCommand;
        for (commands) |command| if (command.break_before != null and command.kind != .split) return error.InvalidStructureCommand;
        var changed = false;
        const property_batch = commands.len > 1 and for (commands) |command| {
            if (command.kind != .character_properties) break false;
        } else true;
        changed = try applySequence(session, commands, property_batch);
        if (changed and (property_batch or session.formatting_batch != null or hasIndependent(commands))) {
            const saved = try session.save();
            session.allocator.free(saved);
        }
        if (changed) _ = try checkpoints.size(session, limit);
        @import("display_resource_generation.zig").afterCommands(session, commands, changed);
        return changed;
    }
    fn hasIndependent(commands: []const Command) bool {
        for (commands) |command| if (command.kind == .independent_text or command.kind == .document_text) return true;
        return false;
    }
    fn applySequence(session: *editor.Session, commands: []const Command, property_batch: bool) !bool {
        var changed = false;
        var font_cache: @import("../model/batch_font_lookup.zig").Cache = .{};
        var splits: usize = 0;
        for (commands) |command| splits += @intFromBool(command.kind == .split or command.kind == .split_anchored);
        session.split_checks_deferred = splits > 1;
        defer session.split_checks_deferred = false;
        var index: usize = 0;
        while (index < commands.len) {
            if (commands[index].kind == .independent_text) {
                var end = index + 1;
                while (end < commands.len and commands[end].kind == .independent_text) end += 1;
                font_cache.clear();
                changed = (try @import("independent_text_session.zig").applyBatch(session, commands[index..end], &font_cache)) or changed;
                index = end;
            } else {
                changed = (try (if (property_batch) applyDeferredProperty(session, commands[index]) else applyCommand(session, commands[index], &font_cache))) or changed;
                index += 1;
            }
        }
        if (session.split_checks_deferred) session.allocator.free(try session.save());
        return changed;
    }
    fn applyDeferredProperty(session: *editor.Session, command: Command) !bool {
        if (command.inserted.len != 0) return error.InvalidFormatCommand;
        const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
        return @import("character_property_session.zig").applyDeferredSave(session, command.section, command.paragraph, command.start, end, command.character_properties);
    }
    fn applyCommand(session: *editor.Session, command: Command, font_cache: *@import("../model/batch_font_lookup.zig").Cache) !bool {
        switch (command.kind) {
            .character_font_name, .character_properties, .format, .paragraph_format, .paragraph_style, .paragraph_alignment, .paragraph_bullet, .paragraph_flags, .paragraph_border_fill, .paragraph_margins, .paragraph_spacing, .paragraph_shape => {},
            else => {
                font_cache.clear();
                // Text and paragraphs that a formatting batch has read change here.
                if (session.formatting_batch) |context| context.invalidateSections();
            },
        }
        return switch (command.kind) {
            .object_ranges, .insert_document, .source_table_insert, .equation_insert, .chart_create, .chart_delete, .picture_delete, .equation_delete, .equation_color, .drawing_color, .drawing_outline_width, .drawing_outline_style, .drawing_delete, .chart_title_presence, .original_table_delete, .table_caption_side, .chart_series_structure, .image_insert, .picture_replace, .picture_crop, .note_delete, .note_create, .control_insert, .field_remove, .paragraph_move, .original_table_default_insets, .original_cell_insets, .cell_vertical_alignment, .cell_vertical_alignment_block => error.InvalidInsertDocumentBatch,
            .independent_text => error.InvalidIndependentTextCommand,
            .document_text => block: {
                if (command.break_before != null or command.section != 0 or command.paragraph != 0 or command.start != 0 or
                    command.deleted != 0 or command.inserted.len != 0) return error.InvalidDocumentTextCommand;
                break :block try @import("document_replace_all.zig").applyWithinHistory(session, command.document_text_intent orelse return error.InvalidDocumentTextCommand);
            },
            .source_table_grid => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidSourceTableGridCommand;
                break :block try @import("source_table_grid_session.zig").apply(session, .{ .section = command.section, .node = command.source_grid_node, .expected_rows = command.source_grid_expected_rows, .expected_columns = command.source_grid_expected_columns, .action = command.source_grid_action });
            },
            .source_table_cell_split => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidSourceTableGridCommand;
                break :block try @import("source_table_grid_session.zig").split(session, .{
                    .section = command.section,
                    .node = command.source_grid_node,
                    .expected_rows = command.source_grid_expected_rows,
                    .expected_columns = command.source_grid_expected_columns,
                    .options = command.source_split_options orelse return error.InvalidSourceTableSplit,
                });
            },
            .source_table_cell_merge => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidSourceTableGridCommand;
                break :block try @import("source_table_grid_session.zig").merge(session, .{
                    .section = command.section,
                    .node = command.source_grid_node,
                    .expected_rows = command.source_grid_expected_rows,
                    .expected_columns = command.source_grid_expected_columns,
                    .rectangle = command.source_merge_rectangle orelse return error.InvalidSourceTableMergeRectangle,
                });
            },
            .splice_created_cell => block: {
                const end = try std.math.add(u32, command.start, command.deleted);
                break :block try @import("created_cell_typing_session.zig").apply(session, .{ .section = command.section, .identity = command.created_table_identity, .row = command.created_cell[0], .column = command.created_cell[1], .start = command.start, .end = end, .text = command.inserted, .insertion = if (command.created_cell_insertion) |value| value.* else .{} });
            },
            .created_cell_text => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidCreatedTableCommand;
                break :block try @import("created_cell_text_session.zig").set(session, command.section, command.created_table_identity, command.created_cell[0], command.created_cell[1], command.inserted);
            },
            .created_table_default_insets => block: {
                const request = command.created_table_default_insets orelse return error.InvalidCreatedTableCommand;
                if (command.section != request.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                    return error.InvalidCreatedTableCommand;
                break :block try @import("created_cell_properties_session.zig").applyTableDefaults(session, request.*);
            },
            .created_cell_properties => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCreatedTableCommand;
                const request = command.created_cell_properties orelse return error.InvalidCreatedTableCommand;
                if (command.section != request.address.section) return error.InvalidCreatedTableCommand;
                break :block try session.editCreatedCellProperties(request.*);
            },
            .created_table_delete => block: {
                const binding = command.created_table_delete orelse return error.InvalidCreatedTableDeleteRequest;
                if (command.section != binding.section or command.paragraph != 0 or command.start != 0 or command.deleted != 0 or command.inserted.len != 0 or command.break_before != null)
                    return error.InvalidCreatedTableDeleteRequest;
                break :block try @import("created_table_delete_session.zig").apply(session, binding.*);
            },
            .created_table_grid => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCreatedTableCommand;
                break :block try @import("created_table_grid_session.zig").apply(session, command.section, command.created_table_identity, command.created_grid);
            },
            .created_table_stage => block: {
                if (command.deleted != 0 or command.inserted.len != 0) return error.InvalidCreatedTableCommand;
                break :block try @import("created_table_session.zig").stage(session, command.section, command.paragraph, command.start, command.created_table orelse return error.InvalidCreatedTableCommand);
            },
            .character_font_name => block: {
                if (command.inserted.len != 0) return error.InvalidFormatCommand;
                const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
                break :block try session.setCharacterFontNameScoped(command.section, command.paragraph, command.start, end, command.font_language, command.font_name, font_cache);
            },
            .formula_definition => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidFormulaDefinitionCommand;
                break :block try session.setFormulaDefinition(command.section, command.begin_element, command.inserted);
            },
            .formula_result_override => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidFormulaResultCommand;
                break :block try session.setManualFormulaResult(command.section, command.begin_element, command.inserted);
            },
            .formula_result_splice => try session.spliceManualFormulaResult(command.section, command.begin_element, command.start, command.deleted, command.inserted),
            .character_properties => block: {
                if (command.inserted.len != 0) return error.InvalidFormatCommand;
                const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
                break :block try session.setCharacterProperties(command.section, command.paragraph, command.start, end, command.character_properties);
            },
            .paragraph_spacing => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try session.setParagraphSpacing(command.section, command.paragraph, command.paragraph_spacing);
            },
            .paragraph_shape => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try @import("paragraph_shape_change.zig").apply(session, command.section, command.paragraph, command.paragraph_shape);
            },
            .paragraph_border_fill => blk: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :blk try @import("paragraph_border_fill_session.zig").apply(session, command.section, command.paragraph, command.paragraph_border_fill, command.paragraph_flags);
            },
            .paragraph_bullet => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try @import("paragraph_bullet_session.zig").apply(session, command.section, command.paragraph, command.paragraph_bullet);
            },
            .paragraph_flags => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try @import("paragraph_flags_session.zig").apply(session, command.section, command.paragraph, command.paragraph_flags);
            },
            .paragraph_margins => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try session.setParagraphMargins(command.section, command.paragraph, command.paragraph_margins);
            },
            .paragraph_alignment => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try session.setParagraphAlignment(command.section, command.paragraph, command.paragraph_alignment);
            },
            .paragraph_style => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try session.setParagraphStyle(command.section, command.paragraph, command.paragraph_style);
            },
            .paragraph_format => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidParagraphFormatCommand;
                break :block try session.setParagraphFormat(command.section, command.paragraph, command.paragraph_shape_id);
            },
            .cell_styles => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCellStyleCommand;
                break :block try session.setCellStyles(command.cell_styles);
            },
            .cell_fills => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCellFillCommand;
                break :block try session.setCellFills(command.cell_fills);
            },
            .cell_borders => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCellBorderCommand;
                break :block try session.applyCellBorders(command.cell_borders);
            },
            .cell_border => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCellBorderCommand;
                break :block try session.setCellBorder(command.section, command.table_node, command.list_node, command.cell_border_edges, command.cell_border_style, command.cell_border_width, command.cell_border_color);
            },
            .cell_background => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCellBackgroundCommand;
                break :block try session.setCellBackground(command.section, command.table_node, command.list_node, command.cell_background_color);
            },
            .cell_size => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidCellSizeCommand;
                break :block try session.setCellSizeForList(command.section, command.list_node, command.cell_size);
            },
            .picture_dimensions => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidPictureDimensionCommand;
                break :block try session.setPictureDimensions(command.section, command.picture_node, command.picture_dimensions);
            },
            .form_radio_select => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidFormStateCommand;
                break :block try session.selectRadioButton(command.section, command.form_node);
            },
            .form_text => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidFormTextCommand;
                break :block try session.setFormText(command.section, command.form_node, command.inserted);
            },
            .check_box_state => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidFormStateCommand;
                break :block try session.setCheckBoxState(command.section, command.form_node, command.checkbox_state);
            },
            .dutmal_text => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidDutmalTextCommand;
                break :block try session.setDutmalText(command.section, command.dutmal_node, command.dutmal_kind, command.inserted);
            },
            .equation_script => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidEquationScriptCommand;
                break :block try session.setEquation(command.section, command.equation_node, command.inserted, command.equation_box);
            },
            .picture_resize => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidPictureResizeCommand;
                break :block if (command.picture_resize_anchor) |intent| try session.resizePictureAnchored(command.section, command.picture_node, command.picture_size, intent) else try session.resizePicture(command.section, command.picture_node, command.picture_size);
            },
            .format => block: {
                if (command.inserted.len != 0) return error.InvalidFormatCommand;
                const end = std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition;
                break :block try session.setCharacterFormat(command.section, command.paragraph, command.start, end, command.char_shape_id);
            },
            .plain => try session.splice(command.section, command.paragraph, command.start, command.deleted, command.inserted),
            .chart_numeric_point, .chart_point => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidChartPointCommand;
                break :block if (command.kind == .chart_point) try session.setChartPoint(command.section, command.chart_node, command.chart_point, command.inserted) else try session.setChartNumericPoint(command.section, command.chart_node, command.chart_point, command.inserted);
            },
            .chart_points => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidChartPointCommand;
                break :block try session.setChartPoints(command.section, command.chart_node, command.chart_points);
            },
            .chart_series_text => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidChartSeriesTextCommand;
                break :block try session.setChartSeriesText(command.section, command.chart_node, command.chart_text, command.inserted);
            },
            .chart_rich_text => block: {
                if (command.start != 0 or command.deleted != 0) return error.InvalidChartRichTextCommand;
                break :block try session.setChartRichText(command.section, command.chart_node, command.chart_text, command.inserted);
            },
            .anchored => try session.spliceAnchored(command.section, command.paragraph, command.start, command.deleted, command.inserted),
            .named_field_parameters => try @import("named_field_parameters.zig").apply(
                session,
                command.section,
                command.paragraph,
                command.begin_element,
                command.expected_field_name,
                (command.field_parameters orelse return error.InvalidNamedFieldParametersCommand).*,
            ),
            .bullet_definition, .page_restart, .page_settings, .object_geometry, .object_order, .section_rewrite, .object_outer_margins, .textbox_inner_insets, .object_body_flow => return error.HistoryProtocol2Required,
            .hyperlink_insert => try @import("named_field_create.zig").applyField(
                session,
                command.section,
                command.paragraph,
                command.start,
                std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition,
                command.expected_field_creation_text,
                .{ .hyperlink = command.inserted },
            ),
            .hyperlink_retarget => try @import("hyperlink_edit.zig").retarget(
                session,
                command.section,
                command.paragraph,
                command.hyperlink_target orelse return error.InvalidHyperlinkTarget,
                command.inserted,
            ),
            .named_field_create => try @import("named_field_create.zig").apply(
                session,
                command.section,
                command.paragraph,
                command.start,
                std.math.add(u32, command.start, command.deleted) catch return error.InvalidTextPosition,
                command.expected_field_creation_text,
                command.inserted,
                command.field_creation_parameters,
            ),
            .named_field_rename => try @import("named_field_rename.zig").apply(
                session,
                command.section,
                command.paragraph,
                command.begin_element,
                command.expected_field_name,
                command.inserted,
            ),
            .field => try session.spliceFieldLabel(command.section, command.paragraph, command.begin_element, command.start, command.deleted, command.inserted),
            .split, .split_anchored => block: {
                if (command.inserted.len != 0) return error.InvalidStructureCommand;
                if (command.kind == .split_anchored) break :block try session.splitParagraphAnchored(command.section, command.paragraph, command.start, command.deleted);
                if (command.break_before) |intent| break :block try session.splitParagraphWithBreak(command.section, command.paragraph, command.start, command.deleted, intent);
                break :block try session.splitParagraph(command.section, command.paragraph, command.start, command.deleted);
            },
            .merge => block: {
                if (command.start != 0 or command.deleted != 0 or command.inserted.len != 0) return error.InvalidStructureCommand;
                break :block if (command.right_paragraph) |right| try session.mergeParagraphPair(command.section, command.paragraph, right) else try session.mergeParagraph(command.section, command.paragraph);
            },
        };
    }
    pub fn undo(self: *History, session: *editor.Session) !bool {
        if (self.owned) |h| return h.undo(session);
        try self.bind(session);
        return self.stack.move(false, session, exchange);
    }
    pub fn redo(self: *History, session: *editor.Session) !bool {
        if (self.owned) |h| return h.redo(session);
        try self.bind(session);
        return self.stack.move(true, session, exchange);
    }
};
fn release(checkpoint: *checkpoints.Checkpoint) void {
    checkpoint.deinit();
}
fn exchange(checkpoint: *checkpoints.Checkpoint, session: *editor.Session) !void {
    try checkpoint.exchange(session);
}
