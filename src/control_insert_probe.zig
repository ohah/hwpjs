comptime {
    _ = @import("model/control_insertion.zig");
    _ = @import("model/memo_writer.zig");
    _ = @import("hwpx/control_insert_tests.zig");
    _ = @import("hwpx/field_remove_tests.zig");
    _ = @import("hwp5/edit/control_create_records.zig");
    _ = @import("hwp5/edit/control_create_tests.zig");
    _ = @import("hwp5/edit/document_insert_tests.zig");
    _ = @import("hwp5/edit/field_remove_tests.zig");
    _ = @import("hwp5/edit/memo_create_records.zig");
    _ = @import("model/object_geometry.zig");
}
