const std = @import("std");
const xml = @import("../xml/root.zig");
const attrs = @import("xml_attributes.zig");
const document_xml = @import("document_xml.zig");
const content = @import("xml_part_content.zig");
const namespace_profile = @import("namespace_profile.zig");
const masterpage_parts = @import("masterpage_parts.zig");

pub const PartKind = enum { header, section, master_page, chart };

pub const Span = struct {
    start: usize,
    end: usize,
};

/// All element names borrow Tree.source (local) or Tree.uris (URI).
/// Child/sibling indices preserve XML order, including unsupported elements.
pub const Element = struct {
    name: xml.namespaces.ExpandedName,
    start_tag: Span,
    end_tag: ?Span = null,
    end: usize,
    parent: ?usize,
    first_child: ?usize = null,
    next_sibling: ?usize = null,
    last_child: ?usize = null,

    pub fn is(self: Element, uri: []const u8, local: []const u8) bool {
        // The local name tells most elements apart; the long URI is nearly always the same.
        return self.name.local.equals(local, false) and std.mem.eql(u8, self.name.uri, uri);
    }
};

pub const Options = struct {
    max_xml_bytes: usize = 128 * 1024 * 1024,
    max_nodes: usize = 2_000_000,
    xml: document_xml.Options = .{},
};

/// Owns an exact decoded header, section or master-page XML source and a namespace-aware element
/// index. Text, comments, CDATA, attributes, and unknown nodes stay in source;
/// this is not yet a semantic document model or a serializer.
pub const Tree = struct {
    source: []u8,
    elements: []Element,
    uris: [][]u8,
    part_kind: PartKind,
    section_ordinal: ?usize,
    item_index: usize,
    xml_report: xml.document.Report,
    /// Readings of this very source that a live session keeps. Copies of the tree borrow it.
    memo: ?*@import("tree_source_reads.zig").Memo = null,

    pub fn deinit(self: *Tree, a: std.mem.Allocator) void {
        if (self.memo) |memo| memo.destroy();
        for (self.uris) |uri| a.free(uri);
        a.free(self.uris);
        a.free(self.elements);
        a.free(self.source);
        self.* = undefined;
    }

    pub fn sourceOf(self: *const Tree, index: usize) []const u8 {
        const element = self.elements[index];
        return self.source[element.start_tag.start..element.end];
    }

    fn startTagSpan(self: *const Tree, raw: []const u8) !Span {
        const base = @intFromPtr(self.source.ptr);
        const pointer = @intFromPtr(raw.ptr);
        if (pointer < base or pointer - base > self.source.len) return error.InvalidSourceSpan;
        const at = pointer - base;
        if (raw.len > self.source.len - at) return error.InvalidSourceSpan;
        return .{ .start = at, .end = at + raw.len };
    }

    /// Bind a visitor's exact borrowed start tag to this immutable tree.
    pub fn startTagIndex(self: *const Tree, raw: []const u8) !usize {
        const span = try self.startTagSpan(raw);
        var low: usize = 0;
        var high = self.elements.len;
        while (low < high) {
            const mid = low + (high - low) / 2;
            if (self.elements[mid].start_tag.start < span.start) low = mid + 1 else high = mid;
        }
        if (low == self.elements.len or self.elements[low].start_tag.start != span.start or self.elements[low].start_tag.end != span.end) return error.SourceBindingMismatch;
        return low;
    }

    /// For source-ordered visitor events, advance over each indexed element at
    /// most once. Keep the caller cursor unchanged on an invalid source span.
    pub fn startTagIndexForward(self: *const Tree, raw: []const u8, cursor: *usize) !usize {
        const span = try self.startTagSpan(raw);
        var index = cursor.*;
        if (index > self.elements.len) return error.InvalidStartTagCursor;
        while (index < self.elements.len and self.elements[index].start_tag.start < span.start) : (index += 1) {}
        if (index == self.elements.len or self.elements[index].start_tag.start != span.start or self.elements[index].start_tag.end != span.end) return error.SourceBindingMismatch;
        cursor.* = index + 1;
        return index;
    }

    /// Returns the original XML value of one expanded attribute. Null means
    /// absent; an empty value remains present. The value borrows Tree.source
    /// and can be normalized with Value.toUtf8 while the tree remains alive.
    pub fn attributeValue(self: *const Tree, a: std.mem.Allocator, index: usize, uri: []const u8, local: []const u8) !?xml.attribute_value.Value {
        return @import("xml_part_attributes.zig").find(a, self, index, uri, local);
    }

    pub fn unprefixedAttributeValues(self: *const Tree, a: std.mem.Allocator, index: usize, names: []const []const u8, output: []?xml.attribute_value.Value) !void {
        return @import("xml_part_attributes.zig").findUnprefixedMany(a, self, index, names, output);
    }

    pub const ContentEvent = content.Event;
    pub const ContentVisitor = content.Visitor;
    pub const OrderedEvent = content.OrderedEvent;
    pub const OrderedVisitor = content.OrderedVisitor;

    /// Visits ordered CharData and CDATA chunks with their exact parent index.
    /// Raw content borrows this tree; callback failure may follow prior events.
    pub fn visitContent(self: *const Tree, a: std.mem.Allocator, visitor: ContentVisitor) !void {
        return content.visit(a, self, visitor);
    }

    /// Visits element boundaries and direct character/CDATA content in XML
    /// order. Unsupported elements are retained as indexed elements.
    pub fn visitOrdered(self: *const Tree, a: std.mem.Allocator, visitor: OrderedVisitor) !void {
        return content.visitOrdered(a, self, visitor);
    }
};

