//! Stroke patterns whose dash geometry is supported in both editor formats.
pub const Style = enum {
    solid,
    dash,
    dot,
    @"dash-dot",
    @"dash-dot-dot",
};
