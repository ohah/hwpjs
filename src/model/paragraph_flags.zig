//! 저장 문단의 명시 값만 소유합니다. null은 원본 변경 없음입니다.
/// `tabs` names a tab definition of the document: its id in HWPX, its place from zero in HWP5.
pub const Patch = struct { grid: ?bool = null, border_connect: ?bool = null, tabs: ?u32 = null };
pub const Value = struct { grid: ?bool = null, border_connect: ?bool = null, tabs: ?u32 = null };
pub fn has(patch: Patch) bool {
    return patch.grid != null or patch.border_connect != null or patch.tabs != null;
}
pub fn merge(before: Patch, requested: Patch) Patch {
    return .{ .grid = requested.grid orelse before.grid, .border_connect = requested.border_connect orelse before.border_connect, .tabs = requested.tabs orelse before.tabs };
}
pub fn matches(value: Value, patch: Patch) bool {
    return (patch.grid == null or patch.grid == value.grid) and (patch.border_connect == null or patch.border_connect == value.border_connect) and (patch.tabs == null or patch.tabs == value.tabs);
}
