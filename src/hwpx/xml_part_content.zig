const std = @import("std");
const xml = @import("../xml/root.zig");
const document_xml = @import("document_xml.zig");

/// Raw content borrows the XML part tree. CDATA delimiters are not included in
/// View.raw; View.toUtf8 performs the common XML decoding when requested.
pub const Event = struct {
    parent_index: usize,
    value: xml.text_content.View,
};

pub const Visitor = struct {
    context: *anyopaque,
    on_content: *const fn (*anyopaque, Event) anyerror!void,
};

/// Empty elements have one event, while non-empty elements have separate
/// opening and closing events. Content retains the same direct parent index.
pub const OrderedEvent = union(enum) {
    start_element: usize,
    end_element: usize,
    empty_element: usize,
    content: Event,
};

pub const OrderedVisitor = struct {
    context: *anyopaque,
    on_event: *const fn (*anyopaque, OrderedEvent) anyerror!void,
};

/// Connects each text or CDATA run to its exact indexed parent without another
/// retained table.
pub fn visit(a: std.mem.Allocator, tree: anytype, visitor: Visitor) !void {
    const Adapter = struct {
        visitor: Visitor,

        fn onEvent(raw: *anyopaque, event: OrderedEvent) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            switch (event) {
                .content => |value| try self.visitor.on_content(self.visitor.context, value),
                else => {},
            }
        }
    };
    var adapter: Adapter = .{ .visitor = visitor };
    return visitOrdered(a, tree, .{ .context = &adapter, .on_event = Adapter.onEvent });
}

/// Replays all XML part element boundaries and direct content in original-XML
/// order, checking each event against the retained element index.
///
/// The source passed every XML rule when the tree was built and does not change
/// afterwards. The index already says where each tag is, so only the text between
/// tags is read again. A document is replayed many times per edit.
pub fn visitOrdered(a: std.mem.Allocator, tree: anytype, visitor: OrderedVisitor) !void {
    if (tree.elements.len == 0 or tree.elements[0].name.local.encoding != .utf8) return visitParsed(a, tree, visitor);
    const stack = try a.alloc(usize, tree.xml_report.max_depth);
    defer a.free(stack);
    var depth: usize = 0;
    const source: []const u8 = tree.source;
    var known_uri: ?[*]const u8 = null;
    var next: usize = 0;
    var at: usize = 0;
    while (next < tree.elements.len or depth != 0) {
        const parent: ?usize = if (depth == 0) null else stack[depth - 1];
        const closing = if (parent) |index| tree.elements[index].end_tag orelse return error.InvalidSourceSpan else null;
        const opening = next < tree.elements.len and (closing == null or tree.elements[next].start_tag.start < closing.?.start);
        const tag = if (opening) tree.elements[next].start_tag else closing.?;
        if (tag.start < at or tag.end <= tag.start or tag.end > source.len or source[tag.start] != '<' or source[tag.end - 1] != '>') return error.InvalidSourceSpan;
        if (parent) |index| try contentRuns(source[at..tag.start], index, visitor);
        at = tag.end;
        if (!opening) {
            depth -= 1;
            try visitor.on_event(visitor.context, .{ .end_element = parent.? });
            continue;
        }
        const index = next;
        const node = tree.elements[index];
        if (node.parent != parent or (parent == null and index != 0)) return error.InvalidSectionTreeDepth;
        if (node.end != (node.end_tag orelse node.start_tag).end) return error.InvalidSourceSpan;
        if (known_uri != node.name.uri.ptr) {
            for (tree.uris) |uri| {
                if (uri.ptr == node.name.uri.ptr) break;
            } else return error.InvalidSectionTreeName;
            known_uri = node.name.uri.ptr;
        }
        next += 1;
        if (node.end_tag != null) {
            if (depth == stack.len) return error.InvalidSectionTreeDepth;
            stack[depth] = index;
            depth += 1;
            try visitor.on_event(visitor.context, .{ .start_element = index });
        } else try visitor.on_event(visitor.context, .{ .empty_element = index });
    }
}

/// The text and CDATA between two neighbouring tags; comments and processing
/// instructions separate runs and are not reported.
fn contentRuns(raw: []const u8, parent: usize, visitor: OrderedVisitor) !void {
    var at: usize = 0;
    while (at < raw.len) {
        const rest = raw[at..];
        if (rest[0] != '<') {
            const end = std.mem.indexOfScalar(u8, rest, '<') orelse rest.len;
            try contentRun(.char_data, rest[0..end], parent, visitor);
            at += end;
            continue;
        }
        const open: []const u8, const close: []const u8 = if (std.mem.startsWith(u8, rest, "<![CDATA["))
            .{ "<![CDATA[", "]]>" }
        else if (std.mem.startsWith(u8, rest, "<!--"))
            .{ "<!--", "-->" }
        else if (std.mem.startsWith(u8, rest, "<?"))
            .{ "<?", "?>" }
        else
            return error.InvalidSourceSpan;
        const end = std.mem.indexOfPos(u8, rest, open.len, close) orelse return error.InvalidSourceSpan;
        if (close[0] == ']') try contentRun(.cdata, rest[open.len..end], parent, visitor);
        at += end + close.len;
    }
}

