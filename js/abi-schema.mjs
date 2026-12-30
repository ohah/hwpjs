// Authoritative ABI schema. tools/generate-abi.mjs derives the Zig declarations.
// Breaking changes require a version bump and an independently pinned contract test.
export const ABI_VERSION = 6;
// Optional independent readonly owner; never part of required ABI6/editor surface.
export const HWP5_DOCUMENT_TEXT_READ_FUNCTIONS = Object.freeze([
  'hwp5_read_open',
  'hwp5_read_close',
  'hwp5_read_document_text_snapshot',
  'hwp5_read_document_text_anchor',
  'hwp5_read_document_text_selection',
  'hwp5_read_document_text_read_binding',
  'hwp5_read_output_ptr',
  'hwp5_read_output_len',
  'hwp5_read_output_free',
  'hwp5_read_error_ptr',
  'hwp5_read_error_len',
]);

// Optional generated-table grid command codes, shared by both format adapters.
export const CREATED_TABLE_GRID_ACTION = Object.freeze({
  insert_row: 0,
  delete_row: 1,
  insert_column: 2,
  delete_column: 3,
  insert_row_before: 4,
  insert_column_before: 5,
});
// Additive, optional experimental surface; old CFB/read-only consumers remain valid.
export const EXPERIMENTAL_EDITOR_FUNCTIONS = Object.freeze([
  'hwp5_edit_open',
  'hwp5_edit_close',
  'hwp5_edit_section_count',
  'hwp5_edit_paragraph_count',
  'hwp5_edit_char_shape_count',
  'hwp5_edit_copy_text',
  'hwp5_edit_splice',
  'hwp5_edit_format',
  'hwp5_edit_save',
  'hwp5_edit_output_ptr',
  'hwp5_edit_output_len',
  'hwp5_edit_output_free',
  'hwp5_edit_reflow',
]);
// Optional Native control-aware section batch; plain endpoint is unchanged.
export const HWPX_CONTROL_TEXT_READ_FUNCTIONS = Object.freeze([
  'hwpx_edit_paragraph_control_text_snapshot',
  'hwpx_edit_paragraph_control_text_snapshot_current',
  'hwpx_edit_control_text_read_identity',
]);
// Optional existing HWP5 chart reads. u32 values normalize to Wasm i32.
// Names are derived from this signature map, never maintained as a second list.
export const HWP5_CHART_READ_PROFILE_VERSION = 1;
export const HWP5_CHART_READ_ABI = Object.freeze({
  hwp5_edit_chart_display_profile_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_candidates: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_display: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_CHART_READ_FUNCTIONS = Object.freeze(Object.keys(HWP5_CHART_READ_ABI));
// Optional ordinary-only H5 text transactions; not REQUIRED_FUNCTIONS or UI activation.
export const HWP5_TEXT_TRANSACTION_FUNCTIONS = Object.freeze([
  'hwp5_edit_text_transaction_capabilities',
  'hwp5_edit_query_text_transaction',
  'hwp5_edit_apply_text_transaction',
]);
// Optional ordinary-only HWPX text transactions; ABI6 required surface is unchanged.
export const HWPX_TEXT_TRANSACTION_FUNCTIONS = Object.freeze([
  'hwpx_edit_text_transaction_capabilities',
  'hwpx_edit_query_text_transaction',
  'hwpx_edit_apply_text_transaction',
]);
// Optional read-only HWP5 named field inventory.
export const HWP5_NAMED_FIELDS_FUNCTIONS = Object.freeze(['hwp5_edit_named_fields']);
// Optional read-only source-section field inventory.
export const HWPX_NAMED_FIELDS_FUNCTIONS = Object.freeze(['hwpx_edit_named_fields']);
export const HWPX_NAMED_FIELD_PARAMETERS_FUNCTIONS = Object.freeze([
  'hwpx_edit_named_field_parameters',
  'hwpx_edit_set_named_field_parameters',
]);
export const HWPX_NAMED_FIELD_CREATE_FUNCTIONS = Object.freeze(['hwpx_edit_create_named_field']);
export const HWPX_NAMED_FIELD_RENAME_FUNCTIONS = Object.freeze(['hwpx_edit_rename_named_field']);
// Optional HWPX source-body insertion; required ABI and version are unchanged.
export const HWPX_DOCUMENT_INSERT_FUNCTIONS = Object.freeze([
  'hwpx_edit_document_insert_capabilities',
  'hwpx_edit_insert_document',
]);
// Optional HWPX source-table merge uses the document insertion binding export.
export const HWPX_SOURCE_TABLE_CELL_MERGE_FUNCTIONS = Object.freeze([
  'hwpx_edit_document_insert_capabilities',
  'hwpx_edit_merge_source_table_cells',
]);
// Optional source-cell subdivision retains the existing session/revision/serial ticket.
export const HWP5_SOURCE_TABLE_CELL_SPLIT_FUNCTIONS = Object.freeze([
  'hwp5_edit_source_table_cell_split_capabilities',
  'hwp5_edit_split_source_table_cells',
]);
export const HWPX_SOURCE_TABLE_CELL_SPLIT_FUNCTIONS = Object.freeze([
  'hwpx_edit_document_insert_capabilities',
  'hwpx_edit_split_source_table_cells',
]);
// Optional HWPX provenance; intentionally not part of REQUIRED_FUNCTIONS.
export const HWPX_DOCUMENT_PROVENANCE_FUNCTIONS = Object.freeze(['hwpx_edit_document_provenance']);
export const DOCUMENT = Object.freeze({
  header_bytes: 8,
  node_bytes: 56,
  parent: 0,
  kind: 4,
  name_len: 8,
  content_len: 12,
  state: 16,
  reserved: 20,
  created: 24,
  modified: 32,
  clsid: 40,
});
export const FIELD = Object.freeze({ name: 0, path: 1, content: 2, clsid: 3 });
export const VALUE = Object.freeze({
  kind: 0,
  color: 1,
  left: 2,
  right: 3,
  child: 4,
  state: 5,
  created: 6,
  modified: 7,
  start: 8,
  size: 9,
  uses_fat: 10,
  has_content: 11,
});
export const REQUIRED_FUNCTIONS = Object.freeze([
  'hwpjs_abi_version',
  'cfb_alloc',
  'cfb_free',
  'cfb_open',
  'cfb_open_strict',
  'cfb_find_exact',
  'cfb_write',
  'cfb_document',
  'cfb_output_ptr',
  'cfb_output_len',
  'cfb_output_free',
  'cfb_close',
  'cfb_error_ptr',
  'cfb_error_len',
  'cfb_error_code_ptr',
  'cfb_error_code_len',
  'cfb_count',
  'cfb_find',
  'cfb_find_snapshot',
  'cfb_field_ptr',
  'cfb_field_len',
  'cfb_value',
  'cfb_sector_count',
  'cfb_raw_ptr',
  'cfb_raw_len',
  'hwp5_text_read',
  'hwp5_text_ptr',
  'hwp5_text_len',
  'hwp5_text_free',
]);

// Optional HWPX creation-profile query; ABI6 required exports remain unchanged.
export const HWPX_CHART_CREATE_PROFILE_FUNCTIONS = Object.freeze([
  'hwpx_edit_chart_create_profile_version',
  'hwpx_edit_inline_object_placement_version',
  'hwpx_edit_inline_object_owner',
]);

// Optional combination-creation query independent of the single-family profile.
export const HWPX_CHART_CREATE_COMBO_ABI = Object.freeze({
  hwpx_edit_chart_create_combo_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
});

// Optional title when creating an HWPX chart.
export const HWPX_CHART_CREATE_TITLE_ABI = Object.freeze({
  hwpx_edit_chart_create_title_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_CHART_CREATE_TITLE_ABI = Object.freeze({
  hwp5_edit_chart_create_title_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
});

// Optional explicit HWP5 authoring profile. ABI6 required exports are unchanged.
export const HWP5_CHART_CREATE_ABI = Object.freeze({
  hwp5_edit_chart_create_profile_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_create_preview: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_create_chart_current: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_CHART_CREATE_COMBO_ABI = Object.freeze({
  hwp5_edit_chart_create_combo_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_CHART_CREATE_FUNCTIONS = Object.freeze(Object.keys(HWP5_CHART_CREATE_ABI));

// Optional HWP5 fixed-shape literal editor. Does not enable a qualified artifact.
export const HWP5_CHART_LITERAL_EDIT_PROFILE_VERSION = 1;
export const HWP5_CHART_LITERAL_EDIT_ABI = Object.freeze({
  hwp5_edit_chart_literal_edit_profile_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_literal_edit_lease: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_literal_edit_preview: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_literal_edit_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_CHART_LITERAL_EDIT_FUNCTIONS = Object.freeze(
  Object.keys(HWP5_CHART_LITERAL_EDIT_ABI),
);

export const LIVE_IMAGE_INSERT_ABI = Object.freeze({
  hwp5_edit_image_insert_version: { params: [], results: ['i32'] },
  hwp5_edit_cell_image_insert_version: { params: [], results: ['i32'] },
  hwp5_edit_created_cell_image_insert_version: { params: [], results: ['i32'] },
  hwp5_edit_insert_image_current: {
    params: ['i32', 'i32', 'i32', 'i32', 'i32', 'i32'],
    results: ['i32'],
  },
  hwpx_edit_image_insert_version: { params: [], results: ['i32'] },
  hwpx_edit_cell_image_insert_version: { params: [], results: ['i32'] },
  hwpx_edit_created_cell_image_insert_version: { params: [], results: ['i32'] },
  hwpx_edit_insert_image: { params: ['i32', 'i32', 'i32', 'i32'], results: ['i32'] },
});

// Optional current-picture resource replacement; required ABI6 stays unchanged.
export const LIVE_PICTURE_REPLACEMENT_ABI = Object.freeze({
  hwp5_edit_picture_replace_version: { params: [], results: ['i32'] },
  hwp5_edit_picture_replace_owner: { params: ['i32', 'i32'], results: ['i32'] },
  hwp5_edit_replace_picture: { params: ['i32', 'i32', 'i32', 'i32'], results: ['i32'] },
  hwpx_edit_picture_replace_version: { params: [], results: ['i32'] },
  hwpx_edit_picture_replace_owner: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_replace_picture: { params: ['i32', 'i32', 'i32', 'i32'], results: ['i32'] },
});

// Optional generated-cell properties. Existing ABI6 signatures remain unchanged.
export const CREATED_CELL_PROPERTIES_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_created_cell_properties_version`, { params: [], results: ['i32'] }],
      [`${prefix}_created_cell_properties_ticket`, { params: [], results: ['i32'] }],
      [`${prefix}_created_cell_properties_projection`, { params: [], results: ['i32'] }],
      [`${prefix}_set_created_cell_properties`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Optional generated-cell diagonals reuse the ordinary properties transaction.
export const CREATED_CELL_DIAGONAL_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].map((prefix) => [
      `${prefix}_created_cell_diagonal_write_version`,
      { params: [], results: ['i32'] },
    ]),
  ),
);

// Additive optional generated-cell alignment; ordinary properties stay version1.
export const CREATED_CELL_VERTICAL_ALIGNMENT_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_created_cell_vertical_alignment_write_version`, { params: [], results: ['i32'] }],
      [`${prefix}_created_cell_vertical_alignment_projection`, { params: [], results: ['i32'] }],
    ]),
  ),
);

// Optional generated cell insets. Selection and history remain Native-owned.
export const CREATED_CELL_INSETS_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_created_cell_insets_version`, { params: [], results: ['i32'] }],
      [`${prefix}_created_cell_insets_observe`, { params: ['i32', 'i32'], results: ['i32'] }],
      [`${prefix}_created_cell_insets_projection`, { params: [], results: ['i32'] }],
      [`${prefix}_set_created_cell_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Optional HWPX existing-node margins; no expansion of required ABI6 or geometry V1.
export const HWPX_OBJECT_BODY_FLOW_ABI = Object.freeze({
  hwpx_edit_object_body_flow_version: { params: [], results: ['i32'] },
  hwpx_edit_object_body_flow: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_set_object_body_flow: { params: ['i32', 'i32'], results: ['i32'] },
});

export const HWPX_HYPERLINK_EDIT_ABI = Object.freeze({
  hwpx_edit_hyperlink_version: { params: [], results: ['i32'] },
  hwpx_edit_locate_hyperlink: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_hyperlink_options: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_apply_hyperlink: { params: ['i32', 'i32'], results: ['i32'] },
});

export const HWPX_OBJECT_OUTER_MARGINS_ABI = Object.freeze({
  hwpx_edit_object_outer_margins_version: { params: [], results: ['i32'] },
  hwpx_edit_object_outer_margins: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_set_object_outer_margins: { params: ['i32', 'i32'], results: ['i32'] },
});

// Optional H5-only transport; never part of the required engine profile.
export const HWP5_WEB_HYPERLINK_ABI = Object.freeze({
  hwp5_edit_web_hyperlink_version: Object.freeze({ params: [], results: ['i32'] }),
  hwp5_edit_web_hyperlink: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
  hwp5_edit_web_hyperlink_at_selection: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
  hwp5_edit_retarget_web_hyperlink: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
  hwp5_edit_insert_web_hyperlink: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
});
export const HWP5_TEXTBOX_BODY_FLOW_ABI = Object.freeze({
  hwp5_edit_textbox_body_flow_version: Object.freeze({ params: [], results: ['i32'] }),
  hwp5_edit_textbox_body_flow: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
  hwp5_edit_set_textbox_body_flow: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
});

export const HWP5_OBJECT_OUTER_MARGINS_ABI = Object.freeze({
  hwp5_edit_object_outer_margins_version: Object.freeze({ params: [], results: ['i32'] }),
  hwp5_edit_object_outer_margins: Object.freeze({
    params: ['i32', 'i32', 'i32'],
    results: ['i32'],
  }),
  hwp5_edit_set_object_outer_margins: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
});

// Explicit observed-compact raw1 profile, not an extension of Square-v1.
export const HWP5_VERTICAL_OUTER_MARGINS_ABI = Object.freeze({
  hwp5_edit_vertical_outer_margins_version: Object.freeze({ params: [], results: ['i32'] }),
  hwp5_edit_vertical_outer_margins: Object.freeze({
    params: ['i32', 'i32', 'i32'],
    results: ['i32'],
  }),
  hwp5_edit_set_vertical_outer_margins: Object.freeze({ params: ['i32', 'i32'], results: ['i32'] }),
});

// Optional original physical-cell alignment; required ABI6 remains unchanged.
export const ORIGINAL_CELL_VERTICAL_ALIGNMENT_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_original_cell_vertical_alignment_version`, { params: [], results: ['i32'] }],
      [`${prefix}_original_cell_vertical_alignment`, { params: ['i32', 'i32'], results: ['i32'] }],
      [
        `${prefix}_set_original_cell_vertical_alignment`,
        { params: ['i32', 'i32'], results: ['i32'] },
      ],
    ]),
  ),
);

// Optional original-cell block alignment; single v1 and required ABI6 stay intact.
export const ORIGINAL_CELL_VERTICAL_ALIGNMENT_BATCH_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [
        `${prefix}_original_cell_vertical_alignment_batch_version`,
        { params: [], results: ['i32'] },
      ],
      [
        `${prefix}_original_cell_vertical_alignment_batch`,
        { params: ['i32', 'i32'], results: ['i32'] },
      ],
      [
        `${prefix}_set_original_cell_vertical_alignment_batch`,
        { params: ['i32', 'i32'], results: ['i32'] },
      ],
    ]),
  ),
);

// Optional exact fixed-point resize. Legacy picture size writers stay available.
export const PICTURE_ANCHORED_RESIZE_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_picture_resize_anchor_version`, { params: [], results: ['i32'] }],
      [`${prefix}_picture_resize_anchor_query`, { params: ['i32', 'i32'], results: ['i32'] }],
      [`${prefix}_picture_resize_anchor_set`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Original single source-cell insets; independently optional on ABI6.
export const ORIGINAL_CELL_INSETS_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_original_cell_insets_version`, { params: [], results: ['i32'] }],
      [`${prefix}_original_cell_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
      [`${prefix}_set_original_cell_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Original table default insets use their own optional ABI6 lease.
export const ORIGINAL_TABLE_DEFAULT_INSETS_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_original_table_default_insets_version`, { params: [], results: ['i32'] }],
      [`${prefix}_original_table_default_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
      [`${prefix}_set_original_table_default_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

export const CREATED_TABLE_DEFAULT_INSETS_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_created_table_default_insets_version`, { params: [], results: ['i32'] }],
      [`${prefix}_created_table_default_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
      [`${prefix}_set_created_table_default_insets`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Optional existing PAGE restart edit, schema1; no insertion or old ABI change.
export const PAGE_RESTART_EDIT_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_page_restart_capabilities`, { params: [], results: ['i32'] }],
      [`${prefix}_write_page_restart`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Optional Native-retained equation script lease. Ordinary ABI stays unchanged.
export const HWP5_EQUATION_SCRIPT_EDIT_ABI = Object.freeze({
  hwp5_edit_equation_script_edit_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_script_edit_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_script_edit_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_EQUATION_SCRIPT_EDIT_FUNCTIONS = Object.freeze(
  Object.keys(HWP5_EQUATION_SCRIPT_EDIT_ABI),
);

// Optional managed HWPX chart-series structure editing.
export const HWPX_CHART_SERIES_STRUCTURE_ABI = Object.freeze({
  hwpx_edit_chart_series_structure_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_structure_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_structure_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_structure_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_CHART_SERIES_STRUCTURE_FUNCTIONS = Object.freeze(
  Object.keys(HWPX_CHART_SERIES_STRUCTURE_ABI),
);

export const HWPX_CHART_SERIES_STRUCTURE_XY_ABI = Object.freeze({
  hwpx_edit_chart_series_structure_xy_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_structure_xy_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_CATEGORY_STRUCTURE_ABI = Object.freeze({
  hwpx_edit_chart_category_structure_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_category_structure_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_category_structure_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_category_structure_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_RIGHT_AXIS_BOUNDS_ABI = Object.freeze({
  hwpx_edit_chart_right_axis_bounds_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_right_axis_bounds_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_right_axis_bounds_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_right_axis_bounds_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_KIND_ABI = Object.freeze({
  hwpx_edit_chart_kind_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_kind_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_kind_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_kind_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_KIND_3D_ABI = Object.freeze({
  hwpx_edit_chart_kind_3d_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_kind_3d_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_kind_3d_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_kind_3d_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_BAR_DIRECTION_ABI = Object.freeze({
  hwpx_edit_chart_bar_direction_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_direction_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_direction_capture_v2: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_direction_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_direction_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_BAR_GROUPING_ABI = Object.freeze({
  hwpx_edit_chart_bar_grouping_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_grouping_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_grouping_capture_v2: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_grouping_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_bar_grouping_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_LINE_AREA_GROUPING_ABI = Object.freeze({
  hwpx_edit_chart_line_area_grouping_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_line_area_grouping_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_line_area_grouping_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_line_area_grouping_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_CHART_XY_POINT_ABI = Object.freeze({
  hwpx_edit_chart_xy_point_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_xy_point_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_xy_point_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_xy_point_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

// Optional, source-bound chart series editing.
export const HWP5_CHART_SERIES_STRUCTURE_ABI = Object.freeze({
  hwp5_edit_chart_series_structure_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_series_structure_discover: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_series_structure_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_series_structure_preview: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_series_structure_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_series_structure_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_CHART_SERIES_STRUCTURE_XY_ABI = Object.freeze({
  hwp5_edit_chart_series_structure_xy_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_CHART_CATEGORY_STRUCTURE_ABI = Object.freeze({
  hwp5_edit_chart_category_structure_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_category_structure_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_category_structure_preview: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_category_structure_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_category_structure_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

// Optional, source-bound chart object deletion.
export const HWP5_CHART_POINT_STRUCTURE_ABI = Object.freeze({
  hwp5_edit_chart_point_structure_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_point_structure_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_point_structure_preview: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_point_structure_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_point_structure_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

// Optional, source-bound chart object deletion.
export const HWP5_CHART_DELETE_ABI = Object.freeze({
  hwp5_edit_chart_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_chart_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_delete_chart: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_CHART_DELETE_FUNCTIONS = Object.freeze(Object.keys(HWP5_CHART_DELETE_ABI));

export const HWPX_CHART_DELETE_ABI = Object.freeze({
  hwpx_edit_chart_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_delete_chart: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_CHART_DELETE_FUNCTIONS = Object.freeze(Object.keys(HWPX_CHART_DELETE_ABI));

export const HWP5_PICTURE_DELETE_ABI = Object.freeze({
  hwp5_edit_picture_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_picture_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_delete_picture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_picture_delete_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_PICTURE_DELETE_ABI = Object.freeze({
  hwpx_edit_picture_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_picture_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_delete_picture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_picture_delete_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_DRAWING_DELETE_ABI = Object.freeze({
  hwpx_edit_drawing_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_delete_drawing: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_delete_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_TEXTBOX_INNER_INSETS_ABI = Object.freeze({
  hwp5_edit_textbox_inner_insets_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_textbox_inner_insets_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_set_textbox_inner_insets: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_textbox_inner_insets_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_TEXTBOX_INNER_INSETS_ABI = Object.freeze({
  hwpx_edit_textbox_inner_insets_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_textbox_inner_insets_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_set_textbox_inner_insets: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_textbox_inner_insets_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_EQUATION_DELETE_ABI = Object.freeze({
  hwpx_edit_equation_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_equation_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_delete_equation: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_equation_delete_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_TABLE_CAPTION_SIDE_ABI = Object.freeze({
  hwp5_edit_table_caption_side_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_table_caption_side_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_table_caption_side_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_table_caption_side_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_TABLE_CAPTION_LATERAL_ABI = Object.freeze({
  hwp5_edit_table_caption_lateral_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_table_caption_lateral_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_table_caption_lateral_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_table_caption_lateral_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_TABLE_CAPTION_SIDE_ABI = Object.freeze({
  hwpx_edit_table_caption_side_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_table_caption_side_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_table_caption_side_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_table_caption_side_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_TABLE_CAPTION_LATERAL_ABI = Object.freeze({
  hwpx_edit_table_caption_lateral_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_table_caption_lateral_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_table_caption_lateral_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_table_caption_lateral_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWPX_EQUATION_COLOR_ABI = Object.freeze({
  hwpx_edit_equation_color_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_equation_color_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_equation_color_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_equation_color_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_DRAWING_OUTLINE_COLOR_ABI = Object.freeze({
  hwpx_edit_drawing_outline_color_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_color_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_color_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_color_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_DRAWING_OUTLINE_WIDTH_ABI = Object.freeze({
  hwpx_edit_drawing_outline_width_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_width_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_width_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_width_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_DRAWING_OUTLINE_STYLE_ABI = Object.freeze({
  hwpx_edit_drawing_outline_style_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_style_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_style_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_outline_style_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_DRAWING_FILL_COLOR_ABI = Object.freeze({
  hwpx_edit_drawing_fill_color_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_fill_color_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_fill_color_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_drawing_fill_color_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_DRAWING_FILL_COLOR_ABI = Object.freeze({
  hwp5_edit_drawing_fill_color_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_fill_color_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_fill_color_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_fill_color_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_DRAWING_OUTLINE_COLOR_ABI = Object.freeze({
  hwp5_edit_drawing_outline_color_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_color_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_color_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_color_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_DRAWING_OUTLINE_WIDTH_ABI = Object.freeze({
  hwp5_edit_drawing_outline_width_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_width_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_width_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_width_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_DRAWING_OUTLINE_STYLE_ABI = Object.freeze({
  hwp5_edit_drawing_outline_style_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_style_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_style_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_outline_style_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_EQUATION_COLOR_ABI = Object.freeze({
  hwp5_edit_equation_color_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_color_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_color_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_color_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_EQUATION_DELETE_ABI = Object.freeze({
  hwp5_edit_equation_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_delete_equation: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_equation_delete_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_DRAWING_CONNECTOR_PATHS_ABI = Object.freeze({
  hwp5_edit_drawing_connector_paths: Object.freeze({
    params: Object.freeze(['i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_DRAWING_ELLIPSE_POINTS_ABI = Object.freeze({
  hwp5_edit_drawing_ellipse_points: Object.freeze({
    params: Object.freeze(['i32']),
    results: Object.freeze(['i32']),
  }),
});

export const HWP5_DRAWING_DELETE_ABI = Object.freeze({
  hwp5_edit_drawing_delete_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_delete_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_delete_drawing: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_drawing_delete_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});

// Additive plot discovery/capture; apply/release use the v1 lease store.
export const HWPX_CHART_SERIES_PLOT_ABI = Object.freeze({
  hwpx_edit_chart_series_plot_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_plot_discover: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_plot_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_CHART_SERIES_PLOT_FUNCTIONS = Object.freeze(
  Object.keys(HWPX_CHART_SERIES_PLOT_ABI),
);

// Optional HWPX direct chart series name with a current Native witness.
export const HWPX_CHART_SERIES_RENAME_ABI = Object.freeze({
  hwpx_edit_chart_series_rename_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_rename_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_chart_series_rename_apply: Object.freeze({
    params: Object.freeze(['i32', 'i32', 'i32', 'i32', 'i32', 'i32', 'i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_CHART_SERIES_RENAME_FUNCTIONS = Object.freeze(
  Object.keys(HWPX_CHART_SERIES_RENAME_ABI),
);

// Optional deletion of one current original HWP5 table.
export const HWP5_TABLE_DELETE_ABI = Object.freeze({
  hwp5_edit_table_delete_version: { params: [], results: ['i32'] },
  hwp5_edit_table_delete_capture: { params: ['i32', 'i32'], results: ['i32'] },
  hwp5_edit_delete_table: { params: ['i32', 'i32'], results: ['i32'] },
});

// Optional deletion of one current original HWPX table.
export const HWPX_TABLE_DELETE_ABI = Object.freeze({
  hwpx_edit_table_delete_version: { params: [], results: ['i32'] },
  hwpx_edit_table_delete_capture: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_delete_table: { params: ['i32', 'i32'], results: ['i32'] },
});

// Optional deletion of one table authored in the current editor session.
export const CREATED_TABLE_DELETE_ABI = Object.freeze(
  Object.fromEntries(
    ['hwp5_edit', 'hwpx_edit'].flatMap((prefix) => [
      [`${prefix}_created_table_delete_version`, { params: [], results: ['i32'] }],
      [`${prefix}_created_table_delete_capture`, { params: ['i32', 'i32'], results: ['i32'] }],
      [`${prefix}_delete_created_table`, { params: ['i32', 'i32'], results: ['i32'] }],
    ]),
  ),
);

// Optional HWPX direct chart title edit with a current Native witness.
export const HWPX_CHART_TITLE_EDIT_ABI = Object.freeze({
  hwpx_edit_chart_title_version: { params: [], results: ['i32'] },
  hwpx_edit_chart_title_capture: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_chart_title_apply: {
    params: ['i32', 'i32', 'i32', 'i32', 'i32', 'i32'],
    results: ['i32'],
  },
});

// Optional addition or removal of a chart-owned HWPX title.
export const HWPX_CHART_TITLE_PRESENCE_ABI = Object.freeze({
  hwpx_edit_chart_title_presence_version: { params: [], results: ['i32'] },
  hwpx_edit_chart_title_presence_capture: { params: ['i32', 'i32'], results: ['i32'] },
  hwpx_edit_chart_title_presence_apply: {
    params: ['i32', 'i32', 'i32', 'i32', 'i32', 'i32'],
    results: ['i32'],
  },
});

// Optional HWPX source-picture crop: one private Native-retained observation.
export const HWPX_PICTURE_CROP_EDIT_ABI = Object.freeze({
  hwpx_edit_picture_crop_edit_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_picture_crop_edit_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_picture_crop_edit_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwpx_edit_picture_crop_edit_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWPX_PICTURE_CROP_EDIT_FUNCTIONS = Object.freeze(
  Object.keys(HWPX_PICTURE_CROP_EDIT_ABI),
);

// Independently optional HWP5 source-picture rectangle edit, profile1. ABI6 is unchanged.
export const HWP5_PICTURE_CROP_EDIT_ABI = Object.freeze({
  hwp5_edit_picture_crop_edit_version: Object.freeze({
    params: Object.freeze([]),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_picture_crop_edit_capture: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_picture_crop_edit_commit: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
  hwp5_edit_picture_crop_edit_release: Object.freeze({
    params: Object.freeze(['i32', 'i32']),
    results: Object.freeze(['i32']),
  }),
});
export const HWP5_PICTURE_CROP_EDIT_FUNCTIONS = Object.freeze(
  Object.keys(HWP5_PICTURE_CROP_EDIT_ABI),
);