pub const max_captured_content_events = 16384;
const CapturedContent = struct {
    events: std.ArrayList(content.Event) = .empty,
    enabled: bool = true,

    fn append(self: *CapturedContent, a: std.mem.Allocator, event: content.Event) !void {
        if (!self.enabled) return;
        if (self.events.items.len == max_captured_content_events) {
            self.events.deinit(a);
            self.events = .empty;
            self.enabled = false;
            return;
        }
        try self.events.append(a, event);
    }
};

const Builder = struct {
    allocator: std.mem.Allocator,
    source: []u8,
    max_nodes: usize,
    part_kind: PartKind,
    elements: std.ArrayList(Element) = .empty,
    uris: std.ArrayList([]u8) = .empty,
    uri_map: std.StringHashMapUnmanaged(usize) = .empty,
    // Values borrow our owned URI pool; keys never borrow namespace allocations.
    bound_uris: std.AutoHashMapUnmanaged(usize, []const u8) = .empty,
    stack: std.ArrayList(usize) = .empty,
    content_events: ?*CapturedContent = null,

    fn onContent(raw: *anyopaque, value: xml.text_content.View, depth: usize) anyerror!void {
        const self: *Builder = @ptrCast(@alignCast(raw));
        if (depth == 0 or depth != self.stack.items.len) return error.InvalidSectionTreeDepth;
        try self.content_events.?.append(self.allocator, .{ .parent_index = self.stack.items[depth - 1], .value = value });
    }

    fn deinit(self: *Builder) void {
        self.stack.deinit(self.allocator);
        self.bound_uris.deinit(self.allocator);
        self.uri_map.deinit(self.allocator);
        for (self.uris.items) |uri| self.allocator.free(uri);
        self.uris.deinit(self.allocator);
        self.elements.deinit(self.allocator);
    }

    fn span(self: *const Builder, raw: []const u8) !Span {
        const base = @intFromPtr(self.source.ptr);
        const start_ptr = @intFromPtr(raw.ptr);
        if (start_ptr < base or start_ptr - base > self.source.len) return error.InvalidSourceSpan;
        const start = start_ptr - base;
        if (raw.len > self.source.len - start) return error.InvalidSourceSpan;
        return .{ .start = start, .end = start + raw.len };
    }

    fn internUri(self: *Builder, uri: []const u8) ![]const u8 {
        if (self.uri_map.get(uri)) |index| return self.uris.items[index];
        const copy = try self.allocator.dupe(u8, uri);
        errdefer self.allocator.free(copy);
        const index = self.uris.items.len;
        try self.uris.append(self.allocator, copy);
        errdefer _ = self.uris.pop();
        try self.uri_map.put(self.allocator, copy, index);
        return copy;
    }

    fn internBoundUri(self: *Builder, binding_id: usize, uri: []const u8) ![]const u8 {
        if (self.bound_uris.get(binding_id)) |owned| return owned;
        const owned = try self.internUri(uri);
        // On failure the owned URI remains in the pool for Builder.deinit.
        try self.bound_uris.put(self.allocator, binding_id, owned);
        return owned;
    }

    fn onTag(raw: *anyopaque, tag: xml.tags.Tag, scope: *const xml.namespaces.State, depth: usize) anyerror!void {
        const self: *Builder = @ptrCast(@alignCast(raw));
        if (tag.kind == .end) {
            if (self.stack.items.len != depth) return error.InvalidSectionTreeDepth;
            const index = self.stack.pop().?;
            const closing = try self.span(tag.raw);
            self.elements.items[index].end_tag = closing;
            self.elements.items[index].end = closing.end;
            return;
        }
        if (depth != self.stack.items.len + 1) return error.InvalidSectionTreeDepth;
        if (depth == 1) {
            const valid = switch (self.part_kind) {
                .header => try attrs.element(tag, scope, document_xml.head_uri, "head"),
                .section => try attrs.element(tag, scope, document_xml.section_uri, "sec"),
                .master_page => try masterpage_parts.isRootTag(tag, scope),
                .chart => try attrs.element(tag, scope, @import("chart_namespace.zig").uri, "chartSpace"),
            };
            if (!valid) {
                if (self.part_kind == .chart) return error.InvalidChartRoot;
                const local: []const u8, const suffix: []const u8 = switch (self.part_kind) {
                    .header => .{ "head", "head" },
                    .section => .{ "sec", "section" },
                    .master_page => .{ "masterPage", "master-page" },
                    .chart => unreachable,
                };
                if (namespace_profile.isVersionedRoot(try scope.expandElement(tag.name), local, suffix)) return error.UnsupportedHwpxNamespaceProfile;
                return switch (self.part_kind) {
                    .header => error.InvalidHeaderRoot,
                    .section => error.InvalidSectionRoot,
                    .master_page => error.InvalidMasterPageRoot,
                    .chart => unreachable,
                };
            }
        }
        if (self.elements.items.len == self.max_nodes) return error.LimitExceeded;
        const expanded = try scope.expandElementBinding(tag.name);
        const name = expanded.name;
        const owned_uri = try self.internBoundUri(expanded.binding_id, name.uri);
        const opening = try self.span(tag.raw);
        const parent: ?usize = if (self.stack.items.len == 0) null else self.stack.items[self.stack.items.len - 1];
        const index = self.elements.items.len;
        try self.elements.append(self.allocator, .{
            .name = .{ .uri = owned_uri, .local = name.local },
            .start_tag = opening,
            .end = opening.end,
            .parent = parent,
        });
        if (parent) |parent_index| {
            const previous = self.elements.items[parent_index].last_child;
            if (previous) |sibling| self.elements.items[sibling].next_sibling = index else self.elements.items[parent_index].first_child = index;
            self.elements.items[parent_index].last_child = index;
        }
        if (tag.kind == .start) try self.stack.append(self.allocator, index);
    }
};

