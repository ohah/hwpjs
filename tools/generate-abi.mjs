import { readFileSync } from 'node:fs';
import {
  ABI_VERSION,
  HWP5_PICTURE_CROP_EDIT_ABI,
  HWP5_PICTURE_CROP_EDIT_FUNCTIONS,
  HWP5_CHART_SERIES_STRUCTURE_ABI,
  HWP5_CHART_SERIES_STRUCTURE_XY_ABI,
  HWP5_CHART_CATEGORY_STRUCTURE_ABI,
  HWP5_CHART_POINT_STRUCTURE_ABI,
  HWP5_CHART_DELETE_ABI,
  HWP5_TABLE_DELETE_ABI,
  HWPX_TABLE_DELETE_ABI,
  CREATED_TABLE_DELETE_ABI,
  HWP5_CHART_DELETE_FUNCTIONS,
  HWPX_CHART_DELETE_ABI,
  HWP5_PICTURE_DELETE_ABI,
  HWPX_PICTURE_DELETE_ABI,
  HWPX_DRAWING_DELETE_ABI,
  HWP5_TEXTBOX_INNER_INSETS_ABI,
  HWPX_TEXTBOX_INNER_INSETS_ABI,
  HWPX_EQUATION_DELETE_ABI,
  HWP5_TABLE_CAPTION_SIDE_ABI,
  HWP5_TABLE_CAPTION_LATERAL_ABI,
  HWPX_TABLE_CAPTION_SIDE_ABI,
  HWPX_TABLE_CAPTION_LATERAL_ABI,
  HWPX_EQUATION_COLOR_ABI,
  HWPX_DRAWING_OUTLINE_COLOR_ABI,
  HWPX_DRAWING_OUTLINE_WIDTH_ABI,
  HWPX_DRAWING_OUTLINE_STYLE_ABI,
  HWPX_DRAWING_FILL_COLOR_ABI,
  HWP5_DRAWING_FILL_COLOR_ABI,
  HWP5_DRAWING_OUTLINE_COLOR_ABI,
  HWP5_DRAWING_OUTLINE_WIDTH_ABI,
  HWP5_DRAWING_OUTLINE_STYLE_ABI,
  HWP5_EQUATION_COLOR_ABI,
  HWP5_EQUATION_DELETE_ABI,
  HWP5_DRAWING_DELETE_ABI,
  HWP5_DRAWING_CONNECTOR_PATHS_ABI,
  HWP5_DRAWING_ELLIPSE_POINTS_ABI,
  HWPX_CHART_DELETE_FUNCTIONS,
  HWPX_CHART_SERIES_PLOT_ABI,
  HWPX_CHART_SERIES_PLOT_FUNCTIONS,
  HWPX_CHART_SERIES_RENAME_ABI,
  HWPX_CHART_TITLE_EDIT_ABI,
  HWPX_CHART_TITLE_PRESENCE_ABI,
  HWPX_CHART_SERIES_RENAME_FUNCTIONS,
  HWPX_CHART_SERIES_STRUCTURE_ABI,
  HWPX_CHART_SERIES_STRUCTURE_XY_ABI,
  HWPX_CHART_CATEGORY_STRUCTURE_ABI,
  HWPX_CHART_RIGHT_AXIS_BOUNDS_ABI,
  HWPX_CHART_KIND_ABI,
  HWPX_CHART_KIND_3D_ABI,
  HWPX_CHART_BAR_DIRECTION_ABI,
  HWPX_CHART_BAR_GROUPING_ABI,
  HWPX_CHART_LINE_AREA_GROUPING_ABI,
  HWPX_CHART_XY_POINT_ABI,
  HWPX_CHART_SERIES_STRUCTURE_FUNCTIONS,
  HWPX_PICTURE_CROP_EDIT_ABI,
  HWPX_PICTURE_CROP_EDIT_FUNCTIONS,
  HWP5_EQUATION_SCRIPT_EDIT_ABI,
  HWP5_EQUATION_SCRIPT_EDIT_FUNCTIONS,
  ORIGINAL_CELL_INSETS_ABI,
  ORIGINAL_TABLE_DEFAULT_INSETS_ABI,
  CREATED_TABLE_DEFAULT_INSETS_ABI,
  ORIGINAL_CELL_VERTICAL_ALIGNMENT_ABI,
  ORIGINAL_CELL_VERTICAL_ALIGNMENT_BATCH_ABI,
  PICTURE_ANCHORED_RESIZE_ABI,
  PAGE_RESTART_EDIT_ABI,
  HWP5_VERTICAL_OUTER_MARGINS_ABI,
  HWPX_OBJECT_BODY_FLOW_ABI,
  HWPX_HYPERLINK_EDIT_ABI,
  HWP5_OBJECT_OUTER_MARGINS_ABI,
  HWP5_TEXTBOX_BODY_FLOW_ABI,
  HWP5_WEB_HYPERLINK_ABI,
  HWPX_OBJECT_OUTER_MARGINS_ABI,
  LIVE_IMAGE_INSERT_ABI,
  CREATED_CELL_PROPERTIES_ABI,
  CREATED_CELL_DIAGONAL_ABI,
  CREATED_CELL_INSETS_ABI,
  CREATED_CELL_VERTICAL_ALIGNMENT_ABI,
  LIVE_PICTURE_REPLACEMENT_ABI,
  HWP5_DOCUMENT_TEXT_READ_FUNCTIONS,
  HWP5_CHART_READ_ABI,
  HWP5_CHART_CREATE_ABI,
  HWP5_CHART_CREATE_COMBO_ABI,
  HWP5_CHART_LITERAL_EDIT_ABI,
  HWP5_CHART_LITERAL_EDIT_FUNCTIONS,
  HWP5_CHART_CREATE_FUNCTIONS,
  HWP5_CHART_READ_FUNCTIONS,
  HWPX_CONTROL_TEXT_READ_FUNCTIONS,
  HWPX_CHART_CREATE_PROFILE_FUNCTIONS,
  HWPX_CHART_CREATE_COMBO_ABI,
  HWPX_CHART_CREATE_TITLE_ABI,
  HWP5_CHART_CREATE_TITLE_ABI,
  FIELD,
  VALUE,
  DOCUMENT,
  CREATED_TABLE_GRID_ACTION,
  HWP5_TEXT_TRANSACTION_FUNCTIONS,
  HWPX_TEXT_TRANSACTION_FUNCTIONS,
  HWPX_NAMED_FIELDS_FUNCTIONS,
  HWPX_NAMED_FIELD_RENAME_FUNCTIONS,
  HWPX_NAMED_FIELD_CREATE_FUNCTIONS,
  HWPX_NAMED_FIELD_PARAMETERS_FUNCTIONS,
  HWP5_NAMED_FIELDS_FUNCTIONS,
  HWP5_SOURCE_TABLE_CELL_SPLIT_FUNCTIONS,
} from '../js/abi-schema.mjs';

