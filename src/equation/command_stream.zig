//! Semantic word splitting layered on the unchanged raw lexical scanner.
const lexical = @import("lexer.zig");
const commands = @import("commands.zig");
const std = @import("std");
pub const Stream = struct {
    lexer: lexical.Lexer,
    pending_identifier_end: ?usize = null,
    pub fn init(source: []const u8, options: lexical.Options) !Stream {
        return .{ .lexer = try lexical.Lexer.init(source, options) };
    }
    // LEFT의 상대를 찾을 때와 실제로 그 안을 읽을 때만 적용합니다.
    // RIGHT도 다음 next()에서 독립적으로 토큰 예산을 사용합니다.
    pub fn splitBeforeRight(self: *Stream, token: *lexical.Token) void {
        if (token.kind != .identifier or !std.mem.endsWith(u8, token.value, "RIGHT")) return;
        const prefix = token.value[0 .. token.value.len - "RIGHT".len];
        for (@import("symbols.zig").greek) |letter| {
            if (!std.mem.eql(u8, prefix, letter.name)) continue;
            self.pending_identifier_end = token.end;
            token.value = prefix;
            token.end = token.start + prefix.len;
            self.lexer.offset = token.end;
            return;
        }
    }
    // 분자가 확인된 행에서만 붙인 분모를 다음 토큰으로 다시 읽습니다.
    pub fn splitVariableFraction(self: *Stream, token: *lexical.Token, differential: bool) bool {
        if (token.kind != .identifier or !token.space_before) return false;
        const word = token.value;
        const n = "over".len;
        const denominator_len: usize = if (differential) 2 else 1;
        if (word.len != n + denominator_len) return false;
        if (!std.ascii.eqlIgnoreCase(word[0..n], "over") or !std.ascii.isLower(word[word.len - 1])) return false;
        if (differential and word[n] != 'd') return false;
        self.pending_identifier_end = token.end;
        token.value = word[0..n];
        token.end = token.start + n;
        self.lexer.offset = token.end;
        return true;
    }

    pub fn next(self: *Stream) !lexical.Token {
        var candidate = self.lexer;
        var pending = self.pending_identifier_end;
        var token: lexical.Token = undefined;
        if (pending != null and candidate.offset < pending.? and std.ascii.isAlphabetic(candidate.source[candidate.offset])) {
            const source = candidate.source;
            const suffix = source[candidate.offset..pending.?];
            if (commands.prefixAsciiWord(suffix)) |head| {
                // 이전에 검사한 ASCII 단어는 다음 명령 길이까지만 다시 읽습니다.
                candidate.source = source[0 .. candidate.offset + head.consumed];
            }
            token = try candidate.next();
            candidate.source = source;
        } else token = try candidate.next();
        if (pending != null and token.end >= pending.?) pending = null;
        if (token.kind == .identifier) {
            if (commands.prefix(token.value)) |head| {
                if (head.consumed < token.value.len) {
                    pending = token.end;
                    token.end = token.start + head.consumed;
                    token.value = token.value[0..head.consumed];
                    // Re-lex the remainder (over20x -> over, 20, x). The raw
                    // scanner's count still bounds every emitted token.
                    candidate.offset = token.end;
                }
            }
        }
        self.lexer = candidate;
        self.pending_identifier_end = pending;
        return token;
    }
};
