const std = @import("std");
const xml = @import("../xml/root.zig");
const zip = @import("../zip/archive.zig");
const document_xml = @import("document_xml.zig");
const content_manifest = @import("content_manifest.zig");
const document_structure = @import("document_structure.zig");
const masterpage_parts = @import("masterpage_parts.zig");
const namespace_profile = @import("namespace_profile.zig");
const trees = @import("xml_part_tree.zig");
const text_child_names = @import("text_child_names.zig");
const selection = @import("compatibility_selection.zig");

pub const InlineKind = enum(u8) {
    tab,
    fw_space,
    nb_space,
    line_break,
    title_mark,
    markpen_begin,
    markpen_end,
    hypen,
    unknown,
};

pub const OtherContentKind = enum(u8) {
    script,
    string_param,
    shape_comment,
    integer_param,
    boolean_param,
    meta_tag,
    first_key,
    main_text,
    sub_text,
    unknown,
};

pub const Location = struct {
    section_ordinal: usize,
    item_index: usize,
    paragraph_ordinal: usize,
    run_ordinal: usize,
    text_ordinal: usize,
    /// section_ordinal is valid only for section events. Master-page events
    /// use part_ordinal and set part_kind to master_page.
    part_kind: PartKind = .section,
    part_ordinal: usize = 0,
};

pub const PartKind = enum { section, master_page };

pub const InlineEvent = struct { location: Location, kind: InlineKind, tag: xml.tags.Tag, scope: *const xml.namespaces.State };
pub const BoundaryEvent = struct { location: Location, tag: xml.tags.Tag, scope: *const xml.namespaces.State };

/// Tag and scope borrow the XML visitor's storage. Text bytes are normalized
/// UTF-8 and borrow a temporary allocation. Copy anything retained past the
/// callback. Start/end events preserve nested inline element boundaries.
pub const Event = union(enum) {
    paragraph_start: BoundaryEvent,
    paragraph_end: BoundaryEvent,
    run_start: BoundaryEvent,
    run_end: BoundaryEvent,
    text_start: struct { location: Location, tag: xml.tags.Tag, scope: *const xml.namespaces.State },
    text_end: Location,
    content: struct { location: Location, bytes: []const u8 },
    inline_start: InlineEvent,
    inline_end: InlineEvent,
    inline_empty: InlineEvent,
};

pub const Visitor = struct {
    context: *anyopaque,
    on_event: *const fn (*anyopaque, Event) anyerror!void,
};

pub const Options = struct {
    max_section_xml_bytes: usize = 128 * 1024 * 1024,
    max_total_section_xml_bytes: usize = 256 * 1024 * 1024,
    max_text_elements: usize = 2_000_000,
    max_inline_elements: usize = 2_000_000,
    max_text_bytes: usize = 64 * 1024 * 1024,
    max_attribute_bytes: usize = 4096,
    branch_policy: selection.Policy = .{},
    xml: document_xml.Options = .{},
};

pub const MasterOptions = struct {
    max_parts: usize = 4096,
    max_part_xml_bytes: usize = 32 * 1024 * 1024,
    max_total_xml_bytes: usize = 128 * 1024 * 1024,
    scan: Options = .{},
};

pub const MasterReport = struct {
    parts: usize = 0,
    sub_lists: usize = 0,
    text: Report = .{},
    xml_bytes: usize = 0,
};