/// The returned tree owns a copy of bytes, independent of the ZIP archive and
/// the caller's buffer. XML syntax and namespace checks use the common SSOT.
pub fn parse(a: std.mem.Allocator, bytes: []const u8, part_kind: PartKind, part_ordinal: ?usize, item_index: usize, options: Options) !Tree {
    return parseInternal(a, bytes, part_kind, part_ordinal, item_index, options, null, null);
}

/// Request-local content borrows tree.source. Consume before changing or freeing
/// the tree, and free events separately; no content cache survives editor open.
pub const ParsedWithContent = struct { tree: Tree, events: ?[]content.Event };

pub fn parseWithContent(a: std.mem.Allocator, bytes: []const u8, part_kind: PartKind, part_ordinal: ?usize, item_index: usize, options: Options) !ParsedWithContent {
    var events: CapturedContent = .{};
    defer events.events.deinit(a);
    var tree = try parseInternal(a, bytes, part_kind, part_ordinal, item_index, options, &events, null);
    errdefer tree.deinit(a);
    return .{ .tree = tree, .events = if (events.enabled) try events.events.toOwnedSlice(a) else null };
}

fn parseInternal(a: std.mem.Allocator, bytes: []const u8, part_kind: PartKind, part_ordinal: ?usize, item_index: usize, options: Options, events: ?*CapturedContent, inspector: ?*document_xml.Inspector) !Tree {
    if ((part_kind == .header or part_kind == .chart) != (part_ordinal == null)) return error.InvalidPartOrdinal;
    if (bytes.len > options.max_xml_bytes) return error.LimitExceeded;
    const source = try a.dupe(u8, bytes);
    errdefer a.free(source);
    var builder: Builder = .{ .allocator = a, .source = source, .max_nodes = options.max_nodes, .part_kind = part_kind, .content_events = events };
    defer builder.deinit();
    var inspected = HeaderInspection{ .builder = &builder, .inspector = inspector };
    const report = try document_xml.visitBytes(a, source, options.max_xml_bytes, options.xml, if (inspector != null)
        .{ .context = &inspected, .on_tag = HeaderInspection.onTag }
    else
        .{ .context = &builder, .on_tag = Builder.onTag, .on_content = if (events != null) Builder.onContent else null });
    // A non-header is fully syntax/namespace validated before root classification,
    // just as document_structure.inspect's report-only path does.
    if (inspector) |value| if (value.kind != .header) return error.InvalidHeaderRoot;
    if (builder.stack.items.len != 0 or builder.elements.items.len != report.elements) return error.InvalidSectionTreeDepth;
    const elements = try builder.elements.toOwnedSlice(a);
    errdefer a.free(elements);
    const uris = try builder.uris.toOwnedSlice(a);
    return .{
        .source = source,
        .elements = elements,
        .uris = uris,
        .part_kind = part_kind,
        .section_ordinal = if (part_kind == .section) part_ordinal else null,
        .item_index = item_index,
        .xml_report = report,
    };
}

