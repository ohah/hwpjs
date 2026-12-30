//! Owned document session: orchestration only, no duplicated XML or ZIP parser.
const std = @import("std");
const package = @import("package.zig");
const tree_module = @import("xml_part_tree.zig");
const sites_module = @import("text_sites.zig");
const locations_module = @import("text_site_locations.zig");
const scanner = @import("section_text.zig");
const zip_writer = @import("../zip/replace_writer.zig");

pub const Options = struct {
    allow_observed_chart_ole_deviations: bool = false,
    max_input_bytes: usize = 64 * 1024 * 1024,
    max_output_bytes: usize = 128 * 1024 * 1024,
    max_xml_bytes: usize = 128 * 1024 * 1024,
    /// Semantic owned UTF-8 text bytes across the document.
    max_text_bytes: usize = 64 * 1024 * 1024,
    /// Per-section read-kernel retained plain + visible bytes, not semantic text.
    /// null derives checked 2 * max_text_bytes at read admission; overflow refuses.
    /// An explicit value (including zero) is exact and is never raised or doubled.
    max_read_retained_bytes: ?usize = null,
    max_sites: usize = 1_000_000,
    max_sections: usize = 4096,
};
pub const Section = struct {
    paragraph_query_cache: ?*const @import("paragraph_query_cache.zig").Cache = null,
    /// Stable session-owned original identity; never exchanged with history.
    original_basis: ?*@import("section_source_basis.zig").Basis = null,
    owned_rebased_basis: ?@import("section_source_basis.zig").Basis = null,
    /// Borrowed aliases of activeSourceBasis when original_basis is present.
    tree: tree_module.Tree,
    sites: sites_module.Sites,
    /// When present this owns current text; sites must be empty, never a cache.
    structure_values: ?@import("paragraph_structure_values.zig").Values = null,
    locations: []scanner.Location,
    entry_index: usize,
    first_paragraph: usize,
    source_first_paragraph: ?usize = null,
    last_paragraph: usize,
    field_dirty: std.ArrayList(@import("text_sites_save.zig").FieldDirty) = .empty,
    cell_sizes: @import("table_cell_size_values.zig").Values = .empty,
    picture_dimensions: @import("picture_dimension_edit_values.zig").Values = .empty,
    picture_matrices: @import("picture_matrix_edit_values.zig").Values = .empty,
    picture_frames: @import("picture_frame_values.zig").Values = .empty,
    checkbox_states: @import("form_checkbox_state_values.zig").Values = .empty,
    form_texts: @import("form_text_values.zig").Values = .{},
    dutmal_texts: @import("dutmal_text_values.zig").Values = .{},
    equation_scripts: @import("equation_script_values.zig").Values = .{},
    formula_definitions: @import("formula_definition_values.zig").Values = .{},
    formula_result_overrides: @import("formula_result_override_values.zig").Values = .{},
    created_tables: @import("created_table_values.zig").Values = .{},
    pub fn sourceParagraph(self: *const Section, paragraph: usize) !usize {
        if (paragraph < self.first_paragraph or paragraph > self.last_paragraph) return error.InvalidParagraphIndex;
        if (self.structure_values != null) return error.UnsupportedStructuralFieldEdit;
        return std.math.add(usize, self.source_first_paragraph orelse self.first_paragraph, paragraph - self.first_paragraph) catch error.InvalidParagraphIndex;
    }
    /// The text sites of one paragraph and their locations.
    pub const OwnText = struct {
        sites: *const sites_module.Sites,
        locations: []const @import("section_text.zig").Location,
        paragraph: usize,
        buffer: ?[]@import("section_text.zig").Location = null,

        pub fn deinit(self: *OwnText, a: std.mem.Allocator) void {
            if (self.buffer) |locations| a.free(locations);
            self.* = undefined;
        }
    };
    /// A display asks about every paragraph in turn, and each question used to walk every site of
    /// the section. While a read scope is open its paragraphs are already collected and only their
    /// own sites are handed out; otherwise the whole section is, which answers the same.
    pub fn ownText(self: *const Section, a: std.mem.Allocator, paragraph: usize) !OwnText {
        const whole: OwnText = .{ .sites = &self.sites, .locations = self.locations, .paragraph = try self.sourceParagraph(paragraph) };
        const cache = self.paragraph_query_cache orelse return whole;
        if (cache.owner != self or !cache.valid()) return whole;
        const own = &cache.paragraphs[paragraph - self.first_paragraph];
        if (own.sites.items.len == 0) return whole;
        const locations = try @import("paragraph_structure_locations.zig").build(a, &self.tree, own);
        return .{ .sites = &own.sites, .locations = locations, .paragraph = 1, .buffer = locations };
    }
    pub fn textBytes(self: *const Section, limit: usize) !usize {
        var bytes: usize = 0;
        if (self.structure_values) |values| {
            if (self.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
            for (values.paragraphs) |paragraph| for (paragraph.sites.items) |site| {
                if (site.text.len > limit -| bytes) return error.LimitExceeded;
                bytes += site.text.len;
            };
        } else for (self.sites.items) |site| {
            if (site.text.len > limit -| bytes) return error.LimitExceeded;
            bytes += site.text.len;
        }
        return bytes;
    }
    pub fn activeSourceBasis(self: *const Section) ?*const @import("section_source_basis.zig").Basis {
        if (self.owned_rebased_basis) |*basis| return basis;
        return self.original_basis;
    }
    pub fn validateSourceBasis(self: *const Section) !void {
        if (self.owned_rebased_basis != null and self.original_basis == null) return error.SourceBindingMismatch;
        if (self.activeSourceBasis()) |basis| {
            try basis.validate();
            if (self.tree.source.ptr != basis.tree.source.ptr or self.tree.source.len != basis.tree.source.len or self.tree.elements.ptr != basis.tree.elements.ptr or self.tree.elements.len != basis.tree.elements.len or self.tree.uris.ptr != basis.tree.uris.ptr or self.tree.uris.len != basis.tree.uris.len or self.tree.part_kind != basis.tree.part_kind or self.tree.section_ordinal != basis.tree.section_ordinal or self.tree.item_index != basis.tree.item_index or self.locations.ptr != basis.locations.ptr or self.locations.len != basis.locations.len or self.source_first_paragraph != basis.first_paragraph) return error.SourceBindingMismatch;
        } else if (self.owned_rebased_basis != null) return error.SourceBindingMismatch;
    }
    pub fn refreshSourceAliases(self: *Section) void {
        if (self.activeSourceBasis()) |basis| {
            self.tree = basis.tree;
            self.locations = basis.locations;
        }
    }
    fn deinit(self: *Section, a: std.mem.Allocator) void {
        self.deinitCurrent(a);
        if (self.original_basis) |basis| {
            basis.deinit(a);
            a.destroy(basis);
        }
    }
    /// Release current owned values only. Staged candidates borrow the live
    /// original_basis; this never destroys that shared session owner.
    pub fn deinitCurrent(self: *Section, a: std.mem.Allocator) void {
        if (self.structure_values) |*values| values.deinit(a);
        self.field_dirty.deinit(a);
        self.cell_sizes.deinit(a);
        self.picture_dimensions.deinit(a);
        self.picture_matrices.deinit(a);
        self.picture_frames.deinit(a);
        self.checkbox_states.deinit(a);
        self.form_texts.deinit(a);
        self.dutmal_texts.deinit(a);
        self.equation_scripts.deinit(a);
        self.formula_definitions.deinit(a);
        self.formula_result_overrides.deinit(a);
        self.created_tables.deinit(a);
        self.sites.deinit(a);
        if (self.owned_rebased_basis) |*basis| basis.deinit(a);
        if (self.original_basis == null) {
            a.free(self.locations);
            self.tree.deinit(a);
        }
    }
};
pub const Session = struct {
    form_read_context: ?*@import("form_read_context.zig").Context = null,
    header_read_context: ?*@import("header_read_context.zig").Context = null,
    formatting_batch: ?*@import("formatting_batch_context.zig").Context = null,
    /// WASM open만 설정한다. 기존 direct Zig Session은 snapshot guard를 유지한다.
    history_delta_managed: bool = false,
    mutation_serial: u64 = 0,
    history_transaction_active: bool = false,
    /// Set while one edit splits several paragraphs. Its owner checks the saved
    /// document once at the end and restores the state before the edit on failure.
    split_checks_deferred: bool = false,
    allocator: std.mem.Allocator,
    source: []u8,
    /// Immutable source index, never the current resource-intent projection.
    original_header: ?tree_module.Tree = null,
    original_header_source: []const u8 = "",
    // 표시 자원 증명 전용이며 원시 Session 사용자는 기본적으로 허용하지 않는다.
    display_resource_document: u64 = 0,
    display_resource_generation: u64 = 0,
    /// The header resources before the running command.
    display_resource_mark: u64 = 0,
    display_resource_trusted: bool = false,
    // 원시 변경/소유권 불확실은 재인증하지 않고 정상 owned 이력만 재검사한다.
    display_resource_recoverable: bool = false,
    sections: []Section,
    options: Options,
    source_fields: ?@import("source_field_analysis.zig").Source = null,
    /// Named field enumeration covers selected section trees, not master-page parts.
    source_has_master_pages: bool = false,
    paragraph_resources: @import("paragraph_resource_values.zig").Values = .{},
    character_resources: @import("character_resource_values.zig").Values = .{},
    font_resources: @import("../model/font_resource_values.zig").Values = .{},
    chart_resources: @import("chart_resource_values.zig").Values = .{},
    cell_backgrounds: @import("table_cell_background_session.zig").Values = .empty,

    /// Current Native paragraph inventory. Pending created-cell paragraphs are
    /// included in each section/total, and also reported as a subset.
    /// Does not consult display/content statistics or materialize paragraphs.
    pub fn independentTextCoverage(self: *const Session, a: std.mem.Allocator) !@import("../model/text_transaction.zig").Coverage {
        const m = @import("../model/text_transaction.zig");
        if (self.sections.len > m.limits.sections) return error.LimitExceeded;
        const rows = try a.alloc(m.SectionCoverage, self.sections.len);
        errdefer a.free(rows);
        var total: u32 = 0;
        var created: u32 = 0;
        for (self.sections, rows, 0..) |section, *row, index| {
            try section.validateSourceBasis();
            const source_count = if (section.last_paragraph < section.first_paragraph) 0 else try std.math.add(usize, section.last_paragraph - section.first_paragraph, 1);
            if (section.structure_values) |values| {
                if (section.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
                if (values.paragraphs.len != source_count) return error.SourceBindingMismatch;
            }
            var count = std.math.cast(u32, source_count) orelse return error.LimitExceeded;
            for (section.created_tables.entries.items) |entry| {
                const cells = std.math.cast(u32, entry.table.cells.len) orelse return error.LimitExceeded;
                count = std.math.add(u32, count, cells) catch return error.LimitExceeded;
                created = std.math.add(u32, created, cells) catch return error.LimitExceeded;
            }
            row.* = .{ .section = @intCast(index), .paragraphs = count };
            total = std.math.add(u32, total, count) catch return error.LimitExceeded;
        }
        return .{ .sections = rows, .paragraphs = total, .created_cell_paragraphs = created };
    }
    pub fn documentTextSnapshot(self: *const Session, a: std.mem.Allocator, lifetime: @import("../model/formatting_binding.zig").State, revision: ?u32) !@import("../model/document_text_snapshot.zig").Snapshot {
        return @import("document_text_snapshot.zig").read(a, self, lifetime, revision);
    }

    pub fn deinit(self: *Session) void {
        if (self.original_header) |*header| header.deinit(self.allocator);
        if (self.source_fields) |*fields| fields.deinit(self.allocator);
        self.paragraph_resources.deinit(self.allocator);
        self.character_resources.deinit(self.allocator);
        self.font_resources.deinit(self.allocator);
        self.chart_resources.deinit(self.allocator);
        self.cell_backgrounds.deinit(self.allocator);
        for (self.sections) |*section| section.deinit(self.allocator);
        self.allocator.free(self.sections);
        self.allocator.free(self.source);
        self.* = undefined;
    }

    /// Retire only derived caches, before any source/model backing is freed.
    pub fn invalidateSectionSourceCaches(self: *Session) void {
        if (self.source_fields) |*fields| fields.deinit(self.allocator);
        self.source_fields = null;
        for (self.sections) |*section| section.paragraph_query_cache = null;
        if (self.formatting_batch) |context| context.invalidateSections();
    }
    /// Consumes a complete candidate Section only on success. All buffers must
    /// use Session.allocator; caller owns serialization/reference validation and
    /// rebasing or baking every node-based intent. No history entry is created.
    /// Use inside the existing history transaction; direct managed writes refuse.
    pub fn installSectionSourceBasis(self: *Session, index: usize, prepared: *Section) !void {
        if (index >= self.sections.len) return error.InvalidSectionIndex;
        if (self.history_delta_managed and !self.history_transaction_active) return error.MutationInProgress;
        const old = &self.sections[index];
        if (old.original_basis == null or prepared.original_basis != old.original_basis or prepared.entry_index != old.entry_index or prepared.owned_rebased_basis == null or prepared.first_paragraph != old.first_paragraph) return error.SourceBindingMismatch;
        try old.validateSourceBasis();
        try prepared.validateSourceBasis();
        if (prepared.tree.source.ptr == old.original_basis.?.tree.source.ptr or prepared.tree.source.ptr == old.tree.source.ptr or (prepared.sites.items.len != 0 and prepared.sites.items.ptr == old.sites.items.ptr)) return error.SourceBindingMismatch;
        var counters: scanner.Report = .{ .paragraphs = prepared.source_first_paragraph.? - 1 };
        const checked_locations = try locations_module.buildWithCounters(self.allocator, &prepared.tree, &prepared.sites, siteOptions(self.options), &counters);
        defer self.allocator.free(checked_locations);
        if (!@import("../model/history_value_equal.zig").equal(@TypeOf(checked_locations), checked_locations, prepared.locations) or counters.paragraphs != prepared.last_paragraph or prepared.structure_values != null) return error.SourceBindingMismatch;
        if (prepared.tree.section_ordinal != index or prepared.tree.item_index != old.tree.item_index or prepared.source_first_paragraph != prepared.first_paragraph or prepared.last_paragraph != prepared.owned_rebased_basis.?.last_paragraph) return error.SourceBindingMismatch;
        const projected = try self.allocator.dupe(Section, self.sections);
        defer self.allocator.free(projected);
        projected[index] = prepared.*;
        for (projected[index + 1 ..]) |*section| {
            section.first_paragraph = try shiftParagraph(section.first_paragraph, old.last_paragraph, prepared.last_paragraph);
            section.last_paragraph = try shiftParagraph(section.last_paragraph, old.last_paragraph, prepared.last_paragraph);
        }
        try @import("paragraph_structure_budget.zig").validate(projected, self.options);
        var xml_bytes: usize = 0;
        for (projected) |section| {
            if (section.tree.source.len > self.options.max_xml_bytes -| xml_bytes) return error.LimitExceeded;
            xml_bytes += section.tree.source.len;
        }
        self.invalidateSectionSourceCaches();
        const keeps_readings = old.tree.memo != null;
        var retired = old.*;
        old.* = prepared.*;
        prepared.* = undefined;
        for (self.sections[index + 1 ..], projected[index + 1 ..]) |*section, next| {
            section.first_paragraph = next.first_paragraph;
            section.last_paragraph = next.last_paragraph;
        }
        retired.deinitCurrent(self.allocator);
        if (keeps_readings) @import("tree_source_reads.zig").attach(self);
    }
    fn shiftParagraph(value: usize, before: usize, after: usize) !usize {
        return if (after >= before) std.math.add(usize, value, after - before) catch error.LimitExceeded else std.math.sub(usize, value, before - after) catch error.InvalidParagraphIndex;
    }

    pub fn setParagraphMargins(self: *Session, section: usize, paragraph: usize, margins: @import("paragraph_margin_patch.zig").Patch) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setParagraphMarginsHistoryBody(section, paragraph, margins);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setParagraphMarginsHistoryBody(section, paragraph, margins);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setParagraphMarginsHistoryBody(self: *Session, section: usize, paragraph: usize, margins: @import("paragraph_margin_patch.zig").Patch) !bool {
        return @import("paragraph_alignment_session.zig").applyWithMargins(self, section, paragraph, null, margins);
    }
    pub fn setParagraphSpacing(self: *Session, section: usize, paragraph: usize, spacing: @import("paragraph_spacing_patch.zig").Spacing) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setParagraphSpacingHistoryBody(section, paragraph, spacing);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setParagraphSpacingHistoryBody(section, paragraph, spacing);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setParagraphSpacingHistoryBody(self: *Session, section: usize, paragraph: usize, spacing: @import("paragraph_spacing_patch.zig").Spacing) !bool {
        return @import("paragraph_alignment_session.zig").applyWithProperties(self, section, paragraph, null, .{}, spacing);
    }
    pub fn setParagraphAlignment(self: *Session, section: usize, paragraph: usize, alignment: @import("paragraph_resource_clone.zig").Alignment) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setParagraphAlignmentHistoryBody(section, paragraph, alignment);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setParagraphAlignmentHistoryBody(section, paragraph, alignment);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setParagraphAlignmentHistoryBody(self: *Session, section: usize, paragraph: usize, alignment: @import("paragraph_resource_clone.zig").Alignment) !bool {
        return @import("paragraph_alignment_session.zig").apply(self, section, paragraph, alignment);
    }

    pub fn splice(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.spliceHistoryBody(section_index, paragraph, start, deleted, inserted);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.spliceHistoryBody(section_index, paragraph, start, deleted, inserted);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn spliceHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        return self.spliceMode(section_index, paragraph, start, deleted, inserted, false);
    }

    pub fn splitParagraph(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.splitParagraphHistoryBody(section_index, paragraph, start, deleted);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.splitParagraphHistoryBody(section_index, paragraph, start, deleted);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn splitParagraphHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32) !bool {
        try self.requireMutableHostPositions();
        return @import("paragraph_split_session.zig").split(self, section_index, paragraph, start, deleted);
    }

    pub fn splitParagraphWithBreak(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, intent: @import("../model/paragraph_break.zig").Kind) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.splitParagraphWithBreakHistoryBody(section_index, paragraph, start, deleted, intent);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.splitParagraphWithBreakHistoryBody(section_index, paragraph, start, deleted, intent);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn splitParagraphWithBreakHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, intent: @import("../model/paragraph_break.zig").Kind) !bool {
        try self.requireMutableHostPositions();
        return @import("paragraph_split_session.zig").splitWithBreak(self, section_index, paragraph, start, deleted, intent);
    }

    pub fn canSplitParagraph(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32) !bool {
        self.requireMutableHostPositions() catch return false;
        return @import("paragraph_split_session.zig").canSplit(self, section_index, paragraph, start, deleted);
    }

    pub fn canSplitParagraphAnchored(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32) !bool {
        self.requireMutableHostPositions() catch return false;
        return @import("paragraph_split_session.zig").canSplitAnchored(self, section_index, paragraph, start, deleted);
    }

    pub fn splitParagraphAnchored(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.splitParagraphAnchoredHistoryBody(section_index, paragraph, start, deleted);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.splitParagraphAnchoredHistoryBody(section_index, paragraph, start, deleted);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn splitParagraphAnchoredHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32) !bool {
        try self.requireMutableHostPositions();
        return @import("paragraph_split_session.zig").splitAnchored(self, section_index, paragraph, start, deleted);
    }

    pub fn mergeParagraph(self: *Session, section_index: usize, paragraph: usize) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.mergeParagraphHistoryBody(section_index, paragraph);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.mergeParagraphHistoryBody(section_index, paragraph);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn mergeParagraphHistoryBody(self: *Session, section_index: usize, paragraph: usize) !bool {
        try self.requireMutableHostPositions();
        return @import("paragraph_merge_session.zig").merge(self, section_index, paragraph);
    }

    pub fn mergeParagraphPair(self: *Session, section_index: usize, paragraph: usize, right: usize) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.mergeParagraphPairHistoryBody(section_index, paragraph, right);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.mergeParagraphPairHistoryBody(section_index, paragraph, right);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn mergeParagraphPairHistoryBody(self: *Session, section_index: usize, paragraph: usize, right: usize) !bool {
        try self.requireMutableHostPositions();
        return @import("paragraph_merge_session.zig").mergePair(self, section_index, paragraph, right);
    }

    pub fn setCharacterFormat(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, id: u32) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setCharacterFormatHistoryBody(section_index, paragraph, start, end, id);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setCharacterFormatHistoryBody(section_index, paragraph, start, end, id);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setCharacterFormatHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, id: u32) !bool {
        if (self.formatting_batch != null) return @import("character_style_session.zig").applyDeferred(self, section_index, paragraph, start, end, id);
        return @import("character_style_session.zig").apply(self, section_index, paragraph, start, end, id);
    }

    pub fn setCharacterProperties(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, properties: @import("../model/document.zig").CharacterPropertyPatch) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setCharacterPropertiesHistoryBody(section_index, paragraph, start, end, properties);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setCharacterPropertiesHistoryBody(section_index, paragraph, start, end, properties);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setCharacterPropertiesHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, properties: @import("../model/document.zig").CharacterPropertyPatch) !bool {
        if (self.formatting_batch != null) return @import("character_property_session.zig").applyDeferredSave(self, section_index, paragraph, start, end, properties);
        return @import("character_property_session.zig").apply(self, section_index, paragraph, start, end, properties);
    }
    pub fn setCharacterFontName(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, language: @import("font_faces.zig").Language, name: []const u8) !bool {
        return self.setCharacterFontNameScoped(section_index, paragraph, start, end, language, name, null);
    }
    pub fn setCharacterFontNameScoped(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, language: @import("font_faces.zig").Language, name: []const u8, cache: ?*@import("../model/batch_font_lookup.zig").Cache) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setCharacterFontNameHistoryBody(section_index, paragraph, start, end, language, name, cache);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setCharacterFontNameHistoryBody(section_index, paragraph, start, end, language, name, cache);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setCharacterFontNameHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, end: u32, language: @import("font_faces.zig").Language, name: []const u8, cache: ?*@import("../model/batch_font_lookup.zig").Cache) !bool {
        return @import("font_creation.zig").applyScoped(self, section_index, paragraph, start, end, language, name, cache);
    }

    pub fn paragraphShapeIds(self: *const Session) ![]u32 {
        return @import("paragraph_style_resources.zig").ids(self);
    }
    pub fn paragraphShapes(self: *const Session) ![]@import("paragraph_display_owned.zig").Shape {
        return @import("paragraph_display_resources.zig").read(self);
    }
    pub fn paragraphShapeId(self: *const Session, section: usize, paragraph: usize) !u32 {
        return @import("paragraph_format_session.zig").currentId(self, section, paragraph);
    }
    pub fn setParagraphStyle(self: *Session, section: usize, paragraph: usize, style: @import("../model/formatting_patch.zig").ResetResources) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return @import("paragraph_format_session.zig").applyStyle(self, section, paragraph, style);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("paragraph_format_session.zig").applyStyle(self, section, paragraph, style);
        if (changed) self.mutation_serial += 1;
        return changed;
    }

    pub fn setParagraphFormat(self: *Session, section: usize, paragraph: usize, id: u32) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setParagraphFormatHistoryBody(section, paragraph, id);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setParagraphFormatHistoryBody(section, paragraph, id);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setParagraphFormatHistoryBody(self: *Session, section: usize, paragraph: usize, id: u32) !bool {
        return @import("paragraph_format_session.zig").apply(self, section, paragraph, id);
    }

    pub fn spliceAnchored(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.spliceAnchoredHistoryBody(section_index, paragraph, start, deleted, inserted);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.spliceAnchoredHistoryBody(section_index, paragraph, start, deleted, inserted);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn spliceAnchoredHistoryBody(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        return self.spliceMode(section_index, paragraph, start, deleted, inserted, true);
    }

    fn spliceMode(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8, anchored: bool) !bool {
        if (section_index >= self.sections.len) return error.InvalidSectionIndex;
        if (@import("created_table_host_splice.zig").hasPending(self)) return @import("created_table_host_splice.zig").apply(self, section_index, paragraph, start, deleted, inserted, anchored, spliceModeUntracked);
        return self.spliceModeUntracked(section_index, paragraph, start, deleted, inserted, anchored) catch |err| switch (err) {
            error.ProtectedInlineControl => @import("inline_character_splice.zig").apply(self, section_index, paragraph, start, deleted, inserted, anchored, spliceModeUntracked),
            else => err,
        };
    }

    fn spliceModeUntracked(self: *Session, section_index: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8, anchored: bool) anyerror!bool {
        if (section_index >= self.sections.len) return error.InvalidSectionIndex;
        const selected = &self.sections[section_index];
        if (paragraph < selected.first_paragraph or paragraph > selected.last_paragraph) return error.InvalidParagraphIndex;
        const inherited_guard = if (selected.structure_values != null) try @import("field_source_outside_positions.zig").prepareAction(self, section_index, paragraph, start, std.math.add(u32, start, deleted) catch return error.InvalidTextPosition, if (anchored) .whole_anchored else .splice) else null;
        defer if (inherited_guard) |positions| self.allocator.free(positions);
        if (!anchored) if (try @import("runless_paragraph_session.zig").splice(self, section_index, paragraph, start, deleted, inserted)) |changed| return changed;
        if (anchored and selected.structure_values == null) {
            const field_positions = try @import("field_source_outside_positions.zig").prepareAction(self, section_index, paragraph, 0, 0, .whole_anchored);
            if (field_positions) |positions| self.allocator.free(positions);
        }
        var other_bytes: usize = 0;
        for (self.sections, 0..) |section, index| {
            if (index == section_index) continue;
            other_bytes += try section.textBytes(self.options.max_text_bytes -| other_bytes);
        }
        if (selected.structure_values) |*values| {
            if (inherited_guard) |positions| {
                const row = &values.paragraphs[paragraph - selected.first_paragraph];
                if (row.column_boundaries != null or row.character_styles != null) return error.UnsupportedStructuralFieldEdit;
                for (values.paragraphs, 0..) |other, j| {
                    if (j == paragraph - selected.first_paragraph) continue;
                    for (other.sites.items) |site| {
                        if (site.text.len > self.options.max_text_bytes -| other_bytes) return error.LimitExceeded;
                        other_bytes += site.text.len;
                    }
                }
                const target = try @import("field_exterior_insertion_site.zig").fromSession(self, section_index, &row.sites, positions, start, deleted);
                return @import("text_splice_transaction.zig").spliceProjected(self.allocator, &row.sites, positions, start, deleted, inserted, self.options.max_text_bytes - other_bytes, target);
            }
            if (!anchored and try @import("formula_section_save.zig").hasFormula(self.allocator, &selected.tree)) {
                if (try @import("structural_formula_exterior.zig").splice(self, section_index, paragraph, start, deleted, inserted, self.options.max_text_bytes -| other_bytes)) |changed| return changed;
            }
            const index = paragraph - selected.first_paragraph;
            if (index < values.paragraphs.len and values.paragraphs[index].field_positions != null) return @import("field_outside_session.zig").splice(self, section_index, index, start, deleted, inserted, self.options.max_text_bytes -| other_bytes);
            if (selected.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
            if (try @import("formula_section_save.zig").hasFormula(self.allocator, &selected.tree)) return @import("paragraph_structure_formula_splice.zig").splice(self, section_index, paragraph - selected.first_paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, anchored);
            if (values.paragraphs[paragraph - selected.first_paragraph].column_boundaries == null) {
                if (try @import("column_boundary_session.zig").splice(self, section_index, paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, anchored)) |changed| return changed;
            }
            return @import("paragraph_structure_splice.zig").spliceMode(self.allocator, &selected.tree, values, paragraph - selected.first_paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, anchored);
        }
        if (try @import("formula_section_save.zig").hasFormula(self.allocator, &selected.tree)) {
            if (!anchored) {
                if (try @import("field_source_outside_session.zig").splice(self, section_index, paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes)) |changed| return changed;
            }
            const trees = try self.allocator.alloc(tree_module.Tree, self.sections.len);
            defer self.allocator.free(trees);
            for (self.sections, trees) |section, *tree| tree.* = section.tree;
            return @import("formula_splice.zig").spliceWithOverrides(self.allocator, trees, section_index, &selected.sites, selected.locations, try selected.sourceParagraph(paragraph), start, deleted, inserted, self.options.max_text_bytes - other_bytes, anchored, &selected.formula_definitions, &selected.formula_result_overrides, siteOptions(self.options));
        }
        const source_paragraph = try selected.sourceParagraph(paragraph);
        // 필드 외부의 검증된 범위를 일반 문단/쪽 선언 정책이 먼저 거부하지 않도록 합니다.
        if (!anchored) if (try @import("field_source_outside_session.zig").splice(self, section_index, paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes)) |changed| return changed;
        if (!anchored and try @import("metadata_source_splice.zig").eligible(selected, source_paragraph)) {
            return @import("plain_paragraph_edit.zig").spliceWithTabs(self.allocator, &selected.tree, &selected.sites, selected.locations, source_paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, true);
        }
        if (try @import("page_area_source_session.zig").splice(self, section_index, paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, anchored)) |changed| return changed;
        if (try @import("column_boundary_session.zig").splice(self, section_index, paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, anchored)) |changed| return changed;
        if (anchored) return @import("anchor_paragraph_edit.zig").splice(self.allocator, &selected.tree, &selected.sites, selected.locations, source_paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes);
        return @import("plain_paragraph_edit.zig").spliceWithTabs(self.allocator, &selected.tree, &selected.sites, selected.locations, source_paragraph, start, deleted, inserted, self.options.max_text_bytes - other_bytes, true);
    }

    pub fn canEdit(self: *const Session, section_index: usize, paragraph: usize) !bool {
        if (section_index >= self.sections.len) return error.InvalidSectionIndex;
        const section = &self.sections[section_index];
        if (paragraph < section.first_paragraph or paragraph > section.last_paragraph) return error.InvalidParagraphIndex;
        if (section.structure_values != null) {
            const guard = @import("field_source_outside_positions.zig").prepareAction(self, section_index, paragraph, 0, 0, .whole_plain) catch |err| switch (err) {
                error.ProtectedFieldRange => return false,
                else => return err,
            };
            if (guard) |positions| self.allocator.free(positions);
        }
        if (try @import("runless_paragraph_session.zig").eligible(self, section_index, paragraph)) return true;
        if (section.structure_values) |*values| {
            if (section.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
            const index = paragraph - section.first_paragraph;
            if (index >= values.paragraphs.len) return error.InvalidParagraphIndex;
            const owned = &values.paragraphs[index];
            if (owned.field_positions != null) {
                const positions = @import("fieldless_current_edit.zig").positions(self, section_index, index) catch |err| switch (err) {
                    error.UnsupportedStructuralFieldEdit, error.UnsupportedInlineControl, error.UnsupportedParagraphControl => return false,
                    else => return err,
                };
                self.allocator.free(positions);
                return true;
            }
            if (owned.joined()) |view| {
                const positions = if (owned.protected_positions != null) try @import("paragraph_protected_positions.zig").build(self.allocator, &section.tree, owned) else try @import("paragraph_joined_positions.zig").build(self.allocator, &section.tree, &view);
                defer self.allocator.free(positions);
                return true;
            }
            const locations = @import("paragraph_structure_locations.zig").build(self.allocator, &section.tree, owned) catch |err| switch (err) {
                error.MissingTextSite => return false,
                else => return err,
            };
            defer self.allocator.free(locations);
            @import("plain_paragraph_policy.zig").validateWithTabs(&section.tree, &owned.sites, locations, 1, true) catch |err| switch (err) {
                error.MissingTextSite, error.UnsupportedParagraphControl, error.UnsupportedInlineControl => return false,
                else => return err,
            };
            return true;
        }
        var own = try section.ownText(self.allocator, paragraph);
        defer own.deinit(self.allocator);
        @import("plain_paragraph_policy.zig").validateWithTabs(&section.tree, own.sites, own.locations, own.paragraph, true) catch |err| switch (err) {
            error.MissingTextSite, error.UnsupportedParagraphControl, error.UnsupportedInlineControl => return false,
            else => return err,
        };
        const field_positions = @import("field_source_outside_positions.zig").prepareAction(self, section_index, paragraph, 0, 0, .whole_plain) catch |err| switch (err) {
            error.ProtectedFieldRange => return false,
            else => return err,
        };
        if (field_positions) |positions| self.allocator.free(positions);
        return true;
    }

    pub fn anchorText(self: *const Session, section_index: usize, paragraph: usize) ![]u8 {
        if (section_index >= self.sections.len) return error.InvalidSectionIndex;
        const section = &self.sections[section_index];
        if (paragraph < section.first_paragraph or paragraph > section.last_paragraph) return error.InvalidParagraphIndex;
        if (section.structure_values == null and try @import("runless_paragraph_session.zig").eligible(self, section_index, paragraph)) return self.allocator.dupe(u8, "");
        if (section.structure_values) |*values| {
            if (section.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
            const owned = &values.paragraphs[paragraph - section.first_paragraph];
            if (owned.sites.items.len == 0 and try @import("runless_paragraph_session.zig").eligible(self, section_index, paragraph)) return self.allocator.dupe(u8, "");
            if (owned.synthesized_run_character_id != null) {
                try @import("runless_paragraph_current.zig").validate(&section.tree, owned);
                return self.allocator.dupe(u8, owned.sites.items[0].text);
            }
            if (owned.field_positions) |positions| if (positions.len == 0) return @import("fieldless_current_edit.zig").text(self, section_index, paragraph - section.first_paragraph);
            if (owned.joined()) |view| {
                const positions = if (owned.protected_positions != null) try @import("paragraph_protected_positions.zig").build(self.allocator, &section.tree, owned) else try @import("paragraph_joined_positions.zig").build(self.allocator, &section.tree, &view);
                defer self.allocator.free(positions);
                var text: std.ArrayList(u8) = .empty;
                defer text.deinit(self.allocator);
                for (positions) |position| {
                    const value = @import("paragraph_text_positions.zig").segmentText(&view.sites, position);
                    if (value.len > self.options.max_text_bytes -| text.items.len) return error.LimitExceeded;
                    try text.appendSlice(self.allocator, value);
                }
                return text.toOwnedSlice(self.allocator);
            }
            const text = if (owned.protected_positions != null) try @import("paragraph_protected_positions.zig").text(self.allocator, &section.tree, owned, self.options.max_text_bytes) else block: {
                const locations = try @import("paragraph_structure_locations.zig").build(self.allocator, &section.tree, owned);
                defer self.allocator.free(locations);
                break :block try @import("current_anchor_text.zig").read(self.allocator, &section.tree, owned, locations, self.options.max_text_bytes);
            };
            errdefer self.allocator.free(text);
            const guard = @import("field_source_outside_positions.zig").prepareAction(self, section_index, paragraph, 0, 0, .whole_anchored) catch |err| switch (err) {
                error.ProtectedFieldRange => return error.UnsupportedStructuralFieldEdit,
                else => return err,
            };
            if (guard) |positions| self.allocator.free(positions);
            return text;
        }
        const field_positions = @import("field_source_outside_positions.zig").prepareAction(self, section_index, paragraph, 0, 0, .whole_anchored) catch |err| switch (err) {
            error.ProtectedFieldRange => return error.UnsupportedStructuralFieldEdit,
            else => return err,
        };
        if (field_positions) |positions| self.allocator.free(positions);
        var own = try section.ownText(self.allocator, paragraph);
        defer own.deinit(self.allocator);
        return @import("anchor_paragraph_edit.zig").text(self.allocator, &section.tree, own.sites, own.locations, own.paragraph, self.options.max_text_bytes);
    }

    pub fn spliceFieldLabel(self: *Session, section_index: usize, paragraph: usize, begin_element: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.spliceFieldLabelHistoryBody(section_index, paragraph, begin_element, start, deleted, inserted);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.spliceFieldLabelHistoryBody(section_index, paragraph, begin_element, start, deleted, inserted);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn spliceFieldLabelHistoryBody(self: *Session, section_index: usize, paragraph: usize, begin_element: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        const host = @import("created_table_host_splice.zig");
        if (host.hasPending(self)) {
            if (!try host.supportsFieldLabelMode(self, section_index)) return error.UnsupportedCreatedTableHostEdit;
            return host.applyWithArguments(self, section_index, paragraph, start, deleted, inserted, false, spliceFieldLabelUntracked, .{begin_element});
        }
        return @import("field_label_session.zig").splice(self, section_index, paragraph, begin_element, start, deleted, inserted);
    }
    fn spliceFieldLabelUntracked(self: *Session, section: usize, paragraph: usize, start: u32, deleted: u32, inserted: []const u8, anchored: bool, begin: usize) anyerror!bool {
        if (anchored) return error.InvalidEditCommand;
        return @import("field_label_session.zig").splice(self, section, paragraph, begin, start, deleted, inserted);
    }
    pub fn fieldLabels(self: *const Session, section_index: usize, paragraph: usize) ![]@import("field_label_targets.zig").Target {
        return @import("field_label_targets.zig").list(self, section_index, paragraph, 4096);
    }
    pub fn setCellBackground(self: *Session, section: usize, table_node: usize, list_node: usize, color: u32) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return @import("table_cell_background_session.zig").apply(self, section, table_node, list_node, color);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("table_cell_background_session.zig").apply(self, section, table_node, list_node, color);
        if (changed) self.mutation_serial += 1;
        return changed;
    }

    pub const CellStyleRequest = @import("hxcell_style_batch.zig").Request;
    /// One source binding/validation/publication pass for premerged sparse
    /// borders and fills. The borrowed request slice is never retained.
    pub fn setCellStyles(self: *Session, requests: []const CellStyleRequest) !bool {
        if (requests.len == 0) return false;
        if (!self.history_delta_managed or self.history_transaction_active) return @import("hxcell_style_batch.zig").apply(self, requests);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("hxcell_style_batch.zig").apply(self, requests);
        if (changed) self.mutation_serial += 1;
        return changed;
    }

    pub const CellFillRequest = @import("hxcell_fill_batch.zig").Request;
    /// Requests are borrowed only for this synchronous call. Checkpoints retain
    /// the scalar Entry values, never the request slice or ABI buffers.
    pub fn setCellFills(self: *Session, requests: []const CellFillRequest) !bool {
        if (requests.len == 0) return false;
        if (!self.history_delta_managed or self.history_transaction_active) return @import("hxcell_fill_batch.zig").apply(self, requests);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("hxcell_fill_batch.zig").apply(self, requests);
        if (changed) self.mutation_serial += 1;
        return changed;
    }

    pub const CellBorderRequest = @import("hxcell_border_batch.zig").Request;
    pub fn applyCellBorders(self: *Session, requests: []const CellBorderRequest) !bool {
        if (requests.len == 0) return false;
        if (!self.history_delta_managed or self.history_transaction_active) return @import("table_cell_border_session.zig").applyBatch(self, requests);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("table_cell_border_session.zig").applyBatch(self, requests);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    pub fn setCellBorder(self: *Session, section: usize, table_node: usize, list_node: usize, edges: u8, style: @import("../model/border_fill_patch.zig").Style, width: u16, color: u32) !bool {
        return self.applyCellBorders(&.{.{ .section = section, .table_node = std.math.cast(u32, table_node) orelse return error.InvalidCellBackgroundOwner, .list_node = std.math.cast(u32, list_node) orelse return error.InvalidCellBackgroundOwner, .edges = edges, .style = style, .width_hundredth_mm = width, .color = color }});
    }

    pub fn setCellSize(self: *Session, section_index: usize, cell_node: usize, size: @import("table_cell_size_write.zig").Size) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setCellSizeHistoryBody(section_index, cell_node, size);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setCellSizeHistoryBody(section_index, cell_node, size);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setCellSizeHistoryBody(self: *Session, section_index: usize, cell_node: usize, size: @import("table_cell_size_write.zig").Size) !bool {
        if (section_index >= self.sections.len) return error.InvalidSectionIndex;
        const section = &self.sections[section_index];
        return @import("table_cell_size_values.zig").set(self.allocator, &section.tree, &section.cell_sizes, cell_node, size, self.options.max_xml_bytes);
    }
    pub fn setPictureDimensions(self: *Session, section_index: usize, picture_node: usize, update: @import("picture_dimension_write.zig").Update) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setPictureDimensionsHistoryBody(section_index, picture_node, update);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setPictureDimensionsHistoryBody(section_index, picture_node, update);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setPictureDimensionsHistoryBody(self: *Session, section_index: usize, picture_node: usize, update: @import("picture_dimension_write.zig").Update) !bool {
        if (section_index >= self.sections.len) return error.InvalidSectionIndex;
        const section = &self.sections[section_index];
        return @import("picture_dimension_edit_values.zig").set(self.allocator, &section.tree, &section.picture_dimensions, picture_node, update, self.options.max_xml_bytes);
    }
    pub fn checkBoxState(self: *const Session, section: usize, node: usize) !@import("form_checkbox_state_session.zig").State {
        return @import("form_checkbox_state_session.zig").read(self, section, node);
    }
    pub fn setCheckBoxState(self: *Session, section: usize, node: usize, state: @import("form_checkbox_state_session.zig").State) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setCheckBoxStateHistoryBody(section, node, state);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setCheckBoxStateHistoryBody(section, node, state);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setCheckBoxStateHistoryBody(self: *Session, section: usize, node: usize, state: @import("form_checkbox_state_session.zig").State) !bool {
        return @import("form_checkbox_state_session.zig").set(self, section, node, state);
    }
    pub fn radioButtonState(self: *const Session, section: usize, node: usize) !@import("form_attribute_values.zig").ButtonState {
        return @import("form_state_session.zig").radioState(self, section, node);
    }
    pub fn formText(self: *const Session, section: usize, node: usize) ![]u8 {
        return @import("form_state_session.zig").text(self, section, node);
    }
    pub fn selectRadioButton(self: *Session, section: usize, node: usize) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return @import("form_state_session.zig").selectRadio(self, section, node);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("form_state_session.zig").selectRadio(self, section, node);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    pub fn setFormText(self: *Session, section: usize, node: usize, text: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return @import("form_state_session.zig").setText(self, section, node, text);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try @import("form_state_session.zig").setText(self, section, node, text);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    pub fn dutmalText(self: *const Session, section: usize, node: usize, kind: @import("dutmal_text_session.zig").Kind) ![]u8 {
        return @import("dutmal_text_session.zig").read(self, section, node, kind);
    }
    pub fn setDutmalText(self: *Session, section: usize, node: usize, kind: @import("dutmal_text_session.zig").Kind, text: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setDutmalTextHistoryBody(section, node, kind, text);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setDutmalTextHistoryBody(section, node, kind, text);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setDutmalTextHistoryBody(self: *Session, section: usize, node: usize, kind: @import("dutmal_text_session.zig").Kind, text: []const u8) !bool {
        return @import("dutmal_text_session.zig").set(self, section, node, kind, text);
    }
    pub fn equationScript(self: *const Session, section: usize, node: usize) ![]u8 {
        return @import("equation_script_session.zig").read(self, section, node);
    }
    pub fn setEquationScript(self: *Session, section: usize, node: usize, text: []const u8) !bool {
        return self.setEquation(section, node, text, null);
    }
    /// A new text together with the frame that it makes. Without a box the frame stays.
    pub fn setEquation(self: *Session, section: usize, node: usize, text: []const u8, box: ?@import("equation_script_write.zig").Box) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setEquationScriptHistoryBody(section, node, text, box);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setEquationScriptHistoryBody(section, node, text, box);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setEquationScriptHistoryBody(self: *Session, section: usize, node: usize, text: []const u8, box: ?@import("equation_script_write.zig").Box) !bool {
        return @import("equation_script_session.zig").set(self, section, node, text, box);
    }
    pub fn setFormulaDefinition(self: *Session, section_index: usize, begin: usize, formula: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setFormulaDefinitionHistoryBody(section_index, begin, formula);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setFormulaDefinitionHistoryBody(section_index, begin, formula);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setFormulaDefinitionHistoryBody(self: *Session, section_index: usize, begin: usize, formula: []const u8) !bool {
        try self.requireMutableHostPositions();
        return @import("formula_definition_edit.zig").set(self, section_index, begin, formula);
    }
    pub fn setManualFormulaResult(self: *Session, section_index: usize, begin: usize, display: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setManualFormulaResultHistoryBody(section_index, begin, display);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setManualFormulaResultHistoryBody(section_index, begin, display);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setManualFormulaResultHistoryBody(self: *Session, section_index: usize, begin: usize, display: []const u8) !bool {
        return @import("formula_result_override_edit.zig").set(self, section_index, begin, display);
    }
    pub fn spliceManualFormulaResult(self: *Session, section_index: usize, begin: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.spliceManualFormulaResultHistoryBody(section_index, begin, start, deleted, inserted);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.spliceManualFormulaResultHistoryBody(section_index, begin, start, deleted, inserted);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn spliceManualFormulaResultHistoryBody(self: *Session, section_index: usize, begin: usize, start: u32, deleted: u32, inserted: []const u8) !bool {
        return @import("formula_result_override_splice.zig").splice(self, section_index, begin, start, deleted, inserted);
    }
    pub fn setChartNumericPoint(self: *Session, section_index: usize, wrapper: usize, point: usize, value: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setChartNumericPointHistoryBody(section_index, wrapper, point, value);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setChartNumericPointHistoryBody(section_index, wrapper, point, value);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setChartNumericPointHistoryBody(self: *Session, section_index: usize, wrapper: usize, point: usize, value: []const u8) !bool {
        return @import("chart_numeric_point_session.zig").set(self, section_index, wrapper, point, value);
    }
    pub fn setChartSeriesText(self: *Session, section: usize, wrapper: usize, ordinal: usize, value: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setChartSeriesTextHistoryBody(section, wrapper, ordinal, value);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setChartSeriesTextHistoryBody(section, wrapper, ordinal, value);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setChartSeriesTextHistoryBody(self: *Session, section: usize, wrapper: usize, ordinal: usize, value: []const u8) !bool {
        return @import("chart_series_text_session.zig").set(self, section, wrapper, ordinal, value);
    }

    pub fn setChartRichText(self: *Session, section: usize, wrapper: usize, ordinal: usize, value: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setChartRichTextHistoryBody(section, wrapper, ordinal, value);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setChartRichTextHistoryBody(section, wrapper, ordinal, value);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setChartRichTextHistoryBody(self: *Session, section: usize, wrapper: usize, ordinal: usize, value: []const u8) !bool {
        return @import("chart_rich_text_session.zig").set(self, section, wrapper, ordinal, value);
    }
    pub fn setChartPoint(self: *Session, section_index: usize, wrapper: usize, point: usize, value: []const u8) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setChartPointHistoryBody(section_index, wrapper, point, value);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setChartPointHistoryBody(section_index, wrapper, point, value);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setChartPointHistoryBody(self: *Session, section_index: usize, wrapper: usize, point: usize, value: []const u8) !bool {
        return @import("chart_point_session.zig").set(self, section_index, wrapper, point, value);
    }
    pub fn setChartPoints(self: *Session, section_index: usize, wrapper: usize, edits: []const @import("chart_point_write.zig").Edit) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setChartPointsHistoryBody(section_index, wrapper, edits);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setChartPointsHistoryBody(section_index, wrapper, edits);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setChartPointsHistoryBody(self: *Session, section_index: usize, wrapper: usize, edits: []const @import("chart_point_write.zig").Edit) !bool {
        return @import("chart_point_session.zig").setMany(self, section_index, wrapper, edits);
    }
    pub fn setPictureMatrix(self: *Session, section_index: usize, matrix_node: usize, values: [6]f64) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setPictureMatrixHistoryBody(section_index, matrix_node, values);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setPictureMatrixHistoryBody(section_index, matrix_node, values);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setPictureMatrixHistoryBody(self: *Session, section_index: usize, matrix_node: usize, values: [6]f64) !bool {
        return @import("picture_matrix_session.zig").set(self, section_index, matrix_node, values);
    }
    pub fn resizePicture(self: *Session, section_index: usize, picture_node: usize, size: [2]u32) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.resizePictureHistoryBody(section_index, picture_node, size);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.resizePictureHistoryBody(section_index, picture_node, size);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn resizePictureHistoryBody(self: *Session, section_index: usize, picture_node: usize, size: [2]u32) !bool {
        const plan = try @import("picture_resize_plan.zig").build(self, section_index, picture_node, size);
        return @import("picture_geometry_transaction.zig").applyWithFrame(self, section_index, picture_node, plan.dimensions, &plan.matrices, plan.frame, self.options.max_output_bytes);
    }
    pub fn resizePictureAnchored(self: *Session, section_index: usize, picture_node: usize, size: [2]u32, intent: @import("picture_anchored_resize.zig").Intent) !bool {
        if (!self.history_delta_managed) return error.HistoryProtocol2Required;
        if (!self.history_delta_managed or self.history_transaction_active) return self.resizePictureAnchoredHistoryBody(section_index, picture_node, size, intent);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.resizePictureAnchoredHistoryBody(section_index, picture_node, size, intent);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn resizePictureAnchoredHistoryBody(self: *Session, section_index: usize, picture_node: usize, size: [2]u32, intent: @import("picture_anchored_resize.zig").Intent) !bool {
        const plan = try @import("picture_anchored_resize.zig").build(self, section_index, picture_node, size, intent);
        return @import("picture_geometry_transaction.zig").applyWithFrame(self, section_index, picture_node, plan.dimensions, &plan.matrices, plan.frame, self.options.max_output_bytes);
    }
    pub fn setCellSizeForList(self: *Session, section_index: usize, list_node: usize, size: @import("table_cell_size_write.zig").Size) !bool {
        if (!self.history_delta_managed or self.history_transaction_active) return self.setCellSizeForListHistoryBody(section_index, list_node, size);
        if (self.mutation_serial == std.math.maxInt(u64)) return error.HistoryRevisionExhausted;
        try @import("suffix_text_delta.zig").normalize(self);
        self.history_transaction_active = true;
        defer self.history_transaction_active = false;
        const changed = try self.setCellSizeForListHistoryBody(section_index, list_node, size);
        if (changed) self.mutation_serial += 1;
        return changed;
    }
    fn setCellSizeForListHistoryBody(self: *Session, section_index: usize, list_node: usize, size: @import("table_cell_size_write.zig").Size) !bool {
        const bindings = try @import("table_display_bindings.zig").read(self.allocator, self, section_index);
        defer self.allocator.free(bindings);
        for (bindings) |binding| if (binding.owner.list_node == list_node) {
            return self.setCellSize(section_index, binding.owner.cell_node, size);
        };
        return error.InvalidCellDisplayOwner;
    }

    /// Caller owns the result with Session.allocator. Save is side-effect free.
    pub fn beginFormattingBatch(self: *Session, context: *@import("formatting_batch_context.zig").Context) !void {
        if (self.formatting_batch != null) return error.FormattingBatchAlreadyActive;
        self.formatting_batch = context;
    }
    pub fn endFormattingBatch(self: *Session, context: *@import("formatting_batch_context.zig").Context) void {
        if (self.formatting_batch == context) self.formatting_batch = null;
        context.deinit(self.allocator);
    }
    /// Read only: use the same detached COW header as the real save path.
    pub fn createdCellPropertyStyles(self: *const Session, a1: std.mem.Allocator) ![]@import("../model/created_cell_properties_projection.zig").Style {
        return self.createdCellPropertyStylesWithStats(a1, null);
    }

    pub fn createdCellPropertyStylesWithStats(self: *const Session, a1: std.mem.Allocator, stats: ?*@import("../model/created_cell_properties_projection.zig").Stats) ![]@import("../model/created_cell_properties_projection.zig").Style {
        var any = false;
        for (self.sections) |part| if (part.created_tables.entries.items.len != 0) {
            any = true;
            break;
        };
        if (!any) {
            if (stats) |out| out.* = .{};
            return a1.alloc(@import("../model/created_cell_properties_projection.zig").Style, 0);
        }
        var document = try @import("package.zig").inspectDocument(a1, self.source, .{});
        defer document.deinit(a1);
        var original = try document.readHeaderTree(a1, .{});
        defer original.deinit(a1);
        const profile = try @import("table_cell_background_session.zig").profile(self);
        var prepared = try @import("created_cell_properties_resources.zig").prepare(a1, original.source, self.sections, self.options.max_xml_bytes, profile);
        defer prepared.deinit(a1);
        var header = try @import("header_tree.zig").parse(a1, prepared.bytes, 0, .{});
        defer header.deinit(a1);
        var memo = @import("../model/created_cell_properties_projection.zig").Memo.init(a1);
        defer memo.deinit();
        memo.stats.document_prepares = 1;
        var resource_index = try @import("border_fill_resource_patch.zig").resourceIndex(a1, &header);
        defer resource_index.deinit();
        var rows: std.ArrayList(@import("../model/created_cell_properties_projection.zig").Style) = .empty;
        errdefer {
            for (rows.items) |row| a1.free(row.identity);
            rows.deinit(a1);
        }
        for (prepared.tables, 0..) |values, section| for (values.entries.items) |entry| {
            const table = &entry.table;
            for (table.cells, 0..) |_, i| {
                const row: u32 = @intCast(i / table.plan.columns);
                const column: u32 = @intCast(i % table.plan.columns);
                const id = try table.cellBorderFill(row, column);
                const resolved = memo.get(id) orelse resolved: {
                    const node = try resource_index.source(id);
                    const observed = try @import("border_fill_xml_patch.zig").observeSelectedWithDiagonal(a1, &header, node, profile, @splat(true), true, .{ .directions = .none, .stroke = .{ .style = .SOLID, .width_hundredth_mm = 10, .color = 0 } });
                    var supported = true;
                    var tag = try @import("xml_part_attributes.zig").parseStartTag(a1, &header, node);
                    defer tag.deinit(a1);
                    for (tag.attributes) |attribute| {
                        if (try @import("../xml/root.zig").namespaces.isDeclaration(attribute.name)) continue;
                        const name = try @import("../xml/root.zig").qname.parse(attribute.name);
                        var known = false;
                        if (name.prefix == null) for ([_][]const u8{ "id", "threeD", "shadow", "centerLine", "breakCellSeparateLine" }) |key| {
                            if (name.local.equals(key, false)) known = true;
                        };
                        if (!known) supported = false;
                    }
                    var child = header.elements[node].first_child;
                    while (child) |index| : (child = header.elements[index].next_sibling) {
                        var known = header.elements[index].is("http://www.hancom.co.kr/hwpml/2011/core", "fillBrush");
                        for ([_][]const u8{ "leftBorder", "rightBorder", "topBorder", "bottomBorder", "diagonal", "slash", "backSlash" }) |key| {
                            if (header.elements[index].is(@import("document_xml.zig").head_uri, key)) known = true;
                        }
                        if (!known) supported = false;
                    }
                    for ([_][]const u8{ "threeD", "shadow", "breakCellSeparateLine" }) |key| {
                        if (try header.attributeValue(a1, node, "", key)) |attribute| {
                            const text = try attribute.toUtf8(a1, 64);
                            defer a1.free(text);
                            if (!std.mem.eql(u8, text, "0") and !std.mem.eql(u8, text, "false")) supported = false;
                        } else supported = false;
                    }
                    break :resolved try memo.resolve(id, observed, header.sourceOf(node), supported, .save_materialized_resource);
                };
                try @import("../model/created_cell_properties_projection.zig").append(a1, &rows, &memo, @intCast(section), table.identity, row, column, resolved);
            }
        };
        const result = try rows.toOwnedSlice(a1);
        if (stats) |out| out.* = memo.stats;
        return result;
    }

    pub fn createdCellPropertiesTicket(self: *const Session) !@import("../model/history_mutation_epoch.zig").Ticket {
        if (!self.history_delta_managed) return error.HistoryProtocol2Required;
        return .{ .binding = .{ .document = @intFromPtr(self.source.ptr), .generation = 1, .owner = @intFromPtr(self) }, .epoch = self.mutation_serial };
    }
    pub fn editCreatedCellProperties(self: *Session, request: @import("../model/created_cell_properties_values.zig").Request) !bool {
        if (!self.history_delta_managed or !self.history_transaction_active or self.formatting_batch != null) return error.MutationInProgress;
        return @import("created_cell_properties_session.zig").apply(self, request);
    }
    pub fn save(self: *const Session) ![]u8 {
        return self.saveWithTablePlacements(null);
    }
    /// The ordinary save remains byte-identical. Optional provenance is private
    /// to a transaction and publishes only after the entire ZIP save succeeds.
    pub fn saveWithTablePlacements(self: *const Session, output_placements: ?*@import("created_table_placement_receipts.zig").Receipts) ![]u8 {
        if (self.formatting_batch) |context| context.save_calls += 1;
        try @import("inline_leaf_text_budget.zig").validate(self);
        for (self.sections) |section| if (section.dutmal_texts.entries.items.len != 0 and section.structure_values != null) return error.UnsupportedDutmalStructuralSave;
        for (self.sections) |section| if (section.equation_scripts.entries.items.len != 0 and section.structure_values != null) return error.UnsupportedEquationStructuralSave;
        const a = self.allocator;
        var placements: @import("created_table_placement_receipts.zig").Receipts = .{};
        defer placements.deinit(a);
        const trees = try a.alloc(tree_module.Tree, self.sections.len);
        defer a.free(trees);
        for (self.sections, trees) |section, *tree| tree.* = section.tree;
        var replacements: std.ArrayList(zip_writer.Replacement) = .empty;
        defer {
            for (replacements.items) |replacement| a.free(replacement.bytes);
            replacements.deinit(a);
        }
        var xml_bytes: usize = 0;
        const created_resources = @import("created_cell_properties_resources.zig");
        const created_style = created_resources.has(self.sections);
        var generated: ?created_resources.Prepared = null;
        defer if (generated) |*value| value.deinit(a);
        const rendering_sections = if (created_style) try a.dupe(Section, self.sections) else null;
        defer if (rendering_sections) |sections| a.free(sections);
        var rendering = self.*;
        if (rendering_sections) |sections| rendering.sections = sections;
        var cell_background_plan: ?@import("table_cell_background_save.zig").CurrentHeader = null;
        defer if (cell_background_plan) |plan| {
            a.free(plan.ids);
            a.free(plan.offsets);
            a.free(plan.indices);
        };
        if (self.paragraph_resources.entries.items.len != 0 or self.character_resources.entries.items.len != 0 or self.font_resources.entries.items.len != 0 or self.cell_backgrounds.items.len != 0 or created_style) {
            var header = if (self.cell_backgrounds.items.len != 0) block: {
                const prepared = try @import("table_cell_background_save.zig").currentHeader(self);
                cell_background_plan = prepared;
                break :block prepared.replacement;
            } else if (self.formatting_batch) |context| try @import("header_resource_save.zig").replacementBatch(a, self.source, &self.paragraph_resources, &self.character_resources, &self.font_resources, self.options.max_xml_bytes, &context.header_stats) else try @import("header_resource_save.zig").replacementWithFonts(a, self.source, &self.paragraph_resources, &self.character_resources, &self.font_resources, self.options.max_xml_bytes);
            errdefer a.free(header.bytes);
            if (created_style) {
                generated = try created_resources.prepare(a, header.bytes, self.sections, self.options.max_xml_bytes, try @import("table_cell_background_session.zig").profile(self));
                a.free(header.bytes);
                header.bytes = generated.?.takeBytes();
                for (rendering.sections, generated.?.tables) |*section, tables| section.created_tables = tables;
            }
            try replacements.append(a, header);
            xml_bytes += header.bytes.len;
        }
        for (self.sections, 0..) |*section, index| {
            const dutmal_dirty = if (section.dutmal_texts.entries.items.len != 0 or section.equation_scripts.entries.items.len != 0) try @import("equation_script_session.zig").fieldDirty(self, index) else null;
            defer if (dutmal_dirty) |items| a.free(items);
            const dirty = dutmal_dirty orelse section.field_dirty.items;
            const base = if (section.structure_values) |*values| block: {
                if (section.sites.items.len != 0) return error.DuplicateCurrentTextOwner;
                const structured = try @import("paragraph_structure_save.zig").writeWithDefinitions(a, trees, index, values, siteOptions(self.options), section.field_dirty.items, &section.formula_definitions, self.options.max_xml_bytes -| xml_bytes);
                errdefer a.free(structured);
                var results = try @import("formula_source_result_seed.zig").forStructure(a, trees, index, structured, &section.formula_definitions, &section.formula_result_overrides, siteOptions(self.options), self.options.max_xml_bytes -| xml_bytes);
                defer results.deinit(a);
                if (results.entries.items.len == 0) break :block structured;
                const kept = try @import("formula_result_structure_save.zig").write(a, trees, index, structured, siteOptions(self.options), &results, self.options.max_xml_bytes -| xml_bytes);
                a.free(structured);
                break :block kept;
            } else try @import("formula_section_save.zig").writeWithOverridesMode(a, trees, index, &section.sites, siteOptions(self.options), dirty, &section.formula_definitions, &section.formula_result_overrides, self.options.max_xml_bytes -| xml_bytes, true);
            const laid = if (std.mem.eql(u8, base, section.tree.source)) base else block: {
                defer a.free(base);
                break :block try @import("changed_text_line_cache_save.zig").writeMode(a, &section.tree, base, self.options.max_xml_bytes -| xml_bytes, section.structure_values == null);
            };
            const sized = if (section.cell_sizes.items.len == 0) laid else block: {
                defer a.free(laid);
                break :block try @import("table_cell_size_save.zig").write(a, &section.tree, laid, section.cell_sizes.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const background = if (cell_background_plan) |plan| block: {
                const indices = plan.forSection(index);
                if (indices.len == 0) break :block sized;
                defer a.free(sized);
                break :block try @import("table_cell_background_save.zig").section(a, &section.tree, sized, self.cell_backgrounds.items, plan.ids, indices, index, self.options.max_xml_bytes -| xml_bytes);
            } else sized;
            const dimensions = if (section.picture_dimensions.items.len == 0) background else block: {
                defer a.free(background);
                break :block try @import("picture_dimension_save.zig").write(a, &section.tree, background, section.picture_dimensions.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const matrices = if (section.picture_matrices.items.len == 0) dimensions else block: {
                defer a.free(dimensions);
                break :block try @import("picture_matrix_save.zig").write(a, &section.tree, dimensions, section.picture_matrices.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const positioned = if (section.picture_frames.items.len == 0) matrices else block: {
                defer a.free(matrices);
                break :block try @import("picture_frame_save.zig").write(a, &section.tree, matrices, section.picture_frames.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const layout = if (section.picture_dimensions.items.len == 0 and section.picture_matrices.items.len == 0 and section.picture_frames.items.len == 0) positioned else block: {
                defer a.free(positioned);
                break :block try @import("picture_layout_cache_save.zig").write(a, &section.tree, positioned, .{
                    .dimensions = section.picture_dimensions.items,
                    .matrices = section.picture_matrices.items,
                    .frames = section.picture_frames.items,
                }, self.options.max_xml_bytes -| xml_bytes);
            };
            const checked = if (section.checkbox_states.items.len == 0) layout else block: {
                defer a.free(layout);
                break :block try @import("form_checkbox_state_save.zig").write(a, &section.tree, layout, section.checkbox_states.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const form_text = if (section.form_texts.entries.items.len == 0) checked else block: {
                defer a.free(checked);
                break :block try @import("form_text_save.zig").write(a, &section.tree, checked, section.form_texts.entries.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const dutmal = if (section.dutmal_texts.entries.items.len == 0) form_text else block: {
                defer a.free(form_text);
                break :block try @import("dutmal_text_save.zig").write(a, &section.tree, checked, section.dutmal_texts.entries.items, self.options.max_xml_bytes -| xml_bytes);
            };
            const equations = if (section.equation_scripts.entries.items.len == 0) dutmal else block: {
                defer a.free(dutmal);
                var options = @import("equation_script_session.zig").options(self);
                options.max_output_bytes = self.options.max_xml_bytes -| xml_bytes;
                break :block try @import("equation_script_save.zig").write(a, &section.tree, dutmal, section.equation_scripts.entries.items, options);
            };
            const bytes = if (section.created_tables.entries.items.len == 0) equations else block: {
                defer a.free(equations);
                break :block try @import("created_table_section_save.zig").writeWithPlacements(&rendering, index, equations, self.options.max_xml_bytes -| xml_bytes, if (output_placements != null) &placements else null);
            };
            errdefer a.free(bytes);
            const untouched = section.original_basis != null and section.owned_rebased_basis == null;
            try replacements.append(a, .{ .entry_index = section.entry_index, .bytes = bytes, .original = if (untouched) section.tree.source else null });
            xml_bytes += bytes.len;
        }
        try @import("chart_resource_save.zig").append(a, self.source, &self.chart_resources, &replacements, self.options.max_output_bytes, self.options.allow_observed_chart_ole_deviations);
        const bytes = try zip_writer.write(a, self.source, replacements.items, .{ .max_output_bytes = self.options.max_output_bytes });
        if (output_placements) |out| std.mem.swap(@import("created_table_placement_receipts.zig").Receipts, out, &placements);
        return bytes;
    }
    // Temporary staging gate, removed only when host edits rebase table points.
    fn requireMutableHostPositions(self: *const Session) !void {
        if (@import("created_table_host_splice.zig").hasPending(self)) return error.UnsupportedCreatedTableHostEdit;
    }
};

pub fn open(a: std.mem.Allocator, input: []const u8, options: Options) !Session {
    if (input.len > options.max_input_bytes) return error.LimitExceeded;
    const source = try a.dupe(u8, input);
    errdefer a.free(source);
    var document = try package.inspectDocument(a, source, .{});
    defer document.deinit(a);
    var inspected = try @import("document_structure.zig").inspectWithHeader(a, document.archive, document.manifest, .{ .max_sections = options.max_sections });
    var structure = inspected.report;
    defer structure.deinit(a);
    errdefer inspected.header.deinit(a);
    var sections: std.ArrayList(Section) = .empty;
    defer {
        for (sections.items) |*section| section.deinit(a);
        sections.deinit(a);
    }
    var counters: scanner.Report = .{};
    var xml_bytes: usize = 0;
    var text_bytes: usize = 0;
    var site_count: usize = 0;
    for (structure.sections, 0..) |section, ordinal| {
        const entry_index = document.manifest.items[section.item_index].entry_index orelse return error.ExternalSpineXml;
        const xml = try document.archive.decode(document.archive.entries[entry_index], options.max_xml_bytes -| xml_bytes);
        defer a.free(xml);
        const parsed = try tree_module.parseWithContent(a, xml, .section, ordinal, section.item_index, .{ .max_xml_bytes = options.max_xml_bytes -| xml_bytes });
        defer if (parsed.events) |events| a.free(events);
        var tree = parsed.tree;
        errdefer tree.deinit(a);
        var sites = try sites_module.collectParsed(a, &parsed, siteOptions(options));
        errdefer sites.deinit(a);
        if (sites.items.len > options.max_sites -| site_count) return error.LimitExceeded;
        site_count += sites.items.len;
        for (sites.items) |site| {
            if (site.text.len > options.max_text_bytes -| text_bytes) return error.LimitExceeded;
            text_bytes += site.text.len;
        }
        const first = counters.paragraphs + 1;
        const locations = try locations_module.buildParsedWithCounters(a, &parsed, &sites, siteOptions(options), &counters);
        errdefer a.free(locations);
        const original_basis = try a.create(@import("section_source_basis.zig").Basis);
        errdefer a.destroy(original_basis);
        original_basis.* = try @import("section_source_basis.zig").Basis.init(a, tree, locations, first, counters.paragraphs);
        errdefer a.free(original_basis.uri_indices);
        try sections.append(a, .{ .original_basis = original_basis, .tree = tree, .sites = sites, .locations = locations, .entry_index = entry_index, .first_paragraph = first, .source_first_paragraph = first, .last_paragraph = counters.paragraphs });
        xml_bytes += xml.len;
    }
    // Malformed field semantics remain query errors, not a new open failure.
    // Allocation failure must still propagate without retaining partial state.
    var source_fields = @import("source_field_analysis.zig").buildForEditor(a, sections.items) catch |err| switch (err) {
        error.OutOfMemory => return err,
        else => null,
    };
    errdefer if (source_fields) |*fields| fields.deinit(a);
    const has_master_pages = for (document.manifest.items) |item| {
        if (@import("masterpage_parts.zig").isPartHref(item.href)) break true;
    } else false;
    return .{
        .allocator = a,
        .source = source,
        .original_header = inspected.header,
        .original_header_source = source,
        .sections = try sections.toOwnedSlice(a),
        .options = options,
        .source_fields = source_fields,
        .source_has_master_pages = has_master_pages,
    };
}

/// Shared collection/serialization policy for session-bound site provenance.
pub fn siteOptions(options: Options) sites_module.Options {
    return .{ .materialize_tab_boundaries = true, .materialize_anchor_boundaries = true, .branch_policy = .{ .mode = .selected }, .max_text_bytes = options.max_text_bytes, .max_sites = options.max_sites };
}