pub const Report = struct {
    sections: usize = 0,
    paragraphs: usize = 0,
    direct_paragraphs: usize = 0,
    sections_without_direct_paragraph: usize = 0,
    paragraphs_without_direct_run: usize = 0,
    runs: usize = 0,
    non_direct_runs: usize = 0,
    text_elements: usize = 0,
    empty_text_elements: usize = 0,
    text_bytes: usize = 0,
    text_chunks: usize = 0,
    inline_counts: [@typeInfo(InlineKind).@"enum".field_names.len]usize = @splat(0),
    non_direct_text_elements: usize = 0,
    nested_inline_elements: usize = 0,
    non_text_content_chunks: usize = 0,
    other_content_counts: [@typeInfo(OtherContentKind).@"enum".field_names.len]usize = @splat(0),
    decoded_xml_bytes: usize = 0,

    pub fn inlineCount(self: *const Report, kind: InlineKind) usize {
        return self.inline_counts[@backingInt(kind)];
    }

    pub fn issues(self: *const Report) usize {
        return self.sections_without_direct_paragraph + self.paragraphs_without_direct_run + self.non_direct_runs +
            self.non_direct_text_elements + self.nested_inline_elements + self.inlineCount(.unknown) + self.otherContentCount(.unknown);
    }

    pub fn otherContentCount(self: *const Report, kind: OtherContentKind) usize {
        return self.other_content_counts[@backingInt(kind)];
    }
};

const Node = struct {
    kind: enum { other, paragraph, run, text, control } = .other,
    inline_kind: InlineKind = .unknown,
    other_content_kind: OtherContentKind = .unknown,
    paragraph: usize = 0,
    run: usize = 0,
    text: usize = 0,
    direct_runs: usize = 0,
    active: bool = true,
    is_switch: bool = false,
    is_branch: bool = false,
    selected: selection.State = .{},
    in_scope: bool = true,
};

// Both parser callbacks and fresh-tree replay feed these exact transitions.
const ScanTag = struct {
    kind: @FieldType(xml.tags.Tag, "kind"),
    name: xml.namespaces.ExpandedName,
    element_index: usize = 0,
    stream: ?struct { tag: xml.tags.Tag, scope: *const xml.namespaces.State } = null,
    /// Set by a replay, which has no parsed tag: the element's own source tag answers instead.
    tree: ?*const trees.Tree = null,

    fn is(self: ScanTag, uri: []const u8, local: []const u8) bool {
        return std.mem.eql(u8, self.name.uri, uri) and self.name.local.equals(local, false);
    }
};

fn inlineKind(name: xml.namespaces.ExpandedName) InlineKind {
    const model = text_child_names.modelKindExpanded(name) orelse return .unknown;
    return switch (model) {
        .tab => .tab,
        .fw_space => .fw_space,
        .nb_space => .nb_space,
        .line_break => .line_break,
        .title_mark => .title_mark,
        .markpen_begin => .markpen_begin,
        .markpen_end => .markpen_end,
        .hypen => .hypen,
        else => .unknown,
    };
}

fn otherContentKind(name: xml.namespaces.ExpandedName) OtherContentKind {
    if (!std.mem.eql(u8, name.uri, document_xml.paragraph_uri)) return .unknown;
    if (name.local.equals("script", false)) return .script;
    if (name.local.equals("stringParam", false)) return .string_param;
    if (name.local.equals("shapeComment", false)) return .shape_comment;
    if (name.local.equals("integerParam", false)) return .integer_param;
    if (name.local.equals("booleanParam", false)) return .boolean_param;
    if (name.local.equals("metaTag", false)) return .meta_tag;
    if (name.local.equals("firstKey", false)) return .first_key;
    if (name.local.equals("mainText", false)) return .main_text;
    if (name.local.equals("subText", false)) return .sub_text;
    return .unknown;
}

