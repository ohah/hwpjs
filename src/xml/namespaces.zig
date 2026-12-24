const std = @import("std");
const qname = @import("qname.zig");
const uris = @import("namespace_uri.zig");
const Tag = @import("tags.zig").Tag;
const View = @import("text.zig").View;
pub const Options = struct { max_bindings: usize = 65536, max_uri_bytes: usize = 16 * 1024 * 1024 };
const Binding = struct { prefix: []const u8, uri: []u8, previous: ?usize, binding_id: usize };
const Expanded = struct { uri: []const u8, local: []const u8, binding_id: usize };
pub const ExpandedName = struct { uri: []const u8, local: View };
pub const ExpandedElementBinding = struct { name: ExpandedName, binding_id: usize };
const ExpandedContext = struct {
    pub fn hash(_: @This(), key: Expanded) u64 {
        return std.hash.Wyhash.hash(std.hash.Wyhash.hash(0, key.uri), key.local);
    }
    pub fn eql(_: @This(), left: Expanded, right: Expanded) bool {
        return std.mem.eql(u8, left.uri, right.uri) and std.mem.eql(u8, left.local, right.local);
    }
};
/// Document-local scope. Prefix/local bytes borrow a single strict input encoding.
/// URI bytes are owned normalized UTF-8. Enter is atomic on failure.
pub const State = struct {
    bindings: std.ArrayList(Binding) = .empty,
    current: std.StringHashMapUnmanaged(usize) = .empty,
    uri_bytes: usize = 0,
    // Never rewound by leave or a failed enter. 0 is empty, 1 is reserved xml.
    next_binding_id: usize = 2,
    pub fn deinit(self: *State, a: std.mem.Allocator) void {
        self.leave(a, 0);
        self.bindings.deinit(a);
        self.current.deinit(a);
        self.* = undefined;
    }
    pub fn leave(self: *State, a: std.mem.Allocator, marker: usize) void {
        while (self.bindings.items.len > marker) {
            const binding = self.bindings.pop().?;
            if (binding.previous) |previous| self.current.getPtr(binding.prefix).?.* = previous else _ = self.current.remove(binding.prefix);
            self.uri_bytes -= binding.uri.len;
            a.free(binding.uri);
        }
    }
    fn bind(self: *State, a: std.mem.Allocator, prefix: View, value: @import("attribute_value.zig").Value, options: Options) !void {
        if (self.bindings.items.len >= options.max_bindings or self.uri_bytes > options.max_uri_bytes) return error.LimitExceeded;
        const next_id = std.math.add(usize, self.next_binding_id, 1) catch return error.LimitExceeded;
        const uri = try uris.normalize(a, value, options.max_uri_bytes - self.uri_bytes);
        errdefer a.free(uri);
        try uris.validate(prefix, uri);
        try self.bindings.ensureUnusedCapacity(a, 1);
        try self.current.ensureUnusedCapacity(a, 1);
        const previous = self.current.get(prefix.raw);
        self.current.putAssumeCapacity(prefix.raw, self.bindings.items.len);
        self.bindings.appendAssumeCapacity(.{ .prefix = prefix.raw, .uri = uri, .previous = previous, .binding_id = self.next_binding_id });
        self.next_binding_id = next_id;
        self.uri_bytes += uri.len;
    }
    fn resolve(self: *const State, name: qname.QName, attribute: bool) !Expanded {
        if (name.prefix) |prefix| {
            if (prefix.equals("xmlns", false)) return error.ReservedXmlNamespace;
            if (prefix.equals("xml", false)) return .{ .uri = uris.xml, .local = name.local.raw, .binding_id = 1 };
            const index = self.current.get(prefix.raw) orelse return error.UnboundXmlPrefix;
            const binding = self.bindings.items[index];
            return .{ .uri = binding.uri, .local = name.local.raw, .binding_id = binding.binding_id };
        }
        if (!attribute) {
            if (self.current.get("")) |index| {
                const binding = self.bindings.items[index];
                return .{ .uri = binding.uri, .local = name.local.raw, .binding_id = if (binding.uri.len == 0) 0 else binding.binding_id };
            }
        }
        return .{ .uri = "", .local = name.local.raw, .binding_id = 0 };
    }
    /// Returned URI borrows this scope; local name borrows the XML input.
    pub fn expandElement(self: *const State, name: View) !ExpandedName {
        return (try self.expandElementBinding(name)).name;
    }
    /// Nonreserved identity is unique within this State's parse lifetime, even
    /// after scope exit and allocator address reuse. Name keeps the old borrow.
    pub fn expandElementBinding(self: *const State, name: View) !ExpandedElementBinding {
        const parsed = try qname.parse(name);
        const resolved = try self.resolve(parsed, false);
        return .{ .name = .{ .uri = resolved.uri, .local = parsed.local }, .binding_id = resolved.binding_id };
    }
    pub fn expandAttribute(self: *const State, name: View) !ExpandedName {
        const parsed = try qname.parse(name);
        const resolved = try self.resolve(parsed, true);
        return .{ .uri = resolved.uri, .local = parsed.local };
    }
    pub fn enter(self: *State, a: std.mem.Allocator, tag: Tag, options: Options) !usize {
        const marker = self.bindings.items.len;
        errdefer self.leave(a, marker);
        // Declarations apply to the whole start tag, regardless of attribute order.
        for (tag.attributes) |attribute| {
            if (plain(attribute.name)) continue;
            const name = try qname.parse(attribute.name);
            if (declaration(name)) |prefix| try self.bind(a, prefix, attribute.value, options);
        }
        _ = try self.resolve(try qname.parse(tag.name), false);
        // Duplicate detection is local to this tag; persistent bindings still
        // use the caller allocator and are never stored in transient scratch.
        var scratch = @import("../compat/stack_fallback.zig").stackFallback(2048, a);
        const transient = scratch.get();
        var seen: std.HashMapUnmanaged(Expanded, void, ExpandedContext, 80) = .empty;
        defer seen.deinit(transient);
        var initial: [8]Expanded = undefined;
        var initial_count: usize = 0;
        for (tag.attributes) |attribute| {
            const expanded: Expanded = if (plain(attribute.name)) .{ .uri = "", .local = attribute.name.raw, .binding_id = 0 } else expanded: {
                const name = try qname.parse(attribute.name);
                if (declaration(name) != null) continue;
                break :expanded try self.resolve(name, true);
            };
            if (initial_count < initial.len) {
                for (initial[0..initial_count]) |previous| if ((ExpandedContext{}).eql(previous, expanded)) return error.DuplicateXmlExpandedAttribute;
                initial[initial_count] = expanded;
                initial_count += 1;
            } else {
                if (seen.count() == 0) {
                    try seen.ensureTotalCapacity(transient, 9);
                    for (initial) |previous| _ = try seen.getOrPut(transient, previous);
                }
                if ((try seen.getOrPut(transient, expanded)).found_existing) return error.DuplicateXmlExpandedAttribute;
            }
        }
        return marker;
    }
};
/// A valid name without a prefix that declares nothing, which is what most attributes have.
fn plain(name: View) bool {
    return name.encoding == .utf8 and name.raw.len != 0 and @import("characters.zig").nameStart(name.raw[0]) and
        @import("name_ascii.zig").run(name.raw) == name.raw.len and
        std.mem.indexOfScalar(u8, name.raw, ':') == null and !std.mem.eql(u8, name.raw, "xmlns");
}
fn declaration(name: qname.QName) ?View {
    if (name.prefix) |prefix| {
        return if (prefix.equals("xmlns", false)) name.local else null;
    }
    return if (name.local.equals("xmlns", false)) .{ .raw = "", .encoding = name.local.encoding } else null;
}

pub fn isDeclaration(name: View) !bool {
    return declaration(try qname.parse(name)) != null;
}
