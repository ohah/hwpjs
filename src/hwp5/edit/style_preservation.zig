//! Experimental proof: one editable model with an immutable HWP5 sidecar.
//! Controlled style references and plain-text splices; no layout engine.
const std = @import("std");
const page_border = @import("../../model/page_border.zig");
const Source = @import("../text_source.zig").Source;
const projection = @import("../model_projection.zig");
const model = @import("../../model/document.zig");
const framing = @import("../record.zig");
const Header = @import("../body/paragraph_header.zig").Header;
const Tag = @import("../body/reader.zig").Tag;
const cfb = @import("../../cfb/reader.zig");
pub const TextSplice = @import("plain_text.zig").Splice;
pub const CharacterFormat = @import("character_format.zig").Edit;
const max_bytes = 64 * 1024 * 1024;
const max_stream = 32 * 1024 * 1024;
const created_table_limits: @import("created_table_records.zig").Limits = .{ .max_cells = 100000, .max_bytes = max_stream };

pub const ParagraphInfo = struct { source_node: ?u32, parent_node: ?u32, style_id: u8 };
pub const Command = union(enum) {
    edit_equation_script: @import("equation_script_edit.zig").Request,
    edit_equation_color: @import("equation_script_edit.zig").ColorRequest,
    delete_created_table: @import("table_delete_created_session.zig").Observation,
    delete_table: @import("table_delete_session.zig").Observation,
    delete_drawing: @import("drawing_delete_session.zig").Observation,
    delete_picture: @import("picture_delete_session.zig").Observation,
    delete_equation: @import("equation_delete_session.zig").Observation,
    delete_chart: @import("../chart/delete_request.zig").Request,
    edit_chart_series_structure: @import("../chart/series_structure.zig").Request,
    edit_chart_category_structure: @import("../chart/category_structure.zig").Request,
    edit_chart_point_structure: @import("../chart/point_structure.zig").Request,
    edit_chart_literals: @import("../chart/literal_edit_request.zig").Request,
    insert_image: @import("image_create_request.zig").Request,
    insert_created_cell_image: @import("image_created_cell.zig").Request,
    replace_picture: @import("picture_replacement_current.zig").Request,
    insert_chart: @import("../chart/create_request.zig").Request,
    insert_created_cell_chart: @import("../chart/create_request.zig").CreatedCellRequest,
    delete_note: @import("note_create_session.zig").DeleteRequest,
    replace_object_ranges: @import("object_range_delete.zig").Request,
    insert_note: @import("note_create_session.zig").Request,
    insert_control: @import("note_create_session.zig").ControlRequest,
    remove_field: @import("note_create_session.zig").FieldRemoval,
    move_paragraphs: @import("paragraph_move_session.zig").Request,
    insert_document: @import("document_insert_session.zig").Request,
    insert_equation: @import("equation_create_request.zig").Request,
    insert_created_cell_equation: @import("equation_create_request.zig").CreatedCellRequest,
    stage_table: @import("created_table_stage.zig").Edit,
    set_created_cell_text: @import("created_cell_text.zig").Edit,
    splice_created_cell: @import("../../model/created_cell_typing.zig").Edit,
    edit_created_table_grid: @import("created_table_grid_session.zig").Edit,
    set_created_table_default_insets: Session.CreatedTableDefaultInsetsRequest,
    edit_created_cell_properties: @import("../../model/created_cell_properties_values.zig").Request,
    split_source_table_cell: @import("source_table_cell_split_service.zig").Edit,
    edit_source_table_grid: @import("source_table_grid_session.zig").Edit,
    splice_current_paragraph: @import("current_paragraph_edit.zig").Splice,
    set_style: struct { section: usize, paragraph: usize, style_id: u8 },
    insert_text: struct { section: usize, paragraph: usize, utf8: []const u8 },
    delete_paragraph: struct { section: usize, paragraph: usize },
    splice_text: TextSplice,
    splice_independent_text: []const @import("independent_text_session.zig").Group,
    splice_document_text: []const @import("document_text_session.zig").Group,
    set_character_format: CharacterFormat,
    set_character_properties: @import("character_property_apply.zig").Edit,
    set_character_grouped_insertion: @import("character_property_apply.zig").GroupEdit,
    set_character_font_name: struct { section: usize, paragraph: usize, start_unit: u32, end_unit: u32, language: @import("../../model/character_fonts.zig").Language, name: []const u8 },
    split_paragraph: @import("structure_session.zig").Split,
    merge_paragraph: @import("merge_session.zig").Merge,
    set_cell_size: @import("table_cell_size_values.zig").Edit,
    set_cell_background: @import("cell_background_values.zig").Edit,
    set_cell_border: @import("cell_border_values.zig").Edit,
    /// Borrowed for synchronous apply; history retains owned checkpoints only.
    set_cell_borders: []const @import("cell_border_values.zig").Edit,
    set_cell_fills: []const @import("h5cell_fill_batch.zig").Request,
    set_cell_styles: []const @import("h5cell_style_batch.zig").Request,
    set_picture_current_size: @import("picture_current_size_values.zig").Edit,
    resize_picture: @import("picture_resize_values.zig").Edit,
    set_picture_crop: @import("picture_crop.zig").Request,
    resize_picture_anchored: @import("picture_anchored_resize.zig").Request,
    set_paragraph_format: @import("paragraph_format.zig").Edit,
    set_paragraph_style: struct { section: usize, paragraph: usize, value: @import("../../model/formatting_patch.zig").ResetResources },
    set_paragraph_bullet: struct { section: usize, paragraph: usize, value: @import("../../model/formatting_patch.zig").Bullet },
    edit_object_geometry: *const @import("../../model/object_geometry.zig").Request,
    edit_object_order: *const @import("../../model/object_order.zig").Request,
    rewrite_section: *const @import("../../model/section_rewrite.zig").Request,
    edit_object_outer_margins: @import("object_outer_margins.zig").Request,
    edit_object_vertical_margins: @import("object_outer_margins.zig").Request,
    edit_drawing_fill_color: @import("drawing_outline_color.zig").Request,
    edit_drawing_outline_style: @import("drawing_outline_color.zig").StyleRequest,
    edit_drawing_outline_width: @import("drawing_outline_color.zig").WidthRequest,
    edit_drawing_outline_color: @import("drawing_outline_color.zig").Request,
    edit_table_caption_side: @import("table_caption_side.zig").Request,
    edit_textbox_inner_insets: @import("textbox_inner_insets.zig").Request,
    edit_textbox_body_flow: @import("textbox_body_flow.zig").Request,
    set_cell_vertical_alignment: @import("cell_vertical_alignment_plan.zig").Request,
    set_cell_vertical_alignment_block: @import("cell_vertical_alignment_batch_plan.zig").Request,
    edit_page_restart: @import("page_restart_history.zig").Request,
    edit_page_settings: *const @import("page_settings_types.zig").Request,
    edit_bullet_definition: @import("../../model/paragraph_bullet_definition.zig").Request,
    set_paragraph_alignment: struct { section: usize, paragraph: usize, alignment: u32 },
    set_paragraph_border_fill: struct { section: usize, paragraph: usize, patch: @import("../../model/border_fill_patch.zig").Patch, flags: @import("../../model/paragraph_flags.zig").Patch = .{} },
    set_paragraph_flags: struct { section: usize, paragraph: usize, flags: @import("../../model/paragraph_flags.zig").Patch },
    set_paragraph_margins: struct { section: usize, paragraph: usize, margins: model.ParagraphMarginPatch },
    set_paragraph_spacing: struct { section: usize, paragraph: usize, spacing: model.ParagraphSpacing },
    insert_web_hyperlink: @import("hyperlink_insert.zig").Request,
    retarget_web_hyperlink: @import("hyperlink_retarget.zig").Request,
    set_formula_definition: @import("formula_definition.zig").Edit,
    set_form_text: @import("form_text_apply.zig").Edit,
    set_form_choice: @import("form_choice_apply.zig").Edit,
    select_form_radio: @import("form_radio_apply.zig").Edit,
    set_cell_insets: @import("cell_insets_plan.zig").Request,
    set_table_default_insets: @import("table_default_insets_plan.zig").Request,
};
pub const SaveOptions = struct {
    /// Byte-preservation experiments only; does not certify Hancom layout.
    allow_stale_layout: bool = false,
    /// Trusted internal host measurement. Never a public caller certification.
    strict_layout: ?@import("strict_plain_layout.zig").Request = null,
    max_output_bytes: usize = max_bytes,
};
pub const Saved = struct { bytes: []u8, layout_requires_reflow: bool };
pub const Checkpoint = @import("table_checkpoint.zig").Checkpoint;

// Allocated once; the public opaque pointer prevents direct model/sidecar writes.
const State = struct {
    chart_resources: @import("../chart/created_resources.zig").Values = .{},
    cell_backgrounds: @import("cell_background_values.zig").Values = .{},
    formatting_batch: ?*FormattingBatch = null,
    live_text: ?@import("live_text_backing.zig").Backing = null,
    live_incarnation: u64 = 0,
    live_totals: @import("live_text_backing.zig").Counters = .{},
    strict_layout_serial: u64 = 0,
    strict_layout_lease: ?*@import("strict_plain_layout.zig").Lease = null,
    history_epoch: ?@import("../../model/history_mutation_epoch.zig").Barrier = null,
    history_poison_observer: ?*bool = null,
    allocator: std.mem.Allocator,
    source: Source,
    has_source_rebases: bool = false,
    original_decoded: [][]u8,
    /// Room for the views of every section. Undo can leave fewer sections than there is room for.
    views: Views,
    decoded: [][]u8,
    document: model.Document,
    created_tables: []@import("created_table_values.zig").Values,
    original_style_offsets: [][]usize,
    style_offsets: [][]usize,
    style_count: usize,
    char_count: usize,
    para_count: usize,
    /// Shapes of the file. A document put in brings more, see refreshSourceViews.
    original_char_count: usize,
    original_para_count: usize,
    border_count: usize,
    memo_shape_count: usize,
    observed_docinfo: ?@import("observed_docinfo.zig").Diagnostics = null,

    const Views = struct {
        decoded: [][]u8,
        style_offsets: [][]usize,
        fn init(a: std.mem.Allocator, count: usize) !Views {
            const decoded = try a.alloc([]u8, count);
            errdefer a.free(decoded);
            return .{ .decoded = decoded, .style_offsets = try a.alloc([]usize, count) };
        }
        fn deinit(self: Views, a: std.mem.Allocator) void {
            a.free(self.decoded);
            a.free(self.style_offsets);
        }
    };
    fn useViews(self: *State, views: Views) void {
        self.views = views;
        self.decoded = &.{};
        self.refreshSourceViews();
    }
    // Views never own source bytes. A restored model carries its exact source basis.
    fn refreshSourceViews(self: *State) void {
        self.has_source_rebases = false;
        // A private copy of the state has views of its own. They already have the right length.
        if (self.decoded.len != self.document.sections.len) {
            self.decoded = self.views.decoded[0..self.document.sections.len];
            self.style_offsets = self.views.style_offsets[0..self.document.sections.len];
        }
        self.char_count = self.original_char_count;
        self.para_count = self.original_para_count;
        if (self.chart_resources.docinfo) |bytes| if (shapeCounts(bytes, self.source.header.version())) |counts| {
            self.char_count = counts[0];
            self.para_count = counts[1];
        };
        for (self.document.sections, 0..) |section, i| {
            if (section.rebased_source != null) self.has_source_rebases = true;
            self.decoded[i] = if (section.rebased_source) |basis| basis.bytes else self.original_decoded[i];
            self.style_offsets[i] = if (section.rebased_source) |basis| basis.style_offsets else self.original_style_offsets[i];
        }
    }

    /// Character and paragraph shapes that this DocInfo holds.
    fn shapeCounts(bytes: []const u8, version: @import("../version.zig").Version) ?[2]usize {
        var it = framing.Iterator.init(bytes, .{});
        while (it.next() catch null) |record| {
            if (record.tag != 17) continue;
            const mapping = @import("../docinfo/id_mappings.zig").IdMappings.parse(record.payload, version) catch return null;
            const characters = std.math.cast(usize, mapping.get(.char_shape) orelse return null) orelse return null;
            return .{ characters, std.math.cast(usize, mapping.get(.para_shape) orelse return null) orelse return null };
        }
        return null;
    }

    fn deinit(self: *State) void {
        const a = self.allocator;
        if (self.strict_layout_lease) |lease| lease.close();
        if (self.live_text) |*backing| backing.deinit();
        for (self.original_style_offsets) |offsets| a.free(offsets);
        a.free(self.original_style_offsets);
        self.cell_backgrounds.deinit(a);
        self.chart_resources.deinit(a);
        self.document.deinit(a);
        for (self.created_tables) |*tables| tables.deinit(a);
        a.free(self.created_tables);
        for (self.original_decoded) |bytes| a.free(bytes);
        a.free(self.original_decoded);
        self.views.deinit(a);
        self.source.deinit();
    }
};

/// Request-only original-input preparation. History remains the transaction owner.
/// This is not a replacement for the pending resource/paragraph COW journal.
pub const FormattingBatch = struct {
    original_info: ?[]u8 = null,
    characters: @import("character_property_apply.zig").Context = .{},
    docinfo_decodes: usize = 0,
    grouped_work: @import("character_property_apply.zig").Work = if (@import("builtin").is_test) .{} else {},
    grouped_source: ?[]const []u8 = null,
    grouped_version: u32 = 0,
    grouped_excluded_section: ?usize = null,
    pub fn deinit(self: *FormattingBatch, a: std.mem.Allocator) void {
        self.characters.deinit(a);
        if (self.original_info) |bytes| a.free(bytes);
        self.* = .{};
    }
};