const Scanner = struct {
    allocator: std.mem.Allocator,
    options: Options,
    report: *Report,
    visitor: ?Visitor = null,
    location_visitor: ?LocationVisitor = null,
    section_ordinal: usize,
    item_index: usize,
    mode: PartKind = .section,
    sub_lists: usize = 0,
    paragraphs_in_part: usize = 0,
    nodes: [256]Node = @splat(.{}),
    current_text_bytes: usize = 0,

    fn location(self: *const Scanner, node: Node) Location {
        return .{
            .section_ordinal = self.section_ordinal,
            .item_index = self.item_index,
            .paragraph_ordinal = node.paragraph,
            .run_ordinal = node.run,
            .text_ordinal = node.text,
            .part_kind = self.mode,
            .part_ordinal = self.section_ordinal,
        };
    }

    fn emit(self: *Scanner, event: Event) !void {
        if (self.visitor) |visitor| try visitor.on_event(visitor.context, event);
    }

    fn boundary(self: *Scanner, comptime kind: std.meta.Tag(Event), tag: ScanTag, node: Node) !void {
        if (self.location_visitor) |v| switch (kind) {
            .run_start, .text_start => if (v.on_location) |visit| try visit(v.context, tag.element_index, self.location(node)),
            .paragraph_start => if (v.on_paragraph) |visit| try visit(v.context, tag.element_index, self.location(node)),
            else => {},
        };
        if (tag.stream) |source| try self.emit(@unionInit(Event, @tagName(kind), .{ .location = self.location(node), .tag = source.tag, .scope = source.scope }));
    }

    fn inlineEvent(self: *Scanner, comptime kind: std.meta.Tag(Event), tag: ScanTag, node: Node) !void {
        if (tag.stream) |source| try self.emit(@unionInit(Event, @tagName(kind), .{ .location = self.location(node), .kind = node.inline_kind, .tag = source.tag, .scope = source.scope }));
    }

    fn onTag(raw: *anyopaque, tag: xml.tags.Tag, scope: *const xml.namespaces.State, depth: usize) anyerror!void {
        const self: *Scanner = @ptrCast(@alignCast(raw));
        try self.consumeTag(.{ .kind = tag.kind, .name = try scope.expandElement(tag.name), .stream = .{ .tag = tag, .scope = scope } }, depth);
    }

    fn consumeTag(self: *Scanner, value: ScanTag, depth: usize) !void {
        if (depth == 0 or depth > self.nodes.len) return error.LimitExceeded;
        if (value.kind == .end) {
            const node = self.nodes[depth - 1];
            if (!node.active) return;
            switch (node.kind) {
                .paragraph => {
                    if (node.direct_runs == 0) self.report.paragraphs_without_direct_run += 1;
                    try self.boundary(.paragraph_end, value, node);
                },
                .run => try self.boundary(.run_end, value, node),
                .text => {
                    if (self.current_text_bytes == 0) self.report.empty_text_elements += 1;
                    try self.emit(.{ .text_end = self.location(node) });
                    self.current_text_bytes = 0;
                },
                .control => try self.inlineEvent(.inline_end, value, node),
                else => {},
            }
            return;
        }
        if (depth == 1) {
            const valid_root = switch (self.mode) {
                .section => value.is(document_xml.section_uri, "sec"),
                .master_page => value.is("", "masterPage"),
            };
            if (!valid_root) {
                if (self.mode == .section and namespace_profile.isVersionedRoot(value.name, "sec", "section")) return error.UnsupportedHwpxNamespaceProfile;
                return if (self.mode == .section) error.InvalidSectionRoot else error.InvalidMasterPageRoot;
            }
        }
        const parent: Node = if (depth == 1) .{} else self.nodes[depth - 2];
        var node = parent;
        node.active = parent.active;
        node.in_scope = parent.in_scope;
        if (self.mode == .master_page) {
            if (depth == 1) node.in_scope = false else if (depth == 2) {
                node.in_scope = value.is(document_xml.paragraph_uri, "subList");
                self.sub_lists += @intFromBool(node.in_scope);
                node.active = node.in_scope;
            }
        }
        node.is_switch = false;
        node.is_branch = false;
        node.selected = .{};
        if (parent.active and parent.is_switch) {
            const is_case = value.is(document_xml.paragraph_uri, "case");
            const is_default = if (is_case) false else value.is(document_xml.paragraph_uri, "default");
            if (is_case or is_default) {
                node.is_branch = true;
                const state = &self.nodes[depth - 2].selected;
                node.active = if (value.stream) |source|
                    try selection.choose(self.allocator, source.tag, source.scope, is_case, self.options.max_attribute_bytes, self.options.branch_policy, state)
                else
                    try selection.chooseTree(self.allocator, value.tree.?, value.element_index, is_case, self.options.max_attribute_bytes, self.options.branch_policy, state);
            }
        }
        if (parent.active and (parent.kind == .run or parent.is_branch) and value.is(document_xml.paragraph_uri, "switch")) node.is_switch = true;
        if (!node.active) {
            node.kind = .other;
            if (value.kind == .start) self.nodes[depth - 1] = node;
            return;
        }
        node.kind = .other;
        node.inline_kind = .unknown;
        node.other_content_kind = otherContentKind(value.name);
        if (parent.text != 0) {
            node.kind = .control;
            node.inline_kind = inlineKind(value.name);
            const used = inlineTotal(self.report);
            if (used == self.options.max_inline_elements) return error.LimitExceeded;
            self.report.inline_counts[@backingInt(node.inline_kind)] += 1;
            if (parent.kind == .control) self.report.nested_inline_elements += 1;
            if (value.kind == .empty) try self.inlineEvent(.inline_empty, value, node) else try self.inlineEvent(.inline_start, value, node);
        } else if (value.is(document_xml.paragraph_uri, "p")) {
            self.report.paragraphs += 1;
            self.paragraphs_in_part += 1;
            node.kind = .paragraph;
            node.paragraph = self.report.paragraphs;
            node.run = 0;
            node.text = 0;
            node.direct_runs = 0;
            try self.boundary(.paragraph_start, value, node);
            if (value.kind == .empty) {
                self.report.paragraphs_without_direct_run += 1;
                try self.boundary(.paragraph_end, value, node);
            }
        } else if (value.is(document_xml.paragraph_uri, "run")) {
            self.report.runs += 1;
            node.kind = .run;
            node.run = self.report.runs;
            node.text = 0;
            if (parent.kind == .paragraph) {
                self.nodes[depth - 2].direct_runs += 1;
            } else self.report.non_direct_runs += 1;
            try self.boundary(.run_start, value, node);
            if (value.kind == .empty) try self.boundary(.run_end, value, node);
        } else if (value.is(document_xml.paragraph_uri, "t")) {
            if (self.report.text_elements == self.options.max_text_elements) return error.LimitExceeded;
            self.report.text_elements += 1;
            node.kind = .text;
            node.text = self.report.text_elements;
            self.current_text_bytes = 0;
            if (parent.kind != .run) self.report.non_direct_text_elements += 1;
            try self.boundary(.text_start, value, node);
            if (value.kind == .empty) {
                self.report.empty_text_elements += 1;
                try self.emit(.{ .text_end = self.location(node) });
            }
        }
        if (value.kind == .start) self.nodes[depth - 1] = node;
    }

    fn inlineTotal(report: *const Report) usize {
        var result: usize = 0;
        for (report.inline_counts) |count| result += count;
        return result;
    }

    fn onContent(raw: *anyopaque, value: xml.text_content.View, depth: usize) anyerror!void {
        const self: *Scanner = @ptrCast(@alignCast(raw));
        if (depth == 0 or depth > self.nodes.len) return error.LimitExceeded;
        const node = self.nodes[depth - 1];
        if (!node.active or (self.mode == .master_page and !node.in_scope)) return;
        if (node.text == 0) {
            // XML formatting whitespace is not document text. Flag only
            // non-whitespace content that no hp:t owner receives.
            const bytes = try value.toUtf8(self.allocator, self.options.max_section_xml_bytes);
            defer self.allocator.free(bytes);
            for (bytes) |byte| if (!std.ascii.isWhitespace(byte)) {
                self.report.non_text_content_chunks += 1;
                self.report.other_content_counts[@backingInt(node.other_content_kind)] += 1;
                break;
            };
            return;
        }
        const remaining = self.options.max_text_bytes - self.report.text_bytes;
        const bytes = try value.toUtf8(self.allocator, remaining);
        defer self.allocator.free(bytes);
        self.report.text_bytes += bytes.len;
        self.current_text_bytes += bytes.len;
        self.report.text_chunks += 1;
        try self.emit(.{ .content = .{ .location = self.location(node), .bytes = bytes } });
    }
};

