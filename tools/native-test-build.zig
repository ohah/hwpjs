//! Native test diagnostic policy; product modules and the SDK remain unchanged.
const std = @import("std");

pub fn add(b: *std.Build, core: *std.Build.Module, baseline: *std.Build.Module, icc: *std.Build.Step, abi_check: *std.Build.Step) *std.Build.Step {
    const count = b.option(u8, "native-test-shards", "Partition the same core test binary into 1..64 runs (default: 10, use -j to limit concurrency)") orelse 10;
    if (count == 0 or count > 64) @panic("native-test-shards must be between 1 and 64");
    const traces = b.option(bool, "native-stack-traces", "Record native test stack traces (default: true)") orelse true;

    const native = b.createModule(.{
        .root_source_file = core.root_source_file,
        .target = core.resolved_target,
        .optimize = core.optimize,
    });
    // Keep the reference test-only and preserve imports for either trace policy.
    for (core.import_table.keys(), core.import_table.values()) |name, module| native.addImport(name, module);
    native.addImport("baseline", baseline);
    const policy = b.addOptions();
    policy.addOption(bool, "traces", traces);
    native.addOptions("native_test_policy", policy);
    const runner_path = b.graph.path(.zig_lib, "compiler/test_runner.zig");
    native.addImport("zig_default_test_runner", b.createModule(.{
        .root_source_file = runner_path,
        .target = core.resolved_target,
        .optimize = core.optimize,
    }));
    const binary = b.addTest(.{
        .root_module = native,
        .test_runner = .{ .path = b.path("tools/native-test-runner.zig"), .mode = .server },
    });
    binary.step.dependOn(icc);
    const all = b.step("test-native-core", "Run all core tests without the separate fixture and extension probes");
    for (0..count) |i| {
        const run = b.addRunArtifact(binary);
        run.setName(b.fmt("core tests {d}/{d}", .{ i + 1, count }));
        run.setEnvironmentVariable("HWPJS_CORE_TEST_SHARD", b.fmt("{d}/{d}", .{ i, count }));
        run.step.dependOn(abi_check);
        all.dependOn(&run.step);
    }
    return all;
}
