//! Detached writer and managed source table deletion.
test "HWP5 표 전체 삭제 검사 등록" {
    _ = @import("hwp5/edit/table_deletion_tests.zig");
    _ = @import("hwp5/edit/table_deletion_file.zig");
    _ = @import("hwp5/edit/table_delete_session_tests.zig");
    _ = @import("hwp5/edit/table_delete_created_session_tests.zig");
}
