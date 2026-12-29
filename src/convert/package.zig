//! HWPX 꾸러미의 나머지 부분: 이름 공간, 목록, 그림 파일.
const std = @import("std");
const Out = @import("xml_out.zig").Out;

pub const declaration = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\" ?>";
pub const name_spaces =
    " xmlns:ha=\"http://www.hancom.co.kr/hwpml/2011/app\"" ++
    " xmlns:hp=\"http://www.hancom.co.kr/hwpml/2011/paragraph\"" ++
    " xmlns:hp10=\"http://www.hancom.co.kr/hwpml/2016/paragraph\"" ++
    " xmlns:hs=\"http://www.hancom.co.kr/hwpml/2011/section\"" ++
    " xmlns:hc=\"http://www.hancom.co.kr/hwpml/2011/core\"" ++
    " xmlns:hh=\"http://www.hancom.co.kr/hwpml/2011/head\"" ++
    " xmlns:hhs=\"http://www.hancom.co.kr/hwpml/2011/history\"" ++
    " xmlns:hm=\"http://www.hancom.co.kr/hwpml/2011/master-page\"" ++
    " xmlns:hpf=\"http://www.hancom.co.kr/schema/2011/hpf\"" ++
    " xmlns:dc=\"http://purl.org/dc/elements/1.1/\"" ++
    " xmlns:opf=\"http://www.idpf.org/2007/opf/\"" ++
    " xmlns:ooxmlchart=\"http://www.hancom.co.kr/hwpml/2016/ooxmlchart\"" ++
    " xmlns:hwpunitchar=\"http://www.hancom.co.kr/hwpml/2016/HwpUnitChar\"" ++
    " xmlns:epub=\"http://www.idpf.org/2007/ops\"" ++
    " xmlns:config=\"urn:oasis:names:tc:opendocument:xmlns:config:1.0\"";

pub const container = declaration ++ "<ocf:container xmlns:ocf=\"urn:oasis:names:tc:opendocument:xmlns:container\" xmlns:hpf=\"http://www.hancom.co.kr/schema/2011/hpf\"><ocf:rootfiles><ocf:rootfile full-path=\"Contents/content.hpf\" media-type=\"application/hwpml-package+xml\"/><ocf:rootfile full-path=\"Preview/PrvText.txt\" media-type=\"text/plain\"/><ocf:rootfile full-path=\"META-INF/container.rdf\" media-type=\"application/rdf+xml\"/></ocf:rootfiles></ocf:container>";
pub const manifest = declaration ++ "<odf:manifest xmlns:odf=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\"/>";

/// 꾸러미에 든 그림이나 OLE 한 개.
pub const Binary = struct { id: []const u8, path: []const u8, media: []const u8, bytes: []const u8, link_utf16: ?[]const u8 = null };
pub const Info = struct {
    title: []const u8 = &.{},
    subject: []const u8 = &.{},
    author: []const u8 = &.{},
    keywords: []const u8 = &.{},
    comments: []const u8 = &.{},
    last_author: []const u8 = &.{},
    date_text: []const u8 = &.{},
    created: ?i64 = null,
    modified: ?i64 = null,
    local_times: @import("../model/document_info.zig").LocalTimes = .{ "", "" },
};

const tracking = @import("tracking_records.zig");
pub fn settings(out: *Out, caret: [3]u32, print: ?@import("document_settings.zig").Print, records: *const tracking.Records, binding: tracking.Binding, presentation: *const @import("document_settings.zig").PresentationLayouts) !void {
    try out.print(declaration ++ "<ha:HWPApplicationSetting xmlns:ha=\"http://www.hancom.co.kr/hwpml/2011/app\" xmlns:config=\"urn:oasis:names:tc:opendocument:xmlns:config:1.0\"><ha:CaretPosition listIDRef=\"{d}\" paraIDRef=\"{d}\" pos=\"{d}\"/>", .{ caret[0], caret[1], caret[2] });
    if (print) |value| try value.writeXml(out);
    try records.write(out, binding);
    try presentation.write(out);
    try out.raw("</ha:HWPApplicationSetting>");
}

