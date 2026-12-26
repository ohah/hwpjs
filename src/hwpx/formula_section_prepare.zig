//! Orchestrate existing source-link, selection and evaluation modules.
const std = @import("std");
const output = @import("formula_field_output.zig");
pub const Options = struct {
    max_fields: usize = 4096,
    only_changed: bool = true,
    branch_policy: @import("compatibility_selection.zig").Policy = .{ .mode = .selected },
    evaluation: @import("formula_values.zig").Limits = .{},
    definitions: ?*const @import("formula_definition_values.zig").Values = null,
    numeric_inputs: ?*std.ArrayList(usize) = null,
    result_overrides: ?*const @import("formula_result_override_values.zig").Values = null,
    source_display_options: ?@import("text_sites.zig").Options = null,
};

/// Caller owns all preparations and the slice. No source or Sites mutation.
pub fn prepare(a: std.mem.Allocator, trees: []const @import("xml_part_tree.zig").Tree, section: usize, sites: *const @import("text_sites.zig").Sites, options: Options) ![]output.Prepared {
    if (section >= trees.len or trees[section].section_ordinal != section) return error.InvalidSectionIndex;
    const tree = &trees[section];
    if (!try @import("formula_source_query.zig").hasFormula(a, tree)) {
        if (options.definitions) |values| if (values.entries.items.len != 0) return error.InvalidFormulaDefinitionSelection;
        if (options.result_overrides) |values| if (values.entries.items.len != 0) return error.InvalidFormulaResultOverrideSelection;
        return a.alloc(output.Prepared, 0);
    }
    const has_definitions = if (options.definitions) |values| values.entries.items.len != 0 else false;
    const preserve_source_display = if (options.source_display_options) |source_options| !has_definitions and try @import("formula_source_display.zig").unchanged(a, tree, sites, source_options) else false;
    var markers = try @import("field_markers.zig").inspect(a, trees, .{});
    defer markers.deinit();
    const ranges = try @import("field_text_ranges.zig").build(a, trees, &markers);
    defer a.free(ranges);
    var parameters = try @import("parameter_lists.zig").inspect(a, trees, .{});
    defer parameters.deinit();
    const frames = try @import("xml_tree_selection.zig").build(a, tree, options.branch_policy, 4096);
    defer a.free(frames);
    var prepared: std.ArrayList(output.Prepared) = .empty;
    var inspected_fields: usize = 0;
    var applied_definitions: usize = 0;
    var applied_overrides: usize = 0;
    var evaluation: @import("formula_dependency_evaluation.zig").Context = .{ .allocator = a, .tree = tree, .sites = sites, .ranges = ranges, .markers = &markers, .parameters = &parameters, .definitions = options.definitions, .remaining = options.evaluation, .frames = frames };
    evaluation.numeric_inputs = options.numeric_inputs;
    evaluation.result_overrides = options.result_overrides;
    errdefer {
        for (prepared.items) |*item| item.deinit(a);
        prepared.deinit(a);
    }
    for (ranges) |range| {
        if (range.section != section) continue;
        const begin = markers.markers[range.begin_marker];
        const end = markers.markers[range.end_marker];
        if (!frames[begin.element_index].active and !frames[end.element_index].active) continue;
        if (frames[begin.element_index].active != frames[end.element_index].active) return error.InvalidFormulaBranchOwnership;
        const type_raw = begin.begin.?.type_raw orelse continue;
        if (!std.mem.eql(u8, type_raw, "FORMULA")) continue;
        if (inspected_fields >= options.max_fields) return error.LimitExceeded;
        inspected_fields += 1;
        const view = (try @import("formula_parameters.zig").read(&parameters, section, begin.element_index)) orelse return error.MissingFormulaParameters;
        const replacement = if (options.definitions) |definitions| definitions.get(begin.element_index) else null;
        const override = if (options.result_overrides) |values| values.get(begin.element_index) else null;
        const automatic = if (options.result_overrides) |values| values.origin(begin.element_index) == .automatic else false;
        if (automatic) applied_overrides += 1;
        if (override) |display| {
            var field = try output.prepare(a, tree, sites, &parameters, range, begin.element_index, display);
            field.preserve_parameters = true;
            if (replacement) |formula| {
                const value = evaluation.valueForDefinition(begin.element_index) catch |err| {
                    field.deinit(a);
                    return err;
                };
                var plan = @import("formula_command_plan.zig").prepare(a, view, formula, value) catch |err| {
                    field.deinit(a);
                    return err;
                };
                defer plan.deinit(a);
                output.attachDefinitionPreservingDisplay(a, tree, &parameters, &field, plan) catch |err| {
                    field.deinit(a);
                    return err;
                };
                field.preserve_parameters = false;
                applied_definitions += 1;
            }
            prepared.append(a, field) catch |err| {
                field.deinit(a);
                return err;
            };
            applied_overrides += 1;
            continue;
        }
        var draft = if (replacement) |formula| try @import("formula_command_plan.zig").prepare(a, view, formula, 0) else null;
        defer if (draft) |*plan| plan.deinit(a);
        const expression = if (draft) |plan| plan.parsed else try @import("formula_expression.zig").parse(a, view);
        // Source-only display saves must not evaluate an unchanged dependent formula.
        // Automatic resets and definition/input changes still use the evaluator.
        const value: ?f64 = if (preserve_source_display and !automatic) null else evaluation.value(begin.element_index) catch |err| kept: {
            // Cells that no calculation can read keep the last result, so the edit and the save go on.
            if (replacement != null or automatic or !unreadable(err)) return err;
            if (options.only_changed) continue;
            break :kept null;
        };
        const display = if (value) |number| try @import("formula_output.zig").render(a, expression, view, number) else try @import("formula_source_display.zig").read(a, tree, sites, range);
        defer a.free(display);
        var field = try output.prepare(a, tree, sites, &parameters, range, begin.element_index, display);
        field.preserve_parameters = value == null;
        if (replacement) |formula| {
            var plan = @import("formula_command_plan.zig").prepare(a, view, formula, value.?) catch |err| {
                field.deinit(a);
                return err;
            };
            defer plan.deinit(a);
            output.attachDefinition(a, tree, &parameters, &field, plan) catch |err| {
                field.deinit(a);
                return err;
            };
            applied_definitions += 1;
        }
        if (replacement == null and options.only_changed and std.mem.eql(u8, view.command.?, field.parameters.command) and view.last_result != null and std.mem.eql(u8, view.last_result.?, display) and labelMatches(sites, field, display)) {
            field.deinit(a);
            continue;
        }
        prepared.append(a, field) catch |err| {
            field.deinit(a);
            return err;
        };
    }
    if (options.definitions) |definitions| {
        if (applied_definitions != definitions.entries.items.len) return error.InvalidFormulaDefinitionSelection;
    }
    if (options.result_overrides) |values| if (applied_overrides != values.entries.items.len) return error.InvalidFormulaResultOverrideSelection;
    return prepared.toOwnedSlice(a);
}

fn unreadable(err: anyerror) bool {
    return switch (err) {
        error.InvalidFormulaNumber, error.UnsupportedFormulaCellContent, error.UnsupportedFormulaCellParagraphs, error.UnsupportedMergedFormulaCell => true,
        else => false,
    };
}

fn labelMatches(sites: *const @import("text_sites.zig").Sites, field: output.Prepared, display: []const u8) bool {
    var offset: usize = 0;
    for (field.result.items) |replacement| {
        const text = sites.items[replacement.site_index].text;
        if (text.len > display.len - offset or !std.mem.eql(u8, text, display[offset..][0..text.len])) return false;
        offset += text.len;
    }
    return offset == display.len;
}
