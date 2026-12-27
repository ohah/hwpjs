const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});
    const abi_check = b.addSystemCommand(&.{ "node", "tools/generate-abi.mjs", "--check" });
    const icc_registry_check = b.addSystemCommand(&.{ "node", "tools/icc-registry/generate.mjs", "--check" });
    const core = b.addModule("hwpjs", .{
        .root_source_file = b.path("src/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    // Committed reference data only; no Git or verification artifacts at test runtime.
    const history_reference = b.createModule(.{
        .root_source_file = b.path("src/testing/hwp5_history_reference.zig"),
        .target = target,
        .optimize = optimize,
    });
    const tests = @import("tools/native-test-build.zig").add(b, core, history_reference);
    tests.step.dependOn(&icc_registry_check.step);
    const run_tests = b.addRunArtifact(tests);
    run_tests.step.dependOn(&abi_check.step);
    const core_test_step = b.step("test", "Run core, controlled text and required pinned package corpus tests");
    core_test_step.dependOn(&run_tests.step);

    // The regular root imports this probe once; the focused step is independent
    // so `zig build test` does not execute this cohort twice.
    const created_valign_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"created cell valign"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/created_cell_vertical_alignment_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_created_valign_tests = b.addRunArtifact(created_valign_tests);
    run_created_valign_tests.step.dependOn(&abi_check.step);
    const created_valign_step = b.step("test-created-cell-vertical-alignment", "Run generated single-cell alignment model, raw, History and optional wire contracts");
    created_valign_step.dependOn(&run_created_valign_tests.step);

    const original_cell_block_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"original cell block"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/original_cell_block_alignment_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_original_cell_block_tests = b.addRunArtifact(original_cell_block_tests);
    run_original_cell_block_tests.step.dependOn(&abi_check.step);
    const original_cell_block_step = b.step("test-original-cell-alignment-block", "Verify original table-cell alignment batches");
    original_cell_block_step.dependOn(&run_original_cell_block_tests.step);

    const picture_anchor_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{ "H5 anchored picture", "anchored H5 request", "anchored picture HX", "managed picture anchoring HX" },
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/picture_anchor_combined_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_picture_anchor_tests = b.addRunArtifact(picture_anchor_tests);
    run_picture_anchor_tests.step.dependOn(&abi_check.step);
    const picture_anchor_step = b.step("test-picture-anchored-resize", "Verify anchored picture geometry, history, and optional wire contracts");
    picture_anchor_step.dependOn(&run_picture_anchor_tests.step);

    // Corpus is required by the regular full test target, not an optional skip.
    const package_corpus_options = b.addOptions();
    package_corpus_options.addOption([]const u8, "root", b.option([]const u8, "hwpx-package-corpus-root", "Absolute isolated historical raw484 dataset path; required by test") orelse "");
    const package_corpus_module = b.createModule(.{
        .root_source_file = b.path("src/hwpx_package_corpus_probe.zig"),
        .target = target,
        .optimize = optimize,
    });
    package_corpus_module.addOptions("hwpx_package_corpus_config", package_corpus_options);
    const package_corpus_tests = b.addTest(.{
        .use_llvm = true,
        .root_module = package_corpus_module,
        .filters = &.{
            "HWPX corpus package relationships read-only survey",
            "HWPX corpus version XML read-only survey",
            "HWPX corpus protection manifest read-only survey",
        },
    });
    const run_package_corpus_tests = b.addRunArtifact(package_corpus_tests);
    run_package_corpus_tests.has_side_effects = true;
    core_test_step.dependOn(&run_package_corpus_tests.step);
    const package_corpus_step = b.step("test-hwpx-package-corpus", "Run all three required historical raw484 package surveys with strict input pins");
    package_corpus_step.dependOn(&run_package_corpus_tests.step);

    // Document search Native registration (SSOT).
    const document_search_step = b.step("test-document-search", "Run all registered document search Native contracts");
    const control_text_read_step = b.step("test-control-text-read-context", "Run the thirteen kernel and three paragraph-coverage Native contracts");
    for ([_]struct { path: []const u8, filter: []const u8, step: []const u8, named: usize }{
        .{ .path = "src/document_text_search_probe.zig", .filter = "document text search", .step = "test-document-search-read", .named = 6 },
        .{ .path = "src/document_text_transaction_probe.zig", .filter = "document text", .step = "test-document-search-transaction", .named = 14 },
        .{ .path = "src/document_text_hx_probe.zig", .filter = "document text HX", .step = "test-document-search-hx", .named = 27 },
        .{ .path = "src/document_text_selection_probe.zig", .filter = "document text selection", .step = "test-document-search-selection", .named = 10 },
        .{ .path = "src/document_text_title_probe.zig", .filter = "document text title diagnostic", .step = "test-document-search-title-diagnostic", .named = 3 },
        .{ .path = "src/document_text_title_emission_probe.zig", .filter = "document text title emission", .step = "test-document-search-title-emission", .named = 10 },
        .{ .path = "src/title_source_linear_probe.zig", .filter = "title source linear", .step = "test-document-search-title-linear", .named = 4 },
        .{ .path = "src/document_text_anchor_probe.zig", .filter = "document text anchor", .step = "test-document-search-anchor", .named = 7 },
        .{ .path = "src/document_text_read_generation_probe.zig", .filter = "document text read generation", .step = "test-document-search-read-generation", .named = 8 },
        .{ .path = "src/document_text_readonly_hwp_probe.zig", .filter = "document text readonly H5", .step = "test-document-search-readonly-hwp", .named = 9 },
        .{ .path = "src/document_text_batch_delegation_probe.zig", .filter = "document text batch delegation", .step = "test-document-search-batch-delegation", .named = 15 },
        .{ .path = "src/control_text_read_context_probe.zig", .filter = "control text batch Native", .step = "test-document-search-control-kernel", .named = 13 },
        .{ .path = "src/control_text_read_paragraph_coverage_probe.zig", .filter = "control paragraph coverage Native", .step = "test-document-search-paragraph-coverage", .named = 3 },
    }) |contract| {
        const module = b.createModule(.{ .root_source_file = b.path(contract.path), .target = target, .optimize = optimize });
        const compiled = b.addTest(.{ .root_module = module, .use_llvm = true, .filters = &.{contract.filter} });
        const run = b.addRunArtifact(compiled);
        const focused = b.step(contract.step, contract.filter);
        if (std.mem.eql(u8, contract.path, "src/control_text_read_context_probe.zig") or
            std.mem.eql(u8, contract.path, "src/control_text_read_paragraph_coverage_probe.zig"))
        {
            run.step.dependOn(&abi_check.step);
            run.step.dependOn(&icc_registry_check.step);
            control_text_read_step.dependOn(&run.step);
        }
        focused.dependOn(&run.step);
        document_search_step.dependOn(&run.step);
        core_test_step.dependOn(&run.step);
    }
    // End document search Native registration.

    const equation_display_step = b.step("test-hwp5-equation-display", "Verify HWP5 equation snapshots, ownership, allocation failures and read-only session roundtrip");
    for ([_]struct { path: []const u8, filters: []const []const u8 }{
        .{ .path = "src/hwp5_equation_snapshot_probe.zig", .filters = &.{ "HWP5 equation snapshot", "equation query" } },
        .{ .path = "src/hwp5_equation_session_probe.zig", .filters = &.{"HWP5 equation session snapshot"} },
    }) |entry| {
        const equation_tests = b.addTest(.{
            .use_llvm = true,
            .filters = entry.filters,
            .root_module = b.createModule(.{
                .root_source_file = b.path(entry.path),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_equation_tests = b.addRunArtifact(equation_tests);
        run_equation_tests.step.dependOn(&abi_check.step);
        run_equation_tests.step.dependOn(&icc_registry_check.step);
        equation_display_step.dependOn(&run_equation_tests.step);
        core_test_step.dependOn(&run_equation_tests.step);
    }

    const equation_script_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"H5 equation script"},
        .root_module = b.createModule(.{ .root_source_file = b.path("src/hwp5_equation_script_edit_probe.zig"), .target = target, .optimize = optimize }),
    });
    const run_equation_script_tests = b.addRunArtifact(equation_script_tests);
    run_equation_script_tests.step.dependOn(&abi_check.step);
    run_equation_script_tests.step.dependOn(&icc_registry_check.step);
    const equation_script_step = b.step("test-hwp5-equation-script-edit", "Verify current HWP5 equation scripts, source preservation and atomic history");
    equation_script_step.dependOn(&run_equation_script_tests.step);
    core_test_step.dependOn(&run_equation_script_tests.step);

    const equation_script_abi_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"H5 equation script lease"},
        .root_module = b.createModule(.{ .root_source_file = b.path("src/hwp5_equation_script_edit_abi_probe.zig"), .target = target, .optimize = optimize }),
    });
    const run_equation_script_abi_tests = b.addRunArtifact(equation_script_abi_tests);
    run_equation_script_abi_tests.step.dependOn(&abi_check.step);
    const equation_script_abi_step = b.step("test-hwp5-equation-script-abi", "Verify retained equation script lease and optional wire source contracts");
    equation_script_abi_step.dependOn(&run_equation_script_abi_tests.step);
    core_test_step.dependOn(&run_equation_script_abi_tests.step);

    const editor_extensions_step = b.step("test-editor-extensions", "Verify equation projection, source caret typing and editable object geometry");
    editor_extensions_step.dependOn(equation_display_step);
    editor_extensions_step.dependOn(control_text_read_step);
    for ([_]struct { path: []const u8, filters: []const []const u8, step: []const u8, description: []const u8 }{
        .{ .path = "src/original_cell_insets_probe.zig", .filters = &.{ "original cell insets shared", "original cell insets H5", "original cell insets HX", "table default insets" }, .step = "test-original-cell-insets", .description = "Verify original H5/HX cell and table default insets, inherited axes and managed history" },
        .{ .path = "src/hwp5_picture_crop_probe.zig", .filters = &.{"H5 existing crop"}, .step = "test-hwp5-existing-picture-crop", .description = "Verify existing HWP5 picture crop and atomic history" },
        .{ .path = "src/hx_original_picture_delete_probe.zig", .filters = &.{"HWPX standalone picture deletion"}, .step = "test-hwpx-original-picture-delete", .description = "Verify HWPX original picture deletion, shared resources and atomic history" },
        .{ .path = "src/hx_original_drawing_delete_probe.zig", .filters = &.{"HWPX standalone drawing deletion"}, .step = "test-hwpx-original-drawing-delete", .description = "Verify HWPX original drawing deletion, sibling preservation and atomic history" },
        .{ .path = "src/hx_original_equation_delete_probe.zig", .filters = &.{"HWPX original equation deletion"}, .step = "test-hwpx-original-equation-delete", .description = "Verify HWPX original equation deletion, adjacent source preservation and managed history" },
        .{ .path = "src/h5_table_caption_side_probe.zig", .filters = &.{"HWP5 original table caption side"}, .step = "test-hwp5-table-caption-side", .description = "Verify original HWP5 table caption side, stale layout consent and atomic history" },
        .{ .path = "src/hx_table_caption_side_probe.zig", .filters = &.{"HWPX original table caption side"}, .step = "test-hwpx-table-caption-side", .description = "Verify original HWPX table caption side and atomic history" },
        .{ .path = "src/hx_table_caption_lateral_probe.zig", .filters = &.{"HWPX original table caption lateral"}, .step = "test-hwpx-table-caption-lateral", .description = "Verify original HWPX table caption lateral and atomic history" },
        .{ .path = "src/hx_drawing_outline_color_probe.zig", .filters = &.{ "HWPX original line outline RGB", "HWPX original rectangle outline RGB" }, .step = "test-hwpx-drawing-outline-color", .description = "Verify original HWPX drawing outline RGB and atomic history" },
        .{ .path = "src/hx_drawing_outline_width_probe.zig", .filters = &.{"HWPX original line outline width"}, .step = "test-hwpx-drawing-outline-width", .description = "Verify original HWPX line outline width, measured limits and atomic history" },
        .{ .path = "src/hx_drawing_outline_style_probe.zig", .filters = &.{"HWPX original line outline style"}, .step = "test-hwpx-drawing-outline-style", .description = "Verify original HWPX line outline style and atomic history" },
        .{ .path = "src/hx_drawing_fill_color_probe.zig", .filters = &.{"HWPX original bare rectangle fill RGB"}, .step = "test-hwpx-drawing-fill-color", .description = "Verify original HWPX drawing outline RGB and atomic history" },
        .{ .path = "src/h5_drawing_outline_color_probe.zig", .filters = &.{"HWP5 drawing outline color"}, .step = "test-hwp5-drawing-outline-color", .description = "Verify original HWP5 drawing outline RGB and atomic history" },
        .{ .path = "src/h5_drawing_outline_width_probe.zig", .filters = &.{ "HWP5 drawing outline width", "HWP5 drawing outline style" }, .step = "test-hwp5-drawing-outline-width", .description = "Verify original HWP5 line outline width and style, measured limits and atomic history" },
        .{ .path = "src/h5_drawing_fill_color_probe.zig", .filters = &.{"HWP5 drawing fill color"}, .step = "test-hwp5-drawing-fill-color", .description = "Verify original HWP5 bare rectangle fill RGB and atomic history" },
        .{ .path = "src/hx_original_equation_color_probe.zig", .filters = &.{"HWPX original equation color"}, .step = "test-hwpx-original-equation-color", .description = "Verify original HWPX equation foreground color and atomic history" },
        .{ .path = "src/h5_textbox_inner_insets_probe.zig", .filters = &.{"H5 textbox inner insets"}, .step = "test-hwp5-textbox-inner-insets", .description = "Verify original HWP5 textbox inner insets, stale layout consent and atomic history" },
        .{ .path = "src/hx_textbox_inner_insets_probe.zig", .filters = &.{"HWPX textbox inner insets"}, .step = "test-hwpx-textbox-inner-insets", .description = "Verify original HWPX textbox inner insets and atomic history" },
        .{ .path = "src/hwpx_existing_picture_crop_probe.zig", .filters = &.{"HX existing crop"}, .step = "test-hwpx-existing-picture-crop", .description = "Verify existing HWPX picture crop and atomic history" },
        .{ .path = "src/hwp5_picture_crop_abi_probe.zig", .filters = &.{"H5 crop ABI"}, .step = "test-hwp5-existing-picture-crop-abi", .description = "Verify HWP5 picture crop lease, wire and saved source" },
        .{ .path = "src/hwpx_picture_crop_edit_abi_probe.zig", .filters = &.{"HX crop ABI"}, .step = "test-hwpx-existing-picture-crop-abi", .description = "Verify HWPX picture crop lease, wire and saved source" },
        .{ .path = "src/object_geometry_probe.zig", .filters = &.{ "object geometry", "object order", "objects with one value", "turned object", "leaves a scaled group", "HWPX TOP margins", "H5 outer margins", "H5 margins top bottom", "H5 observed vertical" }, .step = "test-object-geometry", .description = "Verify source-owned object geometry, history and allocation failure rollback" },
        .{ .path = "src/generated_cell_rich_transfer_probe.zig", .filters = &.{"generated cell rich"}, .step = "test-generated-cell-rich", .description = "Verify canonical generated-cell rich typing, serializer transfer and owned history" },
        .{ .path = "src/caret_rich_native_probe.zig", .filters = &.{"caret rich"}, .step = "test-caret-rich", .description = "Verify HWP5 and HWPX source body and cell rich typing" },
        .{ .path = "src/caret_eof_native_probe.zig", .filters = &.{"caret EOF"}, .step = "test-caret-eof", .description = "Verify character-style inheritance at the visible paragraph end" },
        .{ .path = "src/caret_eof_delta_native_probe.zig", .filters = &.{"caret EOF managed"}, .step = "test-caret-eof-managed", .description = "Verify direct live EOF insertion, source windows and history in body cells and textboxes" },
        .{ .path = "src/h5_grid_implicit_empty_oracle_probe.zig", .filters = &.{
            "HWP5 source table grid explicit spec6 observed8 all actions independent matrix and exact record survival",
            "HWP5 source file grid all four commands compressed and raw save reopen exact oracle document IDs",
            "HWP5 source grid semantic oracle rejects wrong retained text and empty header",
        }, .step = "test-hwp5-implicit-empty-grid", .description = "Verify preserved source cells and implicit empty paragraphs after grid edits" },
        .{ .path = "src/noori_column_grid_probe.zig", .filters = &.{
            "source column grid retains each height and independent table bound",
            "source column grid refuses vertical bound changes malformed coverage and conflicting widths",
            "source column grid keeps established row and merged refusal policy",
            "source column grid detached allocation failures retain all source values",
            "source grid cell extension keeps its width field and refuses unproved variants",
            "stored source sizes survive row and column edits of inconsistent tables",
            "source table zones follow their cells through row and column edits",
            "source column HWP5 picture paragraph preserves raw anchor and strict policy boundary",
            "source column HWP5 picture refuses mismatched anchor and unknown owned record",
            "source column HWP5 observed8 keeps full attributes separate from unknown word",
            "source column retained picture preserves complete subtree comment and duplicate or missing metadata",
            "source column picture stays in its own cell and unknown objects refuse",
            "source grid keeps a field with its cell and refuses a formula",
            "source grid updates the caption width and drops only the line caches of the body flow",
            "source grid keeps the inline object when merging cells and splitting a cell narrower than the object",
            "HWPX table zones follow their cells and disappear with their only row",
            "table zone keeps its cells when rows and columns move",
            "source column retained picture detached failures preserve original subtree",
            "Noori fifth HWP5 original columns save reopen retains pictures text styles and heights",
            "Noori fifth HWPX original columns save reopen retains raw picture comments and bounds",
        }, .step = "test-noori-source-columns", .description = "Verify bounded source column edits, retained pictures and pinned public Noori originals" },
        .{ .path = "src/hwp5_chart_delete_probe.zig", .filters = &.{"H5 chart deletion"}, .step = "test-hwp5-chart-delete", .description = "Verify chart deletion, storage retention and managed history in HWP5" },
        .{ .path = "src/hwp5_picture_delete_probe.zig", .filters = &.{"H5 picture deletion"}, .step = "test-hwp5-picture-delete", .description = "Verify standalone picture deletion, storage retention and managed history in HWP5" },
        .{ .path = "src/hwp5_drawing_delete_probe.zig", .filters = &.{"H5 drawing deletion"}, .step = "test-hwp5-drawing-delete", .description = "Verify rectangle and plain textbox deletion, source retention and managed history in HWP5" },
        .{ .path = "src/hwp5_chart_literal_edit_probe.zig", .filters = &.{ "H5 chart literal edit", "H5 line area grouping", "H5 grouped chart kind", "H5 bar grouping conversion", "H5 bar direction conversion" }, .step = "test-hwp5-chart-literal-edit", .description = "Verify synthetic HWP5 chart literal edits, resource COW and atomic history" },
        .{ .path = "src/hwp5_chart_series_structure_probe.zig", .filters = &.{ "H5 combo series structure", "H5 single series structure", "H5 XY series structure", "H5 category structure", "H5 point structure" }, .step = "test-hwp5-chart-series-structure", .description = "Verify canonical HWP5 chart series structure, raw preservation and history" },
        .{ .path = "src/hwp5_chart_literal_edit_lease_probe.zig", .filters = &.{"H5 chart literal lease ABI"}, .step = "test-hwp5-chart-literal-edit-lease", .description = "Verify synthetic HWP5 chart literal lease fences and optional wire transport" },
        .{ .path = "src/hwp5_chart_read_only_probe.zig", .filters = &.{
            "H5 OOXML resource reads owned tree and reports backups without interpreting or changing them",
            "H5 OOXML resource rejects missing modern stream and foreign chart namespace without fallback",
            "H5 OOXML presentation observations use direct root ownership across display names and reject nested and similar decoys",
            "H5 batch binary index name keys preserve CFB case and UTF16 length equivalence",
        }, .step = "test-hwp5-chart-read-only", .description = "Verify synthetic HWP5 chart resource ownership without private reference input" },

        .{ .path = "src/hwpx_note_delete_protection_probe.zig", .filters = &.{
            "HWPX N02 delete protection selected six descendant locks reject without publication or redo loss",
            "HWPX N02 delete protection selected six zero false locks retain normal lifecycle",
            "HWPX N02 delete protection actual format descendant lock is included",
            "HWPX N02 renumber matched inner prefix field refuses actual number write and preserves prior redo",
            "HWPX N02 renumber unresolved inner prefix field refuses without guessing a closing marker",
            "HWPX N02 renumber actual number and body ancestor locks refuse with full bytes and redo intact",
            "HWPX N02 selected referenced style paragraph character resources respect explicit readonly locks",
            "HWPX N02 delete protection OOM preserves bound owner and field refusal redo state",
            "HWPX N02 delete protection unrelated locked known unknown caches remain exact at prefix and suffix",
            "HWPX N02 delete protection unrelated note body lock and opaque cache are preserved",
            "HWPX N02 renumber proof resolves the actual internal current paragraph not the body reference",
            "HWPX N02 delete protection unrelated matched or unresolved other note fields remain exact",
            "HWPX N02 delete protection unrelated actual picture resources and known unknown caches remain exact",
            "HWPX N02 delete protection unreferenced locked or malformed style does not reject the document",
            "HWPX N02 protection resource classifier retains direct canonical header descriptor ownership",
            "HWPX N02 renumber protection precedes unsupported number attributes",
            "HWPX N02 renumber unlocked unknown number attributes remain unsupported",
            "HWPX N02 renumber field envelope precedes unsupported number attributes",
        }, .step = "test-hwpx-note-delete-protection", .description = "각주와 미주의 삭제 보호 및 원본 보존을 검사합니다" },
        .{ .path = "src/hwpx_note_delete_atomic_probe.zig", .filters = &.{
            "HWPX N02 atomic footnote delete single edge undo redo save reopen",
            "HWPX N02 atomic endnote delete single edge undo redo save reopen",
            "HWPX N02 note deletion retains inline tabs and breaks on undo and rejects opaque children",
            "HWPX N02 nonfirst section deletion retains its real physical ordinal",
            "HWPX N02 atomic delete allocation failures retain owner history and immutable input",
            "HWPX N02 current number source proof and session binding are revalidated",
            "HWPX N02 continuous footnote deletion renumbers two to one and preserves resources",
            "HWPX N02 continuous endnote deletion renumbers two to one and preserves resources",
            "HWPX N02 continuous renumber allocation failures preserve a single history owner",
            "HWPX N02 deletion keeps the independent other note numbering family",
            "HWPX N02 unsupported page restart policy is explicit without fallback",
            "HWPX N02 note deletion cannot bypass managed history protocol",
            "HWPX N02 selected note field opaque body and lock remain protected",
            "HWPX N02 pending note text is preserved by deletion undo through saved owner revalidation",
            "HWPX N02 inconsistent source sequence fails without a partial history commit",
            "HWPX N02 scoped cache target free preserves unrelated prefix suffix picture other note matrix",
            "HWPX N02 scoped target note cache validates leaf children and opaque data",
            "HWPX N02 scoped valid target cache removes only note and actual host cache",
            "HWPX N02 scoped validation leaves page geometry fullsection strict policy unchanged",
        }, .step = "test-hwpx-note-delete", .description = "각주와 미주의 원자적 삭제 및 이력을 검사합니다" },
        .{ .path = "src/hwpx_note_create_package_probe.zig", .filters = &.{
            "HWPX N02 create paragraph identity excludes unlisted physical XML ids",
            "HWPX N02 create missing resource ids never substitute native zero defaults",
            "HWPX N02 create footnote actual package single history caret text save reopen both sections",
            "HWPX N02 create endnote actual package single history caret text save reopen both sections",
            "HWPX N02 create package allocation failures do not publish owner receipt or history",
            "HWPX N02 insert before existing note renumbers only following actual family",
            "HWPX N02 create source and pending generated cell retain canonical owner through undo",
            "HWPX N02 create rejects protected following internal field without losing prior redo",
            "HWPX N02 create requires explicit missing policy and preserves existing policy",
            "HWPX N02 create rejects forged lease physical target and UTF16 half surrogate",
            "HWPX N02 create preserves unrelated prefix suffix locked known and unknown caches",
            "HWPX N02 create rejects selected resource locks and malformed booleans",
            "HWPX N02 plain body footnote empty CRLF emoji tabs literal UFFFC lifecycle",
            "HWPX N02 plain body endnote empty CRLF emoji tabs literal UFFFC lifecycle",
            "HWPX N02 plain body allocation failures preserve empty body history receipt",
            "HWPX N02 plain body snapshot current edit split invalid indices and allocation failures",
            "HWPX generated note anchor text does not resurrect source prefix after plain split",
            "HWPX paragraph text snapshot keeps nested text in current editor order",
        }, .step = "test-hwpx-note-create", .description = "각주와 미주의 생성 및 저장 이력을 검사합니다" },
        .{ .path = "src/hwpx_note_create_package_probe.zig", .filters = &.{
            "HWPX N02 public note request preserves exact body and owner without internal lease",
            "HWPX N02 public note request rejects internal targets floating positions and duplicate keys",
            "HWPX N02 public note request allocation failures release parse ownership",
        }, .step = "test-hwpx-note-public-wire", .description = "Verify strict note creation transport ownership and allocation failures" },
        .{ .path = "src/control_insert_probe.zig", .filters = &.{
            "control insertion values keep each kind to its own fields",
            "HWPX new drawings headers and footers keep one history step and reopen",
            "HWPX new text box allocation failures publish no document or receipt",
            "HWPX new control fragments keep the shape of saved files",
            "HWPX new text takes the style Hancom Office gives it",
            "new HWP5 drawing records match the sizes of saved files",
            "HWP5 new drawings headers and footers save reopen and undo exactly",
            "HWP5 document insertion brings text, shapes, tables and pictures of the donor",
            "HWP5 document insertion counts the notes on in the order of the text",
            "HWP5 new control records release partial output",
            "a memo names its time the way saved files do",
            "a new memo repeats the records of a saved one",
            "a new memo releases partial output",
            "HWPX paragraphs keep a memo while lines and shapes change",
            "HWPX memos stand around links and inside them but never cut one",
            "HWPX a line typed in front of a link joins it without entering the link",
            "HWPX removing a memo keeps the text it was about",
            "HWPX removing a memo leaves nothing behind when memory runs out",
            "HWPX removing a link keeps its text and the other links",
            "HWPX removing a header or footer leaves the other one and the text",
            "HWPX removing a header leaves nothing behind when memory runs out",
            "HWP5 removing a header gives back the document without it",
            "HWP5 removing a memo gives back the document without it",
            "HWP5 removing a link happens once",
            "HWP5 a memo goes with the text it is about and stays with the rest",
            "the command of a memo tells who wrote it and when",
        }, .step = "test-control-insert", .description = "도형·글상자·머리말·꼬리말·메모 만들기, 메모·링크 지우기와 이력을 검사합니다" },
    }) |entry| {
        const extension_tests = b.addTest(.{
            .use_llvm = true,
            .filters = entry.filters,
            .root_module = b.createModule(.{
                .root_source_file = b.path(entry.path),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_extension_tests = b.addRunArtifact(extension_tests);
        run_extension_tests.step.dependOn(&abi_check.step);
        run_extension_tests.step.dependOn(&icc_registry_check.step);
        const extension_step = b.step(entry.step, entry.description);
        extension_step.dependOn(&run_extension_tests.step);
        editor_extensions_step.dependOn(&run_extension_tests.step);
        core_test_step.dependOn(&run_extension_tests.step);
    }

    // Allocation sweeps are explicit-only and never a dependency of the regular root.
    const insets_oom_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"managed cell insets"},
        .root_module = b.createModule(.{ .root_source_file = b.path("src/original_cell_insets_probe.zig"), .target = target, .optimize = optimize }),
    });
    const run_insets_oom = b.addRunArtifact(insets_oom_tests);
    run_insets_oom.step.dependOn(&abi_check.step);
    run_insets_oom.step.dependOn(&icc_registry_check.step);
    b.step("test-original-cell-insets-oom", "Separately verify original cell insets allocation failure ownership and history rollback").dependOn(&run_insets_oom.step);

    const chart_read_source_tests = b.addSystemCommand(&.{
        "node",                                            "--test",                                         "--test-concurrency=1",
        "tests/hwp5/chart-display-api.test.mjs",           "tests/hwp5/chart-display-owner-limits.test.mjs", "tests/hwp5/chart-canvas-connection.test.mjs",
        "tests/hwp5/chart-floating-reference.test.mjs",    "tests/hwp5/chart-read-frame-affine.test.mjs",    "tests/hwp5/chart-owner-window-metadata.test.mjs",
        "tests/hwp5/chart-owner-window-temporal.test.mjs", "tests/hwp5/chart-read-registration.test.mjs",    "tests/hwp5/chart-optional-abi.test.mjs",
    });
    const chart_read_source_step = b.step("test-hwp5-chart-read-source", "Run read-only chart wire, frame and COW source contracts without Native execution");
    chart_read_source_step.dependOn(&chart_read_source_tests.step);
    core_test_step.dependOn(&chart_read_source_tests.step);

    const portable_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"portable five"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/portable_five_contract_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_portable_tests = b.addRunArtifact(portable_tests);
    run_portable_tests.has_side_effects = true;
    const portable_step = b.step("test-portable-five", "Verify authored portable ZIP/XML/GIF/CFB contracts");
    portable_step.dependOn(&run_portable_tests.step);
    core_test_step.dependOn(&run_portable_tests.step);

    const generated_format_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"HWPX generated formatting regression"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/hwpx_generated_formatting_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_generated_format_tests = b.addRunArtifact(generated_format_tests);
    run_generated_format_tests.has_side_effects = true;
    const generated_format_step = b.step("test-generated-formatting", "Verify same-session HWPX formatting and section metadata preservation");
    generated_format_step.dependOn(&run_generated_format_tests.step);
    core_test_step.dependOn(&run_generated_format_tests.step);

    const generated_atomic_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"G02 generated atomic"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/h5_generated_atomic_formatting_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_generated_atomic_tests = b.addRunArtifact(generated_atomic_tests);
    run_generated_atomic_tests.has_side_effects = true;
    const generated_atomic_step = b.step("test-generated-atomic-formatting", "Verify generated HWP5 atomic formatting and query-scoped caches");
    generated_atomic_step.dependOn(&run_generated_atomic_tests.step);
    core_test_step.dependOn(&run_generated_atomic_tests.step);
    const hwpx_generated_atomic_tests = b.addTest(.{
        .root_module = b.createModule(.{
            .target = b.graph.host,
            .optimize = .ReleaseSafe,
            .root_source_file = b.path("src/hwpx_generated_atomic_r1_tests.zig"),
        }),
        .filters = &.{"HX generated atomic r1"},
    });
    const run_hwpx_generated_atomic_tests = b.addRunArtifact(hwpx_generated_atomic_tests);
    run_hwpx_generated_atomic_tests.has_side_effects = true;
    const hwpx_generated_atomic_step = b.step("test-hwpx-generated-atomic-formatting", "Verify generated HWPX atomic formatting ownership and history");
    hwpx_generated_atomic_step.dependOn(&run_hwpx_generated_atomic_tests.step);
    core_test_step.dependOn(&run_hwpx_generated_atomic_tests.step);

    const h5_line_tests = b.addTest(.{ .use_llvm = true, .filters = &.{ "H5 line chart", "H5 chart integrated Native" }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/hwp5_chart_line_create_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    h5_line_tests.step.dependOn(&abi_check.step);
    h5_line_tests.step.dependOn(&icc_registry_check.step);
    const run_h5_line_tests = b.addRunArtifact(h5_line_tests);
    run_h5_line_tests.has_side_effects = true;
    const h5_line_step = b.step("test-hwp5-line-chart-create", "Verify explicit line chart Native save, OOXML, History and existing bar isolation");
    h5_line_step.dependOn(&run_h5_line_tests.step);

    const h5_horizontal_tests = b.addTest(.{ .use_llvm = true, .filters = &.{ "H5 horizontal chart", "H5 line chart", "H5 chart integrated Native" }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/hwp5_chart_horizontal_create_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    h5_horizontal_tests.step.dependOn(&abi_check.step);
    h5_horizontal_tests.step.dependOn(&icc_registry_check.step);
    const run_h5_horizontal_tests = b.addRunArtifact(h5_horizontal_tests);
    run_h5_horizontal_tests.has_side_effects = true;
    const h5_horizontal_step = b.step("test-hwp5-horizontal-chart-create", "Verify horizontal clustered chart creation, saved OOXML, History and legacy chart profiles");
    h5_horizontal_step.dependOn(&run_h5_horizontal_tests.step);

    const h5_pie_tests = b.addTest(.{ .use_llvm = true, .filters = &.{"H5 pie chart"}, .root_module = b.createModule(.{
        .root_source_file = b.path("src/hwp5_chart_pie_create_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    h5_pie_tests.step.dependOn(&abi_check.step);
    h5_pie_tests.step.dependOn(&icc_registry_check.step);
    const run_h5_pie_tests = b.addRunArtifact(h5_pie_tests);
    run_h5_pie_tests.has_side_effects = true;
    const h5_pie_step = b.step("test-hwp5-pie-chart-create", "Verify standard 2D HWP5 pie chart creation and persistence");
    h5_pie_step.dependOn(&run_h5_pie_tests.step);

    const hx_source_crop_tests = b.addTest(.{ .use_llvm = true, .filters = &.{ "HX image source crop", "image insertion HX", "live image", "H5 chart integrated Native" }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/hwpx_image_source_crop_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    hx_source_crop_tests.step.dependOn(&abi_check.step);
    hx_source_crop_tests.step.dependOn(&icc_registry_check.step);
    const run_hx_source_crop_tests = b.addRunArtifact(hx_source_crop_tests);
    run_hx_source_crop_tests.has_side_effects = true;
    const hx_source_crop_step = b.step("test-hwpx-image-source-crop", "Verify HWPX inserted raster source crop independent from display and saved XML");
    hx_source_crop_step.dependOn(&run_hx_source_crop_tests.step);

    const page_restart_api_tests = b.addTest(.{ .use_llvm = true, .filters = &.{ "PAGE restart inventory", "PAGE restart wire" }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/page_restart_api_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    page_restart_api_tests.step.dependOn(&abi_check.step);
    page_restart_api_tests.step.dependOn(&icc_registry_check.step);
    const run_page_restart_api_tests = b.addRunArtifact(page_restart_api_tests);
    run_page_restart_api_tests.has_side_effects = true;
    const page_restart_api_step = b.step("test-page-restart-api-wire", "Verify linear existing restart inventories and private lease wire ownership");
    page_restart_api_step.dependOn(&run_page_restart_api_tests.step);

    const page_restart_tests = b.addTest(.{ .use_llvm = true, .filters = &.{"PAGE restart"}, .root_module = b.createModule(.{
        .root_source_file = b.path("src/page_restart_edit_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    page_restart_tests.step.dependOn(&abi_check.step);
    page_restart_tests.step.dependOn(&icc_registry_check.step);
    const run_page_restart_tests = b.addRunArtifact(page_restart_tests);
    run_page_restart_tests.has_side_effects = true;
    const page_restart_step = b.step("test-existing-page-restart-edit", "Verify existing PAGE restart source and managed History2 save ownership");
    page_restart_step.dependOn(&run_page_restart_tests.step);

    const source_crop_tests = b.addTest(.{ .use_llvm = true, .filters = &.{ "image source crop", "image insertion H5", "live image", "H5 chart integrated Native" }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/hwp5_image_source_crop_probe.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    source_crop_tests.step.dependOn(&abi_check.step);
    source_crop_tests.step.dependOn(&icc_registry_check.step);
    const run_source_crop_tests = b.addRunArtifact(source_crop_tests);
    run_source_crop_tests.has_side_effects = true;
    const source_crop_step = b.step("test-hwp5-image-source-crop", "Verify new picture source crop, display geometry, saved raw and existing chart isolation");
    source_crop_step.dependOn(&run_source_crop_tests.step);

    const live_image_tests = b.addTest(.{ .use_llvm = true, .filters = &.{ "live image", "H5 chart integrated Native" }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/live_image_insert_test_root.zig"),
        .target = target,
        .optimize = .ReleaseSafe,
    }) });
    const run_live_image_tests = b.addRunArtifact(live_image_tests);
    run_live_image_tests.has_side_effects = true;
    const live_image_step = b.step("test-live-image-insert", "Verify live picture History and independent chart resources");
    live_image_step.dependOn(&run_live_image_tests.step);

    const file_transform_tests = b.addTest(.{ .use_llvm = true, .filters = &.{
        "표 삭제 보호",
        "파일 변환 보호",
        "HWP5 표 전체 삭제",
        "표삭제",
        "파일표삭제",
        "표 파일 삭제 ABI",
        "표 파일 삭제 실물",
        "image insertion",
    }, .root_module = b.createModule(.{
        .root_source_file = b.path("src/table_deletion_protection_probe.zig"),
        .target = target,
        .optimize = optimize,
    }) });
    const run_file_transform_tests = b.addRunArtifact(file_transform_tests);
    // 픽스쳐 읽기는 실행마다 확인하고 컴파일 결과만 재사용한다.
    run_file_transform_tests.has_side_effects = true;
    const file_transform_step = b.step("test-file-transforms", "Verify bounded table deletion and image insertion file transforms");
    file_transform_step.dependOn(&run_file_transform_tests.step);
    core_test_step.dependOn(&run_file_transform_tests.step);

    const read_scope_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"paragraph read scope"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/hwpx_paragraph_read_scope_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_read_scope_tests = b.addRunArtifact(read_scope_tests);
    run_read_scope_tests.has_side_effects = true;
    const read_scope_step = b.step("test-read-performance", "Verify scoped HWPX observation ownership and cleanup");
    read_scope_step.dependOn(&run_read_scope_tests.step);
    core_test_step.dependOn(&run_read_scope_tests.step);

    const form_read_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{ "R7", "R8", "HWPX paragraph positions" },
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/form_owner_presence_r8_all.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_form_read_tests = b.addRunArtifact(form_read_tests);
    run_form_read_tests.has_side_effects = true;
    const form_read_step = b.step("test-hwpx-form-read-context", "Verify scoped form observations, ownership, allocation failures and legacy parity");
    form_read_step.dependOn(&run_form_read_tests.step);
    core_test_step.dependOn(&run_form_read_tests.step);

    const header_read_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{ "header read context", "header managed edit" },
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/hwpx_header_read_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_header_read_tests = b.addRunArtifact(header_read_tests);
    run_header_read_tests.has_side_effects = true;
    read_scope_step.dependOn(&run_header_read_tests.step);
    core_test_step.dependOn(&run_header_read_tests.step);

    const read_cost_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{ "attribute ASCII", "XML namespace", "table border linear" },
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/hwpx_read_cost_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_read_cost_tests = b.addRunArtifact(read_cost_tests);
    run_read_cost_tests.has_side_effects = true;
    const read_cost_step = b.step("test-hwpx-read-cost", "Verify XML lexical and table read optimizations");
    read_cost_step.dependOn(&run_read_cost_tests.step);
    core_test_step.dependOn(&run_read_cost_tests.step);

    const open_content_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"fused text content"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/hwpx_fused_text_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_open_content_tests = b.addRunArtifact(open_content_tests);
    run_open_content_tests.has_side_effects = true;
    const open_content_step = b.step("test-hwpx-open-content", "Verify bounded HWPX parse/content reuse and fallback");
    open_content_step.dependOn(&run_open_content_tests.step);
    core_test_step.dependOn(&run_open_content_tests.step);

    const parsed_location_step = b.step("test-hwpx-parsed-locations", "Verify fresh parse location reuse and scanner parity");
    inline for (.{
        .{ "src/hwpx_parsed_location_reuse_probe.zig", "parsed location reuse" },
        .{ "src/section_text_transition_parity_probe.zig", "section transition parity" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{
                .root_source_file = b.path(entry[0]),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        parsed_location_step.dependOn(&run_probe.step);
        core_test_step.dependOn(&run_probe.step);
    }

    const created_grid_tests = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"created table grid"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/created_table_grid_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_created_grid_tests = b.addRunArtifact(created_grid_tests);
    run_created_grid_tests.has_side_effects = true;
    const created_grid_step = b.step("test-created-table-grid", "Verify owned rectangular table grid transactions");
    created_grid_step.dependOn(&run_created_grid_tests.step);
    core_test_step.dependOn(&run_created_grid_tests.step);

    const grid_session_step = b.step("test-created-table-grid-sessions", "Verify generated table grid sessions and wire requests");
    inline for (.{
        .{ "src/h5_created_table_grid_probe.zig", "HWP5 created table grid" },
        .{ "src/hx_created_table_grid_probe.zig", "HWPX created table grid" },
        .{ "src/created_table_grid_request_probe.zig", "created table grid wire" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{
                .root_source_file = b.path(entry[0]),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        grid_session_step.dependOn(&run_probe.step);
        core_test_step.dependOn(&run_probe.step);
    }

    inline for (.{
        .{ "test-hwp5-independent-row-frame", "HWP5 independent frame row focused" },
        .{ "test-hwp5-independent-row-frame-oom", "HWP5 independent frame row OOM" },
    }) |entry| {
        const step = b.step(entry[0], "Verify isolated HWP5 row-frame policy candidate");
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{
                .root_source_file = b.path("src/h5_source_table_row_frame_probe.zig"),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        step.dependOn(&run_probe.step);
    }

    const source_grid_step = b.step("test-source-table-grid-candidates", "Verify private original-table grid candidates");
    inline for (.{
        .{ "src/h5_source_table_grid_probe.zig", "HWP5 source table grid" },
        .{ "src/hx_source_table_grid_probe.zig", "source grid" },
        .{ "src/hx_source_table_grid_multirun_probe.zig", "source grid multirun" },
        .{ "src/hx_source_table_cell_merge_probe.zig", "HWPX source cell" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{
                .root_source_file = b.path(entry[0]),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        source_grid_step.dependOn(&run_probe.step);
        core_test_step.dependOn(&run_probe.step);
    }

    const source_grid_paragraphs_step = b.step("test-source-table-grid-paragraphs", "Verify plain paragraph lists in source table cells");
    inline for (.{
        .{ "src/h5_source_table_grid_multipara_probe.zig", "HWP5 multipara source grid" },
        .{ "src/hx_source_table_grid_multipara_probe.zig", "source grid multipara" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{ .root_source_file = b.path(entry[0]), .target = target, .optimize = optimize }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        source_grid_paragraphs_step.dependOn(&run_probe.step);
        core_test_step.dependOn(&run_probe.step);
    }

    const source_grid_abi_step = b.step("test-source-table-grid-abi", "Verify immutable source grid ABI ownership and boundaries");
    const source_grid_abi_probe = b.addTest(.{
        .use_llvm = true,
        .filters = &.{"table file grid"},
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/table_file_grid_probe.zig"),
            .target = target,
            .optimize = optimize,
        }),
    });
    const run_source_grid_abi = b.addRunArtifact(source_grid_abi_probe);
    run_source_grid_abi.has_side_effects = true;
    source_grid_abi_step.dependOn(&run_source_grid_abi.step);
    core_test_step.dependOn(&run_source_grid_abi.step);

    const source_basis_step = b.step("test-section-source-bases", "Verify current source provenance checkpoint ownership");
    inline for (.{
        .{ "src/h5_section_source_basis_probe.zig", "basis" },
        .{ "src/hx_section_source_basis_probe.zig", "section source basis" },
        .{ "src/hx_suffix_source_coordinates_probe.zig", "suffix source coordinates" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{ .root_source_file = b.path(entry[0]), .target = target, .optimize = optimize }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        source_basis_step.dependOn(&run_probe.step);
        core_test_step.dependOn(&run_probe.step);
    }
    const source_live_step = b.step("test-source-table-grid-live", "Verify source grid native sessions with explicit approved fixtures");
    inline for (.{
        .{ "src/h5_source_table_grid_session_probe.zig", "HWP5 live source grid" },
        .{ "src/hx_source_table_grid_session_probe.zig", "source grid session" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{ .root_source_file = b.path(entry[0]), .target = target, .optimize = optimize }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        source_live_step.dependOn(&run_probe.step);
    }

    // Whole-file candidates require explicit approved fixture inputs; keep out of generic tests.
    const source_grid_file_step = b.step("test-source-table-grid-files", "Verify bounded original-table file transforms with explicit fixtures");
    inline for (.{
        .{ "src/h5_source_table_grid_file_probe.zig", "HWP5 source file grid" },
        .{ "src/hx_source_table_grid_file_probe.zig", "HWPX source file grid" },
    }) |entry| {
        const probe = b.addTest(.{
            .use_llvm = true,
            .filters = &.{entry[1]},
            .root_module = b.createModule(.{
                .root_source_file = b.path(entry[0]),
                .target = target,
                .optimize = optimize,
            }),
        });
        const run_probe = b.addRunArtifact(probe);
        run_probe.has_side_effects = true;
        source_grid_file_step.dependOn(&run_probe.step);
    }

    // Explicit shipping reference regressions; never infer their collection from imports.
    const reference_tests_module = b.createModule(.{
        .root_source_file = b.path("src/testing/hwp5_history_reference_tests.zig"),
        .target = target,
        .optimize = optimize,
    });
    reference_tests_module.addImport("baseline", history_reference);
    const reference_tests = b.addTest(.{ .root_module = reference_tests_module });
    const run_reference_tests = b.addRunArtifact(reference_tests);
    // Keep reference execution after the core run and record its results separately.
    run_reference_tests.step.dependOn(&run_tests.step);
    core_test_step.dependOn(&run_reference_tests.step);

    const preservation_module = b.createModule(.{
        .root_source_file = b.path("tests/hwp5/style-preservation/session.test.zig"),
        .target = target,
        .optimize = optimize,
    });
    preservation_module.addImport("hwpjs", core);
    const preservation_tests = b.addRunArtifact(b.addTest(.{ .root_module = preservation_module, .filters = &.{"style preservation"} }));
    const preservation_probe_module = b.createModule(.{
        .root_source_file = b.path("tests/hwp5/style-preservation/probe.zig"),
        .target = target,
        .optimize = optimize,
    });
    preservation_probe_module.addImport("hwpjs", core);
    const preservation_probe = b.addExecutable(.{ .name = "style-preservation-probe", .root_module = preservation_probe_module });
    const preservation_oracle = b.addSystemCommand(&.{ "node", "tests/hwp5/style-preservation/file-audit.mjs" });
    preservation_oracle.addArtifactArg(preservation_probe);
    preservation_oracle.has_side_effects = true;
    const preservation_step = b.step("style-preservation-audit", "Test experimental editable model and immutable HWP5 source preservation");
    preservation_step.dependOn(&preservation_tests.step);
    preservation_step.dependOn(&preservation_oracle.step);

    const text_tests_module = b.createModule(.{ .root_source_file = b.path("tests/hwp5/style-preservation/text.test.zig"), .target = target, .optimize = optimize });
    text_tests_module.addImport("hwpjs", core);
    const allocation_helper_files = b.addWriteFiles();
    const allocation_helper_root = allocation_helper_files.addCopyFile(b.path("src/testing/allocation_failures.zig"), "allocation_failures.zig");
    _ = allocation_helper_files.addCopyFile(b.path("src/testing/checked_allocator.zig"), "checked_allocator.zig");
    _ = allocation_helper_files.addCopyFile(b.path("src/testing/no_resize_allocator.zig"), "no_resize_allocator.zig");
    text_tests_module.addImport("allocation_failures", b.createModule(.{
        .root_source_file = allocation_helper_root,
        .target = target,
        .optimize = optimize,
    }));
    const text_tests = b.addRunArtifact(b.addTest(.{ .root_module = text_tests_module, .filters = &.{"text splice"} }));
    const text_unit_step = b.step("test-text-splice", "Run native text splice unit and allocation failure tests");
    text_unit_step.dependOn(&text_tests.step);
    const text_probe_module = b.createModule(.{ .root_source_file = b.path("tests/hwp5/style-preservation/text-probe.zig"), .target = target, .optimize = optimize });
    text_probe_module.addImport("hwpjs", core);
    const text_probe = b.addExecutable(.{ .name = "text-splice-probe", .root_module = text_probe_module });
    const text_oracle = b.addSystemCommand(&.{ "node", "tests/hwp5/style-preservation/text-file-audit.mjs" });
    text_oracle.addArtifactArg(text_probe);
    text_oracle.has_side_effects = true;
    const text_step = b.step("text-splice-audit", "Verify controlled text editing with real HWP fixtures and independent adversarial oracle");
    text_step.dependOn(&text_tests.step);
    text_step.dependOn(&text_oracle.step);
    // Native unit coverage must not depend on the optional Rust JSON oracle.
    core_test_step.dependOn(&text_tests.step);

    const wasm = b.addExecutable(.{
        .name = "hwpjs",
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/wasm.zig"),
            .target = b.resolveTargetQuery(.{ .cpu_arch = .wasm32, .os_tag = .freestanding }),
            .optimize = optimize,
            .strip = optimize != .debug,
        }),
    });
    wasm.entry = .disabled;
    wasm.rdynamic = true;
    wasm.step.dependOn(&abi_check.step);
    wasm.step.dependOn(&icc_registry_check.step);
    b.installArtifact(wasm);
    b.installFile("docs/third-party-notices.md", "bin/hwpjs.THIRD_PARTY_NOTICES.md");
    preservation_oracle.step.dependOn(b.getInstallStep());
    text_oracle.step.dependOn(b.getInstallStep());

    const compare = b.addSystemCommand(&.{ "node", "tests/cfb/compare.mjs" });
    compare.step.dependOn(b.getInstallStep());
    const compare_step = b.step("compare", "Compare CFB reading against legacy JS and validate ABI contracts");
    compare_step.dependOn(&compare.step);
    const contracts = b.addSystemCommand(&.{ "node", "--test", "tests/cfb/contracts.test.mjs", "tests/cfb/adversarial.test.mjs", "tests/cfb/structured.test.mjs", "tests/cfb/exact.test.mjs", "tests/cfb/exceptions.test.mjs", "tests/cfb/writer.test.mjs" });
    contracts.step.dependOn(b.getInstallStep());
    compare_step.dependOn(&contracts.step);
    const mutations = b.addSystemCommand(&.{ "node", "tests/cfb/mutations.mjs" });
    mutations.step.dependOn(b.getInstallStep());
    const audit = b.step("audit", "Run regression contracts and deterministic malformed-input sweeps");
    const hwp5_text_api = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/text-preview.test.mjs", "tests/hwp5/preview-record-oracle.test.mjs", "tests/hwp5/canvas-preview.test.mjs", "tests/hwp5/password.test.mjs", "tests/hwp5/password-worker.test.mjs" });
    hwp5_text_api.step.dependOn(b.getInstallStep());
    const hwp5_text_step = b.step("hwp5-text-audit", "Test public HWP5 preview including read-only distribution and independent corpus oracle");
    hwp5_text_step.dependOn(&hwp5_text_api.step);
    hwp5_text_api.has_side_effects = true;
    audit.dependOn(&hwp5_text_api.step);
    const editor_api_tests = b.addSystemCommand(&.{ "node", "tools/run-public-tests.mjs", "hwp5", "tests/hwp5/editor.test.mjs", "tests/hwp5/editor-controls.test.mjs", "tests/hwp5/history-controls.test.mjs", "tests/hwp5/history-editor.test.mjs", "tests/hwp5/history-abi.test.mjs", "tests/hwp5/canvas-edit.test.mjs", "tests/hwp5/canvas-editor.test.mjs", "tests/hwp5/document-save.test.mjs", "tests/hwp5/edit-corpus.test.mjs", "tests/hwp5/nested-editor.test.mjs", "tests/hwp5/empty-editor.test.mjs", "tests/hwp5/control-editor.test.mjs", "tests/hwp5/reader-worker.test.mjs" });
    editor_api_tests.addArg("tests/hwp5/structure-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-api.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-adapters.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-command.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-shortcut.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-layout.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-column-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-unknown-flags-canvas.test.mjs");
    editor_api_tests.addArg("tests/hwp5/canvas-navigation-ownership.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-followup.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-owner-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-menu.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-break-browser-arguments.test.mjs");
    editor_api_tests.addArg("tests/hwp5/fixture-password-edit-paths.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-disclosure.test.mjs");
    editor_api_tests.addArg("tests/hwp5/click-field-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/mixed-click-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/nested-shape-name-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/edit-corpus-arguments.test.mjs");
    editor_api_tests.addArg("tests/hwp5/reference-audit-arguments.test.mjs");
    editor_api_tests.addArg("tests/hwp5/reference-reader-scope.test.mjs");
    editor_api_tests.addArg("tests/hwp5/retained-space-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/retained-space-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/title-mark-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/bookmark-field-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/form-source-retention.test.mjs");
    editor_api_tests.addArg("tests/hwp5/form-source-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/form-token-boundaries.test.mjs");
    editor_api_tests.addArg("tests/hwp5/object-metadata-numeric-retention.test.mjs");
    editor_api_tests.addArg("tests/hwp5/unselected-field-sections.test.mjs");
    editor_api_tests.addArg("tests/hwp5/unselected-cross-reference-gate.test.mjs");
    editor_api_tests.addArg("tests/hwp5/text-input-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/text-input-selection-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/control-offset-input-queue.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-input-queue.test.mjs");
    editor_api_tests.addArg("tests/hwp5/input-intent-queue.test.mjs");
    editor_api_tests.addArg("tests/hwp5/bookmark-field-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cross-reference-span-oracle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cross-reference-source-gate.test.mjs");
    editor_api_tests.addArg("tests/hwp5/name-reference-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-list-owner-source.test.mjs");
    editor_api_tests.addArg("tests/hwp5/explicit-formula-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/formula-worker-input.test.mjs");
    editor_api_tests.addArg("tests/hwp5/retained-space-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/click-character-format.test.mjs");
    editor_api_tests.addArg("tests/hwp5/click-format-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/title-mark-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-format-oracle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/inspector-toggle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/text-search.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-settings-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-geometry.test.mjs");
    editor_api_tests.addArg("tests/hwp5/missing-column-text-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/section-settings-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/section-settings-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/section-extension-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/source-display-position.test.mjs");
    editor_api_tests.addArg("tests/hwp5/flow-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/flow-host-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-layout-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-layout-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-vertical-alignment.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-anchors-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-anchors-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/structural-anchors-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/structural-anchors-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/structural-anchor-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-line-regions.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-area-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-area-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/master-page-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/master-page-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/master-page-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/master-page-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/master-page-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/master-page-flow.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-size-step.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-area-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-area-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/document-properties.test.mjs");
    editor_api_tests.addArg("tests/hwp5/document-numbering.test.mjs");
    editor_api_tests.addArg("tests/hwp5/effects-only-picture-tail.test.mjs");
    editor_api_tests.addArg("tests/hwp5/dimensions-picture-tail-5034.test.mjs");
    editor_api_tests.addArg("tests/hwp5/optional-picture-prefix-5024.test.mjs");
    editor_api_tests.addArg("tests/hwp5/signed-cell-height.test.mjs");
    editor_api_tests.addArg("tests/hwp5/section-empty-line-profile.test.mjs");
    editor_api_tests.addArg("tests/hwp5/automatic-number-sources.test.mjs");
    editor_api_tests.addArg("tests/hwp5/automatic-number-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-control-sources.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-restart-structure.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-control-plan.test.mjs");
    editor_api_tests.addArg("tests/hwp5/controlled-page-layout.test.mjs");
    editor_api_tests.addArg("tests/hwp5/number-format.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cardinal-number.test.mjs");
    editor_api_tests.addArg("tests/hwp5/root-content-projection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/distribution-canvas.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-sources.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-shape-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalized-note-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-page-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/caption-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/caption-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/caption-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/caption-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/caption-geometry.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-wrap-pair.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-flags-pair.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-policy-root-cause.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-layout-audit-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-margin-pair.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-reference-pair.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-pair.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-sources-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-component-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/group-geometry-projection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-anchors-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-list-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-list-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-body-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-matrix-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-matrix-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-matrix-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-local-transforms.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-style-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-style-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-paint-plan.test.mjs");
    editor_api_tests.addArg("tests/hwp5/legacy-drawing-paint.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-text-source.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-column-flow.test.mjs");
    editor_api_tests.addArg("tests/hwp5/owned-column-start-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-text-projection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-tail-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-shadow-sources.test.mjs");
    editor_api_tests.addArg("tests/hwp5/memo-pane-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/memo-pane-layout.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-shadow-paint.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-border-paint.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-object-extension-profile.test.mjs");
    editor_api_tests.addArg("tests/hwp5/inline-picture-caption-flow.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-tail-5110.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-tail-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/legacy-picture-tail.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-zero-size-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-local-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-corners.test.mjs");
    editor_api_tests.addArg("tests/hwp5/line-endpoints-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/line-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/distribution-picture-tail.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-corner-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/drawing-geometry.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-shape-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-shape-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/document-menu-save.test.mjs");
    editor_api_tests.addArg("tests/hwp5/canvas-pointer-coordinates.test.mjs");
    editor_api_tests.addArg("tests/hwp5/canvas-viewport-metrics.test.mjs");
    editor_api_tests.addArg("tests/hwp5/canvas-horizontal-extent.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-shape-pair.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/source-body-note-table-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-reference-display.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-reference-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/note-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-layout-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-layout-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-unknown-flags-source.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-layout-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-layout-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-cell-width-conflict.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-size-batch.test.mjs");
    editor_api_tests.addArg("tests/hwp5/details-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-column-width-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/column-sources-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/column-split-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/page-settings-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/queued-input.test.mjs");
    editor_api_tests.addArg("tests/hwp5/selection-edit-permission.test.mjs");
    editor_api_tests.addArg("tests/zig-test-protocol.test.mjs");
    editor_api_tests.addArg("tests/hwp5/distribution-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/distribution-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/numeric-formula-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwp5/formula-definition-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/formula-worker-definition.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-display.test.mjs");
    editor_api_tests.addArg("tests/hwp5/style-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/style-open-error.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-display.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-size-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-current-size-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-resize-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-resize-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-resize-target.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-resize-oracle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/object-size-protection-flags.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-drag-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-size-canvas-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-renderer-drag.test.mjs");
    editor_api_tests.addArg("tests/canvas/capture-order.test.mjs");
    editor_api_tests.addArg("tests/canvas/picture-document-switch.test.mjs");
    editor_api_tests.addArg("tests/hwp5/password-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwp5/picture-current-size-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-resize.test.mjs");
    editor_api_tests.addArg("tests/hwp5/cell-resize-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/view-scale-text-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-format-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-format-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-format-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-margin-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-spacing-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-spacing-step.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-range-batch.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-replace.test.mjs");
    editor_api_tests.addArg("tests/hwp5/replacement-corpus-audit.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-range-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/paragraph-composition.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-underline-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-underline-color.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-text-color.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-references.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-edit.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-name-args.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-name-edit.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-name-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwp5/named-font-replacement-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwpx/character-font-name-batch.test.mjs");
    editor_api_tests.addArg("tests/hwpx/named-font-text.test.mjs");
    editor_api_tests.addArg("tests/hwpx/character-property-text.test.mjs");
    editor_api_tests.addArg("tests/hwpx/character-property-replacement.test.mjs");
    editor_api_tests.addArg("tests/hwpx/character-property-replacement-oracle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/named-font-text-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-text-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-typing-properties.test.mjs");
    editor_api_tests.addArg("tests/hwp5/history-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/history-revisions.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-replacement-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-name-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-name-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-underline-color-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/underline-color-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-underlines.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-underline-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-strike-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/strike-disable-compatibility.test.mjs");
    editor_api_tests.addArg("tests/hwp5/current-projection-assertions.test.mjs");
    editor_api_tests.addArg("tests/hwp5/wasm-baseline-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/underline-paint.test.mjs");
    editor_api_tests.addArg("tests/hwp5/strike-style.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-shade-args.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-shade-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-shade-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-shade-password.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-shade-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-shade-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-font-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/system-font-families.test.mjs");
    editor_api_tests.addArg("tests/hwp5/system-font-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effects.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effect-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effect-exclusive.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-outline-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-outline-batch.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-outline-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwp5/scalar-sites.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-outline-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-outline-render.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-outline-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effect-corpus.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effect-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-script-style.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-relief-style.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effects-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-effect-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/character-property-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-geometry.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-grid.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-flow.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-navigation.test.mjs");
    editor_api_tests.addArg("tests/hwp5/nested-table-flow.test.mjs");
    editor_api_tests.addArg("tests/hwp5/reference-control-data-owner.test.mjs");
    editor_api_tests.addArg("tests/hwp5/onsaemiro-range-prefix.test.mjs");
    editor_api_tests.addArg("tests/hwp5/absent-table-zone-count.test.mjs");
    editor_api_tests.addArg("tests/hwp5/empty-table-query-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/empty-table-range-queries.test.mjs");
    editor_api_tests.addArg("tests/hwp5/reference-range-prefix.test.mjs");
    editor_api_tests.addArg("tests/hwp5/manual-range-policy-reference.test.mjs");
    editor_api_tests.addArg("tests/hwp5/disjoint-range-marker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/disjoint-range-suffix.test.mjs");
    editor_api_tests.addArg("tests/hwp5/disjoint-range-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalized-open.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalization-abi.test.mjs");
    editor_api_tests.addArg("tests/hwp5/observed-docinfo-options.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalization-worker-abi.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-number-source-oracle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-number-character-format.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-number-format-canvas.test.mjs");
    editor_api_tests.addArg("tests/hwp5/selected-table-number-text.test.mjs");
    editor_api_tests.addArg("tests/hwp5/selected-table-number-canvas.test.mjs");
    editor_api_tests.addArg("tests/hwp5/unselected-table-number-text.test.mjs");
    editor_api_tests.addArg("tests/hwp5/object-number-text.test.mjs");
    editor_api_tests.addArg("tests/hwp5/object-number-canvas.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-spans-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-spans-editor.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-spans-oracle.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-spans-abi.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-topology-wire.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-topology-api.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-topology-window.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-topology-window-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/document-editor-access.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-spans-readable.test.mjs");
    editor_api_tests.addArg("tests/hwp5/revision-sign-text.test.mjs");
    editor_api_tests.addArg("tests/hwp5/revision-sign-negative.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-source-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-query-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-selection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-canvas-harness.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-page-layout.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-canvas-fallback.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-app-readiness.test.mjs");
    editor_api_tests.addArg("tests/hwp5/late-window-roundtrip.test.mjs");
    editor_api_tests.addArg("tests/hwp5/late-window-canvas.test.mjs");
    editor_api_tests.addArg("tests/hwp5/table-content-index.test.mjs");
    editor_api_tests.addArg("tests/hwp5/browser-input-origin.test.mjs");
    editor_api_tests.addArg("tests/hwpx/document-window-controls.test.mjs");
    editor_api_tests.addArg("tests/hwp5/field-window-dependencies.test.mjs");
    editor_api_tests.addArg("tests/hwp5/column-window-dependencies.test.mjs");
    editor_api_tests.addArg("tests/hwp5/repeated-window-dependencies.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-table-sources.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-note-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-drawing-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-object-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-picture-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/window-repeated-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/browser-click-target.test.mjs");
    editor_api_tests.addArg("tests/hwp5/browser-session-close.test.mjs");
    editor_api_tests.addArg("tests/hwp5/worker-load-profile.test.mjs");
    editor_api_tests.addArg("tests/hwp5/audit-jsonl-output.test.mjs");
    editor_api_tests.addArg("tests/hwp5/audit-reader-output-cli.test.mjs");
    editor_api_tests.addArg("tests/hwp5/reference-browser-arguments.test.mjs");
    installedArtifactEnvironment(editor_api_tests, "HWPJS_TEST_WASM", "hwpjs.wasm");
    editor_api_tests.addArg("tests/hwp5/text-source-policy-content.test.mjs");
    editor_api_tests.addArg("tests/hwp5/text-source-policy-api.test.mjs");
    editor_api_tests.addArg("tests/hwp5/text-source-protection.test.mjs");
    editor_api_tests.addArg("tests/hwp5/retained-click-policy.test.mjs");
    editor_api_tests.addArg("tests/hwp5/retained-click-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/retained-click-roundtrip.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalization-consent.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalized-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/observed-docinfo-consent.test.mjs");
    editor_api_tests.addArg("tests/hwp5/observed-docinfo-worker.test.mjs");
    editor_api_tests.addArg("tests/hwp5/observed-docinfo-worker-compat.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalized-distribution.test.mjs");
    editor_api_tests.addArg("tests/hwp5/normalized-distribution-worker.test.mjs");
    editor_api_tests.step.dependOn(b.getInstallStep());
    editor_api_tests.has_side_effects = true;
    audit.dependOn(&editor_api_tests.step);
    const editor_api_step = b.step("hwp5-editor-audit", "Test experimental JS WASM HWP5 editor boundary");
    editor_api_step.dependOn(&editor_api_tests.step);
    const ownership_parity = b.addSystemCommand(&.{ "node", "--test", "--test-concurrency=1", "tests/hwp5/ownership-index-query-parity.test.mjs" });
    installedArtifactEnvironment(ownership_parity, "HWPJS_TEST_WASM", "hwpjs.wasm");
    ownership_parity.step.dependOn(b.getInstallStep());
    ownership_parity.has_side_effects = true;
    const ownership_parity_step = b.step("hwp5-ownership-query-parity", "Compare HWP5 ownership queries against an explicit baseline WASM");
    ownership_parity_step.dependOn(&ownership_parity.step);
    const formula_query_parity = b.addSystemCommand(&.{ "node", "--test", "--test-concurrency=1", "tests/hwpx/formula-result-worker-parity.test.mjs" });
    installedArtifactEnvironment(formula_query_parity, "HWPJS_TEST_WASM", "hwpjs.wasm");
    formula_query_parity.step.dependOn(b.getInstallStep());
    formula_query_parity.has_side_effects = true;
    const formula_query_parity_step = b.step("hwpx-formula-query-parity", "Compare HWPX display queries against an explicit baseline WASM");
    formula_query_parity_step.dependOn(&formula_query_parity.step);
    const hwp5_observation_tests = b.addSystemCommand(&.{ "node", "--test" });
    hwp5_observation_tests.addArg("tests/hwp5/distribution-oracle.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/character-effects-inventory.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-axis-null-title.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-axis-prefix-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-axis-tail-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-contents-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-grid-tail-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-line-item-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-plot-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-post-line-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-series-branch-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-series-collection-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-series-label-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-series-picture-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-series-prefix-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-series-suffix-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-surface-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-tail-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-title-body-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-value-number-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-value-prefix-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/chart-value-text-evidence.test.mjs");
    hwp5_observation_tests.addArg("tests/hwp5/icc-rejection-guard.test.mjs");
    hwp5_observation_tests.step.dependOn(b.getInstallStep());
    hwp5_observation_tests.has_side_effects = true;
    audit.dependOn(&hwp5_observation_tests.step);
    const hwp5_observation_step = b.step("hwp5-observation-audit", "Test independent HWP5 observations and oracle failure guards");
    hwp5_observation_step.dependOn(&hwp5_observation_tests.step);
    const hwpx_text_tests = b.addSystemCommand(&.{ "node", "tools/run-public-tests.mjs", "hwpx", "tests/hwpx/text-reader.test.mjs", "tests/hwpx/canvas-preview.test.mjs", "tests/hwpx/editor.test.mjs", "tests/hwpx/formula-editor.test.mjs", "tests/hwpx/note-editor.test.mjs", "tests/hwpx/anchor-editor.test.mjs", "tests/hwpx/header-footer-editor.test.mjs", "tests/hwpx/object-boundary-editor.test.mjs", "tests/hwpx/history-editor.test.mjs", "tests/hwpx/structure-editor.test.mjs" });
    if (b.graph.environ_map.get("HWPJS_TEST_WASM") == null) {
        installedArtifactEnvironment(hwpx_text_tests, "HWPJS_TEST_WASM", "hwpjs.wasm");
    }
    hwpx_text_tests.addArg("tests/hwpx/structure-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-nested-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ole-anchor-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-mark-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/retained-space-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-space-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-click-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/oracle-process.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-boundary-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-crossing-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-source-extension-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-group-prepend-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-current-flow-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-text-spans.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-paper-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-layout-status.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/visible-page-status.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-status-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-ribbon-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-ribbon-browser.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-ribbon-scroll.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/edit-audit-options.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-keyboard.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-mnemonic.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-mnemonic-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-browser-target.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-save-shortcuts.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/fixture-request-lifetime.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/file-input-repeat.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/browser-network-witness.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/anchor-empty-run-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-command-registry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-disclosures.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-popup-layer.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-save.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-wiring.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-menu-gate-registration.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/structure-error-message.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/anchor-split-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-collision-footprint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-reference-boxes.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-row-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-reference-boxes.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/next-text-row.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-alignment.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-pagination.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-measurement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-position.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-width.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-source-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-page-reservation.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-caption-page-projection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-paragraph-paper-bounds.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-table-page-placement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-table-paragraph-measurement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-page-horizontal-placement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-page-anchor-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-body-flow-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-column-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-picture-effective-alignment.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-picture-alignment-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-picture-split-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/anchored-split-query.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/single-picture-text-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-cell-reference-box.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-vertical-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/caption-no-wrap.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/caption-squeeze-row.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/automatic-number-sites.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-text-snapshot.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-column-roundtrip.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-roundtrip-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/edit-capability-inventory.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/capability-inventory-scope.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/corpus-files.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/corpus-audit-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-edit-counts.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-edit-inventory.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-diagonal-prefix.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-diagonal-splice.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ellipse-anchor-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/polygon-anchor-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/bookmark-retention-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/memo-label.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-prefix-oracle-routing.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/unmatched-prefix-witness.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-field-prefix.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/plain-prefix-empty-run.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/unknown-object-anchor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/unknown-object-anchor-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-numeric-input-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/merged-sum-input-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cascaded-sum-input-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/nested-sum-input-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/below-sum-input-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/below-sum-sequence.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/numeric-package-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/oracle-process-async.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/plain-fixture-audit-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-field-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/title-field-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-field-audit-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/memo-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/memo-label-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/direct-bookmark-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/form-source-anchor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/form-source-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/form-source-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-state-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-state-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-proxy-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-source-size-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-inline-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-proxy-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-canvas-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/checkbox-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/form-source-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/polygon-anchor-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ellipse-anchor-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-diagonal-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/prefix-oracle-target.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/created-cell-xml.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-flow-edge-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-wrap-body-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-picture-scope.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-table-host-anchors.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/single-inline-table-host.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-table-split-body.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-table-split-placement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-source-validation.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/positioned-page-row.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/terminal-picture-row.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reserved-body-row.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reserved-picture-page-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-paragraph-page-fragment.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/captioned-picture-worker-roundtrip.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-caption-worker-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/source-table-row-horizontals.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-column-width-plan.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-column-width-browser-guards.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/source-row-table-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/caption-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-body-composition.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/section-object-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/section-object-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/section-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-instances.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-object-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-object-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-inline-picture-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-restricted-placement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-fragment-alignment.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-fragment-alignment-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/layout-source-font-height.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/repeated-picture-layers.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-caption-page-fit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-paragraph-page-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-object-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-selected-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-source-ownership.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declarations-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declarations-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-field-declarations.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/wasm-module-loader.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/wasm-runtime-parity.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/preview-wasm-compression.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/shared-wasm-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declaration-pages.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declaration-selection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declaration-composition.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declaration-worker-composition.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-declaration-table-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-area-worker-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-picture-reservation-check.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-caption-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-anchor-coverage.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-wrap-page-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-caption-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/captioned-picture-body.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-result-paragraphs.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-display-batch-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-display-batch-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-result-paragraph-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/created-cell-softline-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/created-source-table-host.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/created-source-scene-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/source-table-control-coverage.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/numeric-input-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/numeric-exact-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/grouped-integer-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/underline-ranges.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/strike-source-evidence.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/strike-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/strike-abi.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/strike-unknown.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/prefix-edit-probe.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/content-window.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-window-plan.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-window-plan-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-dependencies.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-projection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-source-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-object-scope.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-picture-line-scope.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/window-formula-scope.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/edit-window-objects-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-window-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/edit-window-canvas-input.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/large-edit-window-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-hiding-retention.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-anchor-retention.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-source-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-source-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-owner-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-content-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/large-connector-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-rendering-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-placement-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/composition-anchor-retention.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/switch-anchor-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/switch-anchor-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/switch-anchor-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-current-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-baseline-parity.test.mjs");
    hwpx_text_tests.addArg("tests/wasm/export-parity.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-current-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-current-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-string-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-string-api-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-text-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-text-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-rich-text-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-rich-text-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-rich-text-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-rich-text-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-rich-text-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-abi.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-requests.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-resources.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-display-renderer.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-data.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-data-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-value-scale.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-bar-primitives.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-line-primitives.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-line-values.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-line-clip.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-cartesian-data.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-preview-status.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-scatter-data.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-circular-data.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-scatter-preview.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-settings-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-marker-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-pie-preview.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-of-pie-data.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-of-pie-primitives.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-preview-inventory.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-gate-registration.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-preview-title.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-title-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-inline.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-location-control.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-blank-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-edit-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-mixed-current-values.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-of-pie-multi-series.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-pie-multi-series.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-empty-circular.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-page-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-query-readiness.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-rich-text-read.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-stock-extra-series.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-stock-gaps.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-label.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-table.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-grid.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-batch.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-batch-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-drafts.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-point-batch-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-reference-probe-mode.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-role-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-shared-representation.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-bar-3d.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-pie-3d.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-stock-data.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-order.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-stock-primitives.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-stock-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-curve-paths.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-curve-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-bar-segments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-bar-spacing.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-percent-normalization.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-bar-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-preview-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-preview-text-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-preview-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-text-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-text-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-series-text-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-ole-policy-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-ole-policy-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-ole-policy-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-ole-policy-password-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/large-refusal-samples-retention.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/large-cross-paragraph-field-fragments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/large-reference-empty-field.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/large-reference-empty-field-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-prefix-refusal.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/headerfooter-split-order.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/split-projection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/tab-split-independent.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-split-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-average-split-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-average-split-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/query-parity-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/guarded-query-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-edge.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-splice.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-result-corpus-audit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-result-encrypted-audit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/specialized-audit-output.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/specialized-module-reuse.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-link-readonly-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-targets.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-text-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-result-exterior.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-formula-dependency-preservation.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/created-table-formula-host.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/manual-result-oracle-section.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/chart-text-census.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-outside-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-outside-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/selection-edit-query-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-exterior-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-first-anchor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/column-page-split.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/specialized-prefix-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/header-footer-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/header-footer-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/merge-projection.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/strike-unknown.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-field-sources.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/automatic-number-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/prefix-oracle-mismatch.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/test-selection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-multiline-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-prefix-topology.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/automatic-number-text.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-row-bands.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-page-plan.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-page-fragments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/nested-table-page-body.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/nested-floating-cell-pictures.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-page-anchor-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-placement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/floating-table-body-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/block-table-host-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/below-host-floating-table-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/below-host-floating-table-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-boundary-hit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-text-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-sources.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/file-input-events.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/fixture-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/fixture-response.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-stroke-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-geometry-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/arrow-reference-dimensions.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/arrow-head-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/arrow-head-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/decorated-line-plan.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/decorated-line-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/decorated-line-bounds.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-reference-path.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/connector-reference-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-geometry-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-stroke-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-format.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/document-format-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-selection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/formula-definition-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-worker-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-content-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-cell-page-cuts.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/line-draft.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-settings.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-format-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-break-settings.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/protection-clone-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-tab-reference-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-spacing-step.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/host-preservation-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-prefix-corpus-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-empty-field-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-header-body-anchor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-number-restart-anchor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-note-prefix-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-linebreak-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-audit-coordinates.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/worker-wasm-freshness.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-resources.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-crop-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-inline.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-size-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-size-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-dimension-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-layout-cache-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/block-table-flow-anchors.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/block-table-page-control.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/empty-paragraph-style.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-row-split-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/residual-cell-page-flow.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/residual-cell-picture.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/residual-cell-floating-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/hanging-paragraph-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-variant-fill-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-variant-fill-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-background-bytes.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-background-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-background-resources.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-background-requests.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-background-targets.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-image-fill.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-image-tone.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-image-tone-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-source-failure.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/page-audit-state.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/noori-page-source-diagnostics.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/opaque-table-preview.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/noori-html-picture-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/layout-text-page-comparison.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/text-page-fit.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/paragraph-before-page.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/normalized-corpus-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/design-criteria-cached-lines.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/measured-font-width.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/hft-hangul-width.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/single-section-controlled-owner.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/inline-object-page-fit.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/hancom-line-symbol.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/inline-table-host-leading.test.mjs");

    hwpx_text_tests.addArg("tests/hwpx/picture-resize-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-resize-ownership.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-dimension-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-protection-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-hit-test.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-click-selection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-size-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-resize-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-resize-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-drag-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-size-canvas-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-size-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/worker-fixtures.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/worker-reopen-projection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-alignment-history-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/anchor-audit-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/structure-corpus-audit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/canvas-composition.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-boundary-hit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/master-id-structure.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-format-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-property-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-size-step.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-underline-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-underline-color.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-text-color.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-font-references.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-font-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-text-color-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-text-color-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-shade-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-shade-fields.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-shade-metadata.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/font-faces.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-args.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-name-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-batch.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-name-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-effect-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-outline-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-outline-fields.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-effect-fields.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-effect-metadata.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/named-font-replacement-corpus.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-name-protected.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-name-batch.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/named-font-text.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-property-text.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-property-replacement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-property-replacement-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/named-font-text-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-property-text-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-typing-properties.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/history-selection.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/history-revisions.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-property-replacement-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/session-memory.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/wasm-memory-pointer.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-inventory.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/character-font-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-underline-color-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/underline-color-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-underlines.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-underline-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-strike-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/underline-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/strike-style.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-property-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-range-batch.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/paragraph-replace.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/character-range-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwp5/paragraph-selection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-margin-fixture-evidence.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-negative-offset-evidence.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/mixed-object-host-evidence.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/mixed-inline-table-policy.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-text-bindings.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-text-requested.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-text-requested-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/grouped-drawing-source.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-group-world-offset.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/grouped-picture-page.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/grouped-layout-status.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/fill-brushes-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/gradient-step-position.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-text-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-placement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-content-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-cell-height-request.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-height-layout-retry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/exam-canvas-roundtrip.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-display-switch-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-switch-format-refusal.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-switch-percent-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/paragraph-switch-units-audit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-page-projection.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-column-context.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-outline-paint.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-draft.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-axis-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-hit-priority.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-quad-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-page-evidence.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-picture-paragraph-measurement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/report-section-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/securities-floating-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/footer-floating-cell-edit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/cell-logical-picture-column.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-overlay-pictures.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ellipse-sources-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ellipse-sources-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ellipse-rendering-geometry.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/ellipse-body-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/pcx-decoder-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-bitmap-decoder.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/floating-table-picture-groups.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/retained-margin-source-roundtrip.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/drawing-caption-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-vertical-flow-reservation.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/password.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/password-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/password-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-drawing-axis.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-body-bindings.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-source-body-tables.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/source-body-note-table-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-owned-source-table-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-source-table-browser-arguments.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/source-text-roundtrip-target.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-flow-context.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/note-shapes-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-cell-column-measurement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/metadata-only-run-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/metadata-only-run-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-exterior-inline-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/nested-field-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/nested-field-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/container-field-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/container-field-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/container-field-audit-boundary.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-end-exterior-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/regulatory-formula-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/regulatory-formula-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-default-gate.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/markpen-display-axis.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/markpen-source-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/markpen-source-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/automatic-number-display-snapshot.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/automatic-number-worker-snapshot.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-owners-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-owner-batch-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-owners-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/picture-owners-history.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/reference-prefix-query-audit.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/run-markpen-source-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/section-metadata-input-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/section-metadata-canvas.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/runless-paragraph-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/table-creation-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-range-capability.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/bookmark-field-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/dutmal-anchor-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-string-source-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/inline-string-source-reference.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/dutmal-text-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-script-editor.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-sources-wire.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-script-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-edit-state.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-controls.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-reference-census.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-reference-probe.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-measurement-counts.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-synthetic-layout.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-snapshot.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-sites.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-renderer-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-font-measure.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-engine.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-render-content.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-styles.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-position-probe.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/equation-position-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/dutmal-text-worker.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/dutmal-sites.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-label-display.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-mode-continuity.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/opaque-host-field-scope.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-boundary-replacement.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/current-field-boundary-api.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/public-field-title-format.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/field-title-save-oracle.test.mjs");
    hwpx_text_tests.addArg("tests/hwpx/empty-wasm-buffer.test.mjs");
    hwpx_text_tests.step.dependOn(b.getInstallStep());
    hwpx_text_tests.has_side_effects = true;
    audit.dependOn(&hwpx_text_tests.step);
    const hwpx_text_step = b.step("hwpx-text-audit", "Test public HWPX section event transport");
    hwpx_text_step.dependOn(&hwpx_text_tests.step);
    for ([_][]const u8{
        "tools/column-group-extension-audit.mjs",
        "tools/column-repeat-extension-audit.mjs",
        "tools/column-extension-worker-audit.mjs",
        "tools/column-two-groups-audit.mjs",
    }) |script| {
        const column_audit = b.addSystemCommand(&.{ "node", script });
        column_audit.addArtifactArg(wasm);
        column_audit.step.dependOn(b.getInstallStep());
        column_audit.has_side_effects = true;
        hwpx_text_step.dependOn(&column_audit.step);
        audit.dependOn(&column_audit.step);
    }
    const note_number_oracle = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/note-number-links.test.mjs" });
    audit.dependOn(&note_number_oracle.step);
    audit.dependOn(&mutations.step);
    audit.dependOn(core_test_step);
    audit.dependOn(compare_step);
    const wmf_framing_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/wmf-framing-evidence.test.mjs" });
    audit.dependOn(&wmf_framing_tests.step);
    const png_post_iend_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/png-post-iend-evidence.test.mjs" });
    audit.dependOn(&png_post_iend_tests.step);
    const chart_fixture = b.addSystemCommand(&.{ "node", "tests/hwp5/chart-observed-fixture.mjs" });
    // Recheck the corpus and JS oracle on every invocation, not a stale
    // captured stdout result whose external read dependencies are invisible.
    chart_fixture.has_side_effects = true;
    chart_fixture.step.dependOn(b.getInstallStep());
    const chart_ownership_module = b.createModule(.{
        .root_source_file = b.path("tests/hwp5/chart-observed-ownership.zig"),
        .target = target,
        .optimize = optimize,
    });
    chart_ownership_module.addImport("hwpjs", core);
    chart_ownership_module.addImport("chart_fixture", b.createModule(.{
        .root_source_file = chart_fixture.captureStdOut(.{ .basename = "chart-fixture.zig" }),
        .target = target,
        .optimize = optimize,
    }));
    const chart_ownership = b.addRunArtifact(b.addTest(.{ .root_module = chart_ownership_module }));
    const chart_ownership_step = b.step("chart-ownership-audit", "Verify selected Contents ownership using a hash-pinned corpus fixture");
    chart_ownership_step.dependOn(&chart_ownership.step);
    const chart_fixture_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/chart-native-fixture-module.test.mjs" });
    chart_ownership_step.dependOn(&chart_fixture_tests.step);
    audit.dependOn(chart_ownership_step);
    const wmf_fixture = b.addSystemCommand(&.{ "node", "tests/hwp5/wmf-contents-fixture.mjs" });
    wmf_fixture.has_side_effects = true;
    wmf_fixture.step.dependOn(b.getInstallStep());
    const wmf_ownership_module = b.createModule(.{
        .root_source_file = b.path("tests/hwp5/wmf-contents-ownership.zig"),
        .target = target,
        .optimize = optimize,
    });
    wmf_ownership_module.addImport("hwpjs", core);
    wmf_ownership_module.addImport("wmf_fixture", b.createModule(.{
        .root_source_file = wmf_fixture.captureStdOut(.{ .basename = "wmf-fixture.zig" }),
        .target = target,
        .optimize = optimize,
    }));
    const wmf_ownership = b.addRunArtifact(b.addTest(.{ .root_module = wmf_ownership_module }));
    const wmf_ownership_step = b.step("wmf-contents-audit", "Verify the HWP OLE placeable WMF Contents header");
    wmf_ownership_step.dependOn(&wmf_ownership.step);
    audit.dependOn(wmf_ownership_step);
    const icc_registry_tests = b.addSystemCommand(&.{ "node", "--test", "tools/icc-registry/csv.test.mjs", "tools/icc-registry/download.test.mjs", "tools/icc-registry/snapshot.test.mjs", "tools/icc-registry/generate.test.mjs" });
    icc_registry_tests.step.dependOn(&icc_registry_check.step);
    const icc_registry_audit = b.step("icc-registry-audit", "Verify offline ICC registry snapshot and generation contracts");
    icc_registry_audit.dependOn(&icc_registry_tests.step);
    audit.dependOn(icc_registry_audit);

    const line_cache_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/line-cache-evidence.test.mjs", "tests/hwp5/line-cache-coordinate-evidence.test.mjs" });
    const line_cache_survey = b.addSystemCommand(&.{ "node", "tests/hwp5/line-cache-survey.mjs" });
    line_cache_survey.step.dependOn(b.getInstallStep());
    const line_cache_audit = b.step("line-cache-audit", "Verify merged paragraph line-cache evidence and malformed-input tests");
    line_cache_audit.dependOn(&line_cache_tests.step);
    line_cache_audit.dependOn(&line_cache_survey.step);
    audit.dependOn(line_cache_audit);

    const preview_image_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/preview-image-evidence.test.mjs" });
    preview_image_tests.step.dependOn(b.getInstallStep());
    const preview_image_survey = b.addSystemCommand(&.{ "node", "tests/hwp5/preview-image-survey.mjs" });
    preview_image_survey.step.dependOn(b.getInstallStep());
    const preview_image_audit = b.step("preview-image-audit", "Read-only PrvImage corpus evidence and adversarial survey tests");
    preview_image_audit.dependOn(&preview_image_tests.step);
    preview_image_audit.dependOn(&preview_image_survey.step);
    audit.dependOn(preview_image_audit);
    const doc_options_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/doc-options-evidence.test.mjs", "tests/hwp5/hwp-corpus-evidence.test.mjs" });
    doc_options_tests.step.dependOn(b.getInstallStep());
    const doc_options_survey = b.addSystemCommand(&.{ "node", "tests/hwp5/doc-options-survey.mjs" });
    doc_options_survey.step.dependOn(b.getInstallStep());
    const doc_options_audit = b.step("doc-options-audit", "Read-only DocOptions corpus evidence and malformed snapshot tests");
    doc_options_audit.dependOn(&doc_options_tests.step);
    doc_options_audit.dependOn(&doc_options_survey.step);
    audit.dependOn(doc_options_audit);

    const history_xml_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/history-xml-query.test.mjs" });
    audit.dependOn(&history_xml_tests.step);
    const history_xml_survey = b.addSystemCommand(&.{ "node", "tests/hwp5/history-xml-survey.mjs" });
    history_xml_survey.step.dependOn(b.getInstallStep());
    const history_xml_audit = b.step("history-xml-audit", "Read-only history XML evidence (requires xmllint; not a product XML parser)");
    history_xml_audit.dependOn(&history_xml_tests.step);
    history_xml_audit.dependOn(&history_xml_survey.step);

    const hwp_probe = b.addExecutable(.{
        .name = "hwp5-probe",
        .root_module = b.createModule(.{
            .root_source_file = b.path("tests/hwp5/probe.zig"),
            .target = wasm.root_module.resolved_target.?,
            .optimize = optimize,
        }),
    });
    hwp_probe.root_module.addImport("hwpjs", b.createModule(.{
        .root_source_file = b.path("src/root.zig"),
        .target = wasm.root_module.resolved_target.?,
        .optimize = optimize,
    }));
    hwp_probe.entry = .disabled;
    hwp_probe.step.dependOn(&icc_registry_check.step);
    hwp_probe.rdynamic = true;
    const install_hwp_probe = b.addInstallArtifact(hwp_probe, .{});
    // Full HWP5 discovery includes independent probe-backed corpus checks.
    editor_api_tests.step.dependOn(&install_hwp_probe.step);
    if (b.graph.environ_map.get("HWPJS_TEST_HWP5_PROBE") == null) {
        installedArtifactEnvironment(editor_api_tests, "HWPJS_TEST_HWP5_PROBE", "hwp5-probe.wasm");
    }
    const hwp_check = b.addSystemCommand(&.{ "node", "tests/hwp5/audit.mjs" });
    hwp_check.step.dependOn(&note_number_oracle.step);
    const drawing_evidence_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/drawing-section-evidence.test.mjs", "tests/hwp5/ole-paired-evidence.test.mjs" });
    hwp_check.step.dependOn(&drawing_evidence_tests.step);
    hwp_check.addArtifactArg(hwp_probe);
    hwp_check.step.dependOn(b.getInstallStep());
    b.step("hwp5-audit", "Verify HWP5 foundation in WASM against independent byte oracles").dependOn(&hwp_check.step);
    audit.dependOn(&hwp_check.step);

    const emf_corpus_tests = b.addSystemCommand(&.{ "node", "--test", "tests/hwp5/emf-corpus.test.mjs", "tests/hwp5/emf-corpus-artifacts.test.mjs" });
    installedArtifactEnvironment(emf_corpus_tests, "HWPJS_TEST_WASM", "hwpjs.wasm");
    installedArtifactEnvironment(emf_corpus_tests, "HWPJS_TEST_HWP5_PROBE", "hwp5-probe.wasm");
    emf_corpus_tests.step.dependOn(b.getInstallStep());
    emf_corpus_tests.step.dependOn(&install_hwp_probe.step);
    const emf_corpus_survey = b.addSystemCommand(&.{ "node", "tests/hwp5/emf-corpus-survey.mjs" });
    emf_corpus_survey.addArtifactArg(wasm);
    emf_corpus_survey.addArtifactArg(hwp_probe);
    const emf_corpus_audit = b.step("emf-corpus-audit", "Extract HWP BinData and validate embedded EMF with record coverage evidence");
    emf_corpus_audit.dependOn(&emf_corpus_tests.step);
    emf_corpus_audit.dependOn(&emf_corpus_survey.step);
    audit.dependOn(emf_corpus_audit);
}

// Installation paths are resolved by the 0.17 executor, after configuration.
// Pass the lazy path as an argument rather than guessing --prefix/--bin-dir.
fn installedArtifactEnvironment(run: *std.Build.Step.Run, key: []const u8, basename: []const u8) void {
    const b = run.step.owner;
    const path = b.graph.path(.install_bin, basename);
    path.addStepDependencies(&run.step);
    run.argv.insertSlice(b.allocator, 0, &.{
        .{ .bytes = "node" },
        .{ .lazy_path = .{ .prefix = "", .suffix = "", .lazy_path = b.path("tools/run-with-artifact-env.mjs"), .make_absolute = true } },
        .{ .bytes = key },
        .{ .lazy_path = .{ .prefix = "", .suffix = "", .lazy_path = path, .make_absolute = true } },
    }) catch @panic("OOM");
}
