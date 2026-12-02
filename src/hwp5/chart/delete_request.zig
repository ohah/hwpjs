//! Owned Native deletion observation; no caller-supplied marker or raster.
pub const Request = struct {
    binding: @import("../../model/history_mutation_epoch.zig").Ticket,
    target: @import("literal_edit_request.zig").Target,
};