/// Build the immutable header index in the same pass as structure metadata.
/// The caller owns both returned values independently.
pub const InspectedHeader = struct { tree: Tree, report: document_xml.Report };
pub fn parseInspectedHeader(a: std.mem.Allocator, bytes: []const u8, item_index: usize, options: Options) !InspectedHeader {
    var inspector: document_xml.Inspector = .{ .allocator = a, .max_attribute_bytes = options.xml.max_attribute_bytes };
    errdefer if (inspector.header_version) |version| a.free(version);
    const tree = try parseInternal(a, bytes, .header, null, item_index, options, null, &inspector);
    return .{ .tree = tree, .report = .{
        .kind = inspector.kind,
        .xml_bytes = bytes.len,
        .elements = tree.xml_report.elements,
        .direct_paragraphs = inspector.direct_paragraphs,
        .declared_section_count = inspector.declared_section_count,
        .header_version = inspector.header_version,
    } };
}
const HeaderInspection = struct {
    builder: *Builder,
    inspector: ?*document_xml.Inspector,
    fn onTag(raw: *anyopaque, tag: xml.tags.Tag, scope: *const xml.namespaces.State, depth: usize) anyerror!void {
        const self: *HeaderInspection = @ptrCast(@alignCast(raw));
        try document_xml.Inspector.onTag(self.inspector.?, tag, scope, depth);
        if (self.inspector.?.kind == .header) try Builder.onTag(self.builder, tag, scope, depth);
    }
};