fn contentRun(kind: xml.text_content.Kind, raw: []const u8, parent: usize, visitor: OrderedVisitor) !void {
    // The scalar count is a parser statistic; a replay does not count again.
    try visitor.on_event(visitor.context, .{ .content = .{
        .parent_index = parent,
        .value = .{ .kind = kind, .raw = raw, .encoding = .utf8, .scalars = 0, .reference_options = .{} },
    } });
}

/// The same events from the XML parser itself, for sources in other encodings.
pub fn visitParsed(a: std.mem.Allocator, tree: anytype, visitor: OrderedVisitor) !void {
    const Context = struct {
        allocator: std.mem.Allocator,
        tree: @TypeOf(tree),
        visitor: OrderedVisitor,
        next_element: usize = 0,
        stack: std.ArrayList(usize) = .empty,

        fn deinit(self: *@This()) void {
            self.stack.deinit(self.allocator);
        }

        fn matches(self: *const @This(), raw: []const u8, span: anytype) bool {
            const base = @intFromPtr(self.tree.source.ptr);
            const ptr = @intFromPtr(raw.ptr);
            return ptr >= base and ptr - base <= self.tree.source.len and
                raw.len <= self.tree.source.len - (ptr - base) and
                span.start == ptr - base and span.end == ptr - base + raw.len;
        }

        fn matchesName(node: anytype, tag: xml.tags.Tag, scope: *const xml.namespaces.State) !bool {
            const name = try scope.expandElement(tag.name);
            return std.mem.eql(u8, node.name.uri, name.uri) and node.name.local.encoding == name.local.encoding and std.mem.eql(u8, node.name.local.raw, name.local.raw);
        }

        fn onTag(raw: *anyopaque, tag: xml.tags.Tag, scope: *const xml.namespaces.State, depth: usize) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            if (tag.kind == .end) {
                if (depth == 0 or depth != self.stack.items.len) return error.InvalidSectionTreeDepth;
                const index = self.stack.pop().?;
                const node = self.tree.elements[index];
                const span = node.end_tag orelse return error.InvalidSourceSpan;
                if (!self.matches(tag.raw, span) or node.end != span.end) return error.InvalidSourceSpan;
                if (!try matchesName(node, tag, scope)) return error.InvalidSectionTreeName;
                try self.visitor.on_event(self.visitor.context, .{ .end_element = index });
                return;
            }
            if (depth != self.stack.items.len + 1 or self.next_element >= self.tree.elements.len) return error.InvalidSectionTreeDepth;
            const index = self.next_element;
            const node = self.tree.elements[index];
            if (!self.matches(tag.raw, node.start_tag)) return error.InvalidSourceSpan;
            if (!try matchesName(node, tag, scope)) return error.InvalidSectionTreeName;
            if (tag.kind == .empty and (node.end_tag != null or node.end != node.start_tag.end)) return error.InvalidSourceSpan;
            if (tag.kind == .start and node.end_tag == null) return error.InvalidSourceSpan;
            const parent: ?usize = if (self.stack.items.len == 0) null else self.stack.items[self.stack.items.len - 1];
            if (node.parent != parent) return error.InvalidSectionTreeDepth;
            self.next_element += 1;
            if (tag.kind == .start) try self.stack.append(self.allocator, index);
            try self.visitor.on_event(self.visitor.context, if (tag.kind == .start) .{ .start_element = index } else .{ .empty_element = index });
        }

        fn onContent(raw: *anyopaque, value: xml.text_content.View, depth: usize) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            if (depth == 0 or depth != self.stack.items.len) return error.InvalidSectionTreeDepth;
            try self.visitor.on_event(self.visitor.context, .{ .content = .{ .parent_index = self.stack.items[depth - 1], .value = value } });
        }
    };
    var context: Context = .{ .allocator = a, .tree = tree, .visitor = visitor };
    defer context.deinit();
    var options = document_xml.Options{};
    options.max_elements = tree.xml_report.elements;
    options.max_events = tree.xml_report.events;
    options.max_attributes = tree.xml_report.attributes;
    options.max_references = tree.xml_report.references;
    options.max_depth = tree.xml_report.max_depth;
    const report = try document_xml.visitBytes(a, tree.source, tree.source.len, options, .{ .context = &context, .on_tag = Context.onTag, .on_content = Context.onContent });
    if (context.next_element != tree.elements.len or context.stack.items.len != 0 or !std.meta.eql(report, tree.xml_report)) return error.InvalidSectionTreeDepth;
}