/// Re-reads structure-selected sections in spine order. Raw mode observes all
/// branches; selected mode uses only caller-declared capabilities. Neither
/// mode converts inline controls into characters.
pub fn inspect(a: std.mem.Allocator, archive: zip.Archive, manifest: content_manifest.Manifest, sections: []const document_structure.Section, options: Options, visitor: ?Visitor) !Report {
    try selection.validate(options.branch_policy);
    var report: Report = .{ .sections = sections.len };
    var remaining = options.max_total_section_xml_bytes;
    for (sections, 0..) |section, ordinal| {
        report.direct_paragraphs += section.direct_paragraphs;
        if (section.direct_paragraphs == 0) report.sections_without_direct_paragraph += 1;
        const item = manifest.items[section.item_index];
        const entry_index = item.entry_index orelse return error.ExternalSpineXml;
        const max_bytes = @min(options.max_section_xml_bytes, remaining);
        const bytes = try archive.decode(archive.entries[entry_index], max_bytes);
        defer archive.allocator.free(bytes);
        try scanSource(a, bytes, ordinal, section.item_index, options, &report, visitor);
        remaining -= bytes.len;
    }
    report.decoded_xml_bytes = options.max_total_section_xml_bytes - remaining;
    return report;
}

/// The same events and report as inspect, taken from the pass that inspects the structure, so a
/// reader of both does not parse every section twice. Keep it in place once companion() is lent.
pub const Alongside = struct {
    allocator: std.mem.Allocator,
    options: Options,
    visitor: Visitor,
    report: Report = .{},
    scanner: Scanner = undefined,
    remaining: usize,
    sections: usize = 0,
    failure: ?anyerror = null,

    pub fn init(a: std.mem.Allocator, options: Options, visitor: Visitor) Alongside {
        var self: Alongside = .{ .allocator = a, .options = options, .visitor = visitor, .remaining = options.max_total_section_xml_bytes };
        selection.validate(options.branch_policy) catch |err| {
            self.failure = err;
        };
        return self;
    }

    pub fn companion(self: *Alongside) document_xml.Companion {
        return .{ .context = self, .accepts = accepts, .on_tag = onTag, .on_content = onContent };
    }

    fn accepts(raw: *anyopaque, kind: document_xml.Kind, item_index: usize, bytes: usize) bool {
        const self: *Alongside = @ptrCast(@alignCast(raw));
        if (self.failure != null or kind != .section) return false;
        if (bytes > @min(self.options.max_section_xml_bytes, self.remaining)) {
            self.failure = error.LimitExceeded;
            return false;
        }
        self.remaining -= bytes;
        self.scanner = .{ .allocator = self.allocator, .options = self.options, .report = &self.report, .visitor = self.visitor, .section_ordinal = self.sections, .item_index = item_index };
        self.sections += 1;
        return true;
    }

    fn onTag(raw: *anyopaque, tag: xml.tags.Tag, scope: *const xml.namespaces.State, depth: usize) void {
        const self: *Alongside = @ptrCast(@alignCast(raw));
        if (self.failure == null) Scanner.onTag(&self.scanner, tag, scope, depth) catch |err| {
            self.failure = err;
        };
    }

    fn onContent(raw: *anyopaque, value: xml.text_content.View, depth: usize) void {
        const self: *Alongside = @ptrCast(@alignCast(raw));
        if (self.failure == null) Scanner.onContent(&self.scanner, value, depth) catch |err| {
            self.failure = err;
        };
    }

    /// Null asks for inspect, which then reports its own error in its own order.
    pub fn finish(self: *Alongside, sections: []const document_structure.Section) error{OutOfMemory}!?Report {
        if (self.failure) |err| return if (err == error.OutOfMemory) error.OutOfMemory else null;
        if (sections.len != self.sections) return null;
        self.report.sections = sections.len;
        for (sections) |section| {
            self.report.direct_paragraphs += section.direct_paragraphs;
            if (section.direct_paragraphs == 0) self.report.sections_without_direct_paragraph += 1;
        }
        self.report.decoded_xml_bytes = self.options.max_total_section_xml_bytes - self.remaining;
        return self.report;
    }
};

