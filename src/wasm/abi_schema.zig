// Generated from js/abi-schema.mjs by tools/generate-abi.mjs. Do not edit.
pub const version: u32 = 6;
pub const Field = enum(u32) {
    name = 0,
    path = 1,
    content = 2,
    clsid = 3,
    _,
};
pub const Value = enum(u32) {
    kind = 0,
    color = 1,
    left = 2,
    right = 3,
    child = 4,
    state = 5,
    created = 6,
    modified = 7,
    start = 8,
    size = 9,
    uses_fat = 10,
    has_content = 11,
    _,
};
pub const CreatedTableGridAction = enum(u32) {
    insert_row = 0,
    delete_row = 1,
    insert_column = 2,
    delete_column = 3,
    insert_row_before = 4,
    insert_column_before = 5,
    _,
};
pub const hwp5_document_text_read_exports = [_][]const u8{
    "hwp5_read_open",
    "hwp5_read_close",
    "hwp5_read_document_text_snapshot",
    "hwp5_read_document_text_anchor",
    "hwp5_read_document_text_selection",
    "hwp5_read_document_text_read_binding",
    "hwp5_read_output_ptr",
    "hwp5_read_output_len",
    "hwp5_read_output_free",
    "hwp5_read_error_ptr",
    "hwp5_read_error_len",
};
pub const hwpx_control_text_read_exports = [_][]const u8{
    "hwpx_edit_paragraph_control_text_snapshot",
    "hwpx_edit_paragraph_control_text_snapshot_current",
    "hwpx_edit_control_text_read_identity",
};
pub const hwp5_chart_create_exports = [_][]const u8{
    "hwp5_edit_chart_create_profile_version",
    "hwp5_edit_chart_create_preview",
    "hwp5_edit_create_chart_current",
};
pub const hwp5_chart_create_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_create_profile_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_create_preview", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_create_chart_current", .params = &.{ "i32", "i32", "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_chart_create_combo_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_create_combo_version", .params = &.{}, .results = &.{"i32"} },
};
pub const hwp5_chart_literal_edit_exports = [_][]const u8{
    "hwp5_edit_chart_literal_edit_profile_version",
    "hwp5_edit_chart_literal_edit_lease",
    "hwp5_edit_chart_literal_edit_preview",
    "hwp5_edit_chart_literal_edit_commit",
};
pub const hwp5_chart_literal_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_literal_edit_profile_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_literal_edit_lease", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_literal_edit_preview", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_literal_edit_commit", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_equation_script_edit_exports = [_][]const u8{
    "hwp5_edit_equation_script_edit_version",
    "hwp5_edit_equation_script_edit_capture",
    "hwp5_edit_equation_script_edit_commit",
};
pub const hwp5_equation_script_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_equation_script_edit_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_script_edit_capture", .params = &.{ "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_script_edit_commit", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_chart_read_exports = [_][]const u8{
    "hwp5_edit_chart_display_profile_version",
    "hwp5_edit_chart_candidates",
    "hwp5_edit_chart_display",
};
pub const OptionalFunctionSignature = struct { name: []const u8, params: []const []const u8, results: []const []const u8 };
pub const hwp5_chart_read_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_display_profile_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_candidates", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_display", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_text_transaction_exports = [_][]const u8{
    "hwp5_edit_text_transaction_capabilities",
    "hwp5_edit_query_text_transaction",
    "hwp5_edit_apply_text_transaction",
};
pub const hwpx_text_transaction_exports = [_][]const u8{
    "hwpx_edit_text_transaction_capabilities",
    "hwpx_edit_query_text_transaction",
    "hwpx_edit_apply_text_transaction",
};
pub const hwp5_named_fields_exports = [_][]const u8{
    "hwp5_edit_named_fields",
};
pub const hwpx_named_fields_exports = [_][]const u8{
    "hwpx_edit_named_fields",
};
pub const hwpx_named_field_rename_exports = [_][]const u8{
    "hwpx_edit_rename_named_field",
};
pub const hwpx_named_field_create_exports = [_][]const u8{
    "hwpx_edit_create_named_field",
};
pub const hwpx_named_field_parameters_exports = [_][]const u8{
    "hwpx_edit_named_field_parameters",
    "hwpx_edit_set_named_field_parameters",
};
pub const hwp5_source_table_cell_split_exports = [_][]const u8{
    "hwp5_edit_source_table_cell_split_capabilities",
    "hwp5_edit_split_source_table_cells",
};
pub const hwpx_chart_create_profile_exports = [_][]const u8{
    "hwpx_edit_chart_create_profile_version",
    "hwpx_edit_inline_object_placement_version",
    "hwpx_edit_inline_object_owner",
};
pub const hwpx_chart_create_combo_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_create_combo_version", .params = &.{}, .results = &.{"i32"} },
};
pub const hwpx_chart_create_title_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_create_title_version", .params = &.{}, .results = &.{"i32"} },
};
pub const hwp5_chart_create_title_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_create_title_version", .params = &.{}, .results = &.{"i32"} },
};
pub const live_image_insert_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_image_insert_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_cell_image_insert_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_cell_image_insert_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_insert_image_current", .params = &.{ "i32", "i32", "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_image_insert_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_cell_image_insert_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_image_insert_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_insert_image", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const created_cell_vertical_alignment_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_created_cell_vertical_alignment_write_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_cell_vertical_alignment_projection", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_vertical_alignment_write_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_vertical_alignment_projection", .params = &.{}, .results = &.{"i32"} },
};
pub const created_cell_properties_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_created_cell_properties_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_cell_properties_ticket", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_cell_properties_projection", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_created_cell_properties", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_properties_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_properties_ticket", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_properties_projection", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_created_cell_properties", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const created_cell_diagonal_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_created_cell_diagonal_write_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_diagonal_write_version", .params = &.{}, .results = &.{"i32"} },
};
pub const created_cell_insets_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_created_cell_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_cell_insets_observe", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_cell_insets_projection", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_created_cell_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_insets_observe", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_cell_insets_projection", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_created_cell_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const live_picture_replacement_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_picture_replace_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_replace_owner", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_replace_picture", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_replace_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_replace_owner", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_replace_picture", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_object_body_flow_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_object_body_flow_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_object_body_flow", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_object_body_flow", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_hyperlink_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_hyperlink_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_locate_hyperlink", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_hyperlink_options", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_apply_hyperlink", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_object_outer_margins_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_object_outer_margins_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_object_outer_margins", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_object_outer_margins", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_textbox_body_flow_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_textbox_body_flow_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_textbox_body_flow", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_textbox_body_flow", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_web_hyperlink_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_web_hyperlink_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_web_hyperlink", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_web_hyperlink_at_selection", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_retarget_web_hyperlink", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_insert_web_hyperlink", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_object_outer_margins_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_object_outer_margins_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_object_outer_margins", .params = &.{ "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_object_outer_margins", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_vertical_outer_margins_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_vertical_outer_margins_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_vertical_outer_margins", .params = &.{ "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_vertical_outer_margins", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const original_cell_insets_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_original_cell_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_original_cell_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_original_cell_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_cell_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_cell_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_original_cell_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const original_table_default_insets_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_original_table_default_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_original_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_original_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_table_default_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_original_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const created_table_default_insets_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_created_table_default_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_created_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_table_default_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_created_table_default_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const original_cell_vertical_alignment_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_original_cell_vertical_alignment_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_original_cell_vertical_alignment", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_original_cell_vertical_alignment", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_cell_vertical_alignment_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_cell_vertical_alignment", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_original_cell_vertical_alignment", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const original_cell_vertical_alignment_batch_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_original_cell_vertical_alignment_batch_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_original_cell_vertical_alignment_batch", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_original_cell_vertical_alignment_batch", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_cell_vertical_alignment_batch_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_original_cell_vertical_alignment_batch", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_original_cell_vertical_alignment_batch", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const picture_anchored_resize_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_picture_resize_anchor_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_resize_anchor_query", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_resize_anchor_set", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_resize_anchor_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_resize_anchor_query", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_resize_anchor_set", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const page_restart_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_page_restart_capabilities", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_write_page_restart", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_page_restart_capabilities", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_write_page_restart", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_series_structure_exports = [_][]const u8{
    "hwpx_edit_chart_series_structure_version",
    "hwpx_edit_chart_series_structure_capture",
    "hwpx_edit_chart_series_structure_apply",
    "hwpx_edit_chart_series_structure_release",
};
pub const hwpx_chart_series_structure_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_series_structure_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_structure_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_structure_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_structure_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_series_structure_xy_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_series_structure_xy_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_structure_xy_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_category_structure_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_category_structure_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_category_structure_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_category_structure_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_category_structure_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_right_axis_bounds_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_right_axis_bounds_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_right_axis_bounds_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_right_axis_bounds_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_right_axis_bounds_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_kind_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_kind_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_kind_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_kind_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_kind_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_kind_3d_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_kind_3d_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_kind_3d_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_kind_3d_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_kind_3d_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_bar_direction_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_bar_direction_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_direction_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_direction_capture_v2", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_direction_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_direction_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_bar_grouping_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_bar_grouping_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_grouping_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_grouping_capture_v2", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_grouping_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_bar_grouping_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_line_area_grouping_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_line_area_grouping_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_line_area_grouping_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_line_area_grouping_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_line_area_grouping_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_xy_point_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_xy_point_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_xy_point_capture", .params = &.{ "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_xy_point_apply", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_xy_point_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_series_plot_exports = [_][]const u8{
    "hwpx_edit_chart_series_plot_version",
    "hwpx_edit_chart_series_plot_discover",
    "hwpx_edit_chart_series_plot_capture",
};
pub const hwpx_chart_series_plot_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_series_plot_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_plot_discover", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_plot_capture", .params = &.{ "i32", "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_series_rename_exports = [_][]const u8{
    "hwpx_edit_chart_series_rename_version",
    "hwpx_edit_chart_series_rename_capture",
    "hwpx_edit_chart_series_rename_apply",
};
pub const hwpx_chart_series_rename_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_series_rename_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_rename_capture", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_series_rename_apply", .params = &.{ "i32", "i32", "i32", "i32", "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_title_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_title_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_title_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_title_apply", .params = &.{ "i32", "i32", "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_title_presence_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_title_presence_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_title_presence_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_title_presence_apply", .params = &.{ "i32", "i32", "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_table_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_table_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_delete_table", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_table_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_table_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_delete_table", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const created_table_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_created_table_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_created_table_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_delete_created_table", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_table_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_created_table_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_delete_created_table", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_chart_delete_exports = [_][]const u8{
    "hwp5_edit_chart_delete_version",
    "hwp5_edit_chart_delete_capture",
    "hwp5_edit_delete_chart",
};
pub const hwp5_chart_series_structure_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_series_structure_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_series_structure_discover", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_series_structure_capture", .params = &.{ "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_series_structure_preview", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_series_structure_commit", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_series_structure_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_chart_series_structure_xy_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_series_structure_xy_version", .params = &.{}, .results = &.{"i32"} },
};
pub const hwp5_chart_category_structure_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_category_structure_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_category_structure_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_category_structure_preview", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_category_structure_commit", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_category_structure_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_chart_point_structure_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_point_structure_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_point_structure_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_point_structure_preview", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_point_structure_commit", .params = &.{ "i32", "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_point_structure_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_chart_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_chart_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_chart_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_delete_chart", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_chart_delete_exports = [_][]const u8{
    "hwpx_edit_chart_delete_version",
    "hwpx_edit_chart_delete_capture",
    "hwpx_edit_delete_chart",
};
pub const hwpx_chart_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_chart_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_chart_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_delete_chart", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_picture_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_picture_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_delete_picture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_delete_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_picture_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_picture_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_delete_picture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_delete_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_drawing_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_drawing_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_delete_drawing", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_delete_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_textbox_inner_insets_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_textbox_inner_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_textbox_inner_insets_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_set_textbox_inner_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_textbox_inner_insets_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_textbox_inner_insets_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_textbox_inner_insets_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_textbox_inner_insets_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_set_textbox_inner_insets", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_textbox_inner_insets_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_equation_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_equation_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_equation_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_delete_equation", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_equation_delete_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_table_caption_side_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_table_caption_side_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_caption_side_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_caption_side_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_caption_side_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_table_caption_lateral_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_table_caption_lateral_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_caption_lateral_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_caption_lateral_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_table_caption_lateral_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_table_caption_side_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_table_caption_side_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_caption_side_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_caption_side_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_caption_side_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_table_caption_lateral_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_table_caption_lateral_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_caption_lateral_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_caption_lateral_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_table_caption_lateral_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_equation_color_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_equation_color_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_equation_color_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_equation_color_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_equation_color_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_drawing_outline_color_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_drawing_outline_color_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_color_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_color_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_color_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_drawing_outline_width_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_drawing_outline_width_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_width_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_width_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_width_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_drawing_outline_style_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_drawing_outline_style_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_style_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_style_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_outline_style_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwpx_drawing_fill_color_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_drawing_fill_color_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_fill_color_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_fill_color_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_drawing_fill_color_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_drawing_fill_color_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_fill_color_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_fill_color_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_fill_color_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_fill_color_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_drawing_outline_color_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_outline_color_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_color_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_color_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_color_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_drawing_outline_width_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_outline_width_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_width_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_width_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_width_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_drawing_outline_style_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_outline_style_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_style_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_style_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_outline_style_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_equation_color_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_equation_color_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_color_capture", .params = &.{ "i32", "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_color_apply", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_color_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_equation_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_equation_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_delete_equation", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_equation_delete_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_drawing_delete_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_delete_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_delete_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_delete_drawing", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_drawing_delete_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_drawing_connector_paths_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_connector_paths", .params = &.{"i32"}, .results = &.{"i32"} },
};
pub const hwp5_drawing_ellipse_points_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_drawing_ellipse_points", .params = &.{"i32"}, .results = &.{"i32"} },
};
pub const hwpx_picture_crop_edit_exports = [_][]const u8{
    "hwpx_edit_picture_crop_edit_version",
    "hwpx_edit_picture_crop_edit_capture",
    "hwpx_edit_picture_crop_edit_commit",
    "hwpx_edit_picture_crop_edit_release",
};
pub const hwpx_picture_crop_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwpx_edit_picture_crop_edit_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_crop_edit_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_crop_edit_commit", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwpx_edit_picture_crop_edit_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const hwp5_picture_crop_edit_exports = [_][]const u8{
    "hwp5_edit_picture_crop_edit_version",
    "hwp5_edit_picture_crop_edit_capture",
    "hwp5_edit_picture_crop_edit_commit",
    "hwp5_edit_picture_crop_edit_release",
};
pub const hwp5_picture_crop_edit_signatures = [_]OptionalFunctionSignature{
    .{ .name = "hwp5_edit_picture_crop_edit_version", .params = &.{}, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_crop_edit_capture", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_crop_edit_commit", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
    .{ .name = "hwp5_edit_picture_crop_edit_release", .params = &.{ "i32", "i32" }, .results = &.{"i32"} },
};
pub const document = struct {
    pub const header_bytes: usize = 8;
    pub const node_bytes: usize = 56;
    pub const parent: usize = 0;
    pub const kind: usize = 4;
    pub const name_len: usize = 8;
    pub const content_len: usize = 12;
    pub const state: usize = 16;
    pub const reserved: usize = 20;
    pub const created: usize = 24;
    pub const modified: usize = 32;
    pub const clsid: usize = 40;
};