pub fn rdf(out: *Out, sections: usize) !void {
    const pkg = "http://www.hancom.co.kr/hwpml/2016/meta/pkg#";
    try out.raw(declaration ++ "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">");
    const part = "<rdf:Description rdf:about=\"\"><ns0:hasPart xmlns:ns0=\"" ++ pkg ++ "\" rdf:resource=\"{s}\"/></rdf:Description><rdf:Description rdf:about=\"{s}\"><rdf:type rdf:resource=\"" ++ pkg ++ "{s}\"/></rdf:Description>";
    try out.print(part, .{ "Contents/header.xml", "Contents/header.xml", "HeaderFile" });
    for (0..sections) |index| {
        var buffer: [48]u8 = undefined;
        const name = try std.fmt.bufPrint(&buffer, "Contents/section{d}.xml", .{index});
        try out.print(part, .{ name, name, "SectionFile" });
    }
    try out.raw("<rdf:Description rdf:about=\"\"><rdf:type rdf:resource=\"" ++ pkg ++ "Document\"/></rdf:Description></rdf:RDF>");
}

pub fn content(out: *Out, info: Info, binaries: []const Binary, masters: usize, sections: usize, scripts: [2][]const u8) !void {
    try out.raw(declaration ++ "<opf:package" ++ name_spaces ++ " version=\"\" unique-identifier=\"\" id=\"\"><opf:metadata><opf:title>");
    try out.text(info.title);
    try out.raw("</opf:title><opf:language>ko</opf:language>");
    for ([_][]const u8{ "creator", "subject", "description", "lastsaveby", "keyword" }, [_][]const u8{ info.author, info.subject, info.comments, info.last_author, info.keywords }) |name, value| {
        try out.print("<opf:meta name=\"{s}\" content=\"text\">", .{name});
        try out.text(value);
        try out.raw("</opf:meta>");
    }
    for ([_][]const u8{ "CreatedDate", "ModifiedDate" }, [_]?i64{ info.created, info.modified }, info.local_times) |name, value, raw_time| if (value) |filetime| {
        const time = date(filetime) orelse continue;
        try out.print("<opf:meta name=\"{s}\" content=\"text\">{d:0>4}-{d:0>2}-{d:0>2}T{d:0>2}:{d:0>2}:{d:0>2}Z</opf:meta>", .{ name, time[0], time[1], time[2], time[3], time[4], time[5] });
    } else if (raw_time.len != 0) {
        // Only validated numeric local clocks can reach the metadata writer.
        const valid = @import("../model/document_info.zig").localClock(raw_time);
        if (valid.len != 0) try out.print("<opf:meta name=\"{s}\" content=\"text\">{s}</opf:meta>", .{ name, valid });
    };
    if (info.date_text.len != 0) {
        try out.raw("<opf:meta name=\"date\" content=\"text\">");
        try out.text(info.date_text);
        try out.raw("</opf:meta>");
    }
    try out.raw("</opf:metadata><opf:manifest><opf:item id=\"header\" href=\"Contents/header.xml\" media-type=\"application/xml\"/>");
    for (binaries) |row| {
        if (row.link_utf16) |path| {
            try out.print("<opf:item id=\"{s}\" href=\"", .{row.id});
            try out.text(path);
            try out.print("\" media-type=\"{s}\" isEmbeded=\"0\"/>", .{row.media});
        } else try out.print("<opf:item id=\"{s}\" href=\"{s}\" media-type=\"{s}\" isEmbeded=\"1\"/>", .{ row.id, row.path, row.media });
    }
    for (0..masters) |index| try out.print("<opf:item id=\"masterpage{d}\" href=\"Contents/masterpage{d}.xml\" media-type=\"application/xml\"/>", .{ index, index });
    for (0..sections) |index| try out.print("<opf:item id=\"section{d}\" href=\"Contents/section{d}.xml\" media-type=\"application/xml\"/>", .{ index, index });
    if (scripts[0].len != 0) try out.raw("<opf:item id=\"headersc\" href=\"Scripts/headerScripts.js\" media-type=\"application/x-javascript ;charset=utf-16\"/>");
    if (scripts[1].len != 0) try out.raw("<opf:item id=\"sourcesc\" href=\"Scripts/sourceScripts.js\" media-type=\"application/x-javascript ;charset=utf-16\"/>");
    try out.raw("<opf:item id=\"settings\" href=\"settings.xml\" media-type=\"application/xml\"/></opf:manifest><opf:spine><opf:itemref idref=\"header\" linear=\"yes\"/>");
    for (0..sections) |index| try out.print("<opf:itemref idref=\"section{d}\" linear=\"yes\"/>", .{index});
    if (scripts[0].len != 0) try out.raw("<opf:itemref idref=\"headersc\" linear=\"yes\"/>");
    if (scripts[1].len != 0) try out.raw("<opf:itemref idref=\"sourcesc\" linear=\"yes\"/>");
    try out.raw("</opf:spine></opf:package>");
}

/// 1601년부터 100나노초로 센 시각.
pub fn date(filetime: i64) ?[6]u32 {
    const seconds = @divFloor(filetime, 10_000_000) - 11_644_473_600;
    if (seconds < 0 or seconds > 253_402_300_799) return null;
    const epoch: std.time.epoch.EpochSeconds = .{ .secs = @intCast(seconds) };
    const year = epoch.getEpochDay().calculateYearDay();
    const month = year.calculateMonthDay();
    const day = epoch.getDaySeconds();
    return .{ year.year, @intCast(month.month.numeric()), @as(u32, month.day_index) + 1, day.getHoursIntoDay(), day.getMinutesIntoHour(), day.getSecondsIntoMinute() };
}
