//! Partition only the inventory. Zig still handles test execution, seeds,
//! reporting, allocator leak checks, exit status and skip accounting.
const std = @import("std");
const builtin = @import("builtin");
const default_runner = @import("zig_default_test_runner");
const shard = @import("native-test-shard.zig");

pub const std_options: std.Options = if (@import("native_test_policy").traces) default_runner.std_options else .{
    .logFn = default_runner.std_options.logFn,
    .allow_stack_tracing = false,
};

pub fn main(init: std.process.Init.Minimal) void {
    const a = std.heap.page_allocator;
    const spec = init.environ.getAlloc(a, "HWPJS_CORE_TEST_SHARD") catch |err| switch (err) {
        error.EnvironmentVariableMissing => return default_runner.main(init),
        else => @panic("unable to read core test shard"),
    };
    defer a.free(spec);
    const all = builtin.test_functions;
    const selected = shard.select(@TypeOf(all[0]), a, all, spec) catch @panic("invalid or empty core test shard");
    defer a.free(selected);
    builtin.test_functions = selected;
    defer builtin.test_functions = all;
    default_runner.main(init);
}
