//! Move init's result into its final storage BEFORE attach. Do not move while attached.
//! Native ABI edits are blocked. Direct Zig mutations must advance mutation_serial
//! (managed Session edits do so); arbitrary untracked field writes are outside this lease.
const std = @import("std");
const editor = @import("editor_session.zig");
const display = @import("display_current_paragraphs.zig");

pub const Scope = struct {
    session: *editor.Session,
    forms: @import("form_read_context.zig").Context,
    headers: @import("header_read_context.zig").Context,
    allocator: std.mem.Allocator,
    section: *editor.Section,
    view: display.View,
    cache: @import("paragraph_query_cache.zig").Cache,
    field_frames: @import("field_frame_lease.zig").Scoped,

    fn sameSectionFormSlot(session: *const editor.Session, section: usize) bool {
        const context = session.form_read_context orelse return false;
        return context.section_index == section;
    }

    pub fn init(session: *editor.Session, section: usize) !Scope {
        if (section >= session.sections.len) return error.InvalidSectionIndex;
        if (sameSectionFormSlot(session, section) or session.sections[section].paragraph_query_cache != null) return error.ReadObservationScopeActive;
        const view = try display.readUncached(session.allocator, &session.sections[section], session.options);
        return .{ .session = session, .forms = @import("form_read_context.zig").Context.init(session, section), .headers = @import("header_read_context.zig").Context.init(session), .allocator = session.allocator, .section = &session.sections[section], .view = view, .field_frames = .{ .allocator = session.allocator }, .cache = .{
            .owner = &session.sections[section],
            .paragraphs = view.paragraphs,
            .mutation_serial = &session.mutation_serial,
            .captured_serial = session.mutation_serial,
        } };
    }

    pub fn attach(self: *Scope) !void {
        if (sameSectionFormSlot(self.session, self.forms.section_index) or self.section.paragraph_query_cache != null) return error.ReadObservationScopeActive;
        if (!self.cache.valid()) return error.StaleParagraphReadScope;
        self.cache.field_frames = &self.field_frames;
        self.section.paragraph_query_cache = &self.cache;
        // Keep the first owner's optimization slot. Other sections retain
        // their paragraph caches and use canonical form reads, never this slot.
        if (self.session.form_read_context == null) self.session.form_read_context = &self.forms;
        if (self.session.header_read_context == null) self.session.header_read_context = &self.headers;
    }

    /// Session and its Section must outlive this call. Clear only our own lease.
    pub fn deinit(self: *Scope) void {
        if (self.session.form_read_context == &self.forms) self.session.form_read_context = null;
        self.forms.deinit();
        if (self.session.header_read_context == &self.headers) self.session.header_read_context = null;
        self.headers.deinit();
        if (self.section.paragraph_query_cache == &self.cache) self.section.paragraph_query_cache = null;
        self.field_frames.deinit();
        self.view.deinit(self.allocator);
        self.* = undefined;
    }
};

/// Every section at once, for a display that goes through the whole document. A section that cannot
/// be prepared stays without a view, so its queries compute their own values and report their errors.
pub const DocumentScope = struct {
    allocator: std.mem.Allocator,
    // Attached scopes are borrowed by address, which a moved DocumentScope must not change.
    scopes: []Scope,
    count: usize = 0,

    pub fn open(session: *editor.Session) !DocumentScope {
        // Undo and edits that replace a section leave this out. Without it every paragraph below would
        // go through all field markers of the document again.
        if (session.source_fields == null) session.source_fields = @import("source_field_analysis.zig").buildForEditor(session.allocator, session.sections) catch null;
        var self: DocumentScope = .{ .allocator = session.allocator, .scopes = try session.allocator.alloc(Scope, session.sections.len) };
        for (0..session.sections.len) |section| {
            const scope = &self.scopes[self.count];
            scope.* = Scope.init(session, section) catch continue;
            scope.attach() catch {
                scope.deinit();
                continue;
            };
            self.count += 1;
        }
        return self;
    }

    /// Session and its Sections must outlive this call, as for one Scope.
    pub fn deinit(self: *DocumentScope) void {
        for (self.scopes[0..self.count]) |*scope| scope.deinit();
        self.allocator.free(self.scopes);
        self.* = undefined;
    }
};