/// Common section event scanner over borrowed decoded XML. Report counters may
/// accumulate across sections; package metadata and decode budgets stay with
/// the caller. Tags borrow these exact bytes, enabling source bindings without
/// duplicating paragraph/run/text ordinal rules.
pub fn scanSource(a: std.mem.Allocator, bytes: []const u8, ordinal: usize, item_index: usize, options: Options, report: *Report, visitor: ?Visitor) !void {
    try selection.validate(options.branch_policy);
    var scanner: Scanner = .{ .allocator = a, .options = options, .report = report, .visitor = visitor, .section_ordinal = ordinal, .item_index = item_index };
    _ = try document_xml.visitBytes(a, bytes, options.max_section_xml_bytes, options.xml, .{ .context = &scanner, .on_tag = Scanner.onTag, .on_content = Scanner.onContent });
}

/// Replay sink: runs and texts, or paragraphs, by element index. No parser-owned tag/scope exists.
pub const LocationVisitor = struct {
    context: *anyopaque,
    on_location: ?*const fn (*anyopaque, usize, Location) anyerror!void = null,
    on_paragraph: ?*const fn (*anyopaque, usize, Location) anyerror!void = null,
};

/// The tree was built under limits at least as strict as this scan asks for.
fn coversLimits(tree: *const trees.Tree, options: Options) bool {
    const checked = tree.xml_report;
    return tree.part_kind == .section and tree.section_ordinal != null and
        tree.source.len <= options.max_section_xml_bytes and checked.namespaces_validated and
        checked.elements <= options.xml.max_elements and checked.events <= options.xml.max_events and
        checked.attributes <= options.xml.max_attributes and checked.references <= options.xml.max_references and
        checked.max_depth <= options.xml.max_depth;
}

