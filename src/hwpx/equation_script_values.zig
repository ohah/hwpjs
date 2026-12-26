//! Owned current scripts keyed by immutable equation source identity.
const std = @import("std");
const source = @import("equation_script_write.zig");
const Tree = @import("xml_part_tree.zig").Tree;
pub const Entry = struct { equation: usize, text: []u8, box: ?source.Box = null };
pub const max_entries = (@import("equation.zig").Options{}).max_equations;
pub const Values = struct {
    entries: std.ArrayList(Entry) = .empty,

    pub fn deinit(self: *Values, a: std.mem.Allocator) void {
        for (self.entries.items) |entry| a.free(entry.text);
        self.entries.deinit(a);
        self.* = .{};
    }

    fn find(self: *const Values, equation: usize) !?usize {
        var found: ?usize = null;
        for (self.entries.items, 0..) |entry, index| {
            if (entry.equation != equation) continue;
            if (found != null) return error.DuplicateEquationScriptEdit;
            found = index;
        }
        return found;
    }

    pub fn read(self: *const Values, a: std.mem.Allocator, tree: *const Tree, equation: usize, options: source.Options) ![]u8 {
        _ = try source.target(a, tree, equation, options);
        if (try self.find(equation)) |index| {
            const text = self.entries.items[index].text;
            try source.validateValue(a, text, options);
            return a.dupe(u8, text);
        }
        return source.readValue(a, tree, equation, options);
    }

    /// Compare the entire serialized object. Only the current override for
    /// this exact equation may account for a difference from its source XML.
    pub fn matchesSavedObject(self: *const Values, a: std.mem.Allocator, tree: *const Tree, node: usize, saved: []const u8, options: source.Options) !bool {
        const fragment = tree.sourceOf(node);
        const index = try self.find(node) orelse return std.mem.eql(u8, fragment, saved);
        var arena = std.heap.ArenaAllocator.init(a);
        defer arena.deinit();
        const entry = self.entries.items[index];
        const changes = try source.prepareSized(arena.allocator(), tree, node, entry.text, entry.box, options);
        const element = tree.elements[node];
        for (changes) |*change| {
            if (change.start < element.start_tag.start or change.end > element.end or change.run_opening != null)
                return error.SourceBindingMismatch;
            change.start -= element.start_tag.start;
            change.end -= element.start_tag.start;
        }
        const expected = try @import("xml_source_writer.zig").write(a, fragment, changes, options.max_output_bytes);
        defer a.free(expected);
        return std.mem.eql(u8, expected, saved);
    }

    /// The frame that an edit gave an equation, or null when the source still holds.
    pub fn boxOf(self: *const Values, equation: usize) ?source.Box {
        const index = (self.find(equation) catch return null) orelse return null;
        return self.entries.items[index].box;
    }

    pub fn clone(self: *const Values, a: std.mem.Allocator) !Values {
        if (self.entries.items.len > max_entries) return error.LimitExceeded;
        var result: Values = .{};
        errdefer result.deinit(a);
        var seen: std.AutoHashMapUnmanaged(usize, void) = .empty;
        defer seen.deinit(a);
        try result.entries.ensureTotalCapacity(a, self.entries.items.len);
        for (self.entries.items) |entry| {
            if ((try seen.getOrPut(a, entry.equation)).found_existing) return error.DuplicateEquationScriptEdit;
            const text = try a.dupe(u8, entry.text);
            result.entries.appendAssumeCapacity(.{ .equation = entry.equation, .text = text, .box = entry.box });
        }
        return result;
    }

    pub fn byteSize(self: *const Values, limit: usize) !usize {
        var total = std.math.mul(usize, self.entries.capacity, @sizeOf(Entry)) catch return error.LimitExceeded;
        if (total > limit) return error.LimitExceeded;
        for (self.entries.items) |entry| {
            if (entry.text.len > limit - total) return error.LimitExceeded;
            total += entry.text.len;
        }
        return total;
    }

    /// All validation/allocation happens before one swap. Restoring the decoded
    /// original removes the override so exact source serialization is possible.
    pub fn set(self: *Values, a: std.mem.Allocator, tree: *const Tree, equation: usize, text: []const u8, options: source.Options, max_owned_bytes: usize) !bool {
        return self.setSized(a, tree, equation, text, null, options, max_owned_bytes);
    }

    /// Without a box the frame stays as it is now.
    pub fn setSized(self: *Values, a: std.mem.Allocator, tree: *const Tree, equation: usize, text: []const u8, box: ?source.Box, options: source.Options, max_owned_bytes: usize) !bool {
        const original = try source.readValue(a, tree, equation, options);
        defer a.free(original);
        try source.validateValue(a, text, options);
        const index = try self.find(equation);
        const previous = if (index) |at| self.entries.items[at].text else original;
        const old_box = if (index) |at| self.entries.items[at].box else null;
        const next_box = box orelse old_box;
        if (std.mem.eql(u8, previous, text) and std.meta.eql(old_box, next_box)) return false;
        if (try @import("inline_object_owner.zig").contentProtected(a, tree, equation)) return error.ProtectedEquationScriptOwner;
        var candidate = try self.clone(a);
        defer candidate.deinit(a);
        if (index) |at| {
            if (next_box == null and std.mem.eql(u8, original, text)) {
                a.free(candidate.entries.orderedRemove(at).text);
            } else {
                const owned = try a.dupe(u8, text);
                a.free(candidate.entries.items[at].text);
                candidate.entries.items[at].text = owned;
                candidate.entries.items[at].box = next_box;
            }
        } else {
            if (candidate.entries.items.len >= max_entries) return error.LimitExceeded;
            const owned = try a.dupe(u8, text);
            errdefer a.free(owned);
            try candidate.entries.append(a, .{ .equation = equation, .text = owned, .box = next_box });
        }
        _ = try candidate.byteSize(max_owned_bytes);
        std.mem.swap(Values, self, &candidate);
        return true;
    }
};