pub const Session = opaque {
    fn formattingDocument(self: *const Session) model.Document {
        const state = self.stateConst();
        var current = state.document;
        if (state.formatting_batch) |context| current.character_resources = @constCast(context.characters.entries(&state.document));
        return current;
    }
    pub fn finishFormattingBatch(self: *Session) !void {
        const state = self.getState();
        const context = state.formatting_batch orelse return;
        errdefer context.characters.abort(state.allocator);
        if (context.characters.disabled or context.characters.installed or !context.characters.changed) return;
        const info = context.original_info orelse return error.FormattingBatchNotPrepared;
        const current = self.formattingDocument();
        const verified = try @import("resource_docinfo.zig").writeBatch(state.allocator, info, state.source.header.version(), &current, state.para_count, state.char_count, max_stream);
        defer state.allocator.free(verified);
        try context.characters.install(state.allocator, &state.document);
        context.characters.final_flushes += 1;
    }
    pub fn beginFormattingBatch(self: *Session, context: *FormattingBatch) !void {
        if (self.getState().formatting_batch != null) return error.FormattingBatchAlreadyActive;
        self.getState().formatting_batch = context;
    }
    pub fn endFormattingBatch(self: *Session, context: *FormattingBatch) void {
        const state = self.getState();
        if (state.formatting_batch == context) state.formatting_batch = null;
        context.deinit(state.allocator);
    }
    fn originalInfo(self: *Session) !struct { bytes: []const u8, owned: bool } {
        const state = self.getState();
        if (state.formatting_batch) |context| {
            if (context.original_info == null) {
                context.original_info = if (state.chart_resources.docinfo) |bytes| try state.allocator.dupe(u8, bytes) else try state.source.decodeDocInfo(state.allocator, max_stream);
                context.docinfo_decodes += 1;
            }
            return .{ .bytes = context.original_info.?, .owned = false };
        }
        return .{ .bytes = if (state.chart_resources.docinfo) |bytes| try state.allocator.dupe(u8, bytes) else try state.source.decodeDocInfo(state.allocator, max_stream), .owned = true };
    }

    /// 기존 WASM open 내부 전용 관리 연결. 모델/포인터를 외부에 내보내지 않는다.
    pub fn enableHistoryDelta(self: *Session) void {
        if (self.getState().history_epoch == null) self.getState().history_epoch = .{ .binding = .{ .document = @intFromPtr(self), .generation = 1, .owner = @intFromPtr(self) } };
    }
    pub fn historyTransactionActive(self: *const Session) bool {
        return if (self.stateConst().history_epoch) |b| b.active else false;
    }
    pub fn historyDeltaEnabled(self: *const Session) bool {
        return self.stateConst().history_epoch != null;
    }
    pub fn historyTicket(self: *const Session) !@import("../../model/history_mutation_epoch.zig").Ticket {
        const b = self.stateConst().history_epoch orelse return error.HistoryDeltaCoverageIncomplete;
        if (b.poisoned) return error.HistoryMutationUncertain;
        return b.ticket();
    }
    pub fn beginHistoryTransaction(self: *Session, ticket: @import("../../model/history_mutation_epoch.zig").Ticket) !void {
        self.invalidateStrictLayout();
        const b = &self.getState().history_epoch.?;
        try b.begin(ticket);
    }
    pub fn finishHistoryTransaction(self: *Session, wrote: bool) void {
        const b = &self.getState().history_epoch.?;
        if (wrote) b.finish() else b.cancelBeforeWrite();
    }
    /// Session이 poison 권위다. 등록된 History의 기존 stats flag도 즉시 sticky 전파한다.
    pub fn poisonHistoryTransaction(self: *Session) void {
        self.invalidateStrictLayout();
        const state = self.getState();
        state.history_epoch.?.uncertain();
        if (state.history_poison_observer) |flag| flag.* = true;
    }
    pub fn registerHistoryPoisonObserver(self: *Session, flag: *bool) !void {
        const state = self.getState();
        if (state.history_epoch == null) return error.HistoryDeltaCoverageIncomplete;
        if (state.history_poison_observer != null) return error.HistoryAlreadyEnabled;
        if (state.history_epoch.?.poisoned) {
            flag.* = true;
            return error.HistoryMutationUncertain;
        }
        flag.* = false;
        state.history_poison_observer = flag;
    }
    pub fn unregisterHistoryPoisonObserver(self: *Session, flag: *bool) void {
        const state = self.getState();
        if (state.history_poison_observer) |current| {
            if (current == flag) state.history_poison_observer = null;
        }
    }
    fn externalHistoryBegin(self: *Session) !?*Checkpoint {
        const state = self.getState();
        if (state.history_epoch == null or state.history_epoch.?.active) return null;
        const ticket = try self.historyTicket();
        const before = try self.createCheckpoint(max_bytes);
        errdefer before.deinit();
        try self.beginHistoryTransaction(ticket);
        return before;
    }
    fn externalHistoryEnd(self: *Session, before: ?*Checkpoint, failure: ?anyerror) !void {
        if (before) |snapshot| {
            defer snapshot.deinit();
            const same = self.matchesCheckpoint(snapshot) catch {
                self.poisonHistoryTransaction();
                return error.MutationUncertain;
            };
            if (failure != null and !same) {
                self.rollbackHistoryCheckpointBody(snapshot) catch {
                    self.poisonHistoryTransaction();
                    return error.MutationUncertain;
                };
                self.finishHistoryTransaction(true);
            } else self.finishHistoryTransaction(!same);
        }
        if (failure) |err| return err;
    }
    fn historyDeltaFallback(comptime reason: []const u8) ?@import("history_text_journal.zig").Prepared {
        if (comptime @import("builtin").is_test) std.debug.print("\nHWP5 delta 제외 이유={s}\n", .{reason});
        return null;
    }
    pub fn prepareHistoryTextDelta(self: *Session, storage: std.mem.Allocator, command: Command, limit: usize) !?@import("history_text_journal.zig").Prepared {
        const state = self.getState();
        if (state.history_epoch == null or !state.history_epoch.?.active) return error.MutationInProgress;
        const edit: TextSplice = switch (command) {
            .splice_text => |v| v,
            .splice_current_paragraph => |v| switch (v.reference) {
                .created_cell => return historyDeltaFallback("생성 셀은 기존 bridge"),
                .source => |ref| blk: {
                    if (ref.section != v.section) return error.SourceBindingMismatch;
                    if (v.section >= state.document.sections.len) return error.InvalidSection;
                    const index = resolve: {
                        if (state.live_text) |backing| {
                            if (backing.section == v.section and ref.host == .original_node and ref.host.original_node == backing.source_node) break :resolve backing.paragraph;
                            try self.materializeLiveText();
                        }
                        const resolved = try @import("created_table_anchor.zig").resolve(state.allocator, &state.document.sections[v.section], .{ .host = ref.host, .unit = 0 });
                        state.live_totals.source_copy_units += state.document.sections[v.section].paragraphs[resolved].declared_units;
                        break :resolve resolved;
                    };
                    break :blk .{ .section = v.section, .paragraph = index, .start_unit = v.start_unit, .end_unit = v.end_unit, .utf8 = v.utf8 };
                },
            },
            else => {
                try self.materializeLiveText();
                return historyDeltaFallback("텍스트 외 명령은 기존 bridge");
            },
        };
        if (edit.section >= state.document.sections.len) return error.InvalidSection;
        if (edit.paragraph >= state.document.sections[edit.section].paragraphs.len) return error.InvalidParagraph;
        if (@import("plain_text.zig").hasControls(edit.utf8)) {
            try self.materializeLiveText();
            return historyDeltaFallback("탭이나 줄바꿈 삽입");
        }
        if (state.live_text) |*backing| {
            const current = state.document.sections[edit.section].paragraphs[edit.paragraph];
            if (backing.section == edit.section and backing.paragraph == edit.paragraph and current.source_node == backing.source_node and current.parent_node == backing.parent_node) {
                var bound = state.history_epoch.?.binding;
                bound.owner = (@as(u64, @intCast(edit.section)) << 32) | backing.source_node;
                return try @import("history_text_journal.zig").prepareLive(state.allocator, storage, bound, backing, current, edit, limit, state.live_incarnation, state.history_epoch.?.epoch);
            }
            try self.materializeLiveText();
        }
        const p = state.document.sections[edit.section].paragraphs[edit.paragraph];
        if (p.source_node == null or p.header_template != null or !p.text_present or p.tokens.len == 0 or (p.range_tags != null and p.range_tags.?.len != 0) or p.field_attributes != null or p.formula_results != null) {
            if (comptime @import("builtin").is_test) std.debug.print("\nHWP5 delta 기본조건: source={any} parent={any} template={any} text={} tokens={d} range존재={} field존재={} formula존재={}\n", .{ p.source_node, p.parent_node, p.header_template, p.text_present, p.tokens.len, p.range_tags != null, p.field_attributes != null, p.formula_results != null });
            return historyDeltaFallback("문단 기본조건");
        }
        if (!try @import("history_text_journal.zig").covers(state.allocator, p, edit)) return historyDeltaFallback("컨트롤 문자 삭제");
        for (state.created_tables) |tables| if (tables.entries.len != 0) return historyDeltaFallback("보류 중인 생성 표");
        const source = state.decoded[edit.section];
        if (try @import("company_source.zig").has(source)) return historyDeltaFallback("회사 필드 전용 거래");
        if (try @import("source_policy.zig").hasNamedFields(source)) return historyDeltaFallback("이름 있는 필드 전용 거래");
        if (try @import("source_policy.zig").hasFormulas(state.allocator, source, state.source.header.version())) return historyDeltaFallback("수식 전용 거래");
        if (try @import("hyperlink_splice.zig").hasCrossParagraph(state.allocator, state.document.sections[edit.section])) return historyDeltaFallback("문단을 가로지르는 링크");
        const validated = @import("plain_text_source.zig").validate(state.allocator, source, state.source.header.version(), p, self.characterShapeCount()) catch |err| {
            if (err == error.OutOfMemory) return err;
            if (comptime @import("builtin").is_test) std.debug.print("\nHWP5 plain 검증 오류={s}\n", .{@errorName(err)});
            return historyDeltaFallback("기존 plain 검증 대상 밖");
        };
        if (validated.preserved_direct_records != 0 or (validated.ranges != null and validated.ranges.?.count() != 0)) return historyDeltaFallback("보존 direct record 또는 원본 range");
        // 중첩 여부만으로 제외하지 않는다. 원본 parent/source 검증은 위 validator가 소유한다.
        // 기존 memo/구조 거래와 같은 수식 결과·참조 셀 보호를 추가로 확인한다.
        if (p.parent_node != null) @import("formula_structure_scope.zig").validate(state.allocator, source, state.source.header.version(), p) catch |err| {
            if (err == error.OutOfMemory) return err;
            return historyDeltaFallback("중첩 owner 수식 보호 범위");
        };

        for (state.decoded, 0..) |bytes, index| if (index != edit.section) try @import("source_policy.zig").validateUnselectedTextSection(state.allocator, bytes, state.source.header.version());
        var binding = state.history_epoch.?.binding;
        if (edit.section > std.math.maxInt(u32)) return error.LimitExceeded;
        binding.owner = (@as(u64, @intCast(edit.section)) << 32) | p.source_node.?;
        if (try self.startLiveText(edit.section, edit.paragraph)) {
            return try @import("history_text_journal.zig").prepareLive(state.allocator, storage, binding, &state.live_text.?, p, edit, limit, state.live_incarnation, state.history_epoch.?.epoch);
        }
        return try @import("history_text_journal.zig").prepare(state.allocator, storage, binding, source, state.source.header.version(), p, edit, self.characterShapeCount(), limit);
    }
    fn checkHistoryDeltaOwner(self: *Session, d: *const @import("history_text_journal.zig").Delta) !*model.Paragraph {
        const state = self.getState();
        const b = state.history_epoch orelse return error.SourceBindingMismatch;
        if (!b.active or b.binding.document != d.record.binding.document or b.binding.generation != d.record.binding.generation) return error.SourceBindingMismatch;
        if (d.section >= state.document.sections.len or d.paragraph >= state.document.sections[d.section].paragraphs.len) return error.SourceBindingMismatch;
        const p = &state.document.sections[d.section].paragraphs[d.paragraph];
        if (d.section > std.math.maxInt(u32) or p.source_node == null) return error.SourceBindingMismatch;
        if (d.record.binding.owner != ((@as(u64, @intCast(d.section)) << 32) | p.source_node.?)) return error.SourceBindingMismatch;
        return p;
    }
    /// 호출 전 모든 할당·budget plan을 끝낸다. 교환 뒤 새로 할당하지 않는다.
    pub fn swapHistoryTextDraft(self: *Session, prepared: *@import("history_text_journal.zig").Prepared) !void {
        const p = try self.checkHistoryDeltaOwner(&prepared.delta);
        if (prepared.live) |*live| {
            const state = self.getState();
            const backing = if (state.live_text) |*value| value else return error.HistoryCurrentMismatch;
            if (backing.section != prepared.delta.section or backing.paragraph != prepared.delta.paragraph or
                live.incarnation != state.live_incarnation or live.expected_serial != backing.serial or
                live.transaction_epoch != state.history_epoch.?.epoch) return error.HistoryCurrentMismatch;
            const expected = if (prepared.reversed) prepared.delta.after else prepared.delta.before;
            if (!expected.matches(p.*)) return error.HistoryCurrentMismatch;
            const record = prepared.delta.record;
            const remove = if (prepared.reversed) record.inserted else record.removed;
            const insert = if (prepared.reversed) record.removed else record.inserted;
            if (!backing.matches(record.range.start, remove)) return error.HistoryCurrentMismatch;
            backing.spliceReserved(record.range.start, remove.len, insert);
            std.mem.swap([]model.CharacterRun, &p.character_runs, &live.runs);
            std.mem.swap(u32, &p.declared_units, &live.declared_units);
            std.mem.swap(?[]model.TextRange, &p.range_tags, &live.ranges);
            std.mem.swap(usize, &p.deferred_direct_records, &live.deferred);
            live.expected_serial = backing.serial;
            prepared.reversed = !prepared.reversed;
            return;
        }
        if (prepared.draft) |*draft| std.mem.swap(model.Paragraph, p, draft) else return error.HistoryCurrentMismatch;
    }
    pub fn restoreHistoryTextDelta(self: *Session, d: *const @import("history_text_journal.zig").Delta, redo: bool) !void {
        const p = try self.checkHistoryDeltaOwner(d);
        const state = self.getState();
        const expected = if (redo) d.before else d.after;
        const target = if (redo) d.after else d.before;
        if (!expected.matches(p.*)) return error.HistoryCurrentMismatch;
        if (state.live_text == null) _ = try self.startLiveText(d.section, d.paragraph);
        if (state.live_text) |*backing| {
            if (backing.section == d.section and backing.paragraph == d.paragraph and backing.source_node == p.source_node.? and backing.parent_node == p.parent_node) {
                const removed = if (redo) d.record.removed else d.record.inserted;
                const inserted = if (redo) d.record.inserted else d.record.removed;
                if (!backing.matches(d.record.range.start, removed)) return error.HistoryCurrentMismatch;
                try backing.boundary(d.record.range.start);
                try backing.boundary(d.record.range.start + removed.len);
                const runs = try state.allocator.dupe(model.CharacterRun, target.runs);
                errdefer state.allocator.free(runs);
                const ranges = if (target.range_present) try state.allocator.alloc(model.TextRange, 0) else null;
                errdefer if (ranges) |rows| state.allocator.free(rows);
                try backing.reserve(inserted.len -| removed.len);
                backing.spliceReserved(d.record.range.start, removed.len, inserted);
                state.allocator.free(p.character_runs);
                p.character_runs = runs;
                if (p.range_tags) |rows| state.allocator.free(rows);
                p.range_tags = ranges;
                backing.counters.run_rows_copied += runs.len;
                p.declared_units = target.declared_units;
                p.text_present = target.text_present;
                p.deferred_direct_records = target.deferred;
                return;
            }
            try self.materializeLiveText();
        }
        var draft = try @import("history_text_journal.zig").restoreDraft(state.allocator, state.decoded[d.section], state.source.header.version(), p.*, d, redo, self.characterShapeCount());
        defer draft.deinit(state.allocator);
        std.mem.swap(model.Paragraph, p, &draft);
    }

    pub fn liveTextCounters(self: *const Session) @import("live_text_backing.zig").Counters {
        var out = self.stateConst().live_totals;
        if (self.stateConst().live_text) |backing| {
            inline for (@typeInfo(@TypeOf(out)).@"struct".field_names) |field_name| {
                @field(out, field_name) += @field(backing.counters, field_name);
            }
        }
        return out;
    }
    fn startLiveText(self: *Session, section: usize, index: usize) !bool {
        const state = self.getState();
        if (state.live_text != null) return false;
        const p = state.document.sections[section].paragraphs[index];
        if (!p.text_present or p.source_node == null or p.header_template != null or p.tokens.len == 0 or p.character_runs.len == 0 or p.field_attributes != null or p.formula_results != null or (p.range_tags != null and p.range_tags.?.len != 0)) return false;
        // canonical text+CR에만 gap을 사용한다. 다른 retained control은 r5 유지.
        for (p.tokens, 0..) |t, i| {
            if (t.encoding != .utf16le) return false;
            if (t.kind == .control and !(i + 1 == p.tokens.len and t.raw.len == 2 and std.mem.readInt(u16, t.raw[0..2], .little) == 13)) return false;
        }
        const bytes = try @import("plain_text_content.zig").textBytes(state.allocator, p);
        defer state.allocator.free(bytes);
        try @import("token_ownership.zig").validate(p, bytes);
        try @import("control_boundaries.zig").validateRetainedText(bytes);
        try @import("character_runs.zig").validate(p.character_runs, bytes, self.characterShapeCount());
        if (state.live_incarnation == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        state.live_text = try @import("live_text_backing.zig").Backing.init(state.allocator, bytes, section, index, p.source_node.?, p.parent_node);
        state.live_incarnation += 1;
        // initial textBytes도 source copy로 센다.
        state.live_text.?.counters.source_copy_units += bytes.len / 2;
        return true;
    }
    fn materializeLiveText(self: *const Session) !void {
        const state = @constCast(self.stateConst());
        if (state.live_text) |*backing| {
            const p = &state.document.sections[backing.section].paragraphs[backing.paragraph];
            if (p.source_node != backing.source_node or p.parent_node != backing.parent_node or p.declared_units != backing.len()) return error.SourceBindingMismatch;
            const bytes = try backing.materialize(state.allocator);
            defer state.allocator.free(bytes);
            const tokens = try @import("token_ownership.zig").fromText(state.allocator, bytes);
            // token 생성도 별도 전체복사다. 논리 materialize에 포함해 숨기지 않는다.
            backing.counters.materialize_units += bytes.len / 2;
            for (p.tokens) |t| state.allocator.free(t.raw);
            state.allocator.free(p.tokens);
            p.tokens = tokens;
            inline for (@typeInfo(@TypeOf(state.live_totals)).@"struct".field_names) |field_name| {
                @field(state.live_totals, field_name) += @field(backing.counters, field_name);
            }
            backing.deinit();
            state.live_text = null;
        }
    }
    /// 저장 모델을 변경하지 않고 원본 문단 토큰과 빈 본문 여부를 관찰합니다.
    pub fn displayTextPresence(self: *const Session, section: usize, index: usize) !struct { source_node: ?u32, declared_units: usize, token_count: usize, raw_units: usize, observed_empty: bool } {
        // RN 전체 토큰 관측 경계: pending gap의 stale canonical token 노출을 금지한다.
        try self.materializeLiveText();
        if (index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        const p = self.stateConst().document.sections[section].paragraphs[index];
        var bytes: usize = 0;
        for (p.tokens) |t| bytes = try std.math.add(usize, bytes, t.raw.len);
        return .{ .source_node = p.source_node, .declared_units = p.declared_units, .token_count = p.tokens.len, .raw_units = bytes / 2, .observed_empty = p.tokens.len == 0 and p.declared_units <= 1 };
    }

    /// 새 표 생성에 적용하는 자원 상한을 반환합니다.
    pub fn tableCreationLimits() @import("created_table_records.zig").Limits {
        return created_table_limits;
    }
    /// Native planning only; current generated cells are not yet projected.
    pub fn planTableIds(self: *const Session, cells: usize) !@import("created_table_ids.zig").Plan {
        try self.materializeLiveText();
        return self.planTableIdsWithAllocator(self.stateConst().allocator, cells);
    }

    pub fn planTableIdsWithAllocator(self: *const Session, allocator: std.mem.Allocator, cells: usize) !@import("created_table_ids.zig").Plan {
        try self.materializeLiveText();
        if (cells > created_table_limits.max_cells) return error.LimitExceeded;
        const state = self.stateConst();
        return @import("created_table_ids.zig").plan(allocator, state.decoded, state.source.header.version(), &state.document, state.created_tables, cells, 2_000_000);
    }

    pub fn pendingTableCount(self: *const Session, section: usize) !usize {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.created_tables.len) return error.InvalidSection;
        return state.created_tables[section].entries.len;
    }

    pub fn createdTables(self: *const Session, allocator: std.mem.Allocator, section: usize) ![]@import("created_table_snapshot.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.created_tables.len) return error.InvalidSection;
        return @import("created_table_snapshot.zig").read(allocator, &state.document.sections[section], &state.created_tables[section]);
    }

    /// Read only: materialize the exact save resource policy on detached clones.
    /// Separate additive observation; existing v1 JSON remains byte-shape compatible.
    pub fn createdCellVerticalAlignmentProjection(self: *const Session, allocator: std.mem.Allocator) ![]u8 {
        try self.materializeLiveText();
        const state = self.stateConst();
        var builder = @import("../../model/created_cell_vertical_alignment_projection.zig").Builder.init(allocator, max_stream);
        defer builder.deinit();
        for (state.created_tables, 0..) |tables, section| for (tables.entries) |entry| {
            _ = try @import("created_table_anchor.zig").resolve(allocator, &state.document.sections[section], entry.anchor);
            const base = @import("../../model/cell_vertical_alignment.zig").fromRaw((entry.value.options.cell.attributes >> 5) & 3);
            try builder.appendTable(section, &entry.value.table, base);
        };
        return builder.json("hwp5");
    }
    pub fn createdCellPropertyStyles(self: *const Session, allocator: std.mem.Allocator) ![]@import("../../model/created_cell_properties_projection.zig").Style {
        return self.createdCellPropertyStylesWithStats(allocator, null);
    }

    pub fn createdCellPropertyStylesWithStats(self: *const Session, allocator: std.mem.Allocator, stats: ?*@import("../../model/created_cell_properties_projection.zig").Stats) ![]@import("../../model/created_cell_properties_projection.zig").Style {
        try self.materializeLiveText();
        const state = self.stateConst();
        var any = false;
        for (state.created_tables) |values| if (values.entries.len != 0) {
            any = true;
            break;
        };
        if (!any) {
            if (stats) |out| out.* = .{};
            return allocator.alloc(@import("../../model/created_cell_properties_projection.zig").Style, 0);
        }
        const owned = if (state.chart_resources.docinfo == null) try state.source.decodeDocInfo(allocator, max_stream) else null;
        defer if (owned) |bytes| allocator.free(bytes);
        const info = state.chart_resources.docinfo orelse owned.?;
        var prepared = try @import("created_cell_properties_resources.zig").prepare(allocator, info, state.created_tables, state.source.header.version(), max_stream);
        defer prepared.deinit(allocator);
        var resources = try @import("cell_background_write.zig").resourceIndex(allocator, prepared.bytes, state.source.header.version(), max_stream);
        defer resources.deinit(allocator);
        var memo = @import("../../model/created_cell_properties_projection.zig").Memo.init(allocator);
        defer memo.deinit();
        memo.stats.document_prepares = 1;
        var rows: std.ArrayList(@import("../../model/created_cell_properties_projection.zig").Style) = .empty;
        errdefer {
            for (rows.items) |row| allocator.free(row.identity);
            rows.deinit(allocator);
        }
        for (prepared.tables, 0..) |values, section| for (values.entries) |entry| {
            const table = &entry.value.table;
            for (table.cells, 0..) |_, i| {
                const row: u32 = @intCast(i / table.plan.columns);
                const column: u32 = @intCast(i % table.plan.columns);
                const id = try table.cellBorderFill(row, column);
                const resolved = memo.get(id) orelse resolved: {
                    const payload = (try resources.resource(std.math.cast(u16, id) orelse return error.InvalidBorderFillReference)).payload;
                    const source = try @import("../docinfo/border_fill.zig").BorderFill.parseWithAdditionalPolicy(payload, .observed_absent);
                    const supported = source.attributes & ~@as(u16, @import("../../model/table_diagonal_values.zig").hwp5_mask) == 0;
                    break :resolved try memo.resolve(id, try @import("border_fill_payload_patch.zig").observe(payload), payload, supported, if (id == 0) .owned_absent_profile else .save_materialized_resource);
                };
                try @import("../../model/created_cell_properties_projection.zig").append(allocator, &rows, &memo, @intCast(section), table.identity, row, column, resolved);
            }
        };
        const result = try rows.toOwnedSlice(allocator);
        if (stats) |out| out.* = memo.stats;
        return result;
    }

    pub fn documentTextAnchor(self: *const Session, allocator: std.mem.Allocator, binding: @import("../../model/formatting_binding.zig").State, revision: ?u32, request: @import("../../model/document_text_anchor.zig").Request) !@import("../../model/document_text_anchor.zig").Response {
        var snapshot = try self.documentTextSnapshot(allocator, binding, revision);
        defer snapshot.deinit();
        if (request.read_stamp) |stamp| try snapshot.bindReadStamp(stamp);
        const state = self.stateConst();
        return @import("document_text_anchor.zig").query(allocator, &state.document, state.created_tables, &snapshot, request);
    }

    pub fn documentTextSelection(self: *const Session, allocator: std.mem.Allocator, binding: @import("../../model/formatting_binding.zig").State, revision: ?u32, request: @import("../../model/document_text_selection.zig").Request) !@import("../../model/document_text_selection.zig").Response {
        var snapshot = try self.documentTextSnapshot(allocator, binding, revision);
        defer snapshot.deinit();
        if (request.read_stamp) |stamp| try snapshot.bindReadStamp(stamp);
        const state = self.stateConst();
        return @import("document_text_selection.zig").query(allocator, &state.document, state.created_tables, &snapshot, request);
    }

    pub fn documentTextSnapshot(self: *const Session, allocator: std.mem.Allocator, binding: @import("../../model/formatting_binding.zig").State, revision: ?u32) !@import("../../model/document_text_snapshot.zig").Snapshot {
        try self.materializeLiveText();
        const state = self.stateConst();
        const coverage = try self.independentTextCoverage(allocator);
        defer allocator.free(coverage.sections);
        return @import("document_text_snapshot.zig").read(allocator, &state.document, state.created_tables, state.decoded, state.source.header.version(), binding, revision, coverage);
    }
    pub fn prepareDocumentTextPlan(self: *const Session, allocator: std.mem.Allocator, input: @import("../../model/document_replace_all.zig").Plan) !@import("document_text_plan.zig").Plan {
        try self.materializeLiveText();
        return @import("document_text_plan.zig").prepare(allocator, &self.stateConst().document, input);
    }
    pub fn currentTextPreview(self: *const Session, allocator: std.mem.Allocator) ![]u8 {
        try self.materializeLiveText();
        return @import("current_text_preview.zig").encode(allocator, &self.stateConst().document, self.fileVersion());
    }

    pub fn copyCreatedCellUtf8(self: *const Session, a: std.mem.Allocator, point: @import("created_cell_text.zig").Point) ![]u8 {
        try self.materializeLiveText();
        return @import("created_cell_text.zig").copyUtf8(a, self.stateConst().created_tables, point);
    }

    /// Read-only current view; does not change the existing paragraph ordinal ABI.
    pub fn currentSourceParagraphReference(self: *const Session, section: usize, index: usize) !@import("created_table_paragraphs.zig").Reference {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const paragraphs = state.document.sections[section].paragraphs;
        if (index >= paragraphs.len) return error.InvalidParagraph;
        return .{ .source = .{ .section = section, .host = try @import("created_table_anchor.zig").identity(paragraphs[index]) } };
    }

    /// Full logical order, including cells of staged generated tables.
    pub fn currentParagraphReferences(self: *const Session, a: std.mem.Allocator, section: usize, limit: usize) ![]@import("created_table_paragraphs.zig").Reference {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("created_table_paragraphs.zig").build(a, state.decoded[section], &state.document.sections[section], &state.created_tables[section], state.source.header.version(), section, limit);
    }

    pub fn copyCurrentParagraphTextUtf16(self: *const Session, a: std.mem.Allocator, section: usize, reference: @import("created_table_paragraphs.zig").Reference) ![]u8 {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return switch (reference) {
            .source => |reference_source| block: {
                if (reference_source.section != section) return error.SourceBindingMismatch;
                break :block self.copyText(a, section, try @import("created_table_anchor.zig").resolve(a, &state.document.sections[section], .{ .host = reference_source.host, .unit = 0 }));
            },
            .created_cell => |point| block: {
                if (point.section != section) return error.SourceBindingMismatch;
                const utf8 = try self.copyCreatedCellUtf8(a, point);
                defer a.free(utf8);
                const units = std.unicode.calcUtf16LeLen(utf8) catch return error.InvalidTableCellText;
                const byte_count = std.math.mul(usize, units, 2) catch return error.LimitExceeded;
                const length = std.math.add(usize, byte_count, 2) catch return error.LimitExceeded;
                if (length > max_stream) return error.LimitExceeded;
                const utf16 = try std.unicode.utf8ToUtf16LeAlloc(a, utf8);
                defer a.free(utf16);
                const bytes = try a.alloc(u8, length);
                @memcpy(bytes[0 .. length - 2], std.mem.sliceAsBytes(utf16));
                std.mem.writeInt(u16, bytes[length - 2 ..][0..2], 13, .little);
                break :block bytes;
            },
        };
    }
    /// Checkpoint must represent the current model; history reserves first.
    pub fn applyCheckpointed(self: *Session, checkpoint: *Checkpoint, limit: usize, command: Command) !bool {
        if (command == .set_cell_vertical_alignment_block or command == .set_cell_insets or command == .set_table_default_insets) try self.requireManagedCellBlock();
        try self.requireManagedAnchoredDispatch(command);
        try self.materializeLiveText();
        return self.applyBatchCheckpointed(checkpoint, limit, &.{command});
    }

    pub fn applyBatchCheckpointed(self: *Session, checkpoint: *Checkpoint, limit: usize, commands: []const Command) !bool {
        for (commands) |command| if (command == .edit_created_cell_properties and command.edit_created_cell_properties.insets != null and commands.len != 1) return error.InvalidCreatedCellInsetsBatch;
        for (commands) |command| if ((command == .set_cell_insets or command == .set_table_default_insets or command == .set_created_table_default_insets or command == .set_picture_crop) and commands.len != 1) return error.HistoryProtocol2Required;
        for (commands) |command| if (command == .set_cell_vertical_alignment_block or command == .set_cell_insets or command == .set_table_default_insets) try self.requireManagedCellBlock();
        for (commands) |command| if (command == .delete_created_table and commands.len != 1) return error.HistoryProtocol2Required;
        for (commands) |command| try self.requireManagedAnchoredDispatch(command);
        try self.materializeLiveText();
        const before = try self.externalHistoryBegin();
        const result = self.applyBatchCheckpointedBody(checkpoint, limit, commands) catch |err| {
            try self.externalHistoryEnd(before, err);
            return err;
        };
        try self.externalHistoryEnd(before, null);
        return result;
    }
    fn applyBatchCheckpointedBody(self: *Session, checkpoint: *Checkpoint, limit: usize, commands: []const Command) !bool {
        if (!try self.matchesCheckpoint(checkpoint)) return error.SourceBindingMismatch;
        var font_cache: @import("../../model/batch_font_lookup.zig").Cache = .{};
        for (commands) |command| self.applyWithFontCache(command, &font_cache) catch |err| {
            const state = self.getState();
            try @import("table_checkpoint.zig").rollbackWithCharts(checkpoint, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources);
            state.refreshSourceViews();
            return err;
        };
        self.finishFormattingBatch() catch |err| {
            const state = self.getState();
            try @import("table_checkpoint.zig").rollbackWithCharts(checkpoint, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources);
            state.refreshSourceViews();
            return err;
        };
        if (try self.matchesCheckpoint(checkpoint)) return false;
        _ = self.checkpointSize(limit) catch |err| {
            const state = self.getState();
            try @import("table_checkpoint.zig").rollbackWithCharts(checkpoint, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources);
            state.refreshSourceViews();
            return err;
        };
        return true;
    }

    pub fn matchesCheckpoint(self: *const Session, checkpoint: *const Checkpoint) !bool {
        try self.materializeLiveText();
        const state = self.stateConst();
        return @import("table_checkpoint.zig").matchesWithCharts(checkpoint, state.allocator, self, &state.document, state.created_tables, state.cell_backgrounds, state.chart_resources);
    }

    pub fn checkpointSize(self: *const Session, limit: usize) !usize {
        try self.materializeLiveText();
        return @import("table_checkpoint.zig").sizeWithCharts(&self.stateConst().document, self.stateConst().created_tables, self.stateConst().cell_backgrounds, self.stateConst().chart_resources, limit);
    }

    pub fn createCheckpoint(self: *const Session, max_checkpoint_bytes: usize) !*Checkpoint {
        try self.materializeLiveText();
        const state = self.stateConst();
        return @import("table_checkpoint.zig").captureWithCharts(state.allocator, self, &state.document, state.created_tables, state.cell_backgrounds, state.chart_resources, max_checkpoint_bytes);
    }

    /// V2 history storage only. The returned values may not be exchanged into live state.
    pub fn createHistoryCheckpointIn(self: *const Session, storage: std.mem.Allocator, limit: usize) !*Checkpoint {
        try self.materializeLiveText();
        const state = self.stateConst();
        return @import("table_checkpoint.zig").captureWithCharts(storage, self, &state.document, state.created_tables, state.cell_backgrounds, state.chart_resources, limit);
    }
    pub fn cloneHistoryCheckpointForRestore(self: *const Session, checkpoint: *const Checkpoint, limit: usize) !*Checkpoint {
        try self.materializeLiveText();
        return @import("table_checkpoint.zig").cloneTo(checkpoint, self.stateConst().allocator, self, limit);
    }
    /// active 거래의 rollback 입력은 소비용 checkpoint다. 성공 후 호출자는 즉시 deinit한다.
    /// 외부 restore/exchange는 교체되는 현재값 보존을 위해 아래 일반 경로를 사용한다.
    pub fn rollbackHistoryCheckpoint(self: *Session, checkpoint: *Checkpoint) !void {
        if (self.historyTransactionActive()) {
            try self.rollbackHistoryCheckpointDiscardingLive(checkpoint);
            return;
        }
        try self.materializeLiveText();
        const before = try self.externalHistoryBegin();
        self.rollbackHistoryCheckpointBody(checkpoint) catch |err| {
            try self.externalHistoryEnd(before, err);
            return err;
        };
        try self.externalHistoryEnd(before, null);
    }
    fn rollbackHistoryCheckpointDiscardingLive(self: *Session, checkpoint: *Checkpoint) !void {
        const state = self.getState();
        const barrier = state.history_epoch orelse return error.MutationInProgress;
        if (!barrier.active) return error.MutationInProgress;
        if (barrier.poisoned) return error.HistoryMutationUncertain;
        // 이 함수는 bind/목적지 size 검증을 모두 끝낸 뒤에만 swap한다. 실패 전 gap 폐기 금지.
        // 현재 canonical tokens는 이때 checkpoint로 이동하며 즉시 deinit될 소비값이다.
        try @import("table_checkpoint.zig").rollbackWithCharts(checkpoint, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources);
        state.refreshSourceViews();
        // checkpoint 검증/교환 성공 이후에는 오류·할당·model 역참조가 없다.
        if (state.live_text) |*backing| {
            inline for (@typeInfo(@TypeOf(state.live_totals)).@"struct".field_names) |field_name| {
                @field(state.live_totals, field_name) += @field(backing.counters, field_name);
            }
            backing.deinit();
            state.live_text = null;
            // 포화 시 새 gap 생성을 거부한다. rollback 자체는 overflow/할당으로 실패하지 않는다.
            state.live_incarnation +|= 1;
        }
    }
    fn rollbackHistoryCheckpointBody(self: *Session, checkpoint: *Checkpoint) !void {
        try self.materializeLiveText();
        const state = self.getState();
        try @import("table_checkpoint.zig").rollbackWithCharts(checkpoint, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources);
        state.refreshSourceViews();
    }

    pub fn restoreCheckpoint(self: *Session, checkpoint: *Checkpoint) !void {
        self.invalidateStrictLayout();
        try self.materializeLiveText();
        const before = try self.externalHistoryBegin();
        self.restoreCheckpointBody(checkpoint) catch |err| {
            try self.externalHistoryEnd(before, err);
            return err;
        };
        try self.externalHistoryEnd(before, null);
    }
    fn restoreCheckpointBody(self: *Session, checkpoint: *Checkpoint) !void {
        try self.materializeLiveText();
        const state = self.getState();
        try @import("table_checkpoint.zig").exchangeWithCharts(checkpoint, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources);
        state.refreshSourceViews();
    }

    pub fn open(a: std.mem.Allocator, input: []const u8) !*Session {
        return openMode(a, input, false, false);
    }

    pub fn openDistribution(a: std.mem.Allocator, input: []const u8) !*Session {
        return openMode(a, input, true, false);
    }

    pub fn openRetainingObservedDocInfo(a: std.mem.Allocator, input: []const u8) !*Session {
        return openMode(a, input, false, true);
    }

    pub fn observedDocInfoDiagnostics(self: *const Session) ?@import("observed_docinfo.zig").Diagnostics {
        return self.stateConst().observed_docinfo;
    }

    fn openMode(a: std.mem.Allocator, input: []const u8, distribution: bool, retain_observed_docinfo: bool) !*Session {
        var source = if (distribution) try Source.openReadOnly(a, input) else try Source.open(a, input);
        errdefer source.deinit();
        if (distribution) {
            if (!source.header.has(.distribution)) return error.NotDistributionDocument;
            if (!source.header.has(.compressed)) return error.UnsupportedDistributionCompression;
            if (source.header.has(.history) or source.header.has(.digital_signature) or source.header.has(.signature_preview)) return error.UnsupportedDistributionSaveFeatures;
        }
        // Reader repairs are useful for preview, but not an implicit save policy.
        if (!std.mem.eql(u8, input, source.file.bytes)) return error.RepairedSourceUnsupported;
        const info = try source.decodeDocInfo(a, max_stream);
        defer a.free(info);
        var observed: ?@import("observed_docinfo.zig").Diagnostics = null;
        const resources = if (retain_observed_docinfo) retained: {
            const inspected = try @import("observed_docinfo.zig").inspect(info, source.header.version());
            observed = inspected.diagnostics;
            break :retained inspected.report;
        } else try @import("../docinfo/resources.zig").inspect(info, source.header.version(), .{});
        if (!retain_observed_docinfo) try resources.validateKnownCounts();
        const style_count = resources.count(.style);

        const decoded = try a.alloc([]u8, source.section_count);
        errdefer a.free(decoded);
        var decoded_count: usize = 0;
        errdefer for (decoded[0..decoded_count]) |bytes| a.free(bytes);
        var remaining: usize = max_bytes;
        for (decoded, 0..) |*bytes, index| {
            bytes.* = try source.decodeSection(a, index);
            decoded_count += 1;
            if (bytes.len > remaining) return error.LimitExceeded;
            remaining -= bytes.len;
        }
        var document = try projection.fromDecodedSections(a, source.header.version(), decoded);
        errdefer document.deinit(a);
        const offsets = try a.alloc([]usize, decoded.len);
        errdefer a.free(offsets);
        var offset_count: usize = 0;
        errdefer for (offsets[0..offset_count]) |values| a.free(values);
        for (decoded, document.sections, offsets) |bytes, section, *values| {
            values.* = try a.alloc(usize, section.paragraphs.len);
            offset_count += 1;
            var it = framing.Iterator.init(bytes, .{});
            var node: usize = 0;
            var paragraph_index: usize = 0;
            while (try it.next()) |record| : (node += 1) {
                if (record.tag != @backingInt(Tag.paragraph_header)) continue;
                if (paragraph_index >= section.paragraphs.len) return error.SourceBindingMismatch;
                const p = section.paragraphs[paragraph_index];
                if (try p.originalNode() != node) return error.SourceBindingMismatch;
                if (p.style_id >= style_count) return error.InvalidStyleReference;
                const parsed = try Header.parse(record.payload, source.header.version());
                if (parsed.style_id != p.style_id) return error.SourceBindingMismatch;
                values.*[paragraph_index] = record.offset + (record.raw.len - record.payload.len) + Header.style_id_offset;
                paragraph_index += 1;
            }
            if (paragraph_index != section.paragraphs.len) return error.SourceBindingMismatch;
        }
        const created_tables = try a.alloc(@import("created_table_values.zig").Values, document.sections.len);
        errdefer a.free(created_tables);
        for (created_tables) |*tables| tables.* = .{};
        const views = try State.Views.init(a, decoded.len);
        errdefer views.deinit(a);
        const owned = try a.create(State);
        owned.* = .{ .allocator = a, .source = source, .original_decoded = decoded, .views = views, .decoded = views.decoded, .document = document, .created_tables = created_tables, .original_style_offsets = offsets, .style_offsets = views.style_offsets, .style_count = style_count, .char_count = resources.count(.char_shape), .para_count = resources.count(.para_shape), .original_char_count = resources.count(.char_shape), .original_para_count = resources.count(.para_shape), .border_count = resources.count(.border_fill), .memo_shape_count = resources.memo_shape_count };
        owned.observed_docinfo = observed;
        owned.refreshSourceViews();
        return @ptrCast(owned);
    }

    pub fn close(self: *Session) void {
        const state = self.getState();
        if (state.history_epoch) |*barrier| barrier.close();
        const a = state.allocator;
        state.deinit();
        a.destroy(state);
    }

    pub fn sectionCount(self: *const Session) usize {
        return self.stateConst().document.sections.len;
    }

    pub fn characterShapeCount(self: *const Session) usize {
        const state = self.stateConst();
        return state.char_count + if (state.formatting_batch) |context| context.characters.entries(&state.document).len else state.document.character_resources.len;
    }
    /// Styles that this session made stand in the DocInfo of the session only.
    pub fn styleCount(self: *const Session) usize {
        const state = self.stateConst();
        return if (state.chart_resources.docinfo) |bytes| @import("paragraph_style_definition.zig").count(bytes) else state.style_count;
    }
    pub fn paragraphShapeCount(self: *const Session) usize {
        return self.stateConst().para_count + self.stateConst().document.paragraph_resources.len;
    }
    pub fn ensureFont(self: *Session, language: @import("../../model/character_fonts.zig").Language, name: []const u8) !u32 {
        try self.materializeLiveText();
        const before = try self.externalHistoryBegin();
        const result = self.ensureFontBody(language, name) catch |err| {
            try self.externalHistoryEnd(before, err);
            return err;
        };
        try self.externalHistoryEnd(before, null);
        return result;
    }
    fn ensureFontBody(self: *Session, language: @import("../../model/character_fonts.zig").Language, name: []const u8) !u32 {
        const state = self.getState();
        const a = state.allocator;
        try @import("../../model/font_name.zig").validate(name, 4096);
        const faces = try self.fontFaces(a);
        defer {
            for (faces) |*face| face.deinit(a);
            a.free(faces);
        }
        var count: u32 = 0;
        for (faces) |face| if (face.language == language) {
            if (face.name) |existing| if (std.mem.eql(u8, existing, name)) return face.id;
            count += 1;
        };
        if (count > std.math.maxInt(u16)) return error.InvalidFontId;
        var pending = try state.document.font_resources.clone(a);
        defer pending.deinit(a);
        _ = try pending.add(a, language, count, name, 4096);
        var candidate = self.formattingDocument();
        candidate.font_resources = pending;
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        const verified = try @import("resource_docinfo.zig").write(a, decoded, state.source.header.version(), &candidate, state.para_count, state.char_count, max_stream);
        defer a.free(verified);
        std.mem.swap(@import("../../model/font_resource_values.zig").Values, &state.document.font_resources, &pending);
        return count;
    }
    pub fn pageRestartInventory(self: *const Session, a: std.mem.Allocator, section: usize, revision: u32) ![]@import("page_restart_inventory.zig").Candidate {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("page_restart_inventory.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, section, try self.historyTicket(), revision, read_only);
    }
    pub fn pageRestart(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, revision: u32) !@import("page_restart_history.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("page_restart_history.zig").observe(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, section, control, try self.historyTicket(), revision, read_only);
    }
    pub fn validatePageRestart(self: *const Session, request: @import("page_restart_history.zig").Request, revision: u32) !bool {
        if (!std.meta.eql(request.before.ticket, try self.historyTicket()) or request.before.revision != revision) return error.StalePageRestartBinding;
        const state = self.stateConst();
        const index = request.before.target.section;
        if (index >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        const current = try @import("page_restart_history.zig").observe(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index].paragraphs, index, request.before.target.control_node, try self.historyTicket(), revision, read_only);
        return @import("page_restart_history.zig").validate(request.before, current, request.number);
    }
    pub fn paragraphShapeId(self: *const Session, section: usize, paragraph_index: usize) !u16 {
        try self.materializeLiveText();
        if (paragraph_index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        return self.stateConst().document.sections[section].paragraphs[paragraph_index].para_shape_id;
    }
    /// Owned immutable batch witness; managed history remains the only publisher.
    pub fn cellVerticalAlignmentBlock(self: *const Session, a: std.mem.Allocator, witness: @import("cell_vertical_alignment_batch_plan.zig").Witness) !@import("cell_vertical_alignment_batch_plan.zig").Observation {
        const state = self.stateConst();
        if (witness.section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("cell_vertical_alignment_batch_plan.zig").observe(a, state.decoded[witness.section], state.source.header.version(), state.document.sections[witness.section], witness.section, witness, try self.historyTicket(), read_only);
    }
    pub fn validateCellVerticalAlignmentBlock(self: *const Session, request: @import("cell_vertical_alignment_batch_plan.zig").Request) !bool {
        const state = self.stateConst();
        const index = request.before.section;
        if (index >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("cell_vertical_alignment_batch_plan.zig").validate(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index], index, request.before, request.value, try self.historyTicket(), read_only);
    }
    fn requireManagedCellBlock(self: *const Session) !void {
        if (!self.historyTransactionActive() or self.stateConst().history_poison_observer == null) return error.HistoryProtocol2Required;
    }
    pub fn supportsHwp5CreatedCellInsets(self: *const Session) bool {
        const state = self.stateConst();
        const version = state.source.header.version();
        const profile = @import("created_cell_insets_profile.zig");
        if (!profile.supportsVersion(version)) return false;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (state.source.header.has(flag)) return false;
        }
        for (state.created_tables) |tables| for (tables.entries) |entry| {
            if (!profile.supports(version, entry.value.options)) return false;
        };
        return true;
    }

    const CreatedInsetAddress = @import("../../model/created_cell_properties_values.zig").Address;
    pub const CreatedInsetsObservation = struct {
        ticket: @import("../../model/history_mutation_epoch.zig").Ticket,
        frame: @import("../../model/created_cell_properties_values.zig").Frame,
        source: @import("../../model/created_cell_insets.zig").State,
        effective: [4]u32,
        table_defaults: [4]u32,
    };

    pub fn hwp5CreatedCellInsets(self: *const Session, address: CreatedInsetAddress) !CreatedInsetsObservation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (self.historyTransactionActive() or state.formatting_batch != null) return error.MutationInProgress;
        if (!self.supportsHwp5CreatedCellInsets()) return error.UnsupportedCreatedCellInsets;
        const ticket = try self.historyTicket();
        const owner = try self.createdCellPropertyOwner(address);
        const table = &state.created_tables[address.section].entries[owner].value.table;
        const frame = try table.cell(address.row, address.column);
        const source = try table.cellInsets(address.row, address.column);
        return .{
            .ticket = ticket,
            .frame = .{ .width = frame.width, .height = frame.height },
            .source = source,
            .effective = try source.effective(.{ .width = frame.width, .height = frame.height }, table.default_insets),
            .table_defaults = table.default_insets,
        };
    }

    pub fn hwp5CreatedCellInsetsProjection(self: *const Session, a: std.mem.Allocator) ![]u8 {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (self.historyTransactionActive() or state.formatting_batch != null) return error.MutationInProgress;
        if (!self.supportsHwp5CreatedCellInsets()) return error.UnsupportedCreatedCellInsets;
        _ = try self.historyTicket();
        return @import("created_cell_insets_projection.zig").read(a, state.document.sections, state.created_tables, max_stream);
    }

    pub const CreatedTableDefaultInsetsAddress = struct { section: u32, identity: u64 };
    pub const CreatedTableDefaultInsetsObservation = struct {
        ticket: @import("../../model/history_mutation_epoch.zig").Ticket,
        rows: u32,
        columns: u32,
        margins: [4]u32,
    };
    pub const CreatedTableDefaultInsetsRequest = struct {
        address: CreatedTableDefaultInsetsAddress,
        expected_ticket: @import("../../model/history_mutation_epoch.zig").Ticket,
        expected: [4]u32,
        patch: [4]?u32,
    };

    fn hwp5CreatedTableDefaultInsetsOwner(self: *const Session, address: CreatedTableDefaultInsetsAddress) !usize {
        if (self.stateConst().formatting_batch != null) return error.MutationInProgress;
        if (!self.supportsHwp5CreatedCellInsets()) return error.UnsupportedCreatedTableDefaultInsets;
        return self.createdCellPropertyOwner(.{ .section = address.section, .identity = address.identity, .row = 0, .column = 0 });
    }

    pub fn hwp5CreatedTableDefaultInsets(self: *const Session, address: CreatedTableDefaultInsetsAddress) !CreatedTableDefaultInsetsObservation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const owner = try self.hwp5CreatedTableDefaultInsetsOwner(address);
        const table = &self.stateConst().created_tables[address.section].entries[owner].value.table;
        return .{ .ticket = try self.historyTicket(), .rows = table.plan.rows, .columns = table.plan.columns, .margins = table.default_insets };
    }

    fn prepareHwp5CreatedTableDefaultInsets(self: *const Session, request: CreatedTableDefaultInsetsRequest) !?struct { owner: usize, margins: [4]u32 } {
        const ticket = try self.historyTicket();
        if (!std.meta.eql(ticket.binding, request.expected_ticket.binding)) return error.SourceBindingMismatch;
        if (ticket.epoch != request.expected_ticket.epoch) return error.StaleMutationEpoch;
        const owner = try self.hwp5CreatedTableDefaultInsetsOwner(request.address);
        const table = &self.stateConst().created_tables[request.address.section].entries[owner].value.table;
        const margins = (try table.prepareDefaultInsets(request.expected, request.patch)) orelse return null;
        return .{ .owner = owner, .margins = margins };
    }

    pub fn validateHwp5CreatedTableDefaultInsets(self: *const Session, request: CreatedTableDefaultInsetsRequest) !bool {
        try self.materializeLiveText();
        return (try self.prepareHwp5CreatedTableDefaultInsets(request)) != null;
    }

    fn createdCellPropertyOwner(self: *const Session, address: CreatedInsetAddress) !usize {
        const state = self.stateConst();
        const section = address.section;
        if (section >= state.created_tables.len) return error.InvalidSection;
        var selected: ?usize = null;
        for (state.created_tables, 0..) |tables, part| for (tables.entries, 0..) |entry, i| if (entry.value.table.identity == address.identity) {
            if (selected != null or part != section or address.identity == 0) return error.InvalidCreatedTableIdentity;
            selected = i;
        };
        const index = selected orelse return error.InvalidCreatedTableIdentity;
        const entry = state.created_tables[section].entries[index];
        const host = try @import("created_table_anchor.zig").resolve(state.allocator, &state.document.sections[section], entry.anchor);
        var protection = try @import("text_source_protection.zig").read(state.allocator, state.decoded, state.source.header.version(), section, state.document.sections[section]);
        defer protection.deinit(state.allocator);
        if (host >= protection.protected_paragraphs.len or protection.protected_paragraphs[host]) return error.ProtectedCell;
        return index;
    }

    pub fn tableDefaultInsets(self: *const Session, a: std.mem.Allocator, selector: @import("table_default_insets_plan.zig").Selector) !@import("table_default_insets_plan.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        return @import("table_default_insets_plan.zig").observe(a, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector.section, selector, try self.historyTicket(), self.tableDefaultInsetsReadOnly());
    }

    pub fn validateTableDefaultInsets(self: *const Session, request: @import("table_default_insets_plan.zig").Request) !bool {
        try self.materializeLiveText();
        const state = self.stateConst();
        const index = request.before.selector.section;
        if (index >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        return @import("table_default_insets_plan.zig").validate(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index], index, request, try self.historyTicket(), self.tableDefaultInsetsReadOnly());
    }

    fn tableDefaultInsetsReadOnly(self: *const Session) bool {
        const header = self.stateConst().source.header;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (header.has(flag)) return true;
        }
        return false;
    }
    pub fn cellInsets(self: *const Session, a: std.mem.Allocator, selector: @import("cell_insets_plan.zig").Selector) !@import("cell_insets_plan.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("cell_insets_plan.zig").observe(a, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector.section, selector, try self.historyTicket(), read_only);
    }
    pub fn validateCellInsets(self: *const Session, request: @import("cell_insets_plan.zig").Request) !bool {
        try self.materializeLiveText();
        const state = self.stateConst();
        const index = request.before.selector.section;
        if (index >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("cell_insets_plan.zig").validate(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index], index, request, try self.historyTicket(), read_only);
    }
    pub fn cellVerticalAlignment(self: *const Session, a: std.mem.Allocator, selector: @import("cell_vertical_alignment_plan.zig").Selector) !@import("cell_vertical_alignment_plan.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("cell_vertical_alignment_plan.zig").observe(a, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector.section, selector, try self.historyTicket(), read_only);
    }
    pub fn tableBindings(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("table_display_bindings.zig").Binding {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const bindings = try @import("table_display_bindings.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
        if (state.document.sections[section].table_cell_sizes) |sizes| {
            for (bindings) |*binding| for (sizes) |size| {
                if (binding.list_node == size.source_list_node) {
                    binding.width = size.width;
                    binding.height = size.height;
                    break;
                }
            };
        }
        return bindings;
    }
    pub fn tablePlacements(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("table_display_placements.zig").Placement {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("table_display_placements.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn tableLayoutSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("table_layout_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("table_layout_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn captionSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("caption_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("caption_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn equationSites(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("equation_sources.zig").Site {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("equation_sources.zig").sites(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, .{});
    }
    pub fn equationInlinePrintSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]u32 {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("equation_sources.zig").inlinePrintNodes(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, .{});
    }
    pub fn equationCellSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("equation_cell_owner.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        const cells = @import("equation_cell_owner.zig");
        if (section >= state.document.sections.len) return error.InvalidSection;
        return cells.rows(a, state.decoded[section], state.source.header.version(), state.document.sections[section]);
    }
    pub fn equationBoxes(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("equation_sources.zig").Box {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("equation_sources.zig").boxes(a, state.decoded[section], state.source.header.version(), .{});
    }
    pub fn equationFloatingPrintSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("equation_sources.zig").FloatingPrintSource {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("equation_sources.zig").floatingPrintSources(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, .{});
    }
    pub fn observeEquationScriptEdit(self: *const Session, a: std.mem.Allocator, selector: @import("equation_script_edit.zig").Selector) !@import("equation_script_edit.zig").Witness {
        return self.observeEquationEdit(a, selector, false);
    }
    fn observeEquationEdit(self: *const Session, a: std.mem.Allocator, selector: @import("equation_script_edit.zig").Selector, color: bool) !@import("equation_script_edit.zig").Witness {
        try self.materializeLiveText();
        if (self.historyTransactionActive()) return error.MutationInProgress;
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedEquationSaveFeatures;
        const edit = @import("equation_script_edit.zig");
        const observe = if (color) &edit.observeColor else &edit.observe;
        const witness = try observe(a, state.decoded, &state.document, state.source.header.version(), selector, try self.historyTicket());
        try @import("cell_chart_resources.zig").require(a, self, state, selector.section, witness.site.paragraph);
        return witness;
    }
    pub const EquationScriptEditCapture = struct {
        before: @import("equation_script_edit.zig").Witness,
        script_units: []u16,
        pub fn deinit(self: *EquationScriptEditCapture, allocator: std.mem.Allocator) void {
            allocator.free(self.script_units);
            self.* = undefined;
        }
    };
    pub const EquationColorEditCapture = struct {
        before: @import("equation_script_edit.zig").Witness,
        color_rgb: u32,
    };
    pub fn observeEquationColorEdit(self: *const Session, allocator: std.mem.Allocator, selector: @import("equation_script_edit.zig").Selector) !EquationColorEditCapture {
        const before = try self.observeEquationEdit(allocator, selector, true);
        return .{ .before = before, .color_rgb = try @import("equation_script_edit.zig").colorRgb(before) };
    }
    /// One explicit owner observation. Inventory/render paths never call this.
    pub fn captureEquationScriptEdit(self: *const Session, allocator: std.mem.Allocator, selector: @import("equation_script_edit.zig").Selector) !EquationScriptEditCapture {
        const before = try self.observeEquationScriptEdit(allocator, selector);
        const state = self.stateConst();
        const source = try @import("equation_sources.zig").readSelected(allocator, state.decoded[selector.section], state.source.header.version(), selector.equation_node, selector.layout, .{});
        if (source.script.len % 2 != 0 or source.script.len / 2 > 65535) return error.InvalidEquationScriptEncoding;
        const units = try allocator.alloc(u16, source.script.len / 2);
        for (units, 0..) |*unit, i| unit.* = std.mem.readInt(u16, source.script[i * 2 ..][0..2], .little);
        return .{ .before = before, .script_units = units };
    }
    pub fn equationSnapshot(self: *const Session, a: std.mem.Allocator, section: usize, layout: @import("../body/equation.zig").Layout) ![]u8 {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("equation_snapshot.zig").encode(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, layout);
    }
    pub fn formSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("form_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("form_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn formProperties(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("form_property_snapshot.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.document.sections[section].form_values) |values| {
            const current = try @import("form_current_section.zig").writeAll(a, state.decoded[section], state.source.header.version(), values, max_stream);
            defer a.free(current);
            return @import("form_property_snapshot.zig").read(a, current, state.source.header.version());
        }
        return @import("form_property_snapshot.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn formAnchors(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("form_anchor_positions.zig").Anchor {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("form_anchor_positions.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    /// Native-only physical target. Existing public geometry and image APIs are unchanged.
    pub fn objectOuterMargins(self: *const Session, selector: @import("object_outer_margins.zig").Selector) !@import("object_outer_margins.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const ticket = try self.historyTicket();
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("object_outer_margins.zig").read(state.allocator, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector, ticket, read_only);
    }
    pub fn objectVerticalOuterMargins(self: *const Session, selector: @import("object_outer_margins.zig").Selector) !@import("object_outer_margins.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const ticket = try self.historyTicket();
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("object_outer_margins.zig").readObservedVertical(state.allocator, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector, ticket, read_only);
    }
    pub fn drawingOutlineWidth(self: *const Session, section: u32, component_node: u32) !@import("drawing_outline_color.zig").WidthBinding {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("drawing_outline_color.zig").observeWidth(state.allocator, state.decoded, state.source.header.version(), state.document.sections[section], section, component_node, try self.historyTicket(), read_only);
    }
    pub fn drawingOutlineStyle(self: *const Session, section: u32, component_node: u32) !@import("drawing_outline_color.zig").StyleBinding {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("drawing_outline_color.zig").observeStyle(state.allocator, state.decoded, state.source.header.version(), state.document.sections[section], section, component_node, try self.historyTicket(), read_only);
    }
    pub fn drawingOutlineColor(self: *const Session, section: u32, component_node: u32) !@import("drawing_outline_color.zig").Binding {
        return self.drawingPaintColor(section, component_node, .outline);
    }
    pub fn drawingFillColor(self: *const Session, section: u32, component_node: u32) !@import("drawing_outline_color.zig").Binding {
        return self.drawingPaintColor(section, component_node, .fill);
    }
    fn drawingPaintColor(self: *const Session, section: u32, component_node: u32, kind: @import("drawing_outline_color.zig").Kind) !@import("drawing_outline_color.zig").Binding {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("drawing_outline_color.zig").observe(state.allocator, state.decoded, state.source.header.version(), state.document.sections[section], section, component_node, try self.historyTicket(), read_only, kind);
    }
    pub fn tableCaptionSide(self: *const Session, section: u32, table_node: u32) !@import("table_caption_side.zig").Binding {
        return self.observeTableCaptionPlacement(section, table_node, .vertical);
    }
    pub fn tableCaptionLateral(self: *const Session, section: u32, table_node: u32) !@import("table_caption_side.zig").Binding {
        return self.observeTableCaptionPlacement(section, table_node, .lateral);
    }
    fn observeTableCaptionPlacement(self: *const Session, section: u32, table_node: u32, axis: @import("table_caption_side.zig").Axis) !@import("table_caption_side.zig").Binding {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("table_caption_side.zig").observe(state.allocator, state.decoded, state.source.header.version(), state.document.sections[section], section, table_node, try self.historyTicket(), read_only, axis);
    }
    pub fn textboxInnerInsets(self: *const Session, selector: @import("object_outer_margins.zig").Selector) !@import("textbox_inner_insets.zig").Binding {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("textbox_inner_insets.zig").observe(state.allocator, state.decoded, state.source.header.version(), state.document.sections[selector.section], selector, try self.historyTicket(), read_only);
    }
    pub fn textboxBodyFlow(self: *const Session, selector: @import("object_outer_margins.zig").Selector) !@import("textbox_body_flow.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("textbox_body_flow.zig").read(state.allocator, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector, try self.historyTicket(), read_only);
    }
    pub fn webHyperlinkAtSelection(self: *const Session, a: std.mem.Allocator, ref: @import("created_table_paragraphs.zig").Reference, start: u32, end: u32) !?@import("hyperlink_discovery.zig").Match {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        if (ref != .source) return error.UnsupportedWebHyperlinkReference;
        try self.materializeLiveText();
        const state = self.stateConst();
        const index = ref.source.section;
        if (index >= state.document.sections.len) return error.InvalidSection;
        const section = state.document.sections[index];
        const paragraph_index = try @import("created_table_anchor.zig").resolve(a, &section, .{ .host = ref.source.host, .unit = 0 });
        const read = @import("hyperlink_discovery.zig").read;
        if (try self.movedField(a, index)) if (try self.settledDraft(a, index)) |draft| {
            defer draft.destroy(a);
            var found = try read(a, draft.state.decoded[index], state.source.header.version(), draft.sections[index], paragraph_index, start, end) orelse return null;
            errdefer a.free(found.address);
            found.control_node = @intCast(try @import("settled_section.zig").follow(draft.state.decoded[index], state.decoded[index], found.control_node));
            return found;
        };
        return read(a, state.decoded[index], state.source.header.version(), section, paragraph_index, start, end);
    }

    /// The current index of the paragraph that this anchor names.
    pub fn anchorParagraph(self: *const Session, a: std.mem.Allocator, section: usize, anchor: @import("created_table_anchor.zig").Anchor) !usize {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("created_table_anchor.zig").resolve(a, &state.document.sections[section], anchor);
    }

    /// Where a paragraph stands in the saved document. New tables put the paragraphs of their cells in.
    pub fn savedOrder(self: *const Session, section: usize, index: usize, unit: u32) !struct { paragraph: usize, body: bool } {
        const state = self.stateConst();
        const current = state.document.sections[section];
        if (current.paragraphs[index].parent_node == null) {
            for (state.created_tables[section].entries) |entry| {
                const host = try @import("created_table_anchor.zig").resolve(state.allocator, &state.document.sections[section], entry.anchor);
                if (host == index and entry.anchor.unit <= unit) return error.UnsupportedInsertPendingTable;
            }
            return .{ .paragraph = @import("document_insert_session.zig").bodyOrdinal(current, index), .body = true };
        }
        if (state.created_tables[section].entries.len != 0) return error.UnsupportedInsertPendingTable;
        return .{ .paragraph = index, .body = false };
    }

    pub fn webHyperlinkAddress(self: *const Session, a: std.mem.Allocator, selector: @import("hyperlink_retarget.zig").Selector) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const read = @import("hyperlink_retarget.zig").read;
        if (try self.movedField(a, selector.section)) if (try self.settledDraft(a, selector.section)) |draft| {
            defer draft.destroy(a);
            const node = try @import("settled_section.zig").follow(state.decoded[selector.section], draft.state.decoded[selector.section], selector.control_node);
            return read(a, draft.state.decoded[selector.section], state.source.header.version(), draft.sections[selector.section], @intCast(node));
        };
        return read(a, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector.control_node);
    }
    /// Caller transfers bytes/optional intent ownership only after this succeeds.
    /// The source topology, record offsets and all unrelated live model intents stay fixed.
    fn publishFixedSection(self: *Session, index: usize, bytes: []u8, sizes: union(enum) { keep, replace: ?[]model.PictureCurrentSize }) !void {
        const state = self.getState();
        if (bytes.len != state.decoded[index].len) return error.SourceBindingMismatch;
        const offsets = try state.allocator.dupe(usize, state.style_offsets[index]);
        const section = &state.document.sections[index];
        var old = section.rebased_source;
        const old_sizes = section.picture_current_sizes;
        section.rebased_source = .{ .bytes = bytes, .style_offsets = offsets, .original_record_count = if (old) |basis| basis.original_record_count else section.source_record_count };
        switch (sizes) {
            .keep => {},
            .replace => |values| section.picture_current_sizes = values,
        }
        state.refreshSourceViews();
        if (old) |*basis| basis.deinit(state.allocator);
        if (sizes == .replace) if (old_sizes) |values| state.allocator.free(values);
    }
    /// One settled section and the pending values that move with it.
    const Settled = struct {
        section: model.Section,
        /// Unsaved tables have no records. They stay pending on the same paragraphs.
        tables: @import("created_table_values.zig").Values,
        /// Styles of other sections. The selected ones are records now.
        backgrounds: @import("cell_background_values.zig").Values,
        /// DocInfo that holds the borders the settled cells refer to.
        docinfo: ?[]u8 = null,
        replaces_docinfo: bool = false,

        fn deinit(self: *Settled, a: std.mem.Allocator) void {
            self.section.deinit(a);
            self.tables.deinit(a);
            self.backgrounds.deinit(a);
            if (self.docinfo) |bytes| a.free(bytes);
        }
        /// Calling this twice restores the state.
        fn exchange(self: *Settled, state: *State, index: usize) void {
            std.mem.swap(model.Section, &state.document.sections[index], &self.section);
            std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[index], &self.tables);
            std.mem.swap(@import("cell_background_values.zig").Values, &state.cell_backgrounds, &self.backgrounds);
            if (self.replaces_docinfo) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &self.docinfo);
            state.refreshSourceViews();
        }
    };
    /// This section rebased on the bytes the current save writes for it, without
    /// its unsaved tables. Null when no record would change.
    fn settledSection(self: *const Session, a: std.mem.Allocator, index: usize) !?Settled {
        return self.settle(a, index, .keep);
    }
    /// `.write` turns the unsaved tables of the section into records as well.
    fn settle(self: *const Session, a: std.mem.Allocator, index: usize, unsaved_tables: enum { keep, write }) !?Settled {
        const state = self.stateConst();
        if (index >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return null;
        const current = state.document.sections[index];
        const styled = state.cell_backgrounds.hasSection(index);
        const pending = &state.created_tables[index];
        const tabled = unsaved_tables == .write and pending.entries.len != 0;
        if (!styled and !tabled and !sectionChanged(state, index, current)) return null;
        const rebind = @import("created_table_rebind.zig");
        if (!tabled and !try rebind.inBody(a, pending, &current)) return null;
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const scratch = arena.allocator();
        const version = state.source.header.version();
        var values = try self.writeSectionValues(scratch, index, current);
        // DocInfo with the new border resources, when there are any.
        var docinfo: ?[]const u8 = null;
        var others: std.ArrayList(@import("cell_background_values.zig").Entry) = .empty;
        if (styled) {
            var selected: std.ArrayList(@import("cell_background_values.zig").Entry) = .empty;
            for (state.cell_backgrounds.entries) |entry|
                try (if (entry.edit.section == index) &selected else &others).append(scratch, entry);
            const base = state.chart_resources.docinfo orelse try state.source.decodeDocInfo(scratch, max_stream);
            const cells = try @import("cell_background_write.zig").info(scratch, base, version, selected.items, max_stream);
            values = try cells.writeSection(scratch, values, version, current, index, max_stream);
            docinfo = cells.bytes;
        }
        var added: usize = 0;
        const written = if (tabled) block: {
            const appearance = @import("created_cell_properties_resources.zig");
            var tables = pending.*;
            var resources = self.createdTableResources();
            if (docinfo) |bytes| resources.border_count = try appearance.currentBorderCount(bytes);
            if (appearance.has(&.{tables})) {
                const base = docinfo orelse state.chart_resources.docinfo orelse try state.source.decodeDocInfo(scratch, max_stream);
                const prepared = try appearance.prepare(scratch, base, &.{tables}, version, max_stream);
                tables = prepared.tables[0];
                resources.border_count = prepared.border_count;
                if (!std.mem.eql(u8, base, prepared.bytes)) docinfo = prepared.bytes;
            }
            for (tables.entries) |entry| added += entry.value.table.cells.len;
            break :block try @import("created_table_section.zig").write(scratch, values, current, &tables, version, resources, created_table_limits);
        } else try self.writeSectionText(scratch, index, current, values);
        if (!styled and !tabled and std.mem.eql(u8, written, state.decoded[index])) return null;
        const count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count;
        const raw = try a.dupe(u8, written);
        var section = @import("page_settings_rebase.zig").project(a, raw, version, count, self.styleCount()) catch |err| {
            a.free(raw);
            return err;
        };
        errdefer section.deinit(a);
        if (section.paragraphs.len != current.paragraphs.len + added) return error.SourceBindingMismatch;
        var tables: @import("created_table_values.zig").Values = if (tabled) .{} else try rebind.body(a, pending, &current, &section, .none, max_stream);
        errdefer tables.deinit(a);
        var backgrounds: @import("cell_background_values.zig").Values = if (styled) .{ .entries = try a.dupe(@import("cell_background_values.zig").Entry, others.items) } else try state.cell_backgrounds.clone(a);
        errdefer backgrounds.deinit(a);
        return .{
            .section = section,
            .tables = tables,
            .backgrounds = backgrounds,
            .docinfo = if (docinfo) |bytes| try a.dupe(u8, bytes) else null,
            .replaces_docinfo = docinfo != null,
        };
    }
    /// Stage one new table on a private copy, then publish the section that
    /// already holds its records. Table and object commands accept it at once.
    fn insertSourceTable(self: *Session, edit: @import("created_table_stage.zig").Edit, placed: *@import("created_table_stage.zig").Placed) !void {
        const state = self.getState();
        const a = state.allocator;
        if (edit.section >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        // The caller still addresses these tables by their pending identity.
        if (state.created_tables[edit.section].entries.len != 0) return error.UnsupportedSourceTableGridPendingObjects;
        var draft = try self.withoutCreatedTables(a, edit.section);
        defer a.free(draft.created_tables);
        defer draft.created_tables[edit.section].deinit(a);
        const stage = @import("created_table_stage.zig");
        try stage.apply(a, state.decoded, &state.document, draft.created_tables, state.source.header.version(), edit, self.createdTableResources(), created_table_limits);
        var settled = try @as(*const Session, @ptrCast(&draft)).settle(a, edit.section, .write) orelse return error.SourceBindingMismatch;
        defer settled.deinit(a);
        const found = try stage.locate(&settled.section, edit.table);
        try stage.requireOpenCell(a, &settled.section, state.source.header.version(), found);
        settled.exchange(state, edit.section);
        errdefer settled.exchange(state, edit.section);
        const saved = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        a.free(saved.bytes);
        placed.* = found;
    }
    /// The place of a new object next to the fields that start or end there.
    fn outsideFields(self: *const Session, section: usize, anchor: @import("created_table_anchor.zig").Anchor) !@import("created_table_anchor.zig").Anchor {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const part = &state.document.sections[section];
        const index = try @import("created_table_anchor.zig").resolve(state.allocator, part, anchor);
        return .{ .host = anchor.host, .unit = try @import("outside_field.zig").unit(state.allocator, part.paragraphs[index], anchor.unit) };
    }
    /// The same document without the unsaved tables of one section. Source record
    /// proofs run on this copy. The caller frees only the outer table list.
    fn withoutCreatedTables(self: *const Session, a: std.mem.Allocator, index: usize) !State {
        var state = self.stateConst().*;
        state.created_tables = try a.dupe(@import("created_table_values.zig").Values, state.created_tables);
        state.created_tables[index] = .{};
        return state;
    }
    /// Publish one section and its unsaved tables together. The complete save
    /// must accept the pair, or both keep their old values.
    fn publishSectionWithTables(self: *Session, index: usize, section: *model.Section, tables: *@import("created_table_values.zig").Values) !void {
        const state = self.getState();
        std.mem.swap(model.Section, &state.document.sections[index], section);
        std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[index], tables);
        state.refreshSourceViews();
        errdefer {
            std.mem.swap(model.Section, &state.document.sections[index], section);
            std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[index], tables);
            state.refreshSourceViews();
        }
        if (state.created_tables[index].entries.len == 0) return;
        const saved = try self.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        state.allocator.free(saved.bytes);
    }
    /// Objects in the body keep their own current-text proof. Only a cell splice
    /// needs the whole physical section to equal the current one.
    fn observeSettledObject(self: *const Session, a: std.mem.Allocator, section: usize, node: usize, comptime observe: anytype) !@TypeOf(@as(?SettledObservation(observe), null)) {
        if (self.stateConst().document.sections.len <= section) return error.InvalidSection;
        try self.materializeLiveText();
        const state = self.stateConst();
        {
            var tree = try @import("source_tree.zig").parse(a, state.decoded[section], state.source.header.version(), .{});
            defer tree.deinit(a);
            if (!@import("settled_section.zig").nested(tree, node)) return null;
        }
        return self.observeSettled(a, section, node, observe);
    }
    /// Run one read-only target check on a private settled copy of the section.
    fn observeSettled(self: *const Session, a: std.mem.Allocator, section: usize, node: usize, comptime observe: anytype) !@TypeOf(@as(?SettledObservation(observe), null)) {
        const draft = try self.settledDraft(a, section) orelse return null;
        defer draft.destroy(a);
        const target = try @import("settled_section.zig").follow(self.stateConst().decoded[section], draft.state.decoded[section], node);
        var result = try observe(draft.session(), a, section, target);
        result.settled = true;
        return result;
    }
    /// A private read-only view whose selected section is already settled.
    const SettledDraft = struct {
        state: State,
        settled: Settled,
        sections: []model.Section,
        tables: []@import("created_table_values.zig").Values,
        decoded: [][]u8,
        offsets: [][]usize,

        fn session(self: *const SettledDraft) *const Session {
            return @ptrCast(&self.state);
        }
        fn destroy(self: *SettledDraft, a: std.mem.Allocator) void {
            self.settled.deinit(a);
            a.free(self.sections);
            a.free(self.tables);
            a.free(self.decoded);
            a.free(self.offsets);
            a.destroy(self);
        }
    };
    fn settledDraft(self: *const Session, a: std.mem.Allocator, index: usize) !?*SettledDraft {
        var settled = try self.settledSection(a, index) orelse return null;
        errdefer settled.deinit(a);
        const state = self.stateConst();
        const draft = try a.create(SettledDraft);
        errdefer a.destroy(draft);
        const sections = try a.dupe(model.Section, state.document.sections);
        errdefer a.free(sections);
        const tables = try a.dupe(@import("created_table_values.zig").Values, state.created_tables);
        errdefer a.free(tables);
        const decoded = try a.dupe([]u8, state.decoded);
        errdefer a.free(decoded);
        const offsets = try a.dupe([]usize, state.style_offsets);
        sections[index] = settled.section;
        tables[index] = settled.tables;
        draft.* = .{ .state = state.*, .settled = settled, .sections = sections, .tables = tables, .decoded = decoded, .offsets = offsets };
        draft.state.document.sections = sections;
        draft.state.created_tables = tables;
        draft.state.cell_backgrounds = settled.backgrounds;
        if (settled.replaces_docinfo) draft.state.chart_resources.docinfo = settled.docinfo;
        draft.state.decoded = decoded;
        draft.state.style_offsets = offsets;
        draft.state.refreshSourceViews();
        return draft;
    }
    /// The section a command must settle first. Invalid targets keep their
    /// original error from the direct path.
    fn commandSectionToSettle(self: *const Session, command: Command) !?usize {
        const state = self.stateConst();
        switch (command) {
            inline .delete_picture, .delete_equation => |request| return if (request.settled) request.section else null,
            inline .delete_chart, .delete_table => |request| return if (request.settled) request.target.section else null,
            inline .insert_image, .insert_equation, .insert_chart => |request| {
                const target = request.target;
                const header = state.source.header;
                if (target.section >= state.document.sections.len or header.has(.distribution) or header.has(.history) or
                    header.has(.digital_signature) or header.has(.signature_preview)) return null;
                if (target.binding) |binding| if (!std.meta.eql(binding, try self.historyTicket())) return null;
                const section = &state.document.sections[target.section];
                const index = @import("created_table_anchor.zig").resolve(state.allocator, section, target.anchor) catch |err|
                    return if (err == error.OutOfMemory) err else null;
                return if (section.paragraphs[index].parent_node != null) target.section else null;
            },
            // A field record only fits next to records that hold their own values.
            .insert_web_hyperlink => |request| {
                if (request.section >= state.document.sections.len) return null;
                if (state.cell_backgrounds.hasSection(request.section)) return request.section;
                const section = &state.document.sections[request.section];
                const index = @import("created_table_anchor.zig").resolve(state.allocator, section, request.start) catch |err|
                    return if (err == error.OutOfMemory) err else null;
                return if (section.paragraphs[index].parent_node != null) request.section else null;
            },
            .retarget_web_hyperlink => |request| {
                const index = request.selector.section;
                if (index >= state.document.sections.len) return null;
                return if (try self.movedField(state.allocator, index)) index else null;
            },
            // The grid writer reads a complete save. Only a pending style needs
            // its border resource and record first.
            .edit_source_table_grid => |edit| return if (!state.source.header.has(.distribution) and state.cell_backgrounds.hasSection(edit.section)) edit.section else null,
            .rewrite_section => |request| return if (!state.source.header.has(.distribution) and state.cell_backgrounds.hasSection(request.section)) request.section else null,
            else => return null,
        }
    }
    /// Splitting a paragraph can leave its fields without a source paragraph.
    /// Their records then follow only the text that the next save writes.
    fn movedField(self: *const Session, a: std.mem.Allocator, index: usize) !bool {
        const state = self.stateConst();
        const bound = @import("field_bindings.zig").collectReadable(a, state.decoded[index], state.source.header.version(), state.document.sections[index]) catch |err| switch (err) {
            error.SourceBindingMismatch => return true,
            else => return err,
        };
        a.free(bound);
        return false;
    }
    /// Publish the settled basis only together with the command that needs it.
    fn applyOnSettled(self: *Session, command: Command, font_cache: ?*@import("../../model/batch_font_lookup.zig").Cache) anyerror!bool {
        const index = try self.commandSectionToSettle(command) orelse return false;
        const state = self.getState();
        const a = state.allocator;
        var other = try self.settledSection(a, index) orelse switch (command) {
            .insert_image, .insert_equation, .insert_chart, .insert_web_hyperlink, .retarget_web_hyperlink => return false,
            else => return error.SourceBindingMismatch,
        };
        defer other.deinit(a);
        var direct = command;
        var rewritten: @import("../../model/section_rewrite.zig").Request = undefined;
        var members: []@import("../../model/section_rewrite.zig").Member = &.{};
        defer a.free(members);
        switch (direct) {
            .rewrite_section => |request| {
                const follow = @import("settled_section.zig").follow;
                const settled = other.section.rebased_source.?.bytes;
                rewritten = request.*;
                members = try a.dupe(@import("../../model/section_rewrite.zig").Member, request.members);
                rewritten.node = try follow(state.decoded[index], settled, request.node);
                for (members) |*member| member.node = try follow(state.decoded[index], settled, member.node);
                rewritten.members = members;
                direct = .{ .rewrite_section = &rewritten };
            },
            inline .delete_picture, .delete_equation, .delete_chart, .delete_table => |*request| request.settled = false,
            inline .insert_image, .insert_equation, .insert_chart => |*request| {
                const anchors = @import("created_table_anchor.zig");
                const host = try anchors.resolve(a, &state.document.sections[index], request.target.anchor);
                request.target.anchor = try anchors.capture(a, &other.section, host, request.target.anchor.unit);
            },
            .insert_web_hyperlink => |*request| {
                const anchors = @import("created_table_anchor.zig");
                const host = try anchors.resolve(a, &state.document.sections[index], request.start);
                request.start = try anchors.capture(a, &other.section, host, request.start.unit);
            },
            .retarget_web_hyperlink => |*request| request.selector.control_node = @intCast(try @import("settled_section.zig").follow(state.decoded[index], other.section.rebased_source.?.bytes, request.selector.control_node)),
            .edit_source_table_grid => |*edit| edit.table_node = try @import("settled_section.zig").follow(state.decoded[index], other.section.rebased_source.?.bytes, edit.table_node),
            else => unreachable,
        }
        other.exchange(state, index);
        errdefer other.exchange(state, index);
        // Never settle twice: the direct path still proves the exact source.
        try self.applyDirect(direct, font_cache);
        return true;
    }
    fn applyPlainStructure(self: *Session, command: @import("created_table_structure.zig").Command) !void {
        const state = self.getState();
        const version = state.source.header.version();
        for (state.created_tables) |tables| if (tables.entries.len != 0)
            return @import("created_table_structure.zig").apply(state.allocator, state.decoded, &state.document, state.created_tables, version, command, self.createdTableResources(), created_table_limits);
        switch (command) {
            .split => |edit| try @import("structure_session.zig").split(state.allocator, state.decoded, &state.document, version, edit, self.characterShapeCount(), max_stream),
            .merge => |edit| try @import("merge_session.zig").apply(state.allocator, state.decoded, &state.document, version, edit, self.characterShapeCount(), max_stream),
        }
    }
    /// Controls own records, so their paragraph is cut in physical bytes. Selected
    /// text goes first. A refusal restores it together with the settled section.
    fn splitObjectParagraph(self: *Session, edit: @import("structure_session.zig").Split) !void {
        const state = self.getState();
        const end = edit.end_unit orelse edit.at_unit;
        if (end < edit.at_unit) return error.InvalidTextPosition;
        const checkpoint = if (end != edit.at_unit) try self.createCheckpoint(max_bytes) else null;
        defer if (checkpoint) |value| value.deinit();
        errdefer if (checkpoint) |value| {
            @import("table_checkpoint.zig").rollbackWithCharts(value, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources) catch unreachable;
            state.refreshSourceViews();
        };
        if (checkpoint != null) try self.applyDirect(.{ .splice_text = .{ .section = edit.section, .paragraph = edit.paragraph, .start_unit = edit.at_unit, .end_unit = end, .utf8 = "" } }, null);
        try self.restructureObjectParagraph(.{ .split = edit });
    }
    /// Split at the caret, put the paragraphs of the donor there and join the first one to a
    /// paragraph that holds only the settings of its section.
    fn insertDocument(self: *Session, request: @import("document_insert_session.zig").Request) !void {
        const insertion = @import("document_insert_session.zig");
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedControlSaveFeatures;
        if (request.section >= state.document.sections.len) return error.InvalidSection;
        const section = &state.document.sections[request.section];
        if (request.paragraph >= section.paragraphs.len) return error.InvalidParagraph;
        const nested = section.paragraphs[request.paragraph].parent_node != null;
        // A table that is not saved yet would move the paragraphs of the cells.
        if (nested and state.created_tables[request.section].entries.len != 0) return error.UnsupportedInsertPendingTable;
        const checkpoint = try self.createCheckpoint(max_bytes);
        defer checkpoint.deinit();
        errdefer {
            @import("table_checkpoint.zig").rollbackWithCharts(checkpoint, a, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources) catch unreachable;
            state.refreshSourceViews();
        }
        if (request.object) |object| return self.pasteObject(request, object, nested);
        const ordinal = insertion.bodyOrdinal(section.*, request.paragraph);
        // Unsaved tables and looks of cells become records first.
        for (0..state.document.sections.len) |index| {
            if (state.created_tables[index].entries.len == 0 and !state.cell_backgrounds.hasSection(index)) continue;
            var settled = try self.settle(a, index, .write) orelse return error.UnsupportedInsertPendingTable;
            defer settled.deinit(a);
            settled.exchange(state, index);
        }
        const host = if (nested) request.paragraph else insertion.bodyParagraph(section.*, ordinal) orelse return error.SourceBindingMismatch;
        // An empty paragraph may have no text at all.
        const place: insertion.Place = if (request.unit == 0) .{ .at_end = false, .only_settings = false } else parted: {
            const text = try @import("plain_text_content.zig").textBytes(a, section.paragraphs[host]);
            defer a.free(text);
            break :parted try insertion.placeOf(text, request.unit);
        };
        var before = ordinal;
        if (nested) {
            if (request.unit != 0) try self.applyDirect(.{ .split_paragraph = .{ .section = request.section, .paragraph = host, .at_unit = request.unit } }, null);
            state.refreshSourceViews();
        } else if (request.unit != 0) {
            before += 1;
            if (!place.at_end or insertion.bodyParagraph(section.*, before) == null)
                try self.applyDirect(.{ .split_paragraph = .{ .section = request.section, .paragraph = host, .at_unit = request.unit } }, null);
            state.refreshSourceViews();
        }

        const around: @import("document_insert_source.zig").Host = if (nested) try self.insertHost(request.section, host) else .{};
        var donor = try self.takeDonor(request.bytes, around, null);
        defer donor.deinit(a);
        const target = if (!nested) insertion.bodyParagraph(section.*, before) orelse return error.SourceBindingMismatch else if (request.unit == 0) host else for (section.paragraphs[host + 1 ..], host + 1..) |p, index| {
            // The other half stands behind the objects of this one, in the same list.
            if (p.parent_node == section.paragraphs[host].parent_node) break index;
        } else return error.SourceBindingMismatch;
        var prepared = try insertion.prepare(a, state.decoded[request.section], section.*, state.created_tables[request.section], state.cell_backgrounds, version, request.section, target, donor.raw, donor.top_level, self.createdTableResources(), created_table_limits);
        defer prepared.target.deinit(a);
        std.mem.swap(model.Section, section, &prepared.target.section);
        std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[request.section], &prepared.target.tables);
        std.mem.swap(@import("cell_background_values.zig").Values, &state.cell_backgrounds, &prepared.target.backgrounds);
        state.refreshSourceViews();
        if (nested) {
            if (request.placed) |placed| placed.* = prepared.end;
            return;
        }
        var behind = before + donor.top_level;
        if (place.only_settings) {
            const first = section.paragraphs[prepared.first];
            section.paragraphs[host].para_shape_id = first.para_shape_id;
            section.paragraphs[host].style_id = first.style_id;
            try self.applyDirect(.{ .merge_paragraph = .{ .section = request.section, .paragraph = host } }, null);
            state.refreshSourceViews();
            behind -= 1;
        }
        if (request.placed) |placed| placed.* = insertion.bodyParagraph(section.*, behind);
    }
    /// Reads a donor and takes over the resources that it brings.
    fn takeDonor(self: *Session, bytes: []const u8, around: @import("document_insert_source.zig").Host, selected: ?@import("document_insert_session.zig").Selected) !@import("document_insert_session.zig").Donor {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        const info = try self.originalInfo();
        defer if (info.owned) a.free(info.bytes);
        // Shapes that this session made get their place in front of those of the donor.
        const own = try @import("resource_docinfo.zig").write(a, info.bytes, version, &state.document, state.para_count, state.char_count, max_stream);
        defer a.free(own);
        var donor = try @import("document_insert_session.zig").read(a, &state.source.file, state.decoded, state.chart_resources, own, version, bytes, around, selected, max_stream);
        std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &donor.resources);
        a.free(state.document.bullet_resources);
        state.document.bullet_resources = &.{};
        a.free(state.document.paragraph_resources);
        state.document.paragraph_resources = &.{};
        a.free(state.document.character_resources);
        state.document.character_resources = &.{};
        state.document.font_resources.deinit(a);
        state.document.font_resources = .{};
        state.refreshSourceViews();
        return donor;
    }
    /// The caller rolls back when this fails.
    fn pasteObject(self: *Session, request: @import("document_insert_session.zig").Request, object: @import("document_insert_source.zig").Selector, nested: bool) !void {
        const notes = @import("note_create_session.zig");
        const state = self.getState();
        const a = state.allocator;
        const host = state.document.sections[request.section].paragraphs[request.paragraph];
        const node = host.source_node orelse host.header_template orelse return error.SourceBindingMismatch;
        const level = try @import("document_insert_session.zig").levelOf(a, state.decoded[request.section], state.source.header.version(), node);
        const around: @import("document_insert_source.zig").Host = if (nested) try self.insertHost(request.section, request.paragraph) else .{};
        var donor = try self.takeDonor(request.bytes, around, .{ .object = object, .level = level + 1, .z_order = try notes.nextOrder(state.decoded) });
        defer donor.deinit(a);
        const made = donor.object orelse return error.MissingPasteObject;
        var prepared = try notes.prepareObject(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), .{
            .section = request.section,
            .anchor = .{ .host = try @import("created_table_anchor.zig").identity(host), .unit = request.unit },
        }, .{ .marker = made.marker, .records = donor.raw, .count = made.count }, self.createdTableResources(), created_table_limits);
        defer prepared.deinit(a);
        prepared.publish(&state.document, state.created_tables, &state.cell_backgrounds, request.section);
        state.refreshSourceViews();
        if (request.placed) |placed| placed.* = request.paragraph;
    }
    fn insertHost(self: *Session, section: usize, index: usize) !@import("document_insert_source.zig").Host {
        const state = self.getState();
        const current = state.document.sections[section].paragraphs[index];
        const node = current.source_node orelse current.header_template orelse return error.SourceBindingMismatch;
        return @import("document_insert_session.zig").hostOf(state.allocator, state.decoded[section], state.source.header.version(), node);
    }
    fn joinObjectParagraph(self: *Session, edit: @import("merge_session.zig").Merge) !void {
        try self.restructureObjectParagraph(.{ .merge = edit });
    }
    fn restructureObjectParagraph(self: *Session, command: @import("created_table_structure.zig").Command) !void {
        const index, const host = switch (command) {
            inline else => |edit| .{ edit.section, edit.paragraph },
        };
        const physical = @import("object_paragraph_structure.zig");
        const rebind = @import("created_table_rebind.zig");
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (!try rebind.inBody(a, &state.created_tables[index], &state.document.sections[index])) return error.UnsupportedStructuralControl;
        for (state.decoded, 0..) |bytes, other| if (other != index) try @import("source_policy.zig").validateUnselectedStructureSection(a, bytes, version);
        const formulas = try @import("structure_source_policy.zig").inspect(a, state.decoded[index], version);
        var settled = try self.settledSection(a, index);
        defer if (settled) |*value| value.deinit(a);
        if (settled) |*value| value.exchange(state, index);
        errdefer if (settled) |*value| value.exchange(state, index);

        const current = &state.document.sections[index];
        const raw = state.decoded[index];
        const node = try current.paragraphs[host].originalNode();
        const nested = current.paragraphs[host].parent_node != null;
        // A joined pair shares one cell, so one check covers both sides.
        if (formulas) try @import("formula_structure_scope.zig").validate(a, raw, version, current.paragraphs[host]);
        const limits: physical.Limits = .{ .char_shapes = self.characterShapeCount(), .max_bytes = max_stream };
        var change: rebind.Change = .none;
        const bytes = switch (command) {
            .split => |edit| cut: {
                const id = try self.unusedParagraphId(a);
                var place = edit.at_unit;
                const cut = try physical.split(a, raw, version, .{ .paragraph = node, .unit = edit.at_unit, .instance_id = id, .break_before = edit.break_before, .cut_at = &place }, limits);
                if (!nested) change = .{ .split = .{ .paragraph = host, .unit = place } };
                break :cut cut;
            },
            .merge => taken: {
                const text = try @import("plain_text_content.zig").editableTextBytes(a, current.paragraphs[host]);
                defer a.free(text);
                if (text.len < 2) return error.UnsupportedParagraphTerminator;
                if (!nested) change = .{ .joined = .{ .paragraph = host, .unit = std.math.cast(u32, text.len / 2 - 1) orelse return error.LimitExceeded } };
                break :taken try physical.join(a, raw, version, node, limits);
            },
        };
        const count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count;
        var next = @import("page_settings_rebase.zig").project(a, bytes, version, count, self.styleCount()) catch |err| {
            a.free(bytes);
            return err;
        };
        defer next.deinit(a);
        var tables = try rebind.body(a, &state.created_tables[index], current, &next, change, max_stream);
        defer tables.deinit(a);
        try self.publishSectionWithTables(index, &next, &tables);
    }
    /// Whether the range holds a control that owns records.
    pub fn rangeHoldsControl(self: *const Session, a: std.mem.Allocator, range: @import("object_range_delete.zig").Range) !bool {
        const bytes = try self.copyText(a, range.section, range.paragraph);
        defer a.free(bytes);
        return @import("object_range_delete.zig").holdsControl(bytes, range.start, range.end);
    }
    /// Where the new text of such an edit starts in the joined paragraph.
    pub fn objectRangeCaret(self: *const Session, a: std.mem.Allocator, ranges: []const @import("object_range_delete.zig").Range) !u32 {
        const physical = @import("object_range_delete.zig");
        const state = self.stateConst();
        var at = ranges[0].start;
        for (ranges, 0..) |range, i| {
            const bytes = try self.copyText(a, range.section, range.paragraph);
            defer a.free(bytes);
            const in_note = try physical.holdsNumber(bytes, range.start, range.end) and note: {
                const node = state.document.sections[range.section].paragraphs[range.paragraph].originalNode() catch break :note false;
                break :note try physical.inNote(a, state.decoded[range.section], state.source.header.version(), node);
            };
            at += 8 * try (physical.Kept{ .in_note = in_note, .first = i == 0, .last = i + 1 == ranges.len }).count(bytes, range.start, range.end);
        }
        return at;
    }
    fn replaceObjectRanges(self: *Session, request: @import("object_range_delete.zig").Request) !void {
        const physical = @import("object_range_delete.zig");
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        if (state.formatting_batch != null) return error.MutationInProgress;
        if (request.ranges.len == 0) return error.InvalidTextPosition;
        if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedObjectRangeSaveFeatures;
        const index = request.ranges[0].section;
        if (index >= state.document.sections.len) return error.InvalidSection;
        // An unsaved table has no record that this rewrite could remove.
        if (state.created_tables[index].entries.len != 0) return error.UnsupportedObjectRangePendingTable;
        var settled = try self.settledSection(a, index);
        defer if (settled) |*value| value.deinit(a);
        if (settled) |*value| value.exchange(state, index);
        errdefer if (settled) |*value| value.exchange(state, index);

        const current = &state.document.sections[index];
        const spans = try a.alloc(physical.Span, request.ranges.len);
        defer a.free(spans);
        for (request.ranges, spans) |range, *span| {
            if (range.section != index) return error.InvalidTextPosition;
            if (range.paragraph >= current.paragraphs.len) return error.InvalidParagraph;
            span.* = .{ .node = try current.paragraphs[range.paragraph].originalNode(), .start = range.start, .end = range.end };
        }
        const inserted = try @import("plain_text.zig").typed(a, request.utf8);
        defer a.free(inserted);
        var chains: physical.Chains = @splat(.{});
        const result = try physical.replace(a, state.decoded[index], version, spans, inserted, request.at, &chains, .{ .char_shapes = self.characterShapeCount(), .max_bytes = max_stream });
        const count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count;
        var next = @import("page_settings_rebase.zig").project(a, result.bytes, version, count, self.styleCount()) catch |err| {
            a.free(result.bytes);
            return err;
        };
        defer next.deinit(a);
        if (result.drawings) for (state.decoded, 0..) |bytes, other| if (other != index)
            try @import("drawing_delete_session.zig").refuseUnprovedConnectorDependencies(&.{bytes});
        var following = try @import("note_continuation.zig").prepareChains(a, state.decoded, state.document.sections, index + 1, version, &chains, self.styleCount());
        defer following.deinit(a);
        var tables: @import("created_table_values.zig").Values = .{};
        try self.publishSectionWithTables(index, &next, &tables);
        following.publish(state.document.sections[index + 1 ..]);
        state.refreshSourceViews();
        // The batch restores its checkpoint when the file would not save.
        const saved = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        a.free(saved.bytes);
    }
    /// Unused by every saved, pending and unsaved-table paragraph of the document.
    fn unusedParagraphId(self: *const Session, a: std.mem.Allocator) !u32 {
        const state = self.stateConst();
        var sections: std.ArrayList([]const u8) = .empty;
        defer sections.deinit(a);
        for (state.decoded) |bytes| try sections.append(a, bytes);
        var ids: std.ArrayList(u32) = .empty;
        defer ids.deinit(a);
        for (state.document.sections) |section| for (section.paragraphs) |p| try ids.append(a, p.instance_id);
        for (state.created_tables) |tables| for (tables.entries) |entry| {
            try ids.append(a, entry.value.table.instance_id);
            for (entry.value.table.cells) |cell| try ids.append(a, cell.paragraph_id);
        };
        return @import("instance_ids.zig").fromSections(a, sections.items, state.source.header.version(), ids.items, 2_000_000);
    }
    /// A save-time size belongs only to its picture. Drop it with the deleted owner.
    /// Call only inside a transaction: its checkpoint keeps the previous list.
    fn dropRemovedPictureSizes(state: *State, index: usize, first: usize, end: usize) !void {
        const section = &state.document.sections[index];
        const sizes = section.picture_current_sizes orelse return;
        section.picture_current_sizes = try @import("picture_anchored_resize.zig").withoutNodes(state.allocator, section.*, first, end);
        state.allocator.free(sizes);
    }
    /// Query is fixed physical source ownership, never row coordinates or an instance-ID lookup.
    pub fn pictureCrop(self: *const Session, selector: @import("picture_crop.zig").Selector) !@import("picture_crop.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        return self.pictureCropBody(selector);
    }
    fn pictureCropBody(self: *const Session, selector: @import("picture_crop.zig").Selector) !@import("picture_crop.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        return @import("picture_crop.zig").observe(self, state, selector, try self.historyTicket());
    }
    /// No-op and stale authority precede revision capacity and any transaction/cache mutation.
    pub fn validatePictureCrop(self: *const Session, request: @import("picture_crop.zig").Request) !bool {
        return @import("picture_crop.zig").validate(try self.pictureCropBody(request.before.target.selector), request);
    }
    pub fn anchoredPictureGeometry(self: *const Session, selector: @import("object_outer_margins.zig").Selector) !@import("picture_anchored_resize.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const ticket = try self.historyTicket();
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        return @import("picture_anchored_resize.zig").observe(state.allocator, state.decoded[selector.section], state.source.header.version(), state.document.sections[selector.section], selector, ticket, read_only);
    }
    pub fn objectGeometry(self: *const Session, a: std.mem.Allocator, selector: @import("../../model/object_geometry.zig").Selector, revision: u64, binding: @import("../../model/object_geometry.zig").Binding) !@import("../../model/object_geometry.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (selector.section >= state.document.sections.len) return error.InvalidSection;
        const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
        if (selector.kind == .chart) {
            const current = try self.currentDrawingSection(a, selector.section);
            defer if (current) |bytes| a.free(bytes);
            return @import("chart_object_geometry.zig").observe(a, self, &state.source, !state.chart_resources.empty(), current orelse state.decoded[selector.section], state.decoded, state.source.header.version(), state.document.sections[selector.section], selector, revision, binding, read_only);
        }
        return @import("object_geometry.zig").observe(a, state.decoded, state.source.header.version(), state.document.sections[selector.section], selector, revision, binding, read_only);
    }
    pub fn drawingSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.document.sections[section].picture_current_sizes) |sizes| {
            const current = try @import("picture_current_size_section.zig").writeAll(a, state.decoded[section], state.source.header.version(), sizes, max_stream);
            defer a.free(current);
            return @import("drawing_sources.zig").read(a, current, state.source.header.version());
        }
        return @import("drawing_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn drawingObjectExtras(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_object_extras.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("drawing_object_extras.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn formulaSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("formula_snapshot.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("formula_snapshot.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section]);
    }
    pub fn fieldSpans(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("field_span_snapshot.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("field_span_snapshot.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section]);
    }
    /// Marker diagnostics only, not field-header binding or edit admission.
    pub fn namedFields(self: *const Session, a: std.mem.Allocator) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        const state = self.stateConst();
        if (state.source.header.has(.distribution)) return error.NamedFieldsUnavailable;
        // The live gap owns only control-free paragraphs and cannot contain a field.
        return @import("named_fields.zig").encode(a, state.decoded, state.source.header.version(), &state.document);
    }
    pub fn fieldTopology(self: *const Session, a: std.mem.Allocator, section: usize) !@import("local_field_spans.zig").Report {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("local_field_spans.zig").inspectReadableBound(a, state.decoded[section], state.source.header.version(), state.document.sections[section]);
    }
    pub fn drawingComponentSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_component_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.document.sections[section].picture_current_sizes) |sizes| {
            const current = try @import("picture_current_size_section.zig").writeAll(a, state.decoded[section], state.source.header.version(), sizes, max_stream);
            defer a.free(current);
            return @import("drawing_component_sources.zig").read(a, current, state.source.header.version());
        }
        return @import("drawing_component_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn drawingAnchors(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_anchor_positions.zig").Anchor {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("drawing_anchor_positions.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn drawingListSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_list_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("drawing_list_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn drawingListPrintSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_list_print_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("drawing_list_print_sources.zig").readLive(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn drawingMatrixSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_matrix_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_matrix_sources.zig").read(a, current orelse state.decoded[section], state.source.header.version());
    }
    pub fn drawingLocalTransforms(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_local_transforms.zig").Transform {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_local_transforms.zig").read(a, current orelse state.decoded[section], state.source.header.version());
    }
    pub fn drawingRectangleCorners(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_rectangle_corners.zig").Corners {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_rectangle_corners.zig").read(a, current orelse state.decoded[section], state.source.header.version());
    }
    pub fn objectDetails(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("object_detail_sources.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("object_detail_sources.zig").read(a, current orelse state.decoded[section], state.source.header.version());
    }
    pub fn drawingPolygonPoints(self: *const Session, a: std.mem.Allocator, section: usize, layout: @import("../body/shape_polygon.zig").Layout) ![]@import("drawing_polygon_points.zig").Polygon {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_polygon_points.zig").read(a, current orelse state.decoded[section], state.source.header.version(), layout);
    }
    pub fn drawingCurvePoints(self: *const Session, a: std.mem.Allocator, section: usize, layout: @import("../body/shape_curve.zig").Layout) ![]@import("drawing_curve_points.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_curve_points.zig").read(a, current orelse state.decoded[section], state.source.header.version(), layout);
    }
    pub fn drawingLineEndpoints(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_line_endpoints.zig").Endpoints {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_line_endpoints.zig").read(a, current orelse state.decoded[section], state.source.header.version());
    }
    pub fn drawingConnectorPaths(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_line_endpoints.zig").ConnectorPath {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_line_endpoints.zig").readConnectors(a, current orelse state.decoded[section], state.source.header.version());
    }
    pub fn drawingEllipsePoints(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("drawing_ellipse_points.zig").Points {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        return @import("drawing_ellipse_points.zig").read(a, current orelse state.decoded[section], state.source.header.version());
    }
    /// Owned, per-object observations. One DocInfo/name/resource index for all sections.
    pub fn hwp5ChartCandidates(self: *const Session, a: std.mem.Allocator) ![]@import("../chart/candidate_snapshot.zig").Candidate {
        return self.hwp5ChartCandidatesSelected(a, .structural, false);
    }
    pub fn hwp5ChartCandidatesForPreview(self: *const Session, a: std.mem.Allocator, normalized: bool) ![]@import("../chart/candidate_snapshot.zig").Candidate {
        return self.hwp5ChartCandidatesSelected(a, .structural, normalized);
    }
    pub fn hwp5ChartCandidatesWithLayout(self: *const Session, a: std.mem.Allocator, layout: @import("../body/ole.zig").Layout) ![]@import("../chart/candidate_snapshot.zig").Candidate {
        return self.hwp5ChartCandidatesSelected(a, .{ .explicit = layout }, false);
    }
    fn hwp5ChartCandidatesSelected(self: *const Session, a: std.mem.Allocator, selection: @import("../body/ole.zig").Selection, normalized: bool) ![]@import("../chart/candidate_snapshot.zig").Candidate {
        try self.materializeLiveText();
        const state = self.stateConst();
        var resource_source = try @import("../chart/created_resource_read.zig").prepare(a, self, !state.chart_resources.empty());
        defer resource_source.deinit(a);
        var index = try @import("binary_resource_index.zig").Index.init(a, resource_source.get(&state.source));
        defer index.deinit(a);
        var batch: @import("../chart/candidate_snapshot.zig").Batch = .{ .index = &index, .normalized = normalized };
        defer batch.deinit(a);
        var rows: std.ArrayList(@import("../chart/candidate_snapshot.zig").Candidate) = .empty;
        errdefer rows.deinit(a);
        for (state.document.sections, 0..) |part, section| {
            const current = try self.currentDrawingSection(a, section);
            defer if (current) |bytes| a.free(bytes);
            const observations = try @import("../chart/ole_sites.zig").observeSelected(a, current orelse state.decoded[section], state.source.header.version(), part.paragraphs, selection);
            defer a.free(observations);
            try batch.append(a, &rows, @intCast(section), observations);
        }
        return rows.toOwnedSlice(a);
    }
    pub fn hwp5ChartDisplay(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/display_snapshot.zig").Snapshot {
        return self.hwp5ChartDisplaySelected(a, section, control, .structural, false);
    }
    pub fn hwp5ChartDisplayForPreview(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, normalized: bool) !@import("../chart/display_snapshot.zig").Snapshot {
        return self.hwp5ChartDisplaySelected(a, section, control, .structural, normalized);
    }
    pub fn hwp5ChartDeletionTarget(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/delete_request.zig").Request {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        return try self.observeSettledObject(a, section, control, chartDeletionTarget) orelse
            self.chartDeletionTarget(a, section, control);
    }

    fn chartDeletionTarget(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/delete_request.zig").Request {
        const request = try self.observeChartDeletion(a, section, control);
        const section_view = self.stateConst().document.sections[section];
        if (section_view.paragraphs[request.target.owner.paragraph].parent_node != null)
            try self.verifyChartCellPlacement(a, request.target);
        return request;
    }

    // Reconstruct the plain grid in scratch storage. No History mutation,
    // deletion capability or replacement bytes are published by this proof.
    fn verifyChartCellPlacement(self: *const Session, a: std.mem.Allocator, target: @import("../chart/literal_edit_request.zig").Target) !void {
        const state = self.stateConst();
        var trial = try @import("../chart/create_session.zig").prepareDelete(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), target, self.createdTableResources(), created_table_limits);
        trial.deinit(a);
    }

    // Pending text is settled first, so typing elsewhere does not hide the grid.
    fn verifyCurrentCellChart(self: *const Session, a: std.mem.Allocator, target: @import("../chart/literal_edit_request.zig").Target) !void {
        const draft = try self.settledDraft(a, target.section) orelse return self.verifyChartCellPlacement(a, target);
        defer draft.destroy(a);
        const control = try @import("settled_section.zig").follow(self.stateConst().decoded[target.section], draft.state.decoded[target.section], target.owner.control_node);
        _ = try draft.session().chartDeletionTarget(a, target.section, control);
    }

    // Both the live section and a fixed-length resize draft must still
    // permit an exact inverse splice in this cell. Never publish the draft here.
    pub fn checkCellChartFrame(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, raw: []const u8, resized: ?[]u8) !void {
        const state = self.stateConst();
        if (section >= state.decoded.len or !std.mem.eql(u8, state.decoded[section], raw)) return error.SourceBindingMismatch;
        const draft = try self.settledDraft(a, section) orelse
            return self.checkCellChartFrameCurrent(a, section, control, raw, resized);
        defer draft.destroy(a);
        const settled = @import("settled_section.zig");
        const bytes = draft.state.decoded[section];
        const candidate = if (resized) |changed| try settled.transfer(a, raw, changed, bytes) else null;
        defer if (candidate) |value| a.free(value);
        return draft.session().checkCellChartFrameCurrent(a, section, try settled.follow(raw, bytes, control), bytes, candidate);
    }

    fn checkCellChartFrameCurrent(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, raw: []const u8, resized: ?[]u8) !void {
        const state = self.stateConst();
        const request = try self.observeChartDeletion(a, section, control);
        if (state.document.sections[section].paragraphs[request.target.owner.paragraph].parent_node == null) return error.UnsupportedChartHost;
        const candidate = resized orelse return self.verifyChartCellPlacement(a, request.target);
        if (candidate.len != raw.len) return error.SourceBindingMismatch;
        const sections = try a.dupe([]u8, state.decoded);
        defer a.free(sections);
        sections[section] = candidate;
        var trial = try @import("../chart/create_session.zig").prepareDelete(a, sections, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), request.target, self.createdTableResources(), created_table_limits);
        trial.deinit(a);
        var tree = try @import("source_tree.zig").parse(a, candidate, state.source.header.version(), .{});
        defer tree.deinit(a);
        try @import("cell_object_host.zig").requireObject(a, tree, request.target.owner.paragraph_node, request.target.owner.control_node);
    }

    pub fn observeCreatedTableDeletion(self: *const Session, a: std.mem.Allocator, section: u32, identity: u64) !@import("table_delete_created_session.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        return (try self.createdTableDeletionCurrent(a, section, identity)).observation;
    }

    fn createdTableDeletionCurrent(self: *const Session, a: std.mem.Allocator, section: u32, identity: u64) !struct { observation: @import("table_delete_created_session.zig").Observation, owner: usize } {
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        const header = state.source.header;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (header.has(flag)) return error.UnsupportedTableDeletionSaveFeatures;
        }
        const ticket = try self.historyTicket();
        const owner = try self.createdCellPropertyOwner(.{ .section = section, .identity = identity, .row = 0, .column = 0 });
        const entry = &state.created_tables[section].entries[owner];
        if (entry.value.table.instance_id == 0) return error.SourceBindingMismatch;
        const cell_options = entry.value.options.cell;
        const common_flags = entry.value.options.common.flags;
        if (cell_options.attributes & (1 << 17) != 0 or
            ((common_flags >> 3) & 3 == 2 and common_flags & (1 << 20) != 0))
            return error.ProtectedTableDeletionTarget;
        try @import("table_delete_created_session.zig").validateDependencies(a, &state.document, state.created_tables, section, owner);
        return .{
            .observation = .{ .target = .{
                .section = section,
                .identity = identity,
                .instance_id = entry.value.table.instance_id,
                .anchor = entry.anchor,
            }, .binding = ticket },
            .owner = owner,
        };
    }

    pub fn observeTableDeletion(self: *const Session, a: std.mem.Allocator, section: u32, table_node: u32) !@import("table_delete_session.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        try self.materializeLiveText();
        return try self.observeSettled(a, section, table_node, observeTableDeletionCurrent) orelse
            self.observeTableDeletionCurrent(a, section, table_node);
    }

    fn observeTableDeletionCurrent(self: *const Session, a: std.mem.Allocator, section_index: usize, node: usize) !@import("table_delete_session.zig").Observation {
        const section = std.math.cast(u32, section_index) orelse return error.InvalidSection;
        const table_node = std.math.cast(u32, node) orelse return error.InvalidTableDeletionTarget;
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        const header = state.source.header;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (header.has(flag)) return error.UnsupportedTableDeletionSaveFeatures;
        }
        // Unsaved pictures and charts stay in the resource set. The deletion
        // proof compares every other stream, including theirs.
        if (!try @import("created_table_rebind.zig").inBody(a, &state.created_tables[section], &state.document.sections[section])) return error.UnsupportedTableDeletionPendingObjects;
        if (state.cell_backgrounds.hasSection(section)) return error.UnsupportedTableDeletionPendingCellStyle;
        return @import("table_delete_session.zig").observe(a, state.decoded[section], header.version(), section, table_node, try self.historyTicket());
    }

    pub fn hwp5DrawingDeletionTarget(self: *const Session, a: std.mem.Allocator, section: usize, component: usize) !@import("drawing_delete_session.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        return self.observeDrawingDeletion(a, section, component);
    }

    fn observeDrawingDeletion(self: *const Session, a: std.mem.Allocator, section: usize, component: usize) !@import("drawing_delete_session.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (state.source.header.has(flag)) return error.UnsupportedDrawingDeletionSaveFeatures;
        }
        return @import("drawing_delete_session.zig").observe(a, state.decoded, state.source.header.version(), state.document.sections[section], section, component, try self.historyTicket(), .{
            .source = &state.source,
            .docinfo = state.chart_resources.docinfo,
            .max_stream = max_stream,
        });
    }

    pub fn hwp5PictureDeletionTarget(self: *const Session, a: std.mem.Allocator, section: usize, node: usize) !@import("picture_delete_session.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        return try self.observeSettledObject(a, section, node, observePictureDeletion) orelse
            self.observePictureDeletion(a, section, node);
    }

    fn observePictureDeletion(self: *const Session, a: std.mem.Allocator, section: usize, node: usize) !@import("picture_delete_session.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (state.source.header.has(flag)) return error.UnsupportedPictureDeletionSaveFeatures;
        }
        const result = try @import("picture_delete_session.zig").observe(a, state.decoded, state.source.header.version(), state.document.sections[section], section, node, try self.historyTicket());
        if (state.document.sections[section].paragraphs[result.paragraph].parent_node != null) {
            try @import("cell_chart_resources.zig").require(a, self, state, section, result.paragraph);
            return result;
        }
        const resource = try self.binaryResource(a, result.resource_ordinal, max_stream);
        defer a.free(resource);
        return result;
    }

    pub fn hwp5EquationDeletionTarget(self: *const Session, a: std.mem.Allocator, section: usize, node: usize) !@import("equation_delete_session.zig").Observation {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        return try self.observeSettledObject(a, section, node, observeEquationDeletion) orelse
            self.observeEquationDeletion(a, section, node);
    }

    fn observeEquationDeletion(self: *const Session, a: std.mem.Allocator, section: usize, node: usize) !@import("equation_delete_session.zig").Observation {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (state.source.header.has(flag)) return error.UnsupportedEquationDeletionSaveFeatures;
        }
        const target = try @import("equation_delete_session.zig").observe(a, state.decoded, state.source.header.version(), state.document.sections[section], section, node, try self.historyTicket());
        try @import("cell_chart_resources.zig").require(a, self, state, section, target.paragraph);
        return target;
    }

    fn observeChartDeletion(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/delete_request.zig").Request {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (state.source.header.has(flag)) return error.UnsupportedChartSaveFeatures;
        }
        var snapshot = try self.hwp5ChartDisplay(a, section, control);
        defer snapshot.deinit(a);
        const owner = snapshot.owner;
        if (owner.attributes != 1 or owner.opaque_tail_bytes != 0 or
            snapshot.values.plots.plots.len == 0 or owner.geometry.instance_id == 0)
            return error.UnsupportedChartDeletionOwner;
        try self.requireChartPresentation(a, owner);
        const part = state.document.sections[section];
        if (owner.paragraph >= part.paragraphs.len) return error.UnsupportedChartHost;
        const cell_parent = part.paragraphs[owner.paragraph].parent_node;
        if (cell_parent != null and (owner.current_unit != owner.source_unit or owner.geometry.flags != @import("../chart/create_records.zig").inline_flags))
            return error.UnsupportedChartHost;
        var protection = try @import("text_source_protection.zig").read(a, state.decoded, state.source.header.version(), section, part);
        defer protection.deinit(a);
        if (owner.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[owner.paragraph])
            return error.UnsupportedChartProtectedHost;
        const drawings = try @import("drawing_sources.zig").read(a, state.decoded[section], state.source.header.version());
        defer a.free(drawings);
        for (drawings) |row| {
            if (row.instance_id == owner.geometry.instance_id and row.control_node != control)
                return error.UnsupportedChartDeletionAmbiguousOwner;
        }
        var tree = try @import("source_tree.zig").parse(a, state.decoded[section], state.source.header.version(), .{});
        defer tree.deinit(a);
        if (control >= tree.nodes.len or tree.nodes[control].subtree_end - control != 3 or
            owner.component_node != control + 1 or owner.ole_node != control + 2)
            return error.UnsupportedChartDeletionOwner;
        if (cell_parent) |parent| {
            if (parent >= tree.nodes.len or tree.nodes[control].parent != owner.paragraph_node) return error.UnsupportedChartHost;
            _ = @import("cell_object_host.zig").requireMember(a, tree, part, owner.paragraph_node, protection.protected_paragraphs) catch |err| switch (err) {
                error.UnsupportedPictureProtectedHost => return error.UnsupportedChartProtectedHost,
                error.UnsupportedPictureInsertionHost => return error.UnsupportedChartHost,
                else => return err,
            };
            try @import("cell_chart_resources.zig").require(a, self, state, section, owner.paragraph);
        }
        var links = try @import("../body/control_links.zig").Links.build(a, tree);
        defer links.deinit(a);
        for (links.items) |link| {
            if (link.control_node == control and link.paragraph_node == owner.paragraph_node and
                link.start_unit == owner.source_unit and link.code == 11 and link.identity == .exact and
                link.id == @import("../body/control_rules.zig").drawing_id) break;
        } else return error.SourceBindingMismatch;
        const fields = try @import("local_field_spans.zig").collectReadableBound(a, state.decoded[section], state.source.header.version(), part);
        defer a.free(fields);
        const end = try std.math.add(u32, owner.current_unit, 8);
        for (fields) |field| {
            if (owner.paragraph < field.begin.paragraph or owner.paragraph > field.end.paragraph) continue;
            if ((owner.paragraph != field.begin.paragraph or end >= field.begin.unit) and
                (owner.paragraph != field.end.paragraph or owner.current_unit <= field.end.unit))
                return error.UnsupportedChartFieldHost;
        }
        return .{ .binding = try self.historyTicket(), .target = .{
            .section = section,
            .owner = owner,
            .physical_id = snapshot.physical_id orelse return error.SourceBindingMismatch,
            .resource_sha256 = snapshot.resource_sha256,
        } };
    }

    /// Capture editability through the same native admission used by preview/apply.
    /// Does not infer a History ticket from a display revision or return PNG authority.
    pub fn hwp5ChartLiteralEditLease(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/literal_edit_lease.zig").Lease {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        const rows = try self.hwp5ChartCandidates(a);
        defer a.free(rows);
        var selected: ?@import("../chart/literal_edit_request.zig").Target = null;
        for (rows) |row| {
            if (row.section != section or row.owner.control_node != control) continue;
            if (selected != null) return error.SourceBindingMismatch;
            if (row.resource.state != .modern_chart) return error.UnsupportedChartLiteralEditProfile;
            selected = .{ .section = section, .owner = row.owner, .physical_id = row.resource.physical_id orelse return error.SourceBindingMismatch, .resource_sha256 = row.resource.resource_sha256 orelse return error.SourceBindingMismatch };
        }
        const target = selected orelse return error.SourceBindingMismatch;
        const resource = try self.binaryResource(a, target.owner.ordinal, max_stream);
        defer a.free(resource);
        var input = try @import("../chart/literal_edit_resource.zig").open(a, resource, target.resource_sha256, max_stream);
        defer input.deinit();
        var hash: [32]u8 = undefined;
        std.crypto.hash.sha2.Sha256.hash(input.xml(), &hash, .{});
        var current = try @import("../chart/literal_edit_xml.zig").prepare(a, input.xml(), hash, &.{}, max_stream);
        defer current.deinit(a);
        const expected = current.data.data.series[0].values[0];
        const noop: @import("../chart/literal_edit_request.zig").Edit = if (@import("../chart/literal_edit_profile.zig").isXY(current.profile))
            .{ .coordinate = .{ .axis = .y, .series = 0, .point = 0, .expected = expected, .value = expected } }
        else
            .{ .value = .{ .series = 0, .category = 0, .expected = expected, .value = expected } };
        const binding = try self.historyTicket();
        const context = try self.prepareChartLiteralEdit(a, .{ .profile = current.profile, .binding = binding, .owners = &.{target}, .source_xml_sha256 = hash, .edits = &.{noop} });
        return .{ .binding = binding, .target = target, .source_xml_sha256 = hash, .context = context };
    }
    /// ABI v1 uses an explicit output cap, independently of source XML/read retention.
    pub fn hwp5ChartLiteralEditPreviewBound(self: *const Session, a: std.mem.Allocator, plan: @import("../chart/literal_edit_request.zig").Plan, width: u32, height: u32, output_limit: usize) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        var context = try self.prepareChartLiteralEdit(a, plan);
        defer context.deinit(a);
        if (context.input.width != width or context.input.height != height) return error.SourceBindingMismatch;
        return @import("../chart/literal_edit_preview.zig").write(a, &context.patch, width, height, output_limit);
    }
    /// Final ABI pre-apply check; Command admission repeats the full ticket/witness.
    pub fn validateHwp5ChartLiteralEditLease(self: *const Session, a: std.mem.Allocator, plan: @import("../chart/literal_edit_request.zig").Plan, width: u32, height: u32) !void {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        var context = try self.prepareChartLiteralEdit(a, plan);
        defer context.deinit(a);
        if (context.input.width != width or context.input.height != height) return error.SourceBindingMismatch;
    }
    /// Source-only Native v1. No optional ABI/capability is enabled by this declaration.
    pub fn hwp5ChartLiteralEditPreview(self: *const Session, a: std.mem.Allocator, plan: @import("../chart/literal_edit_request.zig").Plan) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        var prepared = try self.prepareChartLiteralEdit(a, plan);
        defer prepared.deinit(a);
        return @import("../chart/literal_edit_preview.zig").write(a, &prepared.patch, prepared.input.width, prepared.input.height, max_stream);
    }
    fn prepareChartLiteralEdit(self: *const Session, a: std.mem.Allocator, plan: @import("../chart/literal_edit_request.zig").Plan) !@import("../chart/literal_edit_context.zig").Prepared {
        try self.requireChartResourceEditPolicy();
        try @import("../chart/literal_edit_request.zig").validate(plan);
        try self.admitChartResourceOwners(a, plan.binding, plan.owners, .{ .literal = .{ .profile = plan.profile, .edits = plan.edits } });
        const bytes = try self.binaryResource(a, plan.owners[0].owner.ordinal, max_stream);
        defer a.free(bytes);
        var input = try @import("../chart/literal_edit_resource.zig").open(a, bytes, plan.owners[0].resource_sha256, max_stream);
        errdefer input.deinit();
        var patch = try @import("../chart/literal_edit_xml.zig").prepare(a, input.xml(), plan.source_xml_sha256, plan.edits, max_stream);
        errdefer patch.deinit(a);
        if (patch.source_profile != plan.profile) return error.UnsupportedChartLiteralEditProfile;
        return .{ .input = input, .patch = patch };
    }
    fn requireChartResourceEditPolicy(self: *const Session) !void {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.formatting_batch != null) return error.MutationInProgress;
        inline for (.{ .distribution, .encrypted, .drm, .certificate_encryption, .certificate_drm, .history, .digital_signature, .signature_preview }) |flag| {
            if (state.source.header.has(flag)) return error.UnsupportedChartSaveFeatures;
        }
    }

    const CellChartEdit = union(enum) {
        // Structure changes use their own XML profile, shape and capacity
        // checks after opening the same authenticated resource.
        structure,
        literal: struct {
            profile: @import("../chart/literal_edit_profile.zig").Profile,
            edits: []const @import("../chart/literal_edit_request.zig").Edit,
        },
    };

    // Only extend write access to a 26-byte record with our two-stream PNG
    // presentation and the chart class. A generic observed OLE stays read-only.
    fn requireChartPresentation(self: *const Session, a: std.mem.Allocator, owner: @import("../chart/ole_sites.zig").Site) !void {
        if (owner.ole_layout != .observed26) return;
        const bytes = try self.binaryResource(a, owner.ordinal, max_stream);
        defer a.free(bytes);
        try @import("chart_object_geometry.zig").requirePresentation(a, bytes, owner.ole_layout);
    }

    fn admitChartResourceOwners(self: *const Session, a: std.mem.Allocator, binding: @import("../../model/history_mutation_epoch.zig").Ticket, targets: []const @import("../chart/literal_edit_request.zig").Target, edit_kind: CellChartEdit) !void {
        const state = self.stateConst();
        const ticket = try self.historyTicket();
        if (!std.meta.eql(binding.binding, ticket.binding)) return error.SourceBindingMismatch;
        if (binding.epoch != ticket.epoch) return error.StaleMutationEpoch;
        const observations = try self.hwp5ChartCandidates(a);
        defer a.free(observations);
        for (targets) |target| {
            if (target.section >= state.document.sections.len) return error.InvalidSection;
            var matches: usize = 0;
            for (observations) |row| {
                if (row.section != target.section) continue;
                if (row.owner.geometry.instance_id == target.owner.geometry.instance_id and row.owner.control_node != target.owner.control_node) return error.UnsupportedChartLiteralEditAmbiguousOwner;
                if (row.owner.control_node != target.owner.control_node) continue;
                if (!std.meta.eql(row.owner, target.owner) or row.resource.state != .modern_chart or row.resource.physical_id == null or row.resource.resource_sha256 == null or row.resource.physical_id.? != target.physical_id or !std.mem.eql(u8, &row.resource.resource_sha256.?, &target.resource_sha256)) return error.SourceBindingMismatch;
                matches += 1;
            }
            if (matches != 1) return error.SourceBindingMismatch;
            try self.requireChartPresentation(a, target.owner);
            const part = state.document.sections[target.section];
            if (target.owner.paragraph >= part.paragraphs.len) return error.UnsupportedChartHost;
            if (part.paragraphs[target.owner.paragraph].parent_node != null) {
                if (targets.len != 1) return error.UnsupportedChartHost;
                if (edit_kind == .literal) {
                    const operation = edit_kind.literal;
                    for (operation.edits) |change| switch (change) {
                        .value, .coordinate, .category, .series_name, .chart_title => {},
                        // prepareChartLiteralEdit also requires this profile to match the bound XML.
                        .bar_direction, .bar_grouping => {
                            if (@import("../chart/literal_edit_profile.zig").barDirectionProfiles(operation.profile) == null)
                                return error.UnsupportedChartHost;
                        },
                        .right_value_axis_bounds => {
                            if (operation.profile != .spec24_column_line_combo_literals_v1) return error.UnsupportedChartHost;
                        },
                        .line_area_grouping, .chart_kind => {
                            const profile = @import("../chart/literal_edit_profile.zig").createProfile(operation.profile);
                            const source = @import("../chart/create_profile.zig").chartProfile(profile) orelse return error.UnsupportedChartHost;
                            switch (source.kind) {
                                .lineChart, .areaChart, .line3DChart, .area3DChart => {},
                                else => return error.UnsupportedChartHost,
                            }
                        },
                    };
                }
                const current = try self.observeChartDeletion(a, target.section, target.owner.control_node);
                if (!std.meta.eql(current.target, target) or !std.meta.eql(current.binding, binding)) return error.SourceBindingMismatch;
                try self.verifyCurrentCellChart(a, target);
            }
            var protection = try @import("text_source_protection.zig").read(a, state.decoded, state.source.header.version(), target.section, part);
            defer protection.deinit(a);
            if (target.owner.paragraph >= protection.protected_paragraphs.len or protection.protected_paragraphs[target.owner.paragraph]) return error.UnsupportedChartProtectedHost;
            const spans = try @import("local_field_spans.zig").collectReadableBound(a, state.decoded[target.section], state.source.header.version(), part);
            defer a.free(spans);
            for (spans) |span| {
                const paragraph_index = target.owner.paragraph;
                const unit = target.owner.current_unit;
                if (paragraph_index < span.begin.paragraph or paragraph_index > span.end.paragraph) continue;
                if ((paragraph_index != span.begin.paragraph or unit >= span.begin.unit) and (paragraph_index != span.end.paragraph or unit <= span.end.unit)) return error.UnsupportedChartFieldHost;
            }
        }
    }

    pub fn hwp5ChartSeriesStructureDiscover(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/series_structure.zig").Inventory {
        var lease = try self.hwp5ChartLiteralEditLease(a, section, control);
        defer lease.deinit(a);
        return @import("../chart/series_structure.zig").inventory(a, &lease.context.patch);
    }

    pub fn hwp5ChartSeriesStructureCapture(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, plot_node: usize) !@import("../chart/series_structure.zig").Binding {
        const structure = @import("../chart/series_structure.zig");
        var lease = try self.hwp5ChartLiteralEditLease(a, section, control);
        defer lease.deinit(a);
        var rows = try structure.inventory(a, &lease.context.patch);
        defer rows.deinit();
        for (rows.plots) |plot| {
            if (plot.plotNode == plot_node) return .{
                .ticket = lease.binding,
                .target = lease.target,
                .source_xml_sha256 = lease.source_xml_sha256,
                .plot_node = plot_node,
                .pixel_width = lease.context.input.width,
                .pixel_height = lease.context.input.height,
            };
        }
        return error.SourceBindingMismatch;
    }

    pub fn hwp5ChartSeriesStructurePreview(self: *const Session, a: std.mem.Allocator, binding: @import("../chart/series_structure.zig").Binding, change: @import("../chart/series_structure.zig").Change, output_limit: usize) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        var context = try self.prepareChartSeriesStructure(a, binding, change);
        defer context.deinit(a);
        return @import("../chart/literal_edit_preview.zig").writeWithScope(a, &context.patch, binding.pixel_width, binding.pixel_height, output_limit, "hwp5-chart-series-structure-preview");
    }

    pub fn hwp5ChartCategoryStructureCapture(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/category_structure.zig").Capture {
        var lease = try self.hwp5ChartLiteralEditLease(a, section, control);
        defer lease.deinit(a);
        return @import("../chart/category_structure.zig").capture(a, &lease);
    }

    pub fn hwp5ChartCategoryStructurePreview(self: *const Session, a: std.mem.Allocator, binding: @import("../chart/category_structure.zig").Binding, change: @import("../chart/category_structure.zig").Change, output_limit: usize) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        var context = try self.prepareChartCategoryStructure(a, binding, change);
        defer context.deinit(a);
        return @import("../chart/literal_edit_preview.zig").writeWithScope(a, &context.patch, binding.pixel_width, binding.pixel_height, output_limit, "hwp5-chart-category-structure-preview");
    }

    fn prepareChartCategoryStructure(self: *const Session, a: std.mem.Allocator, binding: @import("../chart/category_structure.zig").Binding, change: @import("../chart/category_structure.zig").Change) !@import("../chart/literal_edit_context.zig").Prepared {
        var input = try self.openChartStructureInput(a, binding.ticket, binding.target, binding.pixel_width, binding.pixel_height);
        errdefer input.deinit();
        return .{ .input = input, .patch = try @import("../chart/category_structure.zig").prepare(a, input.xml(), binding, change, max_stream) };
    }

    pub fn hwp5ChartPointStructureCapture(self: *const Session, a: std.mem.Allocator, section: usize, control: usize) !@import("../chart/point_structure.zig").Capture {
        var lease = try self.hwp5ChartLiteralEditLease(a, section, control);
        defer lease.deinit(a);
        return @import("../chart/point_structure.zig").capture(a, &lease);
    }

    pub fn hwp5ChartPointStructurePreview(self: *const Session, a: std.mem.Allocator, binding: @import("../chart/point_structure.zig").Binding, change: @import("../chart/point_structure.zig").Change, output_limit: usize) ![]u8 {
        if (self.historyTransactionActive()) return error.MutationInProgress;
        var context = try self.prepareChartPointStructure(a, binding, change);
        defer context.deinit(a);
        return @import("../chart/literal_edit_preview.zig").writeWithScope(a, &context.patch, binding.pixel_width, binding.pixel_height, output_limit, "hwp5-chart-point-structure-preview");
    }

    fn prepareChartPointStructure(self: *const Session, a: std.mem.Allocator, binding: @import("../chart/point_structure.zig").Binding, change: @import("../chart/point_structure.zig").Change) !@import("../chart/literal_edit_context.zig").Prepared {
        var input = try self.openChartStructureInput(a, binding.ticket, binding.target, binding.pixel_width, binding.pixel_height);
        errdefer input.deinit();
        return .{ .input = input, .patch = try @import("../chart/point_structure.zig").prepare(a, input.xml(), binding, change, max_stream) };
    }

    fn prepareChartSeriesStructure(self: *const Session, a: std.mem.Allocator, binding: @import("../chart/series_structure.zig").Binding, change: @import("../chart/series_structure.zig").Change) !@import("../chart/literal_edit_context.zig").Prepared {
        var input = try self.openChartStructureInput(a, binding.ticket, binding.target, binding.pixel_width, binding.pixel_height);
        errdefer input.deinit();
        return .{ .input = input, .patch = try @import("../chart/series_structure.zig").prepare(a, input.xml(), binding, change, max_stream) };
    }

    fn openChartStructureInput(self: *const Session, a: std.mem.Allocator, ticket: @import("../../model/history_mutation_epoch.zig").Ticket, target: @import("../chart/literal_edit_request.zig").Target, width: u32, height: u32) !@import("../chart/literal_edit_resource.zig").Input {
        try self.requireChartResourceEditPolicy();
        const owner = target.owner;
        if (owner.attributes != 1 or owner.opaque_tail_bytes != 0 or
            owner.ordinal == 0 or owner.geometry.instance_id == 0) return error.UnsupportedChartLiteralEditOwner;
        try self.admitChartResourceOwners(a, ticket, &.{target}, .structure);
        const bytes = try self.binaryResource(a, owner.ordinal, max_stream);
        defer a.free(bytes);
        var input = try @import("../chart/literal_edit_resource.zig").open(a, bytes, target.resource_sha256, max_stream);
        errdefer input.deinit();
        if (input.width != width or input.height != height) return error.SourceBindingMismatch;
        return input;
    }

    pub fn hwp5ChartDisplayWithLayout(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, layout: @import("../body/ole.zig").Layout) !@import("../chart/display_snapshot.zig").Snapshot {
        return self.hwp5ChartDisplaySelected(a, section, control, .{ .explicit = layout }, false);
    }
    fn hwp5ChartDisplaySelected(self: *const Session, a: std.mem.Allocator, section: usize, control: usize, selection: @import("../body/ole.zig").Selection, normalized: bool) !@import("../chart/display_snapshot.zig").Snapshot {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = try self.currentDrawingSection(a, section);
        defer if (current) |bytes| a.free(bytes);
        const sites = try @import("../chart/ole_sites.zig").readSelectedForOwner(a, current orelse state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs, selection, control);
        defer a.free(sites);
        if (sites.len != 1) return error.SourceBindingMismatch;
        var resource_source = try @import("../chart/created_resource_read.zig").prepare(a, self, !state.chart_resources.empty());
        defer resource_source.deinit(a);
        var index = try @import("binary_resource_index.zig").Index.init(a, resource_source.get(&state.source));
        defer index.deinit(a);
        const bytes = try index.read(a, sites[0].ordinal, 32 * 1024 * 1024);
        defer a.free(bytes);
        var snapshot = try @import("../chart/display_snapshot.zig").readForDisplay(a, @intCast(section), sites[0], bytes, .observed_size_prefix, normalized);
        errdefer snapshot.deinit(a);
        snapshot.physical_id = try index.physicalId(sites[0].ordinal);
        return snapshot;
    }
    fn currentDrawingSection(self: *const Session, a: std.mem.Allocator, section: usize) !?[]u8 {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const sizes = state.document.sections[section].picture_current_sizes orelse return null;
        return try @import("picture_current_size_section.zig").writeAll(a, state.decoded[section], state.source.header.version(), sizes, max_stream);
    }
    /// Owned rows and gradient arrays; release with drawing_style_sources.deinit.
    pub fn drawingStyleSources(self: *const Session, a: std.mem.Allocator, section: usize, options: @import("../body/drawing_style_validation.zig").Options) ![]@import("drawing_style_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("drawing_style_sources.zig").read(a, state.decoded[section], state.source.header.version(), options);
    }
    pub fn fileVersion(self: *const Session) u32 {
        return self.stateConst().source.header.version().raw;
    }
    pub fn pictureSources(self: *const Session, a: std.mem.Allocator, section: usize, prefix: @import("../body/shape_picture.zig").Prefix) ![]@import("picture_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("picture_sources.zig").read(a, state.decoded[section], state.source.header.version(), prefix);
    }
    pub fn pictureReplacementOwner(self: *const Session, a: std.mem.Allocator, section: u32, picture: u32, revision: u32, binding: @import("../../model/object_geometry.zig").Binding) !@import("../../model/picture_replacement.zig").Owner {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedPictureReplacementSaveFeatures;
        if (section >= state.document.sections.len) return error.InvalidSection;
        const raw = state.decoded[section];
        try @import("picture_replacement_current.zig").validateOwner(a, raw, state.source.header.version(), state.document.sections[section], picture);
        const ordinal = try @import("picture_replacement_current.zig").ordinal(a, raw, state.source.header.version(), picture);
        const resource = try self.binaryResource(a, ordinal, @import("../../model/picture_replacement.zig").max_image_bytes);
        defer a.free(resource);
        const identity = try std.fmt.allocPrint(a, "node:{d}", .{picture});
        errdefer a.free(identity);
        const link = try std.fmt.allocPrint(a, "{d}", .{ordinal});
        errdefer a.free(link);
        const session_binding = try a.dupe(u8, binding.session);
        errdefer a.free(session_binding);
        const serial_binding = try a.dupe(u8, binding.serial);
        return .{ .format = .hwp5, .section = section, .pictureNode = picture, .pictureIdentity = identity, .sourceSha256 = @import("../../model/picture_replacement.zig").hash(raw), .resourceSha256 = @import("../../model/picture_replacement.zig").hash(resource), .resourceLink = link, .historyRevision = revision, .binding = .{ .session = session_binding, .serial = serial_binding } };
    }
    /// Decoded internal resource bytes; caller frees them. Never resolves external paths.
    pub fn binaryResource(self: *const Session, a: std.mem.Allocator, ordinal: u16, limit: usize) ![]u8 {
        try self.materializeLiveText();
        if (try self.stateConst().chart_resources.read(a, ordinal, limit)) |bytes| return bytes;
        return @import("binary_resource.zig").read(a, &self.stateConst().source, ordinal, limit);
    }
    pub fn pictureTailSources(self: *const Session, a: std.mem.Allocator, section: usize, additional: ?@import("../body/picture_additional.zig").Layout) ![]@import("picture_tail_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("picture_tail_sources.zig").read(a, state.decoded[section], state.source.header.version(), additional);
    }
    pub fn cellLayoutSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("cell_layout_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const rows = try @import("cell_layout_sources.zig").read(a, state.decoded[section], state.source.header.version());
        errdefer a.free(rows);
        if (state.cell_backgrounds.hasSection(section)) {
            var prepared = try self.cellResources(a);
            defer prepared.deinit(a);
            for (rows) |*row| if (prepared.lookup(section, @intCast(row.table_record_node), @intCast(row.list_node))) |id| {
                row.border_fill_id = id;
            };
        }
        return rows;
    }
    pub fn tableAnchors(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("table_anchor_positions.zig").Anchor {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("table_anchor_positions.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn structuralAnchors(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("structural_anchor_positions.zig").Anchor {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("structural_anchor_positions.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn noteShapeSources(self: *const Session, a: std.mem.Allocator, section: usize) ![2]@import("note_shape_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("note_shape_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn noteSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("note_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("note_sources.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn automaticNumberSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("automatic_number_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("automatic_number_sources.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    /// Rows and names belong to `owned`, an arena.
    pub fn bookmarks(self: *const Session, owned: std.mem.Allocator) ![]@import("bookmarks.zig").Row {
        try self.materializeLiveText();
        const state = self.stateConst();
        var rows: std.ArrayList(@import("bookmarks.zig").Row) = .empty;
        for (state.decoded, state.document.sections, 0..) |raw, section, index| try @import("bookmarks.zig").read(state.allocator, owned, &rows, index, raw, state.source.header.version(), section.paragraphs);
        return rows.toOwnedSlice(owned);
    }
    pub fn referenceSources(self: *const Session, owned: std.mem.Allocator) !@import("../../model/reference_source.zig").Sources {
        try self.materializeLiveText();
        const state = self.stateConst();
        var lists: @import("reference_sources.zig").Lists = .{};
        for (state.decoded, state.document.sections, 0..) |raw, section, index| try @import("reference_sources.zig").read(state.allocator, owned, &lists, index, raw, state.source.header.version(), section);
        return .{ .targets = lists.targets.items, .references = lists.references.items, .styles = lists.styles.items, .formulas = lists.formulas.items };
    }
    pub fn pageControlSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("page_control_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const rows = try @import("page_control_sources.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
        errdefer a.free(rows);
        const numbered = for (rows) |row| {
            if (row.kind == .position) break true;
        } else false;
        if (!numbered) return rows;
        const shape = try @import("control_style_resources.zig").pageNumberShape(self, a);
        for (rows) |*row| if (row.kind == .position) {
            row.char_shape_id = shape;
        };
        return rows;
    }
    pub fn characterOverlapSources(self: *const Session, a: std.mem.Allocator, section: usize) !@import("character_overlap_sources.zig").Report {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("character_overlap_sources.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn rubySources(self: *const Session, a: std.mem.Allocator, section: usize) !@import("ruby_sources.zig").Report {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("ruby_sources.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section].paragraphs);
    }
    pub fn documentProperties(self: *const Session, a: std.mem.Allocator) !@import("document_properties_snapshot.zig").Snapshot {
        try self.materializeLiveText();
        const state = self.stateConst();
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        return @import("document_properties_snapshot.zig").read(decoded, state.source.header.version());
    }
    pub fn masterPageSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("master_page_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("master_page_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    /// What the master pages of a section are, in the memory of an arena.
    pub fn masterPages(self: *const Session, own: std.mem.Allocator, section: usize) !?@import("master_page_document.zig").Report {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("master_page_document.zig").read(own, state.decoded[section]);
    }
    /// A file whose only section is one of the master pages of a section.
    pub fn masterPageDocument(self: *const Session, a: std.mem.Allocator, section: usize, page: usize, lengths: []const u8) ![]u8 {
        try self.materializeLiveText();
        const state = self.stateConst();
        const version = state.source.header.version();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const bytes = try @import("master_page_document.zig").build(a, state.decoded[section], page, lengths);
        const records = @import("editor_checkpoint.zig").originalRecordCount(state.document.sections[section]);
        var only = @import("page_settings_rebase.zig").project(a, bytes, version, records, self.styleCount()) catch |err| {
            a.free(bytes);
            return err;
        };
        defer only.deinit(a);
        const info = if (state.chart_resources.docinfo) |value| try a.dupe(u8, value) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(info);
        const place = try @import("../docinfo/section_count.zig").locate(info, version);
        std.mem.writeInt(u16, info[place.payload_offset..][0..2], 1, .little);
        const views = try State.Views.init(a, 1);
        defer views.deinit(a);
        var tables = [1]@import("created_table_values.zig").Values{.{}};
        var draft = state.*;
        draft.document.sections = (&only)[0..1];
        draft.created_tables = &tables;
        draft.cell_backgrounds = .{};
        draft.chart_resources.docinfo = info;
        draft.useViews(views);
        const saved = try @as(*const Session, @ptrCast(&draft)).save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        if (state.source.section_count > 1 and !state.source.header.has(.distribution)) {
            defer a.free(saved.bytes);
            return @import("master_page_document.zig").singleSection(a, saved.bytes, state.source.section_count, max_bytes);
        }
        return saved.bytes;
    }
    pub fn pageAreaSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("page_area_sources.zig").Source {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("page_area_sources.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn pageBorder(self: *const Session, a: std.mem.Allocator, section: usize) !@import("../../model/page_border.zig").Observed {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const own = if (state.chart_resources.docinfo == null) try state.source.decodeDocInfo(a, max_stream) else null;
        defer if (own) |bytes| a.free(bytes);
        return @import("page_border_section.zig").read(state.chart_resources.docinfo orelse own.?, state.decoded[section], section);
    }
    /// A definition for the document, which the paragraph at the place takes.
    fn applyDefinition(self: *Session, request: @import("note_create_session.zig").ControlRequest) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        if (request.section >= state.document.sections.len) return error.InvalidSection;
        const section = &state.document.sections[request.section];
        const index = try @import("created_table_anchor.zig").resolve(a, section, request.anchor);
        const info = try self.originalInfo();
        defer if (info.owned) a.free(info.bytes);
        if (request.value.tab_stop) |stop| {
            const written = try @import("tab_stop_definition.zig").write(a, info.bytes, version, stop, max_stream);
            var docinfo: ?[]u8 = written.bytes;
            defer if (docinfo) |bytes| a.free(bytes);
            for (0..stop.paragraphs) |next| {
                try @import("bullet_apply.zig").authorize(&state.document, request.section, index + next);
                try @import("paragraph_alignment_apply.zig").applyWithBullet(a, &state.document, written.bytes, version, state.para_count, request.section, index + next, null, if (stop.plain) .{ .indent = 0, .left = 0, .right = 0 } else .{}, null, .{ .tabs = written.id }, .{}, if (stop.plain) .{ .id = null } else null, max_stream);
            }
            std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
            return;
        }
        if (request.value.numbering) |numbering| {
            const definitions = @import("numbering_definition.zig");
            if (numbering.restart) |first| return self.restartNumbers(info.bytes, request.section, index, first);
            if (numbering.picture) |data| return self.applyPictureBullet(info.bytes, request.section, index, data, numbering.paragraphs, numbering.id);
            if (numbering.check or numbering.ticked != null) return self.applyCheckBullet(info.bytes, request.section, index, numbering.paragraphs, numbering.ticked);
            if (numbering.id != null) {
                var changed: ?[]u8 = try definitions.change(a, info.bytes, version, numbering, max_stream);
                defer if (changed) |bytes| a.free(bytes);
                std.mem.swap(?[]u8, &state.chart_resources.docinfo, &changed);
                return;
            }
            const written = try definitions.write(a, info.bytes, version, numbering, max_stream);
            var docinfo: ?[]u8 = written.bytes;
            defer if (docinfo) |bytes| a.free(bytes);
            if (numbering.outline) {
                try self.applySectionSettings(request.section, .{ .outline = written.id });
                std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
                return;
            }
            for (0..numbering.paragraphs) |next| try @import("bullet_apply.zig").applyReference(a, &state.document, written.bytes, version, state.para_count, state.char_count, request.section, index + next, .{ .id = written.id, .kind = .number, .level = 0 }, max_stream);
            std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
            return;
        }
        const definitions = @import("paragraph_style_definition.zig");
        const style = request.value.paragraph_style.?;
        if (style.action == .name) {
            var renamed: ?[]u8 = try definitions.rename(a, info.bytes, style.id.?, style.name, max_stream);
            defer if (renamed) |bytes| a.free(bytes);
            std.mem.swap(?[]u8, &state.chart_resources.docinfo, &renamed);
            return;
        }
        if (style.action == .remove) return self.removeStyle(try definitions.remove(a, info.bytes, version, style.id.?));
        const shapes = try definitions.shapesOf(a, section.paragraphs[index]);
        const written = try definitions.write(a, info.bytes, version, request.value.paragraph_style.?, shapes, max_stream);
        var docinfo: ?[]u8 = written.bytes;
        defer if (docinfo) |bytes| a.free(bytes);
        const count = self.characterShapeCount();
        if (written.old) |old| for (state.document.sections, 0..) |*part, ordinal| for (part.paragraphs, 0..) |*p, at| {
            if (p.style_id != written.id or (ordinal == request.section and at == index)) continue;
            try definitions.follow(a, state.decoded[ordinal], version, p, old, shapes, count);
        };
        section.paragraphs[index].style_id = written.id;
        std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
    }
    /// Paragraphs take an empty box, or the one that they have in the asked state.
    fn applyCheckBullet(self: *Session, info: []const u8, section: usize, index: usize, count: usize, ticked: ?bool) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        const definitions = @import("bullet_definitions.zig");
        const bullets = @import("bullet_apply.zig");
        // Bullets that this session made would lose their numbers to the new one.
        for (state.document.bullet_resources) |made| if (made.created) return error.UnsavedBulletDefinition;
        var docinfo: ?[]u8 = null;
        defer if (docinfo) |bytes| a.free(bytes);
        for (index..index + count) |at| {
            const source = docinfo orelse info;
            const box = if (ticked) |state_of_box| current: {
                try bullets.authorize(&state.document, section, at);
                const now = try @import("resource_docinfo.zig").write(a, source, version, &state.document, state.para_count, state.char_count, max_stream);
                defer a.free(now);
                const found = try bullets.reference(a, now, version, state.document.sections[section].paragraphs[at].para_shape_id);
                if (found.kind != .bullet) return error.MissingCheckBullet;
                break :current try definitions.boxIn(now, found.id orelse return error.MissingCheckBullet, state_of_box) orelse continue;
            } else definitions.emptyBox();
            const written = try definitions.add(a, source, version, box, max_stream);
            if (docinfo) |old| a.free(old);
            docinfo = written.bytes;
            try bullets.applyReference(a, &state.document, written.bytes, version, state.para_count, state.char_count, section, at, .{ .id = written.id }, max_stream);
        }
        if (docinfo != null) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
    }
    /// With `known` the bullet of that number shows the picture, and no paragraph changes.
    fn applyPictureBullet(self: *Session, info: []const u8, section: usize, index: usize, data: []const u8, count: usize, known: ?u32) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        // Bullets that this session made would lose their numbers to the new one.
        if (known == null) for (state.document.bullet_resources) |made| if (made.created) return error.UnsavedBulletDefinition;
        const file = try page_border.decodeFile(a, data);
        defer a.free(file);
        var assets = try @import("image_create_asset.zig").prepareImage(a, &state.source.file, state.chart_resources, info, version, file, max_bytes);
        defer assets.deinit(a);
        const ordinal = std.math.cast(u16, assets.ordinal) orelse return error.LimitExceeded;
        if (known) |id| {
            const changed = try @import("bullet_definitions.zig").replacePicture(a, assets.values.docinfo.?, id, ordinal);
            a.free(assets.values.docinfo.?);
            assets.values.docinfo = changed;
            std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &assets.values);
            return;
        }
        const written = try @import("bullet_definitions.zig").addPicture(a, assets.values.docinfo.?, version, ordinal, max_stream);
        a.free(assets.values.docinfo.?);
        assets.values.docinfo = written.bytes;
        for (0..count) |next| try @import("bullet_apply.zig").applyReference(a, &state.document, written.bytes, version, state.para_count, state.char_count, section, index + next, .{ .id = written.id }, max_stream);
        std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &assets.values);
    }
    /// Numbers of a definition count together, so the paragraphs from here on take a twin of it.
    fn restartNumbers(self: *Session, info: []const u8, section: usize, index: usize, first: u32) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        const definitions = @import("numbering_definition.zig");
        const bullets = @import("bullet_apply.zig");
        const current = try @import("resource_docinfo.zig").write(a, info, version, &state.document, state.para_count, state.char_count, max_stream);
        defer a.free(current);
        const behind = try definitions.followers(a, &state.document, state.decoded, current, version, section, index);
        defer a.free(behind.items);
        const written = try definitions.restart(a, info, version, behind.id, behind.items[0].level, first, max_stream);
        var docinfo: ?[]u8 = written.bytes;
        defer if (docinfo) |bytes| a.free(bytes);
        // Paragraphs of one shape share its twin.
        var twins: std.AutoHashMapUnmanaged(u16, u16) = .empty;
        defer twins.deinit(a);
        for (behind.items) |follower| {
            const p = &state.document.sections[follower.section].paragraphs[follower.paragraph];
            const old = p.para_shape_id;
            if (twins.get(old)) |shape| {
                p.para_shape_id = shape;
                continue;
            }
            try bullets.applyReference(a, &state.document, written.bytes, version, state.para_count, state.char_count, follower.section, follower.paragraph, .{ .id = written.id, .kind = .number, .level = follower.level }, max_stream);
            try twins.put(a, old, state.document.sections[follower.section].paragraphs[follower.paragraph].para_shape_id);
        }
        std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
    }
    /// The styles behind it move up in the DocInfo, in the paragraphs and in their records.
    fn removeStyle(self: *Session, removed: @import("paragraph_style_definition.zig").Removed) !void {
        const definitions = @import("paragraph_style_definition.zig");
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        var docinfo: ?[]u8 = removed.bytes;
        defer if (docinfo) |bytes| a.free(bytes);
        // Cells that were not saved yet keep style numbers of their own.
        for (state.created_tables) |tables| if (tables.entries.len != 0) return error.StyleRemovalNeedsSavedTables;
        const count = self.characterShapeCount();
        for (state.document.sections, 0..) |*part, ordinal| {
            for (part.paragraphs) |*p| {
                if (p.style_id == removed.id) try definitions.follow(a, state.decoded[ordinal], version, p, removed.old, removed.new, count);
                p.style_id = definitions.moved(p.style_id, removed.id);
            }
            var raw: ?[]u8 = null;
            errdefer if (raw) |bytes| a.free(bytes);
            for (state.style_offsets[ordinal]) |at| {
                const old = state.decoded[ordinal][at];
                if (old < removed.id) continue;
                if (raw == null) raw = try a.dupe(u8, state.decoded[ordinal]);
                raw.?[at] = definitions.moved(old, removed.id);
            }
            if (raw) |bytes| try self.publishFixedSection(ordinal, bytes, .keep);
        }
        std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
    }
    fn summaryStream(self: *const Session) !?[]const u8 {
        const state = self.stateConst();
        if (state.chart_resources.summary) |bytes| return bytes;
        const index = try state.source.file.findExact(@import("document_info.zig").path) orelse return null;
        const entry = state.source.file.entries[index];
        return if (entry.kind == 2) entry.content else error.InvalidHwpEntryKind;
    }
    /// What the file says about itself. Everything belongs to `own`, an arena.
    pub fn documentInfo(self: *const Session, own: std.mem.Allocator) !@import("../../model/document_info.zig").Observed {
        return @import("document_info.zig").read(own, try self.summaryStream());
    }
    fn applyDocumentInfo(self: *Session, value: @import("../../model/document_info.zig").Values) !void {
        const state = self.getState();
        const bytes = try @import("document_info.zig").write(state.allocator, try self.summaryStream(), value);
        if (state.chart_resources.summary) |old| state.allocator.free(old);
        state.chart_resources.summary = bytes;
    }
    fn applySectionSettings(self: *Session, section: usize, value: @import("../../model/section_settings.zig").Values) !void {
        const state = self.getState();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const raw = try @import("section_settings_write.zig").write(state.allocator, state.decoded[section], value);
        errdefer state.allocator.free(raw);
        try self.publishFixedSection(section, raw, .keep);
    }
    /// What stands behind the pages of a section, in place of what was there.
    fn applyMasterPage(self: *Session, section: usize, value: @import("../../model/master_page.zig").Values) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        const writer = @import("master_page_write.zig");
        var look: writer.Look = .{ .resources = .{ .paragraph = 0, .character = 0, .style = 0 }, .line_height = 1600, .instance = 1 };
        if (value.lines != null) {
            look.resources = try @import("control_style_resources.zig").read(self, a, .textbox);
            look.instance = try @import("equation_create_ids.zig").plan(a, state.decoded, &state.document, state.created_tables);
            var source = try self.formattingSource(a);
            defer source.deinit();
            var it = @import("../record.zig").Iterator.init(source.bytes, .{});
            var order: u32 = 0;
            while (try it.next()) |record| {
                if (record.tag != 21) continue;
                defer order += 1;
                if (order != look.resources.character or record.payload.len < 46) continue;
                look.line_height = @max(100, std.mem.readInt(u32, record.payload[42..46], .little)) *| 8 / 5;
            }
        }
        // Pending values become records first, as the paragraphs behind get other numbers.
        const settled = try self.settle(a, section, .write);
        var owns_section = settled != null;
        var next = settled orelse Settled{ .section = undefined, .tables = .{}, .backgrounds = try state.cell_backgrounds.clone(a) };
        defer {
            if (owns_section) next.section.deinit(a);
            next.tables.deinit(a);
            next.backgrounds.deinit(a);
            if (next.docinfo) |bytes| a.free(bytes);
        }
        const raw = if (owns_section) next.section.rebased_source.?.bytes else state.decoded[section];
        const count = @import("editor_checkpoint.zig").originalRecordCount(state.document.sections[section]);
        const written = try writer.write(a, raw, version, value, look);
        const changed = @import("page_settings_rebase.zig").project(a, written.bytes, version, count, self.styleCount()) catch |err| {
            a.free(written.bytes);
            return err;
        };
        if (owns_section) next.section.deinit(a);
        next.section = changed;
        owns_section = true;
        next.exchange(state, section);
        errdefer next.exchange(state, section);
        if (value.lines != null and value.alignment != .left) {
            const info = try self.originalInfo();
            defer if (info.owned) a.free(info.bytes);
            for (written.lines.first..written.lines.first + written.lines.count) |index|
                try @import("paragraph_alignment_apply.zig").apply(a, &state.document, info.bytes, version, state.para_count, section, index, if (value.alignment == .right) 2 else 3, max_stream);
        }
        // The whole file has to hold together.
        const saved = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        a.free(saved.bytes);
    }
    /// The master pages of a section as lines, where they hold nothing else.
    pub fn masterPageLines(self: *const Session, own: std.mem.Allocator, section: usize) ![]const @import("../../model/master_page.zig").Observed {
        try self.materializeLiveText();
        const state = self.stateConst();
        const version = state.source.header.version();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const settled = try self.settle(own, section, .keep);
        const raw = if (settled) |value| value.section.rebased_source.?.bytes else state.decoded[section];
        const info = if (state.chart_resources.docinfo) |bytes| bytes else try state.source.decodeDocInfo(own, max_stream);
        const pending = state.document.paragraph_resources;
        const resources: @import("paragraph_resource_values.zig").Values = .{ .entries = .{ .items = pending, .capacity = pending.len, .pointer_stability = .{} } };
        const current = try resources.write(own, info, version, state.para_count, max_stream);
        const shapes = try @import("paragraph_display_shapes.zig").read(own, current, version, state.para_count + pending.len);
        const alignments = try own.alloc(u32, shapes.len);
        for (alignments, shapes) |*alignment, shape| alignment.* = shape.alignment;
        return @import("master_page_write.zig").read(own, raw, version, alignments);
    }
    /// Zero without master pages, and otherwise another number whenever one comes, changes or goes.
    pub fn masterPageStamp(self: *const Session, a: std.mem.Allocator) !u32 {
        var hash: std.hash.Crc32 = .init();
        var some = false;
        for (self.stateConst().decoded) |raw| some = try @import("master_page_write.zig").stamp(&hash, a, raw) or some;
        return if (some) @max(hash.final(), 1) else 0;
    }
    const Named = struct { section: usize, index: usize, id: u32, changes: bool };
    /// The number by which a reference in `host` finds a paragraph. Many files give all of them the same one.
    fn referenceParagraph(self: *const Session, host: usize, section: usize, index: usize) !Named {
        const sections = self.stateConst().document.sections;
        if (section >= sections.len) return error.InvalidSection;
        if (index >= sections[section].paragraphs.len) return error.InvalidParagraph;
        // The insertion writes the paragraphs of its own section only.
        if (section != host and sections[section].paragraphs[index].source_node == null) return error.UnsupportedControlInsertOwner;
        const own = sections[section].paragraphs[index].instance_id;
        var same: usize = 0;
        var last: u32 = 0;
        for (sections) |part| for (part.paragraphs) |one| {
            same += @intFromBool(one.instance_id == own);
            last = @max(last, one.instance_id & 0x3fffffff);
        };
        const kept = own != 0 and same == 1;
        return .{ .section = section, .index = index, .id = if (kept) own else last + 1, .changes = !kept };
    }
    fn nameParagraph(self: *Session, section: usize, index: usize, id: u32) !void {
        const state = self.getState();
        const node = try state.document.sections[section].paragraphs[index].originalNode();
        const raw = try state.allocator.dupe(u8, state.decoded[section]);
        errdefer state.allocator.free(raw);
        var it = @import("../record.zig").Iterator.init(state.decoded[section], .{});
        var order: u32 = 0;
        while (try it.next()) |record| : (order += 1) if (order == node) {
            const at = @import("../body/paragraph_header.zig").Header.instance_id_offset;
            if (record.tag != 66 or record.payload.len < at + 4) return error.SourceBindingMismatch;
            std.mem.writeInt(u32, raw[record.offset + record.raw.len - record.payload.len + at ..][0..4], id, .little);
            break;
        } else return error.SourceBindingMismatch;
        try self.publishFixedSection(section, raw, .keep);
        state.document.sections[section].paragraphs[index].instance_id = id;
    }
    /// Typing works out only the calculations that read the edited cell.
    fn recalculate(self: *Session, section: usize) !void {
        const state = self.getState();
        if (section >= state.document.sections.len) return error.InvalidSection;
        try self.materializeLiveText();
        const Context = struct {
            source: []const u8,
            version: @import("../version.zig").Version,
            char_count: usize,
            original: *const model.Section,
            fn prepare(a: std.mem.Allocator, draft: *model.Section, own: @This()) !void {
                _ = try @import("formula_recalculate.zig").applyDraft(a, own.source, own.version, draft, own.char_count, .{});
                if (@import("../../model/equality.zig").semantic(model.Section, own.original.*, draft.*)) return error.FormulasAreCurrent;
            }
        };
        const target = &state.document.sections[section];
        try @import("../../model/transaction.zig").apply(state.allocator, target, Context{ .source = state.decoded[section], .version = state.source.header.version(), .char_count = self.characterShapeCount(), .original = target }, Context.prepare);
        state.refreshSourceViews();
    }
    /// The text of cross references changes in the records, with what the section holds now.
    fn applyFieldTexts(self: *Session, section: usize, texts: []const @import("../../model/field_text.zig").Value) !void {
        const state = self.getState();
        const a = state.allocator;
        if (section >= state.document.sections.len) return error.InvalidSection;
        var settled = try self.settledSection(a, section);
        defer if (settled) |*value| value.deinit(a);
        if (settled) |*value| value.exchange(state, section);
        errdefer if (settled) |*value| value.exchange(state, section);
        const writer = @import("field_text_write.zig");
        const now = &state.document.sections[section];
        const edits = try a.alloc(writer.Edit, texts.len);
        defer a.free(edits);
        for (edits, texts) |*to, text| {
            if (text.paragraph >= now.paragraphs.len) return error.InvalidParagraph;
            to.* = .{ .node = try now.paragraphs[text.paragraph].originalNode(), .start = text.start, .end = text.end, .text = text.text };
        }
        const bytes = try writer.write(a, state.decoded[section], edits, max_stream);
        var changed = @import("page_settings_rebase.zig").project(a, bytes, state.source.header.version(), @import("editor_checkpoint.zig").originalRecordCount(now.*), self.styleCount()) catch |err| {
            a.free(bytes);
            return err;
        };
        std.mem.swap(model.Section, now, &changed);
        changed.deinit(a);
        state.refreshSourceViews();
    }
    /// The records of the section move into two, and the ones behind it move on by one place.
    fn applySectionBreak(self: *Session, section: usize, anchor: @import("created_table_anchor.zig").Anchor) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        const Tables = @import("created_table_values.zig").Values;
        const rebase = @import("page_settings_rebase.zig").project;
        const count = state.document.sections.len;
        if (section >= count) return error.InvalidSection;
        if (state.formatting_batch != null) return error.MutationInProgress;
        const paragraphs = state.document.sections[section].paragraphs;
        const host = try @import("created_table_anchor.zig").resolve(a, &state.document.sections[section], anchor);
        if (paragraphs[host].parent_node != null) return error.UnsupportedControlInsertOwner;
        var ordinal: usize = 0;
        for (paragraphs[0..host]) |one| ordinal += @intFromBool(one.parent_node == null);
        // Pending values become records first, as the paragraphs find another section.
        var settled = try self.settle(a, section, .write);
        defer if (settled) |*value| value.deinit(a);
        const raw = if (settled) |value| value.section.rebased_source.?.bytes else state.decoded[section];
        const records = @import("editor_checkpoint.zig").originalRecordCount(state.document.sections[section]);
        const parts = try @import("section_break.zig").split(a, raw, ordinal);
        var left = rebase(a, parts.left, version, records, self.styleCount()) catch |err| {
            a.free(parts.left);
            a.free(parts.right);
            return err;
        };
        errdefer left.deinit(a);
        var right = rebase(a, parts.right, version, records, self.styleCount()) catch |err| {
            a.free(parts.right);
            return err;
        };
        errdefer right.deinit(a);
        // The sections behind have no place of their own in the file any more.
        const bases = try a.alloc(?@import("../../model/section_source_basis.zig").Basis, count);
        defer a.free(bases);
        @memset(bases, null);
        errdefer for (bases) |*basis| if (basis.*) |*value| value.deinit(a);
        for (state.document.sections[section + 1 ..], section + 1..) |other, index| {
            if (other.rebased_source != null) continue;
            const own: @import("../../model/section_source_basis.zig").Basis = .{ .bytes = state.decoded[index], .style_offsets = state.style_offsets[index], .original_record_count = other.source_record_count };
            bases[index] = try own.clone(a);
        }
        const sections = try a.alloc(model.Section, count + 1);
        errdefer a.free(sections);
        const tables = try a.alloc(Tables, count + 1);
        errdefer a.free(tables);
        for (sections, tables, 0..) |*to, *values, index| {
            if (index == section or index == section + 1) {
                to.* = if (index == section) left else right;
                values.* = .{};
                continue;
            }
            const from = if (index < section) index else index - 1;
            to.* = state.document.sections[from];
            if (bases[from]) |basis| to.rebased_source = basis;
            values.* = state.created_tables[from];
        }
        var backgrounds = try (if (settled) |value| value.backgrounds else state.cell_backgrounds).clone(a);
        errdefer backgrounds.deinit(a);
        for (backgrounds.entries) |*entry| if (entry.edit.section > section) {
            entry.edit.section += 1;
        };
        const settled_info = if (settled) |value| if (value.replaces_docinfo) value.docinfo else null else null;
        const info = if (settled_info orelse state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        errdefer a.free(info);
        const place = try @import("../docinfo/section_count.zig").locate(info, version);
        std.mem.writeInt(u16, info[place.payload_offset..][0..2], std.math.cast(u16, count + 1) orelse return error.LimitExceeded, .little);
        const views = try State.Views.init(a, count + 1);
        errdefer views.deinit(a);
        // The whole file has to hold together before anything of the session changes.
        {
            var draft = state.*;
            draft.document.sections = sections;
            draft.created_tables = tables;
            draft.cell_backgrounds = backgrounds;
            draft.chart_resources.docinfo = info;
            draft.useViews(views);
            const saved = try @as(*const Session, @ptrCast(&draft)).save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
            a.free(saved.bytes);
        }
        state.document.sections[section].deinit(a);
        state.created_tables[section].deinit(a);
        a.free(state.document.sections);
        a.free(state.created_tables);
        state.cell_backgrounds.deinit(a);
        if (state.chart_resources.docinfo) |bytes| a.free(bytes);
        state.document.sections = sections;
        state.created_tables = tables;
        state.cell_backgrounds = backgrounds;
        state.chart_resources.docinfo = info;
        state.views.deinit(a);
        state.useViews(views);
    }
    fn applyPageBorder(self: *Session, section: usize, value: page_border.Values) !void {
        if (section >= self.getState().document.sections.len) return error.InvalidSection;
        return self.applyFill(section, .{ .pages = value }, value.image);
    }
    /// The picture behind the cell that holds the paragraph.
    fn applyCellPicture(self: *Session, section: usize, anchor: @import("created_table_anchor.zig").Anchor, image: page_border.ImageChange) !void {
        const state = self.getState();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const host = try @import("created_table_anchor.zig").resolve(state.allocator, &state.document.sections[section], anchor);
        // Unsaved looks of the cell become records first, and the picture goes on top of them.
        var settled = try self.settledSection(state.allocator, section);
        defer if (settled) |*value| value.deinit(state.allocator);
        if (settled) |*value| value.exchange(state, section);
        errdefer if (settled) |*value| value.exchange(state, section);
        if (state.cell_backgrounds.hasSection(section)) return error.UnsupportedControlInsertOwner;
        return self.applyFill(section, .{ .cell = host }, image);
    }
    /// A new border resource, the record that names it and the file of a new picture move together.
    fn applyFill(self: *Session, section: usize, target: union(enum) { pages: page_border.Values, cell: usize }, image: page_border.ImageChange) !void {
        const state = self.getState();
        const a = state.allocator;
        const version = state.source.header.version();
        const info = try self.originalInfo();
        defer if (info.owned) a.free(info.bytes);
        const file = if (image == .file) try page_border.decodeFile(a, image.file.data) else null;
        defer if (file) |bytes| a.free(bytes);
        var assets = if (file) |bytes| try @import("image_create_asset.zig").prepareImage(a, &state.source.file, state.chart_resources, info.bytes, version, bytes, max_bytes) else null;
        defer if (assets) |*made| made.deinit(a);
        const base = if (assets) |made| made.values.docinfo.? else info.bytes;
        const data = if (assets) |made| made.ordinal else null;
        const written = switch (target) {
            .pages => |value| try @import("page_border_section.zig").write(a, base, state.decoded[section], version, value, data, max_stream),
            .cell => |host| try @import("cell_picture_section.zig").write(a, base, state.decoded[section], version, state.document.sections[section].paragraphs, host, image, data, max_stream),
        };
        errdefer a.free(written.raw);
        if (assets) |*made| {
            a.free(made.values.docinfo.?);
            made.values.docinfo = written.docinfo;
            const Values = @import("../chart/created_resources.zig").Values;
            std.mem.swap(Values, &state.chart_resources, &made.values);
            errdefer std.mem.swap(Values, &state.chart_resources, &made.values);
            return self.publishFixedSection(section, written.raw, .keep);
        }
        var docinfo = written.docinfo;
        defer if (docinfo) |bytes| a.free(bytes);
        const adds_resource = docinfo != null;
        if (adds_resource) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
        errdefer if (adds_resource) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
        try self.publishFixedSection(section, written.raw, .keep);
    }
    pub fn pageSettings(self: *const Session, a: std.mem.Allocator, section: usize) !@import("page_settings_snapshot.zig").Setting {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("page_settings_snapshot.zig").read(a, state.decoded[section], state.source.header.version());
    }
    pub fn sectionSettings(self: *const Session, a: std.mem.Allocator, section: usize) !@import("section_settings_snapshot.zig").Setting {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        var setting = try @import("section_settings_snapshot.zig").read(a, state.decoded[section], state.source.header.version());
        setting.memo_shape_count = state.memo_shape_count;
        return setting;
    }
    pub fn paragraphFlow(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("paragraph_flow_snapshot.zig").Flow {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("paragraph_flow_snapshot.zig").read(a, state.decoded[section], state.source.header.version(), state.document.sections[section]);
    }
    /// Caller releases the owned declaration array with column_sources_snapshot.free.
    pub fn columnSources(self: *const Session, a: std.mem.Allocator, section: usize) ![]@import("column_sources_snapshot.zig").Declaration {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const columns = @import("column_sources_snapshot.zig");
        const rows = try columns.read(a, state.decoded[section], state.source.header.version());
        errdefer columns.free(a, rows);
        const flows = try self.paragraphFlow(a, section);
        defer a.free(flows);
        try columns.bindCurrent(a, rows, flows);
        var begin: usize = 0;
        while (begin < rows.len) {
            const owner = rows[begin].current_paragraph.?;
            var end = begin + 1;
            while (end < rows.len and rows[end].current_paragraph == owner) end += 1;
            const p = state.document.sections[section].paragraphs[owner];
            try @import("column_anchor_position.zig").bind(p.tokens, rows[begin..end]);
            begin = end;
        }
        return rows;
    }
    pub fn characterRanges(self: *const Session, a: std.mem.Allocator, section: usize, index: usize) ![]@import("character_display_ranges.zig").Range {
        try self.materializeLiveText();
        if (index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        const state = self.stateConst();
        return @import("character_display_ranges.zig").read(a, state.document.sections[section].paragraphs[index], self.characterShapeCount());
    }

    pub const FormattingSource = struct {
        allocator: std.mem.Allocator,
        bytes: []u8,
        version: @import("../version.zig").Version,
        pub fn deinit(self: *FormattingSource) void {
            self.allocator.free(self.bytes);
            self.* = undefined;
        }
    };
    pub fn formattingSource(self: *const Session, a: std.mem.Allocator) !FormattingSource {
        const state = self.stateConst();
        var prepared = try self.cellResources(a);
        const bytes = prepared.bytes;
        prepared.bytes = &.{};
        prepared.deinit(a);
        return .{ .allocator = a, .bytes = bytes, .version = state.source.header.version() };
    }
    /// Readonly source-specific admission. No resource IDs or History are created.
    pub fn validateFormattingSource(self: *const Session, a: std.mem.Allocator, owner: @import("../../model/formatting_patch.zig").Owner, ranges: []const @import("../../model/formatting_patch.zig").Range, patch: @import("../../model/formatting_patch.zig").Patch, cached: ?*const FormattingSource) !void {
        if (patch.paragraph.bullet) |value| {
            try self.authorizeBullet(owner.section, owner.paragraph);
            var local: ?FormattingSource = null;
            defer if (local) |*v| v.deinit();
            const source = if (cached) |v| v else blk: {
                local = try self.formattingSource(a);
                break :blk &local.?;
            };
            const id = try self.paragraphShapeId(owner.section, owner.paragraph);
            _ = try @import("bullet_apply.zig").reference(a, source.bytes, source.version, id);
            try @import("bullet_apply.zig").eligible(a, source.bytes, source.version, value);
        }
        if (patch.paragraph.spacing) |value| {
            const shapes = try self.paragraphShapes(a);
            defer a.free(shapes);
            const id = try self.paragraphShapeId(owner.section, owner.paragraph);
            if (id >= shapes.len) return error.InvalidParagraphShapeReference;
            if (value.kind == 3 and shapes[id].modern_spacing == null) return error.UnsupportedParagraphSpacing;
        }
        if (@import("../../model/paragraph_flags.zig").has(patch.paragraph.flags)) {
            var own: ?FormattingSource = null;
            defer if (own) |*value| value.deinit();
            const source = if (cached) |value| value else blk: {
                own = try self.formattingSource(a);
                break :blk &own.?;
            };
            const paragraph_id = try self.paragraphShapeId(owner.section, owner.paragraph);
            var it = try @import("../docinfo/reader.zig").Iterator.init(source.bytes, source.version, .{});
            var id: usize = 0;
            var found = false;
            var tabs: u32 = 0;
            while (try it.next()) |record| {
                tabs += @intFromBool(record.value == .tab_def);
                if (record.value != .para_shape) continue;
                if (id == paragraph_id) {
                    // Tab definitions stand before the paragraph shapes of DocInfo.
                    if (patch.paragraph.flags.tabs) |tab| if (tab >= tabs) return error.UnknownTabDefinition;
                    const verified = try @import("paragraph_flags_payload.zig").write(a, record.framing.payload, source.version, patch.paragraph.flags, max_stream);
                    a.free(verified);
                    found = true;
                    break;
                }
                id += 1;
            }
            if (!found) return error.InvalidParagraphShapeReference;
        }
        if (@import("../../model/border_fill_patch.zig").has(patch.paragraph.border_fill)) {
            var own = try self.formattingSource(a);
            defer own.deinit();
            const id = try self.paragraphShapeId(owner.section, owner.paragraph);
            const alignment = try @import("border_fill_paragraph_current.zig").alignment(own.bytes, own.version, id);
            const verified = try @import("paragraph_alignment_docinfo.zig").writeWithResource(a, own.bytes, own.version, id, alignment, .{}, null, patch.paragraph.flags, patch.paragraph.border_fill, max_stream);
            a.free(verified.bytes);
        }
        if (!patch.hasCharacter()) return;
        const spans = try self.characterRanges(a, owner.section, owner.paragraph);
        defer a.free(spans);
        var local: ?FormattingSource = null;
        defer if (local) |*owned| owned.deinit();
        const current = if (cached) |known| known else blk: {
            local = try self.formattingSource(a);
            break :blk &local.?;
        };
        const version = current.version;
        var iterator = try @import("../docinfo/reader.zig").Iterator.init(current.bytes, version, .{});
        var id: u32 = 0;
        while (try iterator.next()) |record| {
            if (record.value != .char_shape) continue;
            var selected = false;
            for (spans) |span| {
                if (span.char_shape_id != id) continue;
                for (ranges) |range| if (@max(span.start_unit, range.startUnit) < @min(span.end_unit, range.endUnit)) {
                    selected = true;
                    break;
                };
            }
            if (selected) {
                if (patch.character.border_fill != null) {
                    const verified = try @import("character_property_docinfo.zig").write(a, current.bytes, version, id, patch.character, max_stream);
                    a.free(verified.bytes);
                    continue;
                }
                const verified = try @import("character_property_payload.zig").write(a, record.framing.payload, version, patch.character, max_stream);
                a.free(verified);
            }
            id += 1;
        }
    }

    /// Caller-owned scalar snapshot, never a second mutable resource model.
    pub fn fontFaces(self: *const Session, a: std.mem.Allocator) ![]@import("../../model/font_face_value.zig").Value {
        try self.materializeLiveText();
        return self.fontSnapshot(a, false);
    }

    pub fn fontFaceMetadata(self: *const Session, a: std.mem.Allocator) ![]@import("font_face_snapshot.zig").Metadata {
        try self.materializeLiveText();
        return self.fontSnapshot(a, true);
    }

    /// Current DocInfo resources; caller owns the rows and gradient arrays.
    pub fn borderFillSources(self: *const Session, a: std.mem.Allocator) ![]@import("border_fill_sources.zig").Source {
        try self.materializeLiveText();
        var prepared = try self.cellResources(a);
        defer prepared.deinit(a);
        return @import("border_fill_sources.zig").read(a, prepared.bytes, self.stateConst().source.header.version(), 1_000_000);
    }

    fn cellResources(self: *const Session, a: std.mem.Allocator) !@import("cell_background_write.zig").Prepared {
        const state = self.stateConst();
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        const effective = self.formattingDocument();
        const current = try @import("resource_docinfo.zig").write(a, decoded, state.source.header.version(), &effective, state.para_count, state.char_count, max_stream);
        defer a.free(current);
        var prepared = try @import("cell_background_write.zig").info(a, current, state.source.header.version(), state.cell_backgrounds.entries, max_stream);
        errdefer prepared.deinit(a);
        try prepared.validate(a, state.decoded, &state.document, state.source.header.version());
        return prepared;
    }

    fn fontSnapshot(self: *const Session, a: std.mem.Allocator, comptime metadata: bool) ![]if (metadata) @import("font_face_snapshot.zig").Metadata else @import("../../model/font_face_value.zig").Value {
        const state = self.stateConst();
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        const effective = self.formattingDocument();
        const current = try @import("resource_docinfo.zig").write(a, decoded, state.source.header.version(), &effective, state.para_count, state.char_count, max_stream);
        defer a.free(current);
        const snapshot = @import("font_face_snapshot.zig");
        return if (metadata) snapshot.readMetadata(a, current, state.source.header.version(), 1_000_000, 4096) else snapshot.read(a, current, state.source.header.version(), 1_000_000, 4096);
    }

    /// Caller-owned scalar snapshot, never a second mutable resource model.
    pub fn characterShapes(self: *const Session, a: std.mem.Allocator) ![]@import("character_display_shapes.zig").Shape {
        try self.materializeLiveText();
        const state = self.stateConst();
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        const effective = self.formattingDocument();
        const current = try @import("resource_docinfo.zig").write(a, decoded, state.source.header.version(), &effective, state.para_count, state.char_count, max_stream);
        defer a.free(current);
        return @import("character_display_shapes.zig").read(a, current, state.source.header.version(), self.characterShapeCount());
    }

    /// Caller owns the immutable resource snapshot.
    pub fn bulletDefinitions(self: *const Session, a: std.mem.Allocator) !@import("../../model/paragraph_bullet_definition.zig").Snapshot {
        var current = try self.formattingSource(a);
        defer current.deinit();
        return @import("bullet_definitions.zig").read(a, current.bytes, current.version);
    }
    pub fn authorizeBullet(self: *const Session, section: usize, paragraph_index: usize) !void {
        try self.materializeLiveText();
        try @import("bullet_apply.zig").authorize(&self.stateConst().document, section, paragraph_index);
    }
    fn currentDocInfo(self: *const Session, a: std.mem.Allocator) ![]u8 {
        try self.materializeLiveText();
        const state = self.stateConst();
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try state.source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        const effective = self.formattingDocument();
        return @import("resource_docinfo.zig").write(a, decoded, state.source.header.version(), &effective, state.para_count, state.char_count, max_stream);
    }
    pub fn paragraphShapes(self: *const Session, a: std.mem.Allocator) ![]@import("paragraph_display_shapes.zig").Shape {
        const current = try self.currentDocInfo(a);
        defer a.free(current);
        return @import("paragraph_display_shapes.zig").read(a, current, self.stateConst().source.header.version(), self.paragraphShapeCount());
    }
    pub fn paragraphBorderSources(self: *const Session, a: std.mem.Allocator) ![]@import("paragraph_border_sources.zig").Shape {
        const current = try self.currentDocInfo(a);
        defer a.free(current);
        return @import("paragraph_border_sources.zig").read(a, current, self.stateConst().source.header.version());
    }
    pub fn characterBorderSources(self: *const Session, a: std.mem.Allocator) ![]@import("paragraph_border_sources.zig").Shape {
        const current = try self.currentDocInfo(a);
        defer a.free(current);
        return @import("paragraph_border_sources.zig").readCharacters(a, current, self.stateConst().source.header.version());
    }

    pub fn tabDefinitions(self: *const Session, a: std.mem.Allocator) ![]@import("tab_definition_source.zig").Definition {
        // One that this session made stands in the DocInfo of the session only.
        const state = self.stateConst();
        const source = state.source;
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        return @import("tab_definition_source.zig").read(a, decoded, source.header.version());
    }

    pub fn paragraphNumberingDefinitions(self: *const Session, a: std.mem.Allocator) ![]@import("paragraph_numbering_source.zig").Definition {
        // A numbering that this session made stands in the DocInfo of the session only.
        const state = self.stateConst();
        const source = state.source;
        const decoded = if (state.chart_resources.docinfo) |bytes| try a.dupe(u8, bytes) else try source.decodeDocInfo(a, max_stream);
        defer a.free(decoded);
        return @import("paragraph_numbering_source.zig").read(a, decoded, source.header.version());
    }

    /// Scalar inventory only; includes pending created cells without copying text
    /// or resolving anchor order. It never grants edit ownership or permission.
    /// Caller owns the returned sections slice. Native wire total is inclusive.
    pub fn independentTextCoverage(self: *const Session, a: std.mem.Allocator) !@import("../../model/text_transaction.zig").Coverage {
        const tx = @import("../../model/text_transaction.zig");
        const state = self.stateConst();
        if (state.document.sections.len != state.created_tables.len) return error.SourceBindingMismatch;
        if (state.document.sections.len > tx.limits.sections) return error.LimitExceeded;
        const sections = try a.alloc(tx.SectionCoverage, state.document.sections.len);
        errdefer a.free(sections);
        var total: usize = 0;
        var created: usize = 0;
        for (state.document.sections, state.created_tables, sections, 0..) |section, tables, *row, index| {
            var count = section.paragraphs.len;
            if (count > tx.limits.snapshot_paragraphs) return error.LimitExceeded;
            for (tables.entries) |entry| {
                const cells = std.math.mul(usize, entry.value.table.plan.rows, entry.value.table.plan.columns) catch return error.LimitExceeded;
                if (cells == 0 or cells != entry.value.table.cells.len) return error.InvalidCreatedTableCells;
                count = std.math.add(usize, count, cells) catch return error.LimitExceeded;
                created = std.math.add(usize, created, cells) catch return error.LimitExceeded;
                if (count > tx.limits.snapshot_paragraphs) return error.LimitExceeded;
            }
            total = std.math.add(usize, total, count) catch return error.LimitExceeded;
            if (total > tx.limits.snapshot_paragraphs) return error.LimitExceeded;
            row.* = .{ .section = @intCast(index), .paragraphs = @intCast(count) };
        }
        return .{ .sections = sections, .paragraphs = @intCast(total), .created_cell_paragraphs = @intCast(created) };
    }

    pub fn paragraphCount(self: *const Session, section: usize) !usize {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return state.document.sections[section].paragraphs.len;
    }

    pub fn paragraph(self: *const Session, section: usize, index: usize) !ParagraphInfo {
        if (index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        const p = self.stateConst().document.sections[section].paragraphs[index];
        return .{ .source_node = p.source_node, .parent_node = p.parent_node, .style_id = p.style_id };
    }

    pub fn validateTextSourcePolicy(self: *const Session, section: usize) !void {
        try self.materializeLiveText();
        const state = self.stateConst();
        try @import("text_source_policy.zig").validate(state.allocator, state.decoded, state.source.header.version(), section);
    }
    pub fn textSourceProtection(self: *const Session, a: std.mem.Allocator, section: usize) !@import("text_source_protection.zig").Snapshot {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        return @import("text_source_protection.zig").read(a, state.decoded, state.source.header.version(), section, state.document.sections[section]);
    }

    pub fn editableTextLength(self: *const Session, a: std.mem.Allocator, section: usize, index: usize) !u32 {
        if (index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        const state = self.stateConst();
        if (state.live_text) |backing| if (backing.section == section and backing.paragraph == index) return @intCast(backing.len() - 1);
        const paragraph_value = self.stateConst().document.sections[section].paragraphs[index];
        const bytes = try @import("plain_text_content.zig").editableTextBytes(a, paragraph_value);
        defer a.free(bytes);
        if (bytes.len < 2 or bytes.len % 2 != 0 or std.mem.readInt(u16, bytes[bytes.len - 2 ..][0..2], .little) != 13) return error.UnsupportedParagraphTerminator;
        return std.math.cast(u32, bytes.len / 2 - 1) orelse error.LimitExceeded;
    }

    /// Owned UTF-16LE token bytes, including the original paragraph terminator.
    pub fn copyText(self: *const Session, a: std.mem.Allocator, section: usize, index: usize) ![]u8 {
        if (index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        const state = @constCast(self.stateConst());
        if (state.live_text) |*backing| if (backing.section == section and backing.paragraph == index) return backing.materialize(a);
        return @import("plain_text.zig").textBytes(a, self.stateConst().document.sections[section].paragraphs[index]);
    }

    /// 원본 current reference의 plain 문단만 읽는다. 전체 canonical materialize 없음.
    pub fn copySourceTextWindowUtf16(self: *const Session, a: std.mem.Allocator, section: usize, host: @import("created_table_anchor.zig").Host, start: u32, end: u32) !@import("live_text_window.zig").Window {
        if (host != .original_node) return error.UnsupportedTextWindowReference;
        const state = @constCast(self.stateConst());
        if (section >= state.document.sections.len) return error.InvalidSection;
        const current = state.document.sections[section];
        // 같은 검증 owner의 연속 ACK 읽기는 문단 배열 전체 재탐색도 피한다.
        if (state.live_text) |*backing| if (backing.section == section and backing.source_node == host.original_node) {
            if (backing.paragraph >= current.paragraphs.len) return error.SourceBindingMismatch;
            const selected = current.paragraphs[backing.paragraph];
            if (try selected.originalNode() != host.original_node or selected.source_node.? >= current.source_record_count) return error.SourceBindingMismatch;
            if (selected.parent_node) |parent| if (parent >= current.source_record_count) return error.SourceBindingMismatch;
            return @import("live_text_window.zig").gap(a, selected, backing, start, end);
        };
        var found: ?usize = null;
        for (current.paragraphs, 0..) |p, i| {
            if (p.source_node == null or p.source_node.? != host.original_node) continue;
            if (found != null or try p.originalNode() >= current.source_record_count) return error.SourceBindingMismatch;
            if (p.parent_node) |parent| if (parent >= current.source_record_count) return error.SourceBindingMismatch;
            found = i;
        }
        const index = found orelse return error.MissingParagraphSource;
        const p = current.paragraphs[index];
        if (state.live_text) |*backing| if (backing.section == section and backing.paragraph == index) {
            return @import("live_text_window.zig").gap(a, p, backing, start, end);
        };
        const window = try @import("live_text_window.zig").canonical(a, p, start, end);
        state.live_totals.window_copy_units += end - start;
        return window;
    }
    /// Synchronous borrowed input; one command and one surrounding history event.
    pub fn applyCellBorders(self: *Session, edits: []const @import("cell_border_values.zig").Edit) !void {
        if (edits.len == 0) return;
        return self.apply(.{ .set_cell_borders = edits });
    }
    fn applyCellBordersBody(self: *Session, edits: []const @import("cell_border_values.zig").Edit) !void {
        if (edits.len == 0) return;
        const state = self.getState();
        const original = try self.originalInfo();
        defer if (original.owned) state.allocator.free(original.bytes);
        try @import("h5cell_border_batch.zig").apply(state.allocator, &state.cell_backgrounds, state.decoded, state.source.header.version(), &state.document, original.bytes, edits, max_stream);
    }

    pub fn applyCellStyles(self: *Session, edits: []const @import("h5cell_style_batch.zig").Request) !void {
        if (edits.len == 0) return;
        return self.apply(.{ .set_cell_styles = edits });
    }
    fn applyCellStylesBody(self: *Session, edits: []const @import("h5cell_style_batch.zig").Request) !void {
        if (edits.len == 0) return;
        const state = self.getState();
        const original = try self.originalInfo();
        defer if (original.owned) state.allocator.free(original.bytes);
        try @import("h5cell_style_batch.zig").apply(state.allocator, &state.cell_backgrounds, state.decoded, state.source.header.version(), &state.document, original.bytes, edits, max_stream);
    }
    pub fn applyCellFills(self: *Session, edits: []const @import("h5cell_fill_batch.zig").Request) !void {
        if (edits.len == 0) return;
        return self.apply(.{ .set_cell_fills = edits });
    }
    fn applyCellFillsBody(self: *Session, edits: []const @import("h5cell_fill_batch.zig").Request) !void {
        if (edits.len == 0) return;
        const state = self.getState();
        const original = try self.originalInfo();
        defer if (original.owned) state.allocator.free(original.bytes);
        try @import("h5cell_fill_batch.zig").apply(state.allocator, &state.cell_backgrounds, state.decoded, state.source.header.version(), &state.document, original.bytes, edits, max_stream);
    }

    fn publishDrawingDeletion(self: *Session, a: std.mem.Allocator, section: usize, before: []const u8, prepared: *@import("../chart/create_session.zig").Prepared) !void {
        const state = self.getState();
        var prospective = state.*;
        const sections = try a.dupe(model.Section, state.document.sections);
        defer a.free(sections);
        sections[section] = prepared.section;
        prospective.document.sections = sections;
        const tables = try a.dupe(@import("created_table_values.zig").Values, state.created_tables);
        defer a.free(tables);
        tables[section] = prepared.tables;
        prospective.created_tables = tables;
        prospective.cell_backgrounds = prepared.backgrounds;
        const decoded = try a.dupe([]u8, state.decoded);
        defer a.free(decoded);
        const offsets = try a.dupe([]usize, state.style_offsets);
        defer a.free(offsets);
        prospective.decoded = decoded;
        prospective.style_offsets = offsets;
        prospective.refreshSourceViews();
        const draft: *const Session = @ptrCast(&prospective);
        const after = try draft.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        defer a.free(after.bytes);
        try @import("../chart/delete_verify.zig").verify(a, before, after.bytes, section);
        std.mem.swap(model.Section, &state.document.sections[section], &prepared.section);
        std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[section], &prepared.tables);
        std.mem.swap(@import("cell_background_values.zig").Values, &state.cell_backgrounds, &prepared.backgrounds);
        state.refreshSourceViews();
    }

    /// Check before any external-history barrier, lazy materialization or cache invalidation.
    fn requireManagedAnchoredDispatch(self: *const Session, command: Command) !void {
        const generated_insets = command == .edit_created_cell_properties and command.edit_created_cell_properties.insets != null;
        if (!generated_insets and command != .set_created_table_default_insets and command != .resize_picture_anchored and command != .set_picture_crop and command != .edit_drawing_fill_color and command != .edit_drawing_outline_width and command != .edit_drawing_outline_style and command != .edit_drawing_outline_color and command != .edit_table_caption_side and command != .edit_textbox_inner_insets and command != .edit_textbox_body_flow and command != .delete_chart and command != .delete_picture and command != .delete_drawing and command != .delete_equation and command != .delete_table and command != .delete_created_table and command != .edit_chart_series_structure and command != .edit_chart_category_structure and command != .edit_chart_point_structure) return;
        if (!self.historyTransactionActive() or self.stateConst().history_poison_observer == null) return error.HistoryProtocol2Required;
    }
    pub fn apply(self: *Session, command: Command) !void {
        if (command == .edit_page_restart) return error.HistoryProtocol2Required;
        if (command == .set_cell_vertical_alignment_block or command == .set_cell_insets or command == .set_table_default_insets) return error.HistoryProtocol2Required;
        if (command == .resize_picture_anchored or command == .set_picture_crop or command == .edit_drawing_fill_color or command == .edit_drawing_outline_width or command == .edit_drawing_outline_style or command == .edit_drawing_outline_color or command == .edit_table_caption_side or command == .edit_textbox_inner_insets or command == .edit_textbox_body_flow or command == .delete_chart or command == .delete_picture or command == .delete_drawing or command == .delete_equation or command == .delete_table or command == .delete_created_table or command == .edit_chart_series_structure or command == .edit_chart_category_structure or command == .edit_chart_point_structure) return error.HistoryProtocol2Required;
        return self.applyWithFontCache(command, null);
    }
    pub fn applyWithFontCache(self: *Session, command: Command, font_cache: ?*@import("../../model/batch_font_lookup.zig").Cache) !void {
        if (command == .edit_page_restart and (!self.historyTransactionActive() or self.stateConst().history_poison_observer == null)) return error.HistoryProtocol2Required;
        if (command == .set_cell_vertical_alignment_block or command == .set_cell_insets or command == .set_table_default_insets) try self.requireManagedCellBlock();
        try self.requireManagedAnchoredDispatch(command);
        self.invalidateStrictLayout();
        // Helpers may replace a whole Section clone. Refresh borrowed bases before returning.
        defer if (self.getState().has_source_rebases) self.getState().refreshSourceViews();
        errdefer if (font_cache) |cache| cache.clear();
        errdefer if (self.getState().formatting_batch) |context| context.characters.abort(self.getState().allocator);
        // Grouped policy proof borrows immutable section sources only across
        // adjacent grouped paints. Other commands can rebase a section in place.
        if (command != .set_character_grouped_insertion) if (self.getState().formatting_batch) |context| {
            context.grouped_source = null;
            context.grouped_excluded_section = null;
        };
        if (font_cache) |cache| switch (command) {
            .set_character_font_name, .set_character_properties, .set_character_grouped_insertion, .set_character_format, .set_paragraph_format, .set_paragraph_style, .set_paragraph_alignment, .set_paragraph_flags, .set_paragraph_border_fill, .set_paragraph_margins, .set_paragraph_spacing => {},
            else => cache.clear(),
        };
        try self.materializeLiveText();
        const before = try self.externalHistoryBegin();
        self.applyBody(command, font_cache) catch |err| {
            try self.externalHistoryEnd(before, err);
            return err;
        };
        try self.externalHistoryEnd(before, null);
    }
    fn publishChartResourceChange(self: *Session, context: *const @import("../chart/literal_edit_context.zig").Prepared, targets: []const @import("../chart/literal_edit_request.zig").Target, rendered: @import("../chart/create_rendered_resources.zig").Payload) !void {
        const state = self.getState();
        const before_file = try self.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        defer state.allocator.free(before_file.bytes);
        const info = if (state.chart_resources.docinfo) |bytes| try state.allocator.dupe(u8, bytes) else try state.source.decodeDocInfo(state.allocator, max_stream);
        defer state.allocator.free(info);
        var assets = try @import("../chart/literal_edit_resource.zig").prepare(state.allocator, &state.source.file, state.chart_resources, info, state.source.header.version(), &context.input, &context.patch, rendered, max_bytes);
        defer assets.deinit(state.allocator);
        var prepared = try @import("../chart/literal_edit_sections.zig").prepare(state.allocator, state.decoded, state.document.sections, state.style_offsets, state.source.header.version(), targets, assets.ordinal);
        defer prepared.deinit(state.allocator);
        var prospective = state.*;
        const sections = try state.allocator.dupe(model.Section, state.document.sections);
        defer state.allocator.free(sections);
        for (prepared.sections) |part| sections[part.index] = part.value;
        prospective.document.sections = sections;
        const decoded = try state.allocator.dupe([]u8, state.decoded);
        defer state.allocator.free(decoded);
        const offsets = try state.allocator.dupe([]usize, state.style_offsets);
        defer state.allocator.free(offsets);
        prospective.decoded = decoded;
        prospective.style_offsets = offsets;
        prospective.chart_resources = assets.values;
        prospective.refreshSourceViews();
        const draft: *const Session = @ptrCast(&prospective);
        const saved = try draft.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        defer state.allocator.free(saved.bytes);
        try @import("../chart/literal_edit_verify.zig").verify(state.allocator, before_file.bytes, saved.bytes, targets, assets.values.entries[assets.values.entries.len - 1], max_bytes, max_stream);
        // Exactly one publication. Existing History owns source bytes and COW resources together.
        for (prepared.sections) |*part| std.mem.swap(model.Section, &state.document.sections[part.index], &part.value);
        std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &assets.values);
        state.refreshSourceViews();
    }

    fn applyBody(self: *Session, command: Command, font_cache: ?*@import("../../model/batch_font_lookup.zig").Cache) anyerror!void {
        try self.materializeLiveText();
        if (try self.applyOnSettled(command, font_cache)) return;
        return self.applyDirect(command, font_cache);
    }
    fn applyDirect(self: *Session, command: Command, font_cache: ?*@import("../../model/batch_font_lookup.zig").Cache) anyerror!void {
        // Formula-definition label rebasing with pending objects is not wired.
        switch (command) {
            .set_formula_definition => {
                for (self.stateConst().created_tables) |tables| if (tables.entries.len != 0) return error.UnsupportedCreatedTableHostEdit;
            },
            else => {},
        }
        switch (command) {
            .splice_current_paragraph => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                switch (edit.reference) {
                    .source => |reference| {
                        if (reference.section != edit.section) return error.SourceBindingMismatch;
                        const index = try @import("created_table_anchor.zig").resolve(state.allocator, &state.document.sections[edit.section], .{ .host = reference.host, .unit = 0 });
                        return self.apply(.{ .splice_text = .{ .section = edit.section, .paragraph = index, .start_unit = edit.start_unit, .end_unit = edit.end_unit, .utf8 = edit.utf8 } });
                    },
                    .created_cell => |point| {
                        if (point.section != edit.section) return error.SourceBindingMismatch;
                        return @import("created_cell_text.zig").applySplice(state.allocator, state.decoded, &state.document, state.created_tables, state.source.header.version(), .{ .point = point, .start = edit.start_unit, .end = edit.end_unit, .utf8 = edit.utf8 }, self.createdTableResources(), created_table_limits);
                    },
                }
            },
            .delete_created_table => |request| {
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket.binding, request.binding.binding)) return error.SourceBindingMismatch;
                if (ticket.epoch != request.binding.epoch) return error.StaleMutationEpoch;
                const state = self.getState();
                const section = request.target.section;
                const actual = try self.createdTableDeletionCurrent(state.allocator, section, request.target.identity);
                if (!std.meta.eql(actual.observation.target, request.target)) return error.SourceBindingMismatch;
                var candidate = try @import("table_delete_created_session.zig").cloneSurvivors(state.allocator, &state.created_tables[section], actual.owner, max_stream);
                defer candidate.deinit(state.allocator);
                if (!try self.commitCreatedTableCandidate(section, &candidate)) return error.TableDeletionVerificationFailed;
            },
            .delete_table => |request| {
                const a = self.getState().allocator;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket.binding, request.binding.binding)) return error.SourceBindingMismatch;
                if (ticket.epoch != request.binding.epoch) return error.StaleMutationEpoch;
                const section = request.target.section;
                const actual = try self.observeTableDeletionCurrent(a, section, request.target.table_node);
                if (!std.meta.eql(actual.target, request.target)) return error.SourceBindingMismatch;
                const state = self.getState();
                const raw = state.decoded[section];
                // Unsaved tables stay out of this proof and come back at the end.
                var bare = try self.withoutCreatedTables(a, section);
                defer a.free(bare.created_tables);
                const before = try @as(*const Session, @ptrCast(&bare)).saveInternal(a, .{ .allow_stale_layout = true }, .table_deletion_proof);
                defer a.free(before.bytes);
                var saved_source = try Source.open(a, before.bytes);
                defer saved_source.deinit();
                const serialized = try saved_source.decodeSection(a, section);
                defer a.free(serialized);
                // A structural removal moves node addresses. Do not guess how to
                // remap pending edits in the selected section.
                if (!std.mem.eql(u8, serialized, raw)) return error.UnsupportedTableDeletionPendingSectionEdits;
                const current = state.document.sections[section];
                const count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count;
                var candidate = try @import("table_delete_session.zig").prepare(a, raw, state.source.header.version(), actual.target, state.char_count, self.styleCount(), count, max_stream);
                defer candidate.deinit(a);

                const host = try @import("created_table_anchor.zig").resolve(a, &current, .{ .host = .{ .original_node = @intCast(actual.target.host_node) }, .unit = @intCast(actual.target.anchor_unit) });
                var tables = try @import("created_table_rebind.zig").body(a, &state.created_tables[section], &current, &candidate, .{ .removed = .{ .paragraph = host, .unit = @intCast(actual.target.anchor_unit) } }, max_stream);
                defer tables.deinit(a);

                var prospective = bare;
                const sections = try a.dupe(model.Section, state.document.sections);
                defer a.free(sections);
                sections[section] = candidate;
                prospective.document.sections = sections;
                prospective.decoded = try a.dupe([]u8, state.decoded);
                defer a.free(prospective.decoded);
                prospective.style_offsets = try a.dupe([]usize, state.style_offsets);
                defer a.free(prospective.style_offsets);
                prospective.refreshSourceViews();
                const draft: *const Session = @ptrCast(&prospective);
                const after = try draft.saveInternal(a, .{ .allow_stale_layout = true }, .table_deletion_proof);
                defer a.free(after.bytes);
                @import("../chart/delete_verify.zig").verify(a, before.bytes, after.bytes, section) catch |err| switch (err) {
                    error.ChartDeletionVerificationFailed => return error.TableDeletionVerificationFailed,
                    else => return err,
                };
                try self.publishSectionWithTables(section, &candidate, &tables);
            },
            .delete_chart => |request| {
                const state = self.getState();
                const a = state.allocator;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket.binding, request.binding.binding)) return error.SourceBindingMismatch;
                if (ticket.epoch != request.binding.epoch) return error.StaleMutationEpoch;
                const section = request.target.section;
                const actual = try self.observeChartDeletion(a, section, request.target.owner.control_node);
                if (!std.meta.eql(actual.target, request.target)) return error.SourceBindingMismatch;
                const before = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer a.free(before.bytes);
                var prepared = try @import("../chart/create_session.zig").prepareDelete(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), actual.target, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(a);

                try self.publishDrawingDeletion(a, section, before.bytes, &prepared);
            },
            .delete_picture => |request| {
                const state = self.getState();
                const a = state.allocator;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket.binding, request.binding.binding)) return error.SourceBindingMismatch;
                if (ticket.epoch != request.binding.epoch) return error.StaleMutationEpoch;
                const section = request.section;
                const actual = try self.observePictureDeletion(a, section, request.picture_node);
                if (!std.meta.eql(actual, request)) return error.SourceBindingMismatch;
                const before = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer a.free(before.bytes);
                try dropRemovedPictureSizes(state, section, actual.picture_node, actual.picture_node + 1);
                const delete = @import("../chart/create_session.zig");
                var prepared = if (actual.grouped)
                    try delete.prepareDeleteGroupedMember(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), section, actual.paragraph, actual.current_unit, actual.control_node, actual.picture_node, .picture, self.createdTableResources(), created_table_limits)
                else
                    try delete.prepareDeleteDrawing(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), section, actual.paragraph, actual.current_unit, actual.control_node, .picture, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(a);
                self.publishDrawingDeletion(a, section, before.bytes, &prepared) catch |err| switch (err) {
                    error.ChartDeletionVerificationFailed => return error.PictureDeletionVerificationFailed,
                    else => return err,
                };
            },
            .delete_equation => |request| {
                const state = self.getState();
                const a = state.allocator;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket.binding, request.binding.binding)) return error.SourceBindingMismatch;
                if (ticket.epoch != request.binding.epoch) return error.StaleMutationEpoch;
                const section = request.section;
                const actual = try self.observeEquationDeletion(a, section, request.equation_node);
                if (!std.meta.eql(actual, request)) return error.SourceBindingMismatch;
                const before = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer a.free(before.bytes);
                var prepared = try @import("../chart/create_session.zig").prepareDeleteDrawing(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), section, actual.paragraph, actual.current_unit, actual.control_node, .equation, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(a);
                self.publishDrawingDeletion(a, section, before.bytes, &prepared) catch |err| switch (err) {
                    error.ChartDeletionVerificationFailed => return error.EquationDeletionVerificationFailed,
                    else => return err,
                };
            },
            .delete_drawing => |request| {
                const state = self.getState();
                const a = state.allocator;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket.binding, request.binding.binding)) return error.SourceBindingMismatch;
                if (ticket.epoch != request.binding.epoch) return error.StaleMutationEpoch;
                const section = request.section;
                const actual = try self.observeDrawingDeletion(a, section, request.owner.component);
                if (!std.meta.eql(actual, request)) return error.SourceBindingMismatch;
                const before = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer a.free(before.bytes);
                if (state.document.sections[section].picture_current_sizes != null) {
                    var tree = try @import("source_tree.zig").parse(a, state.decoded[section], state.source.header.version(), .{});
                    defer tree.deinit(a);
                    try dropRemovedPictureSizes(state, section, actual.owner.component, tree.nodes[actual.owner.component].subtree_end);
                }
                const kind: @import("inline_create_section.zig").DrawingKind = if (actual.owner.kind == .group)
                    .group
                else if (actual.owner.body != null)
                    .textbox
                else
                    .shape;
                const delete = @import("../chart/create_session.zig");
                var prepared = if (actual.grouped_leaf) |leaf|
                    try delete.prepareDeleteGroupedMember(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), section, actual.paragraph, actual.current_unit, actual.control, leaf, kind, self.createdTableResources(), created_table_limits)
                else
                    try delete.prepareDeleteDrawing(a, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), section, actual.paragraph, actual.current_unit, actual.control, kind, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(a);
                self.publishDrawingDeletion(a, section, before.bytes, &prepared) catch |err| switch (err) {
                    error.ChartDeletionVerificationFailed => return error.DrawingDeletionVerificationFailed,
                    else => return err,
                };
            },
            .edit_chart_literals => |request| {
                const state = self.getState();
                var context = try self.prepareChartLiteralEdit(state.allocator, request.plan);
                defer context.deinit(state.allocator);
                if (!context.patch.changed) {
                    // A no-op cannot smuggle a raster-only update into History.
                    if (request.rendered != null) return error.UnexpectedChartLiteralEditNoopRaster;
                    return;
                }
                const rendered = request.rendered orelse return error.MissingChartLiteralEditRaster;
                try self.publishChartResourceChange(&context, request.plan.owners, rendered);
            },
            .edit_chart_category_structure => |request| {
                const a = self.getState().allocator;
                var context = try self.prepareChartCategoryStructure(a, request.binding, request.change);
                defer context.deinit(a);
                try self.publishChartResourceChange(&context, &.{request.binding.target}, request.rendered);
            },
            .edit_chart_point_structure => |request| {
                const a = self.getState().allocator;
                var context = try self.prepareChartPointStructure(a, request.binding, request.change);
                defer context.deinit(a);
                try self.publishChartResourceChange(&context, &.{request.binding.target}, request.rendered);
            },
            .edit_chart_series_structure => |request| {
                const a = self.getState().allocator;
                var context = try self.prepareChartSeriesStructure(a, request.binding, request.change);
                defer context.deinit(a);
                try self.publishChartResourceChange(&context, &.{request.binding.target}, request.rendered);
            },
            .replace_picture => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const types = @import("../../model/picture_replacement.zig");
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket, request.ticket)) return error.StaleMutationEpoch;
                var actual = try self.pictureReplacementOwner(state.allocator, request.owner.section, request.owner.pictureNode, request.owner.historyRevision, request.owner.binding);
                defer actual.deinit(state.allocator);
                if (!types.matches(actual, request.owner)) return error.StalePictureReplacementOwner;
                _ = try @import("../../image/picture_input.zig").inspectImage(request.image, types.max_image_bytes);
                const old = try self.binaryResource(state.allocator, try std.fmt.parseInt(u16, actual.resourceLink, 10), types.max_image_bytes);
                defer state.allocator.free(old);
                if (std.mem.eql(u8, old, request.image)) return;
                const index = actual.section;
                const ordinal = try std.fmt.parseInt(u16, actual.resourceLink, 10);
                const info = if (state.chart_resources.docinfo) |bytes| try state.allocator.dupe(u8, bytes) else try state.source.decodeDocInfo(state.allocator, max_stream);
                defer state.allocator.free(info);
                var assets = try @import("image_create_asset.zig").prepareImage(state.allocator, &state.source.file, state.chart_resources, info, state.source.header.version(), request.image, max_bytes);
                defer assets.deinit(state.allocator);
                var section = try @import("picture_replacement_current.zig").section(state.allocator, state.document.sections[index], state.decoded[index], state.style_offsets[index], state.source.header.version(), actual.pictureNode, ordinal, assets.ordinal, .{ .old = old, .replacement = request.image, .limit = types.max_image_bytes });
                defer section.deinit(state.allocator);
                var prospective = state.*;
                const sections = try state.allocator.dupe(model.Section, state.document.sections);
                defer state.allocator.free(sections);
                sections[index] = section;
                prospective.document.sections = sections;
                const decoded = try state.allocator.dupe([]u8, state.decoded);
                defer state.allocator.free(decoded);
                const offsets = try state.allocator.dupe([]usize, state.style_offsets);
                defer state.allocator.free(offsets);
                prospective.decoded = decoded;
                prospective.style_offsets = offsets;
                prospective.chart_resources = assets.values;
                prospective.refreshSourceViews();
                const draft: *const Session = @ptrCast(&prospective);
                const saved = try draft.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer state.allocator.free(saved.bytes);
                // The same save/checkpoint ledger already used for authored PNG/JPEG.
                // The source delta is limited to this picture's reference and raster-based crop.
                std.mem.swap(model.Section, &state.document.sections[index], &section);
                std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &assets.values);
                state.refreshSourceViews();
            },
            inline .insert_image, .insert_created_cell_image => |input| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedPictureInsertionSaveFeatures;
                _ = try @import("image_insertion_profile.zig").layout(state.source.header.version());
                const generated = @import("image_created_cell.zig");
                const is_created = @TypeOf(input) == generated.Request;
                const ticket = try self.historyTicket();
                const binding = if (is_created) input.binding else input.target.binding orelse return error.SourceBindingMismatch;
                if (!std.meta.eql(binding.binding, ticket.binding)) return error.SourceBindingMismatch;
                if (binding.epoch != ticket.epoch) return error.StaleMutationEpoch;
                var arena = std.heap.ArenaAllocator.init(state.allocator);
                defer arena.deinit();
                const inputs = try self.tableObjectInputs(arena.allocator(), if (is_created) input.point.section else null);
                const basis: generated.Inputs = if (is_created)
                    try generated.materialize(arena.allocator(), state.decoded, &state.document, inputs.tables, state.source.header.version(), input, inputs.resources, created_table_limits)
                else
                    .{ .request = input, .decoded = state.decoded, .document = state.document, .pending = state.created_tables };
                var request = basis.request;
                if (!is_created) request.target.anchor = try self.outsideFields(request.target.section, request.target.anchor);
                try @import("image_create_request.zig").validate(request);
                var previous = state.chart_resources;
                if (inputs.docinfo) |bytes| previous.docinfo = bytes;
                const info = previous.docinfo orelse try state.source.decodeDocInfo(arena.allocator(), max_stream);
                var assets = try @import("image_create_asset.zig").prepare(state.allocator, &state.source.file, previous, info, state.source.header.version(), request, max_bytes);
                defer assets.deinit(state.allocator);
                var prepared = try @import("image_create_session.zig").prepare(state.allocator, basis.decoded, &basis.document, basis.pending, state.cell_backgrounds, state.source.header.version(), request, assets.ordinal, inputs.resources, created_table_limits);
                defer prepared.deinit(state.allocator);
                if (!is_created) try self.requireCellPeers(state.allocator, request.target.section, request.target.anchor);
                if (is_created) try @import("created_cell_insert_host.zig").preserveRecordCount(&prepared.section, state.document.sections[request.target.section]);
                // Validate a borrowed prospective State through the actual save
                // path. Only pointer arrays are copied; no live value is written.
                var prospective = state.*;
                const sections = try state.allocator.dupe(model.Section, state.document.sections);
                defer state.allocator.free(sections);
                sections[request.target.section] = prepared.section;
                prospective.document.sections = sections;
                const tables = try state.allocator.dupe(@import("created_table_values.zig").Values, state.created_tables);
                defer state.allocator.free(tables);
                tables[request.target.section] = prepared.tables;
                prospective.created_tables = tables;
                const decoded = try state.allocator.dupe([]u8, state.decoded);
                defer state.allocator.free(decoded);
                const offsets = try state.allocator.dupe([]usize, state.style_offsets);
                defer state.allocator.free(offsets);
                prospective.decoded = decoded;
                prospective.style_offsets = offsets;
                prospective.cell_backgrounds = prepared.backgrounds;
                prospective.chart_resources = assets.values;
                prospective.refreshSourceViews();
                const draft: *const Session = @ptrCast(&prospective);
                const saved = try draft.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer state.allocator.free(saved.bytes);
                const verify = @import("image_create_session.zig").verifyFile;
                const entry = assets.values.entries[assets.values.entries.len - 1];
                const before = basis.document.sections[request.target.section];
                const alone = prepared.tables.entries.len == 0;
                try verify(state.allocator, saved.bytes, request, assets.ordinal, entry, &state.source, before, &prepared, alone);
                if (!alone) {
                    var bare = try draft.withoutCreatedTables(state.allocator, request.target.section);
                    defer state.allocator.free(bare.created_tables);
                    const plain = try @as(*const Session, @ptrCast(&bare)).save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                    defer state.allocator.free(plain.bytes);
                    try verify(state.allocator, plain.bytes, request, assets.ordinal, entry, &state.source, before, &prepared, true);
                }
                // All validation and allocation precede the single publication.
                std.mem.swap(model.Section, &state.document.sections[request.target.section], &prepared.section);
                std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[request.target.section], &prepared.tables);
                std.mem.swap(@import("cell_background_values.zig").Values, &state.cell_backgrounds, &prepared.backgrounds);
                std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &assets.values);
                state.refreshSourceViews();
            },
            inline .insert_chart, .insert_created_cell_chart => |input| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedChartSaveFeatures;
                const chart = @import("../chart/create_request.zig");
                const cell = @import("created_cell_insert_host.zig");
                const is_created = @TypeOf(input) == chart.CreatedCellRequest;
                const binding = if (is_created) input.target.binding else input.target.binding orelse return error.SourceBindingMismatch;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(binding.binding, ticket.binding)) return error.SourceBindingMismatch;
                if (binding.epoch != ticket.epoch) return error.StaleMutationEpoch;
                var arena = std.heap.ArenaAllocator.init(state.allocator);
                defer arena.deinit();
                const inputs = try self.tableObjectInputs(arena.allocator(), if (is_created) input.target.point.section else null);
                const basis = if (is_created) try cell.materialize(arena.allocator(), state.decoded, &state.document, inputs.tables, state.source.header.version(), input.target.point, input.target.unit, inputs.resources, created_table_limits) else {};
                var request = if (is_created) input.resolveCell(.{ .section = input.target.point.section, .anchor = basis.anchor, .binding = binding }) else input;
                if (!is_created) request.target.anchor = try self.outsideFields(request.target.section, request.target.anchor);
                try chart.validate(request);
                var previous = state.chart_resources;
                if (inputs.docinfo) |bytes| previous.docinfo = bytes;
                const info = previous.docinfo orelse try state.source.decodeDocInfo(arena.allocator(), max_stream);
                var assets = try @import("../chart/create_single_asset.zig").prepare(state.allocator, &state.source.file, previous, info, state.source.header.version(), request, max_bytes);
                defer assets.deinit(state.allocator);
                var prepared = try @import("../chart/create_session.zig").prepare(state.allocator, if (is_created) basis.decoded else state.decoded, if (is_created) &basis.document else &state.document, if (is_created) basis.pending else state.created_tables, state.cell_backgrounds, state.source.header.version(), request, assets.ordinal, inputs.resources, created_table_limits);
                defer prepared.deinit(state.allocator);
                if (!is_created) try self.requireCellPeers(state.allocator, request.target.section, request.target.anchor);
                if (is_created) try cell.preserveRecordCount(&prepared.section, state.document.sections[request.target.section]);
                // Validate a borrowed prospective State through the actual save
                // path. Only pointer arrays are copied; no live value is written.
                var prospective = state.*;
                const sections = try state.allocator.dupe(model.Section, state.document.sections);
                defer state.allocator.free(sections);
                sections[request.target.section] = prepared.section;
                prospective.document.sections = sections;
                const tables = try state.allocator.dupe(@import("created_table_values.zig").Values, state.created_tables);
                defer state.allocator.free(tables);
                tables[request.target.section] = prepared.tables;
                prospective.created_tables = tables;
                const decoded = try state.allocator.dupe([]u8, state.decoded);
                defer state.allocator.free(decoded);
                const offsets = try state.allocator.dupe([]usize, state.style_offsets);
                defer state.allocator.free(offsets);
                prospective.decoded = decoded;
                prospective.style_offsets = offsets;
                prospective.cell_backgrounds = prepared.backgrounds;
                prospective.chart_resources = assets.values;
                prospective.refreshSourceViews();
                const draft: *const Session = @ptrCast(&prospective);
                const saved = try draft.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer state.allocator.free(saved.bytes);
                try @import("../chart/create_verify_file.zig").verify(state.allocator, saved.bytes, request, assets.ordinal, assets.values.entries[assets.values.entries.len - 1]);
                // All validation and allocation precede the single publication.
                std.mem.swap(model.Section, &state.document.sections[request.target.section], &prepared.section);
                std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[request.target.section], &prepared.tables);
                std.mem.swap(@import("cell_background_values.zig").Values, &state.cell_backgrounds, &prepared.backgrounds);
                std.mem.swap(@import("../chart/created_resources.zig").Values, &state.chart_resources, &assets.values);
                state.refreshSourceViews();
            },
            .edit_equation_script, .edit_equation_color => {
                const equation_edit = @import("equation_script_edit.zig");
                const mutation: equation_edit.Mutation = switch (command) {
                    .edit_equation_script => |request| .{ .script = request },
                    .edit_equation_color => |request| .{ .color = request },
                    else => unreachable,
                };
                const section = mutation.witness().selector.section;
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedEquationSaveFeatures;
                var candidate = (try equation_edit.prepare(state.allocator, state.decoded, &state.document, state.source.header.version(), mutation, try self.historyTicket(), self.styleCount(), max_stream)) orelse return;
                defer candidate.deinit(state.allocator);
                try @import("cell_chart_resources.zig").require(state.allocator, self, state, section, mutation.witness().site.paragraph);
                var prospective = state.*;
                const sections = try state.allocator.dupe(model.Section, state.document.sections);
                defer state.allocator.free(sections);
                sections[section] = candidate;
                prospective.document.sections = sections;
                const decoded = try state.allocator.dupe([]u8, state.decoded);
                defer state.allocator.free(decoded);
                const offsets = try state.allocator.dupe([]usize, state.style_offsets);
                defer state.allocator.free(offsets);
                prospective.decoded = decoded;
                prospective.style_offsets = offsets;
                prospective.refreshSourceViews();
                const draft: *const Session = @ptrCast(&prospective);
                const saved = try draft.save(state.allocator, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
                defer state.allocator.free(saved.bytes);
                try equation_edit.verifySaved(state.allocator, saved.bytes, mutation);
                // One publication after full save/reopen validation and allocation.
                std.mem.swap(model.Section, &state.document.sections[section], &candidate);
                state.refreshSourceViews();
            },
            inline .insert_equation, .insert_created_cell_equation => |input| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedEquationSaveFeatures;
                const is_created = @TypeOf(input) == @import("equation_create_request.zig").CreatedCellRequest;
                const binding: ?@import("../../model/history_mutation_epoch.zig").Ticket = input.target.binding;
                if (binding) |captured| {
                    const ticket = try self.historyTicket();
                    if (!std.meta.eql(captured.binding, ticket.binding)) return error.SourceBindingMismatch;
                    if (captured.epoch != ticket.epoch) return error.StaleMutationEpoch;
                }
                const cell = @import("created_cell_insert_host.zig");
                var arena = std.heap.ArenaAllocator.init(state.allocator);
                defer arena.deinit();
                const inputs = try self.tableObjectInputs(arena.allocator(), if (is_created) input.target.point.section else null);
                const basis = if (is_created) cell.materialize(arena.allocator(), state.decoded, &state.document, inputs.tables, state.source.header.version(), input.target.point, input.target.unit, inputs.resources, created_table_limits) catch |err| switch (err) {
                    error.UnsupportedCreatedCellInsertHost => return error.UnsupportedEquationHost,
                    error.UnsupportedChartProtectedHost => return error.UnsupportedEquationProtectedHost,
                    else => return err,
                } else {};
                var request = if (is_created) input.resolveCell(.{ .section = input.target.point.section, .anchor = basis.anchor, .binding = binding }) else input;
                if (!is_created) request.target.anchor = try self.outsideFields(request.target.section, request.target.anchor);
                var prepared = try @import("equation_create_session.zig").prepare(state.allocator, if (is_created) basis.decoded else state.decoded, if (is_created) &basis.document else &state.document, if (is_created) basis.pending else state.created_tables, state.cell_backgrounds, state.source.header.version(), request, inputs.resources, created_table_limits);
                defer prepared.deinit(state.allocator);
                if (!is_created) try self.requireCellPeers(state.allocator, request.target.section, request.target.anchor);
                if (is_created) try cell.preserveRecordCount(&prepared.section, state.document.sections[request.target.section]);
                var info: ?[]u8 = if (inputs.docinfo) |bytes| try state.allocator.dupe(u8, bytes) else null;
                defer if (info) |bytes| state.allocator.free(bytes);
                // The section, pending values and matching resource base share
                // one History checkpoint. No fallible work follows publication.
                if (inputs.docinfo != null) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &info);
                std.mem.swap(model.Section, &state.document.sections[request.target.section], &prepared.section);
                std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[request.target.section], &prepared.tables);
                std.mem.swap(@import("cell_background_values.zig").Values, &state.cell_backgrounds, &prepared.backgrounds);
                state.refreshSourceViews();
            },
            .insert_note => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedNoteSaveFeatures;
                var prepared = try @import("note_create_session.zig").prepare(state.allocator, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), request, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(state.allocator);
                prepared.publish(&state.document, state.created_tables, &state.cell_backgrounds, request.section);
                state.refreshSourceViews();
            },
            .insert_control => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedControlSaveFeatures;
                if (request.value.page_border) |border| return self.applyPageBorder(request.section, border);
                if (request.value.document_info) |info| return self.applyDocumentInfo(info);
                if (request.value.section_settings) |settings| return self.applySectionSettings(request.section, settings);
                if (request.value.master_page) |page| {
                    if (request.placed) |placed| placed.* = null;
                    return self.applyMasterPage(request.section, page);
                }
                if (request.value.kind == .section_break) {
                    if (request.placed) |placed| placed.* = null;
                    return self.applySectionBreak(request.section, request.anchor);
                }
                if (request.value.kind == .recalculate) {
                    if (request.placed) |placed| placed.* = null;
                    return self.recalculate(request.section);
                }
                if (request.value.field_texts) |texts| {
                    if (request.placed) |placed| placed.* = null;
                    return self.applyFieldTexts(request.section, texts);
                }
                if (request.value.cell_picture) |image| return self.applyCellPicture(request.section, request.anchor, image);
                if (request.value.paragraph_style != null or request.value.numbering != null or request.value.tab_stop != null) return self.applyDefinition(request);
                if (request.value.bookmark) |bookmark| {
                    var arena: std.heap.ArenaAllocator = .init(state.allocator);
                    defer arena.deinit();
                    for (try self.bookmarks(arena.allocator())) |row| if (std.mem.eql(u8, row.name, bookmark.name)) return error.BookmarkNameExists;
                }
                var resolved = request;
                const named = if (request.value.reference) |reference| if (reference.paragraph) |place| try self.referenceParagraph(request.section, place.section, place.paragraph) else null else null;
                if (named) |heading| {
                    resolved.value.reference.?.paragraph = null;
                    resolved.value.reference.?.id = heading.id;
                }
                if (request.value.kind.text() and request.value.resources == null) resolved.value.resources = try @import("control_style_resources.zig").read(self, state.allocator, request.value.kind);
                var prepared = try @import("note_create_session.zig").prepareControl(state.allocator, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), resolved, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(state.allocator);
                prepared.publish(&state.document, state.created_tables, &state.cell_backgrounds, request.section);
                if (request.placed) |placed| placed.* = prepared.paragraph;
                state.refreshSourceViews();
                if (named) |heading| if (heading.changes) try self.nameParagraph(heading.section, heading.index, heading.id);
            },
            .remove_field => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedControlSaveFeatures;
                var prepared = try @import("note_create_session.zig").prepareFieldRemoval(state.allocator, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), request, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(state.allocator);
                prepared.publish(&state.document, state.created_tables, &state.cell_backgrounds, request.section);
                if (request.place) |place| place.* = prepared.place;
                state.refreshSourceViews();
            },
            .move_paragraphs => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedControlSaveFeatures;
                var prepared = try @import("paragraph_move_session.zig").prepare(state.allocator, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), request, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(state.allocator);
                prepared.publish(&state.document, state.created_tables, &state.cell_backgrounds, request.section);
                if (request.placed) |placed| placed.* = prepared.paragraph;
                state.refreshSourceViews();
            },
            .insert_document => |request| try self.insertDocument(request),
            .replace_object_ranges => |request| try self.replaceObjectRanges(request),
            .delete_note => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedNoteSaveFeatures;
                var prepared = try @import("note_create_session.zig").prepareDelete(state.allocator, state.decoded, &state.document, state.created_tables, state.cell_backgrounds, state.source.header.version(), request, self.createdTableResources(), created_table_limits);
                defer prepared.deinit(state.allocator);
                prepared.publish(&state.document, state.created_tables, &state.cell_backgrounds, request.section);
                state.refreshSourceViews();
            },
            .stage_table => |edit| {
                if (edit.placed) |placed| return self.insertSourceTable(edit, placed);
                const state = self.getState();
                try @import("created_table_stage.zig").apply(state.allocator, state.decoded, &state.document, state.created_tables, state.source.header.version(), edit, self.createdTableResources(), created_table_limits);
            },
            .set_created_cell_text => |edit| {
                const state = self.getState();
                try @import("created_cell_text.zig").apply(state.allocator, state.decoded, &state.document, state.created_tables, state.source.header.version(), edit, self.createdTableResources(), created_table_limits);
            },
            .splice_created_cell => |edit| try self.applyCreatedCellTyping(edit),
            .set_created_table_default_insets => |request| {
                const prepared = (try self.prepareHwp5CreatedTableDefaultInsets(request)) orelse return;
                const state = self.getState();
                const section = request.address.section;
                var candidate = try state.created_tables[section].clone(state.allocator, max_stream);
                defer candidate.deinit(state.allocator);
                candidate.entries[prepared.owner].value.table.default_insets = prepared.margins;
                _ = try self.commitCreatedTableCandidate(section, &candidate);
            },
            .edit_created_cell_properties => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedCreatedCellPropertiesSaveFeatures;
                const section = request.address.section;
                if (request.insets != null and !self.supportsHwp5CreatedCellInsets()) return error.UnsupportedCreatedCellInsets;
                const index = try self.createdCellPropertyOwner(request.address);
                const entry = state.created_tables[section].entries[index];
                if ((request.vertical_alignment != null or request.insets != null or request.appearance.diagonal != null) and entry.value.options.cell.attributes & (@as(u32, 1) << 17) != 0) return error.ProtectedCell;
                const alignment_base = @import("../../model/cell_vertical_alignment.zig").fromRaw((entry.value.options.cell.attributes >> 5) & 3);
                const prepare = @import("../../model/created_cell_properties_table.zig");
                const ticket = try self.historyTicket();
                var replacement = (if (request.insets != null)
                    try prepare.prepareHwp5Insets(state.allocator, &entry.value.table, section, ticket, request, max_stream)
                else
                    try prepare.prepareWithAlignmentBase(state.allocator, &entry.value.table, section, ticket, request, max_stream, alignment_base)) orelse return;
                defer replacement.deinit(state.allocator);
                if (request.insets == null) {
                    const cell_index = @as(usize, request.address.row) * replacement.plan.columns + request.address.column;
                    const info = try self.originalInfo();
                    defer if (info.owned) state.allocator.free(info.bytes);
                    var resources = try @import("cell_background_write.zig").resourceIndex(state.allocator, info.bytes, state.source.header.version(), max_stream);
                    defer resources.deinit(state.allocator);
                    const original = (try resources.resource(std.math.cast(u16, replacement.resources.border_fill) orelse return error.InvalidBorderFillReference)).payload;
                    const observed = try @import("border_fill_payload_patch.zig").observe(original);
                    const property = &replacement.cell_properties[cell_index];
                    if (request.appearance.diagonal != null) {
                        if (observed.diagonal.directions != .none) return error.UnsupportedCreatedCellDiagonalSource;
                        const change = property.appearance.diagonal orelse return error.InvalidCellDiagonal;
                        const directions = change.directions orelse .none;
                        if (directions != .none) {
                            const style = change.stroke.style orelse observed.diagonal.stroke.style orelse return error.IncompleteCellDiagonalStroke;
                            if (style == .NONE or
                                (change.stroke.width_hundredth_mm == null and observed.diagonal.stroke.width_hundredth_mm == null) or
                                (change.stroke.color == null and observed.diagonal.stroke.color == null)) return error.IncompleteCellDiagonalStroke;
                            try @import("../../model/border_fill_patch.zig").requireDrawn(style);
                        }
                    }
                    property.appearance = replacement.canonicalCellAppearance(observed, property.appearance);
                }
                var candidate = try state.created_tables[section].clone(state.allocator, max_stream);
                defer candidate.deinit(state.allocator);
                std.mem.swap(@import("../../model/created_table.zig").Table, &candidate.entries[index].value.table, &replacement);
                _ = try candidate.byteSize(max_stream);
                _ = try self.commitCreatedTableCandidate(section, &candidate);
            },
            .edit_created_table_grid => |edit| {
                const state = self.getState();
                var has_properties = false;
                if (edit.section >= state.created_tables.len) return error.InvalidSection;
                for (state.created_tables[edit.section].entries) |entry| if (entry.value.table.cell_properties.len != 0) {
                    has_properties = true;
                };
                if (has_properties) {
                    var candidate = try @import("created_table_grid_session.zig").prepare(state.allocator, state.decoded, &state.document, state.created_tables, state.source.header.version(), edit, self.createdTableResources(), created_table_limits);
                    defer candidate.deinit(state.allocator);
                    _ = try self.commitCreatedTableCandidate(edit.section, &candidate);
                } else {
                    try @import("created_table_grid_session.zig").apply(state.allocator, state.decoded, &state.document, state.created_tables, state.source.header.version(), edit, self.createdTableResources(), created_table_limits);
                }
            },
            .split_source_table_cell => |edit| {
                const state = self.getState();
                if (edit.section >= state.decoded.len) return error.InvalidSection;
                // Rebase changes record identities across the section. Retain only
                // the existing strict selected-source policy and the existing
                // unselected structure preservation contract for every other section.
                for (state.decoded, 0..) |bytes, section| {
                    if (section == edit.section) {
                        try @import("source_policy.zig").validate(state.allocator, bytes, state.source.header.version());
                    } else {
                        try @import("source_policy.zig").validateUnselectedStructureSection(state.allocator, bytes, state.source.header.version());
                    }
                }
                try @import("source_table_cell_split_service.zig").validateOwner(self, state.allocator, edit);
                return self.apply(.{ .edit_source_table_grid = .{
                    .section = edit.section,
                    .table_node = edit.table_node,
                    .expected_rows = edit.expected_rows,
                    .expected_columns = edit.expected_columns,
                    .split = .{ .row = edit.row, .column = edit.column, .rows = edit.rows, .columns = edit.columns },
                    .layout = .observed8,
                } });
            },
            .edit_source_table_grid => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution)) return error.UnsupportedSourceTableGrid;
                const rebind = @import("created_table_rebind.zig");
                const pending = &state.created_tables[edit.section];
                if (!try rebind.inBody(state.allocator, pending, &state.document.sections[edit.section])) return error.UnsupportedSourceTableGridPendingObjects;
                // applyOnSettled turns pending styles into records first.
                if (state.cell_backgrounds.hasSection(edit.section)) return error.UnsupportedSourceTableGridPendingCellStyle;
                if (edit.merge != null) {
                    const version = state.source.header.version();
                    const policy = @import("source_policy.zig");
                    for (state.decoded, 0..) |bytes, section| {
                        if (section == edit.section) {
                            try policy.validate(state.allocator, bytes, version);
                        } else {
                            try policy.validateUnselectedStructureSection(state.allocator, bytes, version);
                        }
                    }
                }
                var bare = try self.withoutCreatedTables(state.allocator, edit.section);
                defer state.allocator.free(bare.created_tables);
                var outlined = edit;
                var docinfo: ?[]u8 = null;
                defer if (docinfo) |bytes| state.allocator.free(bytes);
                if (outlined.merge) |*merge| {
                    const original = try self.originalInfo();
                    defer if (original.owned) state.allocator.free(original.bytes);
                    if (try @import("merged_cell_border.zig").resolve(state.allocator, original.bytes, state.decoded[edit.section], state.source.header.version(), edit, max_stream)) |border| {
                        merge.border_fill_id = border.id;
                        docinfo = border.docinfo;
                    }
                }
                if (docinfo) |bytes| bare.chart_resources.docinfo = bytes;
                const saved = try @as(*const Session, @ptrCast(&bare)).save(state.allocator, .{ .allow_stale_layout = true });
                defer state.allocator.free(saved.bytes);
                const reserved = try rebind.paragraphIds(state.allocator, pending);
                defer state.allocator.free(reserved);
                const current = state.document.sections[edit.section];
                const original_count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count;
                var candidate = try @import("source_table_grid_session.zig").prepare(state.allocator, saved.bytes, state.decoded[edit.section], state.source.header.version(), outlined, original_count, self.styleCount(), reserved);
                defer candidate.deinit(state.allocator);
                var tables = try rebind.body(state.allocator, pending, &current, &candidate, .none, max_stream);
                defer tables.deinit(state.allocator);
                // The border resource and the cell that refers to it move together.
                const adds_resource = docinfo != null;
                if (adds_resource) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
                errdefer if (adds_resource) std.mem.swap(?[]u8, &state.chart_resources.docinfo, &docinfo);
                try self.publishSectionWithTables(edit.section, &candidate, &tables);
            },
            .set_character_font_name => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                try @import("../../model/font_name.zig").validate(edit.name, 4096);
                if (edit.start_unit == edit.end_unit) return self.apply(.{ .set_character_properties = .{ .section = edit.section, .paragraph = edit.paragraph, .start_unit = edit.start_unit, .end_unit = edit.end_unit, .properties = .{} } });
                const state = self.getState();
                const checkpoint = if (state.formatting_batch == null) try self.createCheckpoint(max_bytes) else null;
                defer if (checkpoint) |value| value.deinit();
                errdefer if (checkpoint) |value| {
                    @import("table_checkpoint.zig").rollbackWithCharts(value, state.allocator, self, &state.document, &state.created_tables, &state.cell_backgrounds, &state.chart_resources) catch unreachable;
                    state.refreshSourceViews();
                };
                const cached = if (font_cache) |cache| cache.get(@backingInt(edit.language), edit.name) else null;
                const id = cached orelse try self.ensureFont(edit.language, edit.name);
                if (font_cache) |cache| cache.put(@backingInt(edit.language), edit.name, id);
                var ids: @import("../../model/character_fonts.zig").Values = @splat(null);
                ids[@backingInt(edit.language)] = id;
                try self.apply(.{ .set_character_properties = .{ .section = edit.section, .paragraph = edit.paragraph, .start_unit = edit.start_unit, .end_unit = edit.end_unit, .properties = .{ .font_ids = ids } } });
            },
            .set_paragraph_border_fill => |edit| {
                const state = self.getState();
                const a = state.allocator;
                const prepared_info = try self.originalInfo();
                const decoded = prepared_info.bytes;
                defer if (prepared_info.owned) a.free(decoded);
                try @import("paragraph_alignment_apply.zig").applyWithResources(a, &state.document, decoded, state.source.header.version(), state.para_count, edit.section, edit.paragraph, null, .{}, null, edit.flags, edit.patch, max_stream);
            },
            .set_paragraph_flags => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                const a = state.allocator;
                const prepared_info = try self.originalInfo();
                const decoded = prepared_info.bytes;
                defer if (prepared_info.owned) a.free(decoded);
                try @import("paragraph_flags_apply.zig").apply(a, &state.document, decoded, state.source.header.version(), state.para_count, edit.section, edit.paragraph, edit.flags, max_stream);
            },
            .set_paragraph_spacing => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                const a = state.allocator;
                const prepared_info = try self.originalInfo();
                const decoded = prepared_info.bytes;
                defer if (prepared_info.owned) a.free(decoded);
                try @import("paragraph_alignment_apply.zig").applyWithProperties(a, &state.document, decoded, state.source.header.version(), state.para_count, edit.section, edit.paragraph, null, .{}, edit.spacing, max_stream);
            },
            .set_paragraph_margins => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                const a = state.allocator;
                const prepared_info = try self.originalInfo();
                const decoded = prepared_info.bytes;
                defer if (prepared_info.owned) a.free(decoded);
                try @import("paragraph_alignment_apply.zig").applyWithMargins(a, &state.document, decoded, state.source.header.version(), state.para_count, edit.section, edit.paragraph, null, edit.margins, max_stream);
            },
            .set_paragraph_bullet => |value| {
                const state = self.getState();
                const prepared = try self.originalInfo();
                defer if (prepared.owned) state.allocator.free(prepared.bytes);
                try @import("bullet_apply.zig").applyReference(state.allocator, &state.document, prepared.bytes, state.source.header.version(), state.para_count, state.char_count, value.section, value.paragraph, value.value, max_stream);
            },
            .insert_web_hyperlink => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (!std.meta.eql(try self.historyTicket(), request.ticket)) return error.StaleMutationEpoch;
                if (request.section >= state.document.sections.len) return error.InvalidSection;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedHyperlinkSaveFeatures;
                if (state.created_tables[request.section].entries.len != 0) return error.UnsupportedCreatedTableHostEdit;
                const section = &state.document.sections[request.section];
                var candidate = try @import("hyperlink_insert.zig").prepare(state.allocator, state.decoded, section.*, state.source.header.version(), request, self.characterShapeCount(), self.styleCount(), max_stream);
                defer candidate.deinit(state.allocator);
                std.mem.swap(model.Section, section, &candidate);
                state.refreshSourceViews();
            },
            .retarget_web_hyperlink => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (!std.meta.eql(try self.historyTicket(), request.ticket)) return error.StaleMutationEpoch;
                const index = request.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedHyperlinkSaveFeatures;
                const a = state.allocator;
                const section = &state.document.sections[index];
                const version = state.source.header.version();
                const bytes = (try @import("hyperlink_retarget.zig").write(a, state.decoded[index], version, section.*, request, max_stream)) orelse return;
                errdefer a.free(bytes);
                // Paragraphs added or removed since have no record of their own here.
                var records = @import("../record.zig").Iterator.init(state.decoded[index], .{});
                for (0..request.selector.control_node) |_| _ = try records.next();
                const changed = (try records.next()).?.offset;
                const offsets = try a.dupe(usize, state.style_offsets[index]);
                for (offsets) |*offset| if (offset.* > changed) {
                    offset.* = offset.* + bytes.len - state.decoded[index].len;
                };
                var previous = section.rebased_source;
                section.rebased_source = .{ .bytes = bytes, .style_offsets = offsets, .original_record_count = if (previous) |basis| basis.original_record_count else section.source_record_count };
                state.refreshSourceViews();
                if (previous) |*basis| basis.deinit(a);
            },
            .edit_drawing_outline_width => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const index = request.binding.target.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("drawing_outline_color.zig").writeWidth(state.allocator, state.decoded, state.source.header.version(), state.document.sections[index], request, try self.historyTicket(), read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(index, bytes, .keep);
            },
            .edit_drawing_outline_style => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const index = request.binding.target.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("drawing_outline_color.zig").writeStyle(state.allocator, state.decoded, state.source.header.version(), state.document.sections[index], request, try self.historyTicket(), read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(index, bytes, .keep);
            },
            .edit_drawing_outline_color, .edit_drawing_fill_color => |request| {
                const kind: @import("drawing_outline_color.zig").Kind = if (command == .edit_drawing_outline_color) .outline else .fill;
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const index = request.binding.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("drawing_outline_color.zig").write(state.allocator, state.decoded, state.source.header.version(), state.document.sections[index], request, try self.historyTicket(), read_only, kind)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(index, bytes, .keep);
            },
            .edit_table_caption_side => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const index = request.binding.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("table_caption_side.zig").write(state.allocator, state.decoded, state.source.header.version(), state.document.sections[index], request, try self.historyTicket(), read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                // Retain the old flow caches under the existing stale-layout save consent.
                try self.publishFixedSection(index, bytes, .keep);
            },
            .edit_textbox_inner_insets => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket, request.binding.target.ticket)) return error.StaleMutationEpoch;
                const index = request.binding.target.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("textbox_inner_insets.zig").write(state.allocator, state.decoded, state.source.header.version(), state.document.sections[index], request, ticket, read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                // Fixed offsets preserve the old layout cache as opaque bytes.
                // HWP save still requires the existing stale-layout consent.
                try self.publishFixedSection(index, bytes, .keep);
            },
            .edit_textbox_body_flow => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket, request.target.ticket)) return error.StaleMutationEpoch;
                const index = request.target.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("textbox_body_flow.zig").write(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index], request, ticket, read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(index, bytes, .keep);
            },
            .edit_object_outer_margins, .edit_object_vertical_margins => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                const ticket = try self.historyTicket();
                if (!std.meta.eql(ticket, request.target.ticket)) return error.StaleMutationEpoch;
                const index = request.target.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                const section = &state.document.sections[index];
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const margin_source = @import("object_outer_margins.zig");
                const prepared = if (command == .edit_object_vertical_margins)
                    try margin_source.writeObservedVertical(state.allocator, state.decoded[index], state.source.header.version(), section.*, request, ticket, read_only)
                else
                    try margin_source.write(state.allocator, state.decoded[index], state.source.header.version(), section.*, request, ticket, read_only);
                const bytes = prepared orelse return;
                errdefer state.allocator.free(bytes);
                if (bytes.len != state.decoded[index].len) return error.SourceBindingMismatch;
                // Prepare every fallible allocation before publishing. Existing checkpoints own
                // the previous basis; all current paragraphs and pending resource intents stay live.
                const offsets = try state.allocator.dupe(usize, state.style_offsets[index]);
                var old = section.rebased_source;
                section.rebased_source = .{ .bytes = bytes, .style_offsets = offsets, .original_record_count = if (old) |basis| basis.original_record_count else section.source_record_count };
                state.refreshSourceViews();
                if (old) |*basis| basis.deinit(state.allocator);
            },
            .set_cell_vertical_alignment_block => |request| {
                try self.requireManagedCellBlock();
                const state = self.getState();
                const index = request.before.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const section = &state.document.sections[index];
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                var prepared = (try @import("cell_vertical_alignment_batch_plan.zig").prepare(state.allocator, state.decoded[index], state.source.header.version(), section.*, index, request.before, request.value, try self.historyTicket(), read_only, max_stream)) orelse return;
                var adopted = false;
                defer if (!adopted) prepared.deinit(state.allocator);
                if (prepared.bytes.len != state.decoded[index].len) return error.SourceBindingMismatch;
                const offsets = try state.allocator.dupe(usize, state.style_offsets[index]);
                var old = section.rebased_source;
                section.rebased_source = .{ .bytes = prepared.bytes, .style_offsets = offsets, .original_record_count = if (old) |basis| basis.original_record_count else section.source_record_count };
                adopted = true;
                state.refreshSourceViews();
                if (old) |*basis| basis.deinit(state.allocator);
            },
            .set_table_default_insets => |request| {
                try self.requireManagedCellBlock();
                const state = self.getState();
                const index = request.before.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const bytes = (try @import("table_default_insets_plan.zig").prepare(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index], index, request, try self.historyTicket(), self.tableDefaultInsetsReadOnly(), max_stream)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(index, bytes, .keep);
            },
            .set_cell_insets => |request| {
                try self.requireManagedCellBlock();
                const state = self.getState();
                const index = request.before.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("cell_insets_plan.zig").prepare(state.allocator, state.decoded[index], state.source.header.version(), state.document.sections[index], index, request, try self.historyTicket(), read_only, max_stream)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(index, bytes, .keep);
            },
            .set_cell_vertical_alignment => |request| {
                const state = self.getState();
                const index = request.before.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                if (!self.historyTransactionActive()) return error.HistoryProtocol2Required;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const ticket = try self.historyTicket();
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const section = &state.document.sections[index];
                const bytes = (try @import("cell_vertical_alignment_plan.zig").write(state.allocator, state.decoded[index], state.source.header.version(), section.*, index, request, ticket, read_only, max_stream)) orelse return;
                errdefer state.allocator.free(bytes);
                if (bytes.len != state.decoded[index].len) return error.SourceBindingMismatch;
                const offsets = try state.allocator.dupe(usize, state.style_offsets[index]);
                var old = section.rebased_source;
                section.rebased_source = .{ .bytes = bytes, .style_offsets = offsets, .original_record_count = if (old) |basis| basis.original_record_count else section.source_record_count };
                state.refreshSourceViews();
                if (old) |*basis| basis.deinit(state.allocator);
            },
            .rewrite_section => |request| {
                const state = self.getState();
                if (request.section >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const header = &state.source.header;
                if (header.has(.distribution) or header.has(.history) or header.has(.digital_signature) or header.has(.signature_preview)) return error.ObjectOrderReadOnly;
                const rebind = @import("created_table_rebind.zig");
                const pending = &state.created_tables[request.section];
                if (!try rebind.inBody(state.allocator, pending, &state.document.sections[request.section])) return error.UnsupportedSourceTableGridPendingObjects;
                if (state.cell_backgrounds.hasSection(request.section)) return error.UnsupportedSourceTableGridPendingCellStyle;
                var bare = try self.withoutCreatedTables(state.allocator, request.section);
                defer state.allocator.free(bare.created_tables);
                const saved = try @as(*const Session, @ptrCast(&bare)).save(state.allocator, .{ .allow_stale_layout = true });
                defer state.allocator.free(saved.bytes);
                const current = state.document.sections[request.section];
                const original_count = if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count;
                var candidate = blk: {
                    var source = try @import("../text_source.zig").Source.open(state.allocator, saved.bytes);
                    defer source.deinit();
                    const serialized = try source.decodeSection(state.allocator, request.section);
                    defer state.allocator.free(serialized);
                    var ids: [600]u32 = undefined;
                    try @import("equation_create_ids.zig").several(state.allocator, state.decoded, &state.document, state.created_tables, &ids);
                    const raw = try @import("section_rewrite.zig").write(state.allocator, state.decoded[request.section], serialized, header.version(), request.*, &ids);
                    errdefer state.allocator.free(raw);
                    break :blk try @import("source_table_grid_session.zig").project(state.allocator, raw, header.version(), original_count, self.styleCount());
                };
                defer candidate.deinit(state.allocator);
                var tables = try rebind.body(state.allocator, pending, &current, &candidate, .none, max_stream);
                defer tables.deinit(state.allocator);
                try self.publishSectionWithTables(request.section, &candidate, &tables);
            },
            .edit_object_order => |request| {
                const state = self.getState();
                if (request.section >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const header = &state.source.header;
                if (header.has(.distribution) or header.has(.history) or header.has(.digital_signature) or header.has(.signature_preview)) return error.ObjectOrderReadOnly;
                const bytes = (try @import("object_order.zig").write(state.allocator, state.decoded[request.section], header.version(), request.*)) orelse return;
                errdefer state.allocator.free(bytes);
                try self.publishFixedSection(request.section, bytes, .keep);
            },
            .edit_object_geometry => |request| {
                const state = self.getState();
                const section_index = request.selector.section;
                if (section_index >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const section = &state.document.sections[section_index];
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = if (request.selector.kind == .chart) chart: {
                    const current = try self.currentDrawingSection(state.allocator, section_index);
                    defer if (current) |value| state.allocator.free(value);
                    break :chart (try @import("chart_object_geometry.zig").write(state.allocator, self, &state.source, !state.chart_resources.empty(), current orelse state.decoded[section_index], state.decoded, state.source.header.version(), section.*, request.*, read_only)) orelse return;
                } else (try @import("object_geometry.zig").write(state.allocator, state.decoded, state.source.header.version(), section.*, request.*, read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                const lines = @import("inline_object_lines.zig");
                const resized = request.expected.treatAsCharacter and (request.patch.width != null or request.patch.height != null);
                const retired = if (resized) try lines.read(state.allocator, state.decoded[section_index], state.source.header.version(), section.*, request.owner.paragraph, self.characterShapeCount()) else null;
                errdefer if (retired) |values| lines.discard(state.allocator, values);
                try self.publishFixedSection(section_index, bytes, .keep);
                if (retired) |values| lines.apply(state.allocator, section, values);
            },
            .edit_page_restart => |request| {
                const state = self.getState();
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (!try self.validatePageRestart(request, request.before.revision)) return;
                const index = request.before.target.section;
                const changed = (try @import("page_restart_edit.zig").write(state.allocator, state.decoded[index], state.source.header.version(), request.before.target, request.number)) orelse return;
                errdefer state.allocator.free(changed);
                try self.publishFixedSection(index, changed, .keep);
            },
            .edit_page_settings => |request| {
                const state = self.getState();
                if (!try @import("page_settings_types.zig").validate(state.allocator, self, request.*)) return;
                if (state.formatting_batch != null) return error.MutationInProgress;
                if (state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview)) return error.UnsupportedPageSettingsSaveFeatures;
                for (request.targets) |target| {
                    if (@import("page_settings_types.zig").equal(target.expected, request.values)) continue;
                    if (state.created_tables[target.section].entries.len != 0) return error.UnsupportedPageSettingsPendingObjects;
                }
                // The saved bytes refer to the borders of pending cell styles, so
                // their DocInfo has to stay with the rebased section.
                const Settling = struct { index: usize, value: Settled };
                var settling: std.ArrayList(Settling) = .empty;
                defer {
                    for (settling.items) |*item| item.value.deinit(state.allocator);
                    settling.deinit(state.allocator);
                }
                errdefer {
                    var left = settling.items.len;
                    while (left != 0) {
                        left -= 1;
                        settling.items[left].value.exchange(state, settling.items[left].index);
                    }
                }
                for (request.targets) |target| {
                    if (@import("page_settings_types.zig").equal(target.expected, request.values) or !state.cell_backgrounds.hasSection(target.section)) continue;
                    try settling.ensureUnusedCapacity(state.allocator, 1);
                    settling.appendAssumeCapacity(.{ .index = target.section, .value = try self.settledSection(state.allocator, target.section) orelse return error.SourceBindingMismatch });
                    settling.items[settling.items.len - 1].value.exchange(state, target.section);
                }
                const saved = try self.save(state.allocator, .{ .allow_stale_layout = true });
                defer state.allocator.free(saved.bytes);
                var source = try @import("../text_source.zig").Source.open(state.allocator, saved.bytes);
                defer source.deinit();
                const drafts = try state.allocator.alloc(?model.Section, request.targets.len);
                defer state.allocator.free(drafts);
                @memset(drafts, null);
                defer for (drafts) |*draft| if (draft.*) |*value| value.deinit(state.allocator);
                for (request.targets, drafts) |target, *draft| {
                    if (@import("page_settings_types.zig").equal(target.expected, request.values)) continue;
                    const raw = try source.decodeSection(state.allocator, target.section);
                    defer state.allocator.free(raw);
                    const snapshot = try @import("page_settings_snapshot.zig").read(state.allocator, raw, state.source.header.version());
                    var expected = target.expected;
                    expected.source_node = snapshot.source_node;
                    if (!std.meta.eql(expected, snapshot)) return error.StalePageSettingsSnapshot;
                    const changed = try @import("page_settings_section.zig").write(state.allocator, raw, state.source.header.version(), request.values);
                    errdefer state.allocator.free(changed);
                    const current = state.document.sections[target.section];
                    draft.* = try @import("page_settings_rebase.zig").project(state.allocator, changed, state.source.header.version(), if (current.rebased_source) |basis| basis.original_record_count else current.source_record_count, self.styleCount());
                }
                // All sections prepared and validated before the no-fail publication loop.
                for (request.targets, drafts) |target, *draft| if (draft.* != null) {
                    std.mem.swap(model.Section, &state.document.sections[target.section], &draft.*.?);
                };
                state.refreshSourceViews();
            },
            .edit_bullet_definition => |request| {
                const state = self.getState();
                const prepared = try self.originalInfo();
                defer if (prepared.owned) state.allocator.free(prepared.bytes);
                try @import("bullet_apply.zig").definition(state.allocator, &state.document, prepared.bytes, state.source.header.version(), state.para_count, state.char_count, request, max_stream);
            },
            .set_paragraph_alignment => |edit| {
                if (edit.alignment > 5) return error.InvalidParagraphAlignment;
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                const a = state.allocator;
                const prepared_info = try self.originalInfo();
                const decoded = prepared_info.bytes;
                defer if (prepared_info.owned) a.free(decoded);
                try @import("paragraph_alignment_apply.zig").apply(a, &state.document, decoded, state.source.header.version(), state.para_count, edit.section, edit.paragraph, edit.alignment, max_stream);
            },
            .set_paragraph_style => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                if (edit.value.style_id >= self.styleCount()) return error.InvalidStyleReference;
                const selected = &state.document.sections[edit.section].paragraphs[edit.paragraph];
                if (edit.value.character) |id| {
                    for (state.decoded, 0..) |bytes, index| {
                        if (index != edit.section) try @import("source_policy.zig").validateUnselectedCharacterFormat(state.allocator, bytes, state.source.header.version());
                    }
                    try @import("character_format.zig").applyWhole(state.allocator, state.decoded[edit.section], state.source.header.version(), selected, id, self.characterShapeCount());
                }
                if (edit.value.paragraph) |id| try @import("paragraph_format.zig").apply(selected, id, self.paragraphShapeCount());
                selected.style_id = @intCast(edit.value.style_id);
            },
            .set_paragraph_format => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                try @import("paragraph_format.zig").apply(&state.document.sections[edit.section].paragraphs[edit.paragraph], edit.para_shape_id, self.paragraphShapeCount());
            },
            .select_form_radio => |edit| {
                const state = self.getState();
                try @import("form_radio_apply.zig").apply(state.allocator, state.decoded, state.source.header.version(), state.document.sections, edit, max_stream);
            },
            .set_form_choice => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                try @import("form_choice_apply.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit, max_stream);
            },
            .set_form_text => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                try @import("form_text_apply.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit, max_stream);
            },
            .set_formula_definition => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                for (state.decoded, 0..) |bytes, index| {
                    if (index != edit.section) try @import("plain_text_source.zig").validateSection(state.allocator, bytes, state.source.header.version());
                }
                try @import("formula_definition.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit, self.characterShapeCount(), max_stream);
            },
            .set_cell_border => |edit| {
                try self.applyCellBordersBody(&.{edit});
            },
            .set_cell_borders => |edits| {
                try self.applyCellBordersBody(edits);
            },
            .set_cell_fills => |edits| {
                try self.applyCellFillsBody(edits);
            },
            .set_cell_styles => |edits| {
                try self.applyCellStylesBody(edits);
            },
            .set_cell_background => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                const original = try self.originalInfo();
                defer if (original.owned) state.allocator.free(original.bytes);
                try state.cell_backgrounds.apply(state.allocator, state.decoded[edit.section], state.source.header.version(), state.document.sections[edit.section], original.bytes, edit, max_stream);
            },
            .set_cell_size => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                try @import("table_cell_size_values.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit);
            },
            .set_picture_current_size => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                try @import("picture_current_size_values.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit);
            },
            .set_picture_crop => |request| {
                const state = self.getState();
                const selector = request.before.target.selector;
                const bytes = (try @import("picture_crop.zig").write(self, state, request, try self.historyTicket())) orelse return;
                errdefer state.allocator.free(bytes);
                // Crop is source-only. Keep all pending resize/matrix and other model intents.
                try self.publishFixedSection(selector.section, bytes, .keep);
            },
            .resize_picture_anchored => |request| {
                if (!self.historyTransactionActive()) return error.HistoryProtocol2Required;
                const state = self.getState();
                const index = request.target.selector.section;
                if (index >= state.document.sections.len) return error.InvalidSection;
                if (state.formatting_batch != null) return error.MutationInProgress;
                const section = &state.document.sections[index];
                const read_only = state.source.header.has(.distribution) or state.source.header.has(.history) or state.source.header.has(.digital_signature) or state.source.header.has(.signature_preview);
                const bytes = (try @import("picture_anchored_resize.zig").write(state.allocator, state.decoded[index], state.source.header.version(), section.*, request, try self.historyTicket(), read_only)) orelse return;
                errdefer state.allocator.free(bytes);
                const remaining = try @import("picture_anchored_resize.zig").withoutSelected(state.allocator, section.*, request.target.selector.node);
                errdefer if (remaining) |values| state.allocator.free(values);
                try self.publishFixedSection(index, bytes, .{ .replace = remaining });
            },
            .resize_picture => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                // Managed history can restore the source basis. Unmanaged callers keep
                // the save-time intent, as do pictures outside a physical table cell.
                if (self.historyTransactionActive() and state.history_poison_observer != null and state.formatting_batch == null) {
                    const section = &state.document.sections[edit.section];
                    if (try @import("cell_picture_resize.zig").write(state.allocator, state.decoded[edit.section], state.source.header.version(), section.*, edit, max_stream)) |result| {
                        const bytes = switch (result) {
                            .unchanged => return,
                            .bytes => |value| value,
                        };
                        errdefer state.allocator.free(bytes);
                        const remaining = try @import("picture_anchored_resize.zig").withoutSelected(state.allocator, section.*, edit.picture_node);
                        errdefer if (remaining) |values| state.allocator.free(values);
                        return self.publishFixedSection(edit.section, bytes, .{ .replace = remaining });
                    }
                }
                try @import("picture_resize_values.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit, max_stream);
            },
            .merge_paragraph => |merge| self.applyPlainStructure(.{ .merge = merge }) catch |err| switch (err) {
                error.UnsupportedStructuralControl, error.UnsupportedTextControl, error.UnsupportedRangeSemantics, error.ParagraphOwnerMismatch => try self.joinObjectParagraph(merge),
                else => return err,
            },
            .split_paragraph => |edit| self.applyPlainStructure(.{ .split = edit }) catch |err| switch (err) {
                error.UnsupportedSectionControl, error.UnsupportedSectionStructure => if (edit.end_unit != null and edit.end_unit.? > edit.at_unit) try self.splitObjectParagraph(edit) else return err,
                error.UnsupportedStructuralControl, error.UnsupportedTextControl, error.UnsupportedRangeSemantics => try self.splitObjectParagraph(edit),
                else => return err,
            },
            .set_style => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                if (edit.style_id >= self.styleCount()) return error.InvalidStyleReference;
                state.document.sections[edit.section].paragraphs[edit.paragraph].style_id = edit.style_id;
            },
            .splice_independent_text => |groups| {
                const state = self.getState();
                _ = try @import("independent_text_session.zig").apply(state.allocator, state.decoded, state.source.header.version(), &state.document, state.created_tables, groups, self.characterShapeCount());
            },
            .splice_document_text => |groups| {
                const state = self.getState();
                _ = try @import("document_text_session.zig").apply(state.allocator, state.decoded, state.source.header.version(), &state.document, state.created_tables, groups, self.createdTableResources(), created_table_limits);
            },
            .splice_text => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                // This command only changes target text, retaining object IDs
                // and numbering declarations. Other section models stay intact.
                for (state.decoded, 0..) |bytes, index| {
                    if (index != edit.section) try @import("source_policy.zig").validateUnselectedTextSection(state.allocator, bytes, state.source.header.version());
                }
                if (state.created_tables[edit.section].entries.len != 0) {
                    try @import("created_table_host_splice.zig").apply(state.allocator, state.decoded[edit.section], &state.document.sections[edit.section], &state.created_tables[edit.section], state.source.header.version(), edit, self.createdTableResources(), created_table_limits);
                } else try @import("paragraph_splice.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section], edit, self.characterShapeCount());
            },
            .set_character_grouped_insertion => |edit| try self.applyGroupedInsertion(edit, font_cache),
            .set_character_properties => |edit| {
                const state = self.getState();
                if (edit.section >= state.document.sections.len) return error.InvalidSection;
                for (state.decoded, 0..) |bytes, index| {
                    if (index != edit.section) try @import("source_policy.zig").validateUnselectedCharacterFormat(state.allocator, bytes, state.source.header.version());
                }
                const prepared_info = try self.originalInfo();
                const info = prepared_info.bytes;
                defer if (prepared_info.owned) state.allocator.free(info);
                try @import("character_property_apply.zig").applyScoped(state.allocator, state.decoded[edit.section], info, state.source.header.version(), &state.document, edit, state.char_count, max_stream, if (state.formatting_batch) |context| &context.characters else null);
            },
            .set_character_format => |edit| {
                if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
                const state = self.getState();
                for (state.decoded, 0..) |bytes, index| {
                    if (index != edit.section) try @import("source_policy.zig").validateUnselectedCharacterFormat(state.allocator, bytes, state.source.header.version());
                }
                try @import("character_format.zig").apply(state.allocator, state.decoded[edit.section], state.source.header.version(), &state.document.sections[edit.section].paragraphs[edit.paragraph], edit, self.characterShapeCount());
            },
            // No promise to relocate unknown cross-references after structure edits.
            .insert_text, .delete_paragraph => return error.UnsupportedStructuralEdit,
        }
    }

    /// Native-owned created paragraph; resources and exact splice share History.
    /// Prospective serialization precedes the only live table-value swap.
    fn commitCreatedTableCandidate(self: *Session, section: usize, candidate: *@import("created_table_values.zig").Values) !bool {
        const state = self.getState();
        const a = state.allocator;
        const before = try self.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        defer a.free(before.bytes);
        var prospective = state.*;
        const tables = try a.dupe(@import("created_table_values.zig").Values, state.created_tables);
        defer a.free(tables);
        tables[section] = candidate.*;
        prospective.created_tables = tables;
        const draft: *const Session = @ptrCast(&prospective);
        const after = try draft.save(a, .{ .allow_stale_layout = true, .max_output_bytes = max_bytes });
        defer a.free(after.bytes);
        if (std.mem.eql(u8, before.bytes, after.bytes)) return false;
        std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[section], candidate);
        return true;
    }
    fn applyCreatedCellTyping(self: *Session, edit: @import("../../model/created_cell_typing.zig").Edit) !void {
        try @import("../../model/created_cell_typing.zig").validate(edit);
        const state = self.getState();
        const a = state.allocator;
        const batch = state.formatting_batch orelse return error.FormattingBatchNotPrepared;
        if (!self.historyTransactionActive()) return error.HistoryProtocolRequired;
        if (edit.section >= state.created_tables.len) return error.InvalidSection;
        var index: ?usize = null;
        for (state.created_tables[edit.section].entries, 0..) |entry, i| if (entry.value.table.identity == edit.identity) {
            if (index != null) return error.InvalidCreatedTableIdentity;
            index = i;
        };
        const at = index orelse return error.InvalidCreatedTableIdentity;
        const original = &state.created_tables[edit.section].entries[at].value.table;
        _ = try original.plan.cell(edit.row, edit.column);
        const cell = @as(usize, edit.row) * original.plan.columns + edit.column;
        if (cell >= original.cells.len) return error.InvalidTableCell;
        const source_id = try original.cells[cell].typingResourceId(original.resources.character, edit.start, edit.end, .at_start);
        var candidate = try state.created_tables[edit.section].clone(a, created_table_limits.max_bytes);
        defer candidate.deinit(a);
        var inserted_id: ?u32 = null;
        if (edit.text.len != 0) {
            var properties = @import("../../model/formatting_patch.zig").CharacterIntent.init(edit.insertion).properties orelse model.CharacterPropertyPatch{};
            var ids = properties.font_ids orelse @as(@import("../../model/character_fonts.zig").Values, @splat(null));
            var has_ids = properties.font_ids != null;
            for (edit.insertion.fonts, 0..) |font, language| if (font) |value| switch (value) {
                .id => {},
                .name => |name| {
                    ids[language] = try self.ensureFont(@fromBackingInt(@intCast(language)), name);
                    has_ids = true;
                },
            };
            if (has_ids) properties.font_ids = ids;
            const info = try self.originalInfo();
            defer if (info.owned) a.free(info.bytes);
            inserted_id = try @import("character_property_apply.zig").resolveInsertedResource(a, info.bytes, state.source.header.version(), &state.document, state.char_count, max_stream, source_id, properties, &batch.characters);
        }
        const table = &candidate.entries[at].value.table;
        if (!try table.cells[cell].splice(a, table.resources.character, edit.start, edit.end, edit.text, inserted_id, created_table_limits.max_bytes)) return;
        _ = try candidate.byteSize(created_table_limits.max_bytes);
        try self.finishFormattingBatch();
        const verified = try @import("created_table_section.zig").write(a, state.decoded[edit.section], state.document.sections[edit.section], &candidate, state.source.header.version(), self.createdTableResources(), created_table_limits);
        defer a.free(verified);
        std.mem.swap(@import("created_table_values.zig").Values, &state.created_tables[edit.section], &candidate);
    }

    /// Rich-only group. Source policy and resource allocation remain inside
    /// the same managed History transaction as the preceding bulk text.
    fn applyGroupedInsertion(self: *Session, edit: @import("character_property_apply.zig").GroupEdit, font_cache: ?*@import("../../model/batch_font_lookup.zig").Cache) !void {
        const state = self.getState();
        const a = state.allocator;
        const batch = state.formatting_batch orelse return error.HistoryProtocolRequired;
        if (!self.historyTransactionActive()) return error.HistoryProtocolRequired;
        if (edit.section >= state.decoded.len) return error.InvalidSection;
        if (edit.paragraph >= try self.paragraphCount(edit.section)) return error.InvalidParagraph;
        if (edit.insertion.hasParagraph() or edit.insertion.reset != null) return error.UnsupportedTextInsertionFormatting;
        if (edit.ranges.len == 0) return error.EmptyCharacterSelection;
        const version = state.source.header.version();
        if (batch.grouped_source) |source| {
            if (source.ptr != state.decoded.ptr or source.len != state.decoded.len or batch.grouped_version != version.raw) return error.SourceBindingMismatch;
            if (batch.grouped_excluded_section) |excluded| if (excluded != edit.section) {
                try @import("source_policy.zig").validateUnselectedCharacterFormat(a, source[excluded], version);
                if (@import("builtin").is_test) batch.grouped_work.unselected_sections += 1;
                batch.grouped_excluded_section = null;
            };
        } else {
            for (state.decoded, 0..) |bytes, index| if (index != edit.section) {
                try @import("source_policy.zig").validateUnselectedCharacterFormat(a, bytes, version);
                if (@import("builtin").is_test) batch.grouped_work.unselected_sections += 1;
            };
            batch.grouped_source = state.decoded;
            batch.grouped_version = version.raw;
            batch.grouped_excluded_section = edit.section;
        }
        const prepared = try self.originalInfo();
        defer if (prepared.owned) a.free(prepared.bytes);
        var properties = edit.insertion.character;
        const fonts = @import("../../model/character_fonts.zig");
        var ids = properties.font_ids orelse @as(fonts.Values, @splat(null));
        var has_ids = properties.font_ids != null;
        for (edit.insertion.fonts, 0..) |intent, index| if (intent) |font| switch (font) {
            .id => |id| {
                ids[index] = id;
                has_ids = true;
            },
            .name => {},
        };
        if (has_ids) properties.font_ids = ids;
        const writer = @import("character_property_apply.zig");
        // Explicit IDs must still be valid even if a later name in that
        // language overrides them (same precedence as the former commands).
        try @import("character_property_payload.zig").validate(properties);
        try writer.validateFontIds(a, prepared.bytes, version, &state.document, properties, &batch.characters);
        for (edit.insertion.fonts, 0..) |intent, index| if (intent) |font| switch (font) {
            .id => {},
            .name => |name| {
                const language: fonts.Language = @fromBackingInt(@intCast(index));
                const cached = if (font_cache) |cache| cache.get(@intCast(index), name) else null;
                ids[index] = cached orelse blk: {
                    if (@import("builtin").is_test) batch.grouped_work.font_names += 1;
                    const id = try self.ensureFont(language, name);
                    if (font_cache) |cache| cache.put(@intCast(index), name, id);
                    break :blk id;
                };
                has_ids = true;
            },
        };
        if (has_ids) properties.font_ids = ids;
        try writer.applyGrouped(a, state.decoded[edit.section], prepared.bytes, version, &state.document, edit.section, edit.paragraph, properties, edit.ranges, state.char_count, max_stream, &batch.characters, if (@import("builtin").is_test) &batch.grouped_work else {});
    }

    /// Conservative invalidation also covers rejected mutations. Never restored by undo.
    pub fn invalidateStrictLayout(self: *Session) void {
        self.getState().strict_layout_serial +|= 1;
    }
    fn strictLayoutReady(self: *const Session) !void {
        const state = self.stateConst();
        if (state.strict_layout_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        if (self.historyTransactionActive() or state.formatting_batch != null) return error.MutationInProgress;
        _ = try self.historyTicket();
        if (state.observed_docinfo != null or state.source.header.has(.distribution) or state.document.sections.len != 1 or state.created_tables[0].entries.len != 0) return error.UnsupportedStrictBody;
        if (state.document.bullet_resources.len != 0 or state.cell_backgrounds.entries.len != 0) return error.UnsupportedStrictResources;
        if (!state.chart_resources.empty()) {
            if (state.chart_resources.docinfo == null or state.chart_resources.entries.len == 0) return error.UnsupportedStrictResources;
            for (state.chart_resources.entries) |entry| {
                if (entry.raster_replacement or !std.mem.startsWith(u8, entry.path, "/BinData/BIN") or
                    !(std.ascii.endsWithIgnoreCase(entry.path, ".png") or std.ascii.endsWithIgnoreCase(entry.path, ".jpg")))
                    return error.UnsupportedStrictResources;
                _ = @import("../../image/picture_input.zig").inspectRaster(entry.bytes, 8 * 1024 * 1024) catch return error.UnsupportedStrictResources;
            }
        }
        const section = state.document.sections[0];
        if (section.form_values != null or section.picture_current_sizes != null or section.table_cell_sizes != null) return error.UnsupportedStrictBody;
    }
    fn strictCurrentSection(self: *const Session, a: std.mem.Allocator) ![]u8 {
        const state = self.stateConst();
        const section = state.document.sections[0];
        var structural = section.paragraphs.len != state.style_offsets[0].len;
        for (section.paragraphs) |p| if (p.source_node == null) {
            structural = true;
            break;
        };
        return if (structural)
            @import("structure_section_writer.zig").writeWithDeletions(a, state.decoded[0], section, state.source.header.version(), self.characterShapeCount(), max_stream, true)
        else
            @import("text_section_writer.zig").write(a, state.decoded[0], section, state.source.header.version(), max_stream);
    }
    pub fn prepareStrictLayout(self: *const Session, a: std.mem.Allocator) !@import("strict_plain_layout.zig").Snapshot {
        try self.materializeLiveText();
        try self.strictLayoutReady();
        const state = self.stateConst();
        const draft = try self.strictCurrentSection(a);
        defer a.free(draft);
        var resources = try self.cellResources(a);
        defer resources.deinit(a);
        const docinfo = resources.bytes;
        const mutable = @constCast(self).getState();
        if (mutable.strict_layout_lease == null) mutable.strict_layout_lease = try @import("strict_plain_layout.zig").Lease.create(state.allocator);
        return @import("strict_plain_layout.zig").prepare(a, draft, docinfo, state.source.header.version(), @intFromPtr(self), state.strict_layout_serial, try self.historyTicket(), mutable.strict_layout_lease.?);
    }
    fn validateStrictLayoutOwner(self: *const Session, request: @import("strict_plain_layout.zig").Request) !void {
        try self.strictLayoutReady();
        const snapshot = request.snapshot;
        if (snapshot.lease.closed or self.stateConst().strict_layout_lease != snapshot.lease or snapshot.owner != @intFromPtr(self) or snapshot.serial != self.stateConst().strict_layout_serial or !std.meta.eql(snapshot.ticket, try self.historyTicket())) return error.LayoutSourceChanged;
    }
    pub fn save(self: *const Session, a: std.mem.Allocator, options: SaveOptions) !Saved {
        return self.saveInternal(a, options, .file);
    }

    // Deletion compares both prospective sections against live record addresses.
    // Only the exported file may drop the text record of a newly emptied paragraph.
    fn saveInternal(self: *const Session, a: std.mem.Allocator, options: SaveOptions, purpose: enum { file, table_deletion_proof }) !Saved {
        try self.materializeLiveText();
        if (options.strict_layout) |request| {
            if (options.allow_stale_layout) return error.InvalidSavePolicy;
            try self.validateStrictLayoutOwner(request);
        }
        const state = self.stateConst();
        const created_resources = @import("created_cell_properties_resources.zig");
        const other_resources_changed = state.document.bullet_resources.len != 0 or state.cell_backgrounds.entries.len != 0 or state.document.paragraph_resources.len != 0 or state.document.character_resources.len != 0 or state.document.font_resources.entries.items.len != 0;
        const base_resource_changed = !state.chart_resources.empty() or other_resources_changed;
        const created_resources_changed = created_resources.has(state.created_tables);
        const resource_changed = base_resource_changed or created_resources_changed;
        const summary = state.chart_resources.summary;
        var changed = resource_changed or options.strict_layout != null;
        for (state.document.sections, 0..) |section, index| {
            changed = changed or sectionChanged(state, index, section);
        }
        if (!changed) if (summary) |content| return .{
            .bytes = try @import("../chart/created_resource_write.zig").rebuild(a, &state.source.file, &.{.{ .path = @import("document_info.zig").path, .content = content }}, &.{}, .{ .max_output_bytes = options.max_output_bytes }),
            .layout_requires_reflow = false,
        };
        if (!changed) {
            if (state.source.file.bytes.len > options.max_output_bytes) return error.LimitExceeded;
            return .{ .bytes = try a.dupe(u8, state.source.file.bytes), .layout_requires_reflow = false };
        }
        const chart_layout = @import("../chart/literal_edit_layout.zig");
        const requires_proof = !options.allow_stale_layout and options.strict_layout == null;
        const same_sections = state.document.sections.len == state.source.section_count;
        const chart_ordinals = if (requires_proof and same_sections and !other_resources_changed and !created_resources_changed)
            chart_layout.pendingOrdinals(state.chart_resources.entries)
        else
            null;
        if (requires_proof and chart_ordinals == null) return error.LayoutReflowRequired;
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const scratch = arena.allocator();
        var replacements: std.ArrayList(cfb.stream_replace.Replacement) = .empty;
        if (summary) |content| try replacements.append(scratch, .{ .path = @import("document_info.zig").path, .content = content });
        var cells = try self.cellResources(scratch);
        var generated: ?created_resources.Prepared = null;
        var created_info_changed = false;
        if (created_resources.has(state.created_tables)) {
            generated = try created_resources.prepare(scratch, cells.bytes, state.created_tables, state.source.header.version(), max_stream);
            created_info_changed = !std.mem.eql(u8, cells.bytes, generated.?.bytes);
            cells.bytes = generated.?.bytes;
        }
        var generated_limits = self.createdTableResources();
        if (generated) |value| generated_limits.border_count = value.border_count;
        if (options.strict_layout) |request| {
            if (!std.mem.eql(u8, request.snapshot.docinfo, cells.bytes)) return error.LayoutSourceChanged;
        }
        if (base_resource_changed or created_info_changed) {
            const encoded = if (state.source.header.has(.compressed)) try @import("../../compression/raw_deflate.zig").encodeStored(scratch, cells.bytes, max_stream) else cells.bytes;
            try replacements.append(scratch, .{ .path = "/DocInfo", .content = encoded });
        }
        for (state.document.sections, 0..) |section, index| {
            if (options.strict_layout == null and !cells.hasSection(index) and !sectionChanged(state, index, section)) continue;
            const picture_source = try self.writeSectionValues(scratch, index, section);
            const cell_source = if (cells.hasSection(index))
                try cells.writeSection(scratch, picture_source, state.source.header.version(), section, index, max_stream)
            else
                picture_source;
            const decoded = if (state.created_tables[index].entries.len != 0)
                try @import("created_table_section.zig").write(scratch, cell_source, section, if (generated) |*value| &value.tables[index] else &state.created_tables[index], state.source.header.version(), generated_limits, created_table_limits)
            else
                try self.writeSectionText(scratch, index, section, cell_source);
            if (chart_ordinals) |*ordinals| {
                const original = try state.source.decodeSection(scratch, index);
                if (!try chart_layout.preservesSection(original, decoded, ordinals)) return error.LayoutReflowRequired;
            }
            const laid_out = if (options.strict_layout) |request|
                try @import("strict_plain_layout.zig").apply(scratch, request, decoded, state.source.header.version(), max_stream)
            else if (purpose == .table_deletion_proof)
                decoded
            else
                try @import("empty_paragraph_save.zig").prepare(scratch, &state.source, index, decoded);
            const distribution = state.source.header.has(.distribution);
            const path = try std.fmt.allocPrint(scratch, "/{s}/Section{d}", .{ if (distribution) "ViewText" else "BodyText", index });
            const encoded = if (distribution)
                try @import("../distribution/encode.zig").encodeCompressedLike(scratch, try state.source.file.readStream(scratch, path), laid_out, .{ .max_plaintext_bytes = max_stream, .max_output_bytes = options.max_output_bytes })
            else if (state.source.header.has(.compressed))
                try @import("../../compression/raw_deflate.zig").encodeStored(scratch, laid_out, max_stream)
            else
                laid_out;
            try replacements.append(scratch, .{ .path = path, .content = encoded });
        }
        return .{
            .bytes = try @import("../chart/created_resource_write.zig").rebuild(a, &state.source.file, replacements.items, state.chart_resources.entries, .{ .max_output_bytes = options.max_output_bytes }),
            .layout_requires_reflow = options.strict_layout == null and chart_ordinals == null,
        };
    }

    // Form and picture values of one section. Everything borrows the arena.
    fn writeSectionValues(self: *const Session, scratch: std.mem.Allocator, index: usize, section: model.Section) ![]const u8 {
        const state = self.stateConst();
        const version = state.source.header.version();
        const forms = if (section.form_values) |values|
            try @import("form_current_section.zig").writeAll(scratch, state.decoded[index], version, values, max_stream)
        else
            state.decoded[index];
        const sizes = section.picture_current_sizes orelse return forms;
        return @import("picture_current_size_section.zig").writeAll(scratch, forms, version, sizes, max_stream);
    }

    // Current paragraphs and cell sizes on top of the prepared source values.
    fn writeSectionText(self: *const Session, scratch: std.mem.Allocator, index: usize, section: model.Section, source: []const u8) ![]const u8 {
        const state = self.stateConst();
        const version = state.source.header.version();
        var structural = section.paragraphs.len != state.style_offsets[index].len;
        if (section.table_cell_sizes) |sizes| if (sizes.len != 0) {
            structural = true;
        };
        for (section.paragraphs) |p| if (p.source_node == null) {
            structural = true;
            break;
        };
        return if (structural)
            @import("structure_section_writer.zig").writeWithDeletions(scratch, source, section, version, self.characterShapeCount(), max_stream, true)
        else
            @import("text_section_writer.zig").write(scratch, source, section, version, max_stream);
    }

    const TableObjectInputs = struct {
        tables: []const @import("created_table_values.zig").Values,
        resources: @import("created_table_records.zig").Resources,
        docinfo: ?[]u8 = null,
    };

    fn requireCellPeers(self: *const Session, a: std.mem.Allocator, section: usize, anchor: @import("created_table_anchor.zig").Anchor) !void {
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        const index = try @import("created_table_anchor.zig").resolve(a, &state.document.sections[section], anchor);
        try @import("cell_chart_resources.zig").require(a, self, state, section, index);
    }

    // Object insertion consumes the generated intent. Resolve its border IDs
    // and the matching DocInfo together before producing any physical records.
    // Other sections keep their semantic intents. Everything borrows the arena.
    fn tableObjectInputs(self: *const Session, arena: std.mem.Allocator, section: ?usize) !TableObjectInputs {
        const state = self.stateConst();
        var result: TableObjectInputs = .{ .tables = state.created_tables, .resources = self.createdTableResources() };
        const si = section orelse return result;
        if (si >= state.created_tables.len) return error.SourceBindingMismatch;
        const local = state.created_tables[si..][0..1];
        const appearance = @import("created_cell_properties_resources.zig");
        if (!appearance.has(local)) return result;
        const bytes = state.chart_resources.docinfo orelse try state.source.decodeDocInfo(arena, max_stream);
        const prepared = try appearance.prepare(arena, bytes, local, state.source.header.version(), max_stream);
        const tables = try arena.dupe(@import("created_table_values.zig").Values, state.created_tables);
        tables[si] = prepared.tables[0];
        result.tables = tables;
        result.resources.border_count = prepared.border_count;
        if (!std.mem.eql(u8, bytes, prepared.bytes)) result.docinfo = prepared.bytes;
        return result;
    }

    pub fn createdTableResources(self: *const Session) @import("created_table_records.zig").Resources {
        const state = self.stateConst();
        return .{ .paragraphs = .{ .char_shapes = self.characterShapeCount(), .para_shapes = self.paragraphShapeCount(), .styles = self.styleCount() }, .border_count = if (state.chart_resources.docinfo) |bytes| @import("created_cell_properties_resources.zig").currentBorderCount(bytes) catch 0 else state.border_count };
    }

    /// Request-local ordinary source proof; caller destroys it before source or
    /// resource revision changes. No special-purpose dispatcher is granted.
    pub fn prepareIndependentSourceContext(self: *const Session, section: usize) !*@import("plain_text_source.zig").OrdinaryContext {
        return self.prepareIndependentSourceContextWith(section, null);
    }
    /// Lazily constructor-owned, request-only proof; caller destroys scope on
    /// every exit, before any source/lifetime change. No trusted success flag.
    pub fn prepareIndependentSourceContextScoped(self: *const Session, section: usize, scope: *?*@import("text_source_policy.zig").UnselectedContext) !*@import("plain_text_source.zig").OrdinaryContext {
        return self.prepareIndependentSourceContextWith(section, scope);
    }
    fn prepareIndependentSourceContextWith(self: *const Session, section: usize, scope: ?*?*@import("text_source_policy.zig").UnselectedContext) !*@import("plain_text_source.zig").OrdinaryContext {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (section >= state.document.sections.len) return error.InvalidSection;
        if (state.created_tables[section].entries.len != 0) return error.UnsupportedIndependentCreatedTableHost;
        const source = state.decoded[section];
        const version = state.source.header.version();
        if (try @import("company_source.zig").has(source) or try @import("source_policy.zig").hasNamedFields(source)) return error.UnsupportedIndependentTextPurpose;
        if (try @import("source_policy.zig").hasFormulas(state.allocator, source, version)) return error.UnsupportedIndependentTextPurpose;
        if (scope) |slot| {
            if (self.historyTransactionActive()) return error.MutationInProgress;
            const ticket = try self.historyTicket();
            if (slot.* == null) slot.* = try @import("text_source_policy.zig").UnselectedContext.prepareFirst(state.allocator, self, state.decoded, version, ticket, section);
            try slot.*.?.validate(self, state.decoded, version, ticket, section);
        } else try @import("text_source_policy.zig").validateUnselected(state.allocator, state.decoded, version, section);
        return @import("plain_text_source.zig").OrdinaryContext.create(state.allocator, source, version, self.characterShapeCount());
    }

    /// Readonly semantic dry-run on this target only. Current identity, actual
    /// length, controls, expected text, runs and default range guards stay live.
    pub fn validateIndependentTextTarget(self: *const Session, context: *@import("plain_text_source.zig").OrdinaryContext, section: usize, paragraph_index: usize, before_units: u32, edits: []const @import("../../model/independent_text_edits.zig").Edit) !void {
        try self.materializeLiveText();
        const state = self.stateConst();
        if (paragraph_index >= try self.paragraphCount(section)) return error.InvalidParagraph;
        if (state.created_tables[section].entries.len != 0) return error.UnsupportedIndependentCreatedTableHost;
        if (before_units != try self.editableTextLength(state.allocator, section, paragraph_index)) return error.TextTransactionBeforeMismatch;
        const current = try self.currentSourceParagraphReference(section, paragraph_index);
        if (current != .source or current.source.section != section) return error.SourceBindingMismatch;
        const p = state.document.sections[section].paragraphs[paragraph_index];
        if (p.field_attributes != null or p.formula_results != null) return error.UnsupportedIndependentTextPurpose;
        for (p.tokens) |token| if (token.kind == .control and token.raw.len >= 2) {
            const code = std.mem.readInt(u16, token.raw[0..2], .little);
            if (code == 3 or code == 4) return error.UnsupportedIndependentTextPurpose;
        };
        var draft = try @import("../../model/clone.zig").paragraph(state.allocator, p);
        defer draft.deinit(state.allocator);
        _ = try @import("plain_text.zig").applyIndependentScoped(state.allocator, context, state.decoded[section], state.source.header.version(), &draft, edits, self.characterShapeCount(), .{});
    }

    fn getState(self: *Session) *State {
        return @ptrCast(@alignCast(self));
    }
    fn stateConst(self: *const Session) *const State {
        return @ptrCast(@alignCast(self));
    }
};