/// scanSource over a tree that already holds this source: the same transitions and report without
/// parsing the XML again. False leaves the report untouched and asks the caller for scanSource.
pub fn scanTree(a: std.mem.Allocator, tree: *const trees.Tree, options: Options, report: *Report, visitor: LocationVisitor) !bool {
    if (!coversLimits(tree, options)) return false;
    try selection.validate(options.branch_policy);
    const Replay = struct {
        scanner: Scanner,
        tree: *const trees.Tree,
        depth: usize = 0,

        fn event(raw: *anyopaque, value: trees.Tree.OrderedEvent) anyerror!void {
            const self: *@This() = @ptrCast(@alignCast(raw));
            switch (value) {
                .content => |item| try Scanner.onContent(&self.scanner, item.value, self.depth),
                .end_element => |index| {
                    try self.scanner.consumeTag(self.tag(.end, index), self.depth);
                    self.depth -= 1;
                },
                .empty_element => |index| try self.scanner.consumeTag(self.tag(.empty, index), self.depth + 1),
                .start_element => |index| {
                    self.depth += 1;
                    try self.scanner.consumeTag(self.tag(.start, index), self.depth);
                },
            }
        }

        fn tag(self: *const @This(), kind: @FieldType(xml.tags.Tag, "kind"), index: usize) ScanTag {
            return .{ .kind = kind, .name = self.tree.elements[index].name, .element_index = index, .tree = self.tree };
        }
    };
    var replay: Replay = .{ .tree = tree, .scanner = .{ .allocator = a, .options = options, .report = report, .section_ordinal = tree.section_ordinal.?, .item_index = tree.item_index, .location_visitor = visitor } };
    try tree.visitOrdered(a, .{ .context = &replay, .on_event = Replay.event });
    return true;
}

