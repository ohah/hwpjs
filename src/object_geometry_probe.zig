test {
    _ = @import("wasm/hwpx_object_body_flow_wire.zig");
    _ = @import("hwpx/object_body_flow_tests.zig");
    _ = @import("model/object_geometry.zig");
    _ = @import("model/section_rewrite.zig");
    _ = @import("model/object_order.zig");
    _ = @import("hwpx/object_order.zig");
    _ = @import("hwp5/edit/object_order.zig");
    _ = @import("hwpx/object_geometry_tests.zig");
    _ = @import("hwpx/object_outer_margins_tests.zig");
    _ = @import("hwpx/object_outer_margins_top_bottom_tests.zig");
    _ = @import("wasm/hwpx_object_outer_margins_wire.zig");
    _ = @import("hwp5/edit/object_geometry_tests.zig");
    _ = @import("h5_object_outer_margins_probe.zig");
    _ = @import("h5_object_outer_margins_top_bottom_probe.zig");
    _ = @import("h5_object_outer_margins_wire_probe.zig");
    _ = @import("h5_object_vertical_margins_probe.zig");
    _ = @import("h5_vertical_margins_wire_probe.zig");
}