fn SettledObservation(comptime observe: anytype) type {
    return @typeInfo(@typeInfo(@TypeOf(observe)).@"fn".return_type.?).error_union.payload;
}

fn sectionChanged(state: *const State, index: usize, section: model.Section) bool {
    if (section.rebased_source != null) return true;
    if (section.form_values) |values| if (values.len != 0) return true;
    if (state.created_tables[index].entries.len != 0) return true;
    if (section.picture_current_sizes) |sizes| if (sizes.len != 0) return true;
    if (section.table_cell_sizes) |sizes| if (sizes.len != 0) return true;
    if (section.paragraphs.len != state.style_offsets[index].len) return true;
    for (section.paragraphs, state.style_offsets[index]) |p, offset| {
        if (p.style_id != state.decoded[index][offset] or p.range_tags != null or p.field_attributes != null) return true;
        const shape_offset = offset - (Header.style_id_offset - Header.para_shape_id_offset);
        if (p.para_shape_id != std.mem.readInt(u16, state.decoded[index][shape_offset..][0..2], .little)) return true;
    }
    return false;
}

const LiveIdentityForTest = struct { incarnation: u64, has_backing: bool };
// 테스트에서만 scalar identity를 관측한다. State/토큰/버퍼 주소를 내보내지 않는다.
pub const Testing = if (@import("builtin").is_test) struct {
    pub fn liveIdentity(session: *const Session) LiveIdentityForTest {
        const state = session.stateConst();
        return .{ .incarnation = state.live_incarnation, .has_backing = state.live_text != null };
    }
} else struct {};