/// Precondition: unchanged Tree/events from the same fresh parseWithContent.
/// This is not a raw Tree validator. False leaves report untouched for scanSource.
pub fn scanParsedLocations(a: std.mem.Allocator, parsed: *const trees.ParsedWithContent, options: Options, report: *Report, visitor: LocationVisitor) !bool {
    const tree = &parsed.tree;
    const events = parsed.events orelse return false;
    if (!std.meta.eql(options.xml, document_xml.Options{}) or !coversLimits(tree, options)) return false;
    for (tree.elements) |element| if (element.is(document_xml.paragraph_uri, "switch")) return false;
    try selection.validate(options.branch_policy);
    var scanner: Scanner = .{ .allocator = a, .options = options, .report = report, .section_ordinal = tree.section_ordinal.?, .item_index = tree.item_index, .location_visitor = visitor };
    var stack: [256]usize = undefined;
    var depth: usize = 0;
    var next: usize = 0;
    var content_index: usize = 0;
    while (next < tree.elements.len or depth != 0) {
        const closing = if (depth == 0) tree.source.len else tree.elements[stack[depth - 1]].end_tag.?.start;
        const opening = next < tree.elements.len and tree.elements[next].start_tag.start < closing;
        const boundary = if (opening) tree.elements[next].start_tag.start else closing;
        while (content_index < events.len) {
            const event = events[content_index];
            const pointer = @intFromPtr(event.value.raw.ptr);
            const base = @intFromPtr(tree.source.ptr);
            if (pointer < base or pointer - base > tree.source.len) return error.InvalidSourceSpan;
            if (pointer - base >= boundary) break;
            if (depth == 0 or event.parent_index != stack[depth - 1]) return error.SourceBindingMismatch;
            try Scanner.onContent(&scanner, event.value, depth);
            content_index += 1;
        }
        if (opening) {
            const element = tree.elements[next];
            try scanner.consumeTag(.{ .kind = if (element.end_tag == null) .empty else .start, .name = element.name, .element_index = next }, depth + 1);
            if (element.end_tag != null) {
                stack[depth] = next;
                depth += 1;
            }
            next += 1;
        } else {
            try scanner.consumeTag(.{ .kind = .end, .name = tree.elements[stack[depth - 1]].name }, depth);
            depth -= 1;
        }
    }
    if (content_index != events.len) return error.SourceBindingMismatch;
    return true;
}

/// Reuses the section token scanner for selected master-page subLists while
/// keeping the package selection, limits and report separate from sections.
pub fn inspectMasterPages(a: std.mem.Allocator, archive: zip.Archive, parts: []const masterpage_parts.Part, options: MasterOptions, visitor: ?Visitor) !MasterReport {
    try selection.validate(options.scan.branch_policy);
    if (parts.len > options.max_parts) return error.LimitExceeded;
    var result: MasterReport = .{};
    var remaining = options.max_total_xml_bytes;
    for (parts, 0..) |part, ordinal| {
        if (part.entry_index >= archive.entries.len) return error.InvalidManifestEntryIndex;
        const bytes = try archive.decode(archive.entries[part.entry_index], @min(options.max_part_xml_bytes, remaining));
        defer archive.allocator.free(bytes);
        var scanner: Scanner = .{ .allocator = a, .options = options.scan, .report = &result.text, .visitor = visitor, .section_ordinal = ordinal, .item_index = part.item_index, .mode = .master_page };
        _ = try document_xml.visitBytes(a, bytes, bytes.len, options.scan.xml, .{ .context = &scanner, .on_tag = Scanner.onTag, .on_content = Scanner.onContent });
        if (scanner.sub_lists != part.sub_lists.len) return error.InconsistentMasterPageSelection;
        var expected_paragraphs: usize = 0;
        for (part.sub_lists) |list| {
            expected_paragraphs = std.math.add(usize, expected_paragraphs, list.paragraph_metadata.paragraphs) catch return error.LimitExceeded;
            result.text.direct_paragraphs = std.math.add(usize, result.text.direct_paragraphs, list.direct_paragraphs) catch return error.LimitExceeded;
        }
        // Part metadata observes both switch branches; selected text events
        // intentionally omit inactive nested paragraphs.
        if (options.scan.branch_policy.mode == .all and scanner.paragraphs_in_part != expected_paragraphs) return error.InconsistentMasterPageSelection;
        result.parts += 1;
        result.sub_lists += scanner.sub_lists;
        result.xml_bytes = std.math.add(usize, result.xml_bytes, bytes.len) catch return error.LimitExceeded;
        remaining -= bytes.len;
    }
    result.text.decoded_xml_bytes = result.xml_bytes;
    return result;
}