const enumeration = (name, entries) =>
  `pub const ${name} = enum(u32) {\n` +
  Object.entries(entries)
    .map(([key, value]) => `    ${key} = ${value},\n`)
    .join('') +
  '    _,\n};\n';
const signatureTypes = (types) => {
  const values = types.map((type) => JSON.stringify(type)).join(', ');
  return types.length > 1 ? `&.{ ${values} }` : `&.{${values}}`;
};
const generated =
  '// Generated from js/abi-schema.mjs by tools/generate-abi.mjs. Do not edit.\n' +
  `pub const version: u32 = ${ABI_VERSION};\n` +
  enumeration('Field', FIELD) +
  enumeration('Value', VALUE) +
  enumeration('CreatedTableGridAction', CREATED_TABLE_GRID_ACTION) +
  'pub const hwp5_document_text_read_exports = [_][]const u8{\n' +
  HWP5_DOCUMENT_TEXT_READ_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_control_text_read_exports = [_][]const u8{\n' +
  HWPX_CONTROL_TEXT_READ_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_chart_create_exports = [_][]const u8{\n' +
  HWP5_CHART_CREATE_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_chart_create_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_CREATE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_create_combo_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_CREATE_COMBO_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_literal_edit_exports = [_][]const u8{\n' +
  HWP5_CHART_LITERAL_EDIT_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_chart_literal_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_LITERAL_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_equation_script_edit_exports = [_][]const u8{\n' +
  HWP5_EQUATION_SCRIPT_EDIT_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_equation_script_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_EQUATION_SCRIPT_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_read_exports = [_][]const u8{\n' +
  HWP5_CHART_READ_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const OptionalFunctionSignature = struct { name: []const u8, params: []const []const u8, results: []const []const u8 };\n' +
  'pub const hwp5_chart_read_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_READ_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_text_transaction_exports = [_][]const u8{\n' +
  HWP5_TEXT_TRANSACTION_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_text_transaction_exports = [_][]const u8{\n' +
  HWPX_TEXT_TRANSACTION_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_named_fields_exports = [_][]const u8{\n' +
  HWP5_NAMED_FIELDS_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_named_fields_exports = [_][]const u8{\n' +
  HWPX_NAMED_FIELDS_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_named_field_rename_exports = [_][]const u8{\n' +
  HWPX_NAMED_FIELD_RENAME_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_named_field_create_exports = [_][]const u8{\n' +
  HWPX_NAMED_FIELD_CREATE_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_named_field_parameters_exports = [_][]const u8{\n' +
  HWPX_NAMED_FIELD_PARAMETERS_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_source_table_cell_split_exports = [_][]const u8{\n' +
  HWP5_SOURCE_TABLE_CELL_SPLIT_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_chart_create_profile_exports = [_][]const u8{\n' +
  HWPX_CHART_CREATE_PROFILE_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_chart_create_combo_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_CREATE_COMBO_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_create_title_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_CREATE_TITLE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_create_title_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_CREATE_TITLE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const live_image_insert_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(LIVE_IMAGE_INSERT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const created_cell_vertical_alignment_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(CREATED_CELL_VERTICAL_ALIGNMENT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const created_cell_properties_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(CREATED_CELL_PROPERTIES_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const created_cell_diagonal_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(CREATED_CELL_DIAGONAL_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const created_cell_insets_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(CREATED_CELL_INSETS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const live_picture_replacement_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(LIVE_PICTURE_REPLACEMENT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_object_body_flow_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_OBJECT_BODY_FLOW_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_hyperlink_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_HYPERLINK_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_object_outer_margins_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_OBJECT_OUTER_MARGINS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_textbox_body_flow_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_TEXTBOX_BODY_FLOW_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_web_hyperlink_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_WEB_HYPERLINK_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_object_outer_margins_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_OBJECT_OUTER_MARGINS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_vertical_outer_margins_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_VERTICAL_OUTER_MARGINS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const original_cell_insets_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(ORIGINAL_CELL_INSETS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const original_table_default_insets_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(ORIGINAL_TABLE_DEFAULT_INSETS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const created_table_default_insets_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(CREATED_TABLE_DEFAULT_INSETS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const original_cell_vertical_alignment_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(ORIGINAL_CELL_VERTICAL_ALIGNMENT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const original_cell_vertical_alignment_batch_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(ORIGINAL_CELL_VERTICAL_ALIGNMENT_BATCH_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const picture_anchored_resize_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(PICTURE_ANCHORED_RESIZE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const page_restart_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(PAGE_RESTART_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_series_structure_exports = [_][]const u8{\n' +
  HWPX_CHART_SERIES_STRUCTURE_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_chart_series_structure_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_SERIES_STRUCTURE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_series_structure_xy_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_SERIES_STRUCTURE_XY_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_category_structure_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_CATEGORY_STRUCTURE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_right_axis_bounds_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_RIGHT_AXIS_BOUNDS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_kind_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_KIND_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_kind_3d_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_KIND_3D_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_bar_direction_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_BAR_DIRECTION_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_bar_grouping_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_BAR_GROUPING_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_line_area_grouping_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_LINE_AREA_GROUPING_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_xy_point_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_XY_POINT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_series_plot_exports = [_][]const u8{\n' +
  HWPX_CHART_SERIES_PLOT_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_chart_series_plot_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_SERIES_PLOT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_series_rename_exports = [_][]const u8{\n' +
  HWPX_CHART_SERIES_RENAME_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_chart_series_rename_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_SERIES_RENAME_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_title_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_TITLE_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_title_presence_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_TITLE_PRESENCE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_table_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_TABLE_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_table_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_TABLE_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const created_table_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(CREATED_TABLE_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_delete_exports = [_][]const u8{\n' +
  HWP5_CHART_DELETE_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_chart_series_structure_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_SERIES_STRUCTURE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_series_structure_xy_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_SERIES_STRUCTURE_XY_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_category_structure_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_CATEGORY_STRUCTURE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_point_structure_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_POINT_STRUCTURE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_chart_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_CHART_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_chart_delete_exports = [_][]const u8{\n' +
  HWPX_CHART_DELETE_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_chart_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_CHART_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_picture_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_PICTURE_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_picture_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_PICTURE_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_drawing_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_DRAWING_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_textbox_inner_insets_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_TEXTBOX_INNER_INSETS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_textbox_inner_insets_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_TEXTBOX_INNER_INSETS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_equation_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_EQUATION_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_table_caption_side_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_TABLE_CAPTION_SIDE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_table_caption_lateral_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_TABLE_CAPTION_LATERAL_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_table_caption_side_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_TABLE_CAPTION_SIDE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_table_caption_lateral_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_TABLE_CAPTION_LATERAL_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_equation_color_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_EQUATION_COLOR_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_drawing_outline_color_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_DRAWING_OUTLINE_COLOR_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_drawing_outline_width_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_DRAWING_OUTLINE_WIDTH_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_drawing_outline_style_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_DRAWING_OUTLINE_STYLE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_drawing_fill_color_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_DRAWING_FILL_COLOR_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_fill_color_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_FILL_COLOR_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_outline_color_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_OUTLINE_COLOR_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_outline_width_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_OUTLINE_WIDTH_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_outline_style_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_OUTLINE_STYLE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_equation_color_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_EQUATION_COLOR_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_equation_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_EQUATION_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_delete_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_DELETE_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_connector_paths_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_CONNECTOR_PATHS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_drawing_ellipse_points_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_DRAWING_ELLIPSE_POINTS_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwpx_picture_crop_edit_exports = [_][]const u8{\n' +
  HWPX_PICTURE_CROP_EDIT_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwpx_picture_crop_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWPX_PICTURE_CROP_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const hwp5_picture_crop_edit_exports = [_][]const u8{\n' +
  HWP5_PICTURE_CROP_EDIT_FUNCTIONS.map((name) => `    ${JSON.stringify(name)},\n`).join('') +
  '};\n' +
  'pub const hwp5_picture_crop_edit_signatures = [_]OptionalFunctionSignature{\n' +
  Object.entries(HWP5_PICTURE_CROP_EDIT_ABI)
    .map(
      ([name, signature]) =>
        `    .{ .name = ${JSON.stringify(name)}, .params = ${signatureTypes(signature.params)}, .results = ${signatureTypes(signature.results)} },\n`,
    )
    .join('') +
  '};\n' +
  'pub const document = struct {\n' +
  Object.entries(DOCUMENT)
    .map(([key, value]) => `    pub const ${key}: usize = ${value};\n`)
    .join('') +
  '};\n';
if (process.argv.includes('--check')) {
  if (readFileSync(new URL('../src/wasm/abi_schema.zig', import.meta.url), 'utf8') !== generated)
    throw new Error(
      'ABI schema drift: regenerate src/wasm/abi_schema.zig with tools/generate-abi.mjs',
    );
} else process.stdout.write(generated);
