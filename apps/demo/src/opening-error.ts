import { DocumentOpenCancelledError } from './document-open-consent.ts';
import { statusText } from './status-text.ts';

const causes: Readonly<Record<string, string>> = {
  UnsupportedHwp3Document:
    '예전 한글 형식(HWP 3.0)의 문서는 열 수 없습니다. 한글에서 HWP나 HWPX로 다시 저장해서 여세요.',
  // A package of another program, such as a Word document with a changed name.
  MissingMimeType: 'HWP나 HWPX 문서가 아니어서 열 수 없습니다.',
  InvalidMimeType: 'HWP나 HWPX 문서가 아니어서 열 수 없습니다.',
};

/** Says what is wrong with the file, where the code alone speaks of an edit or a value. */
export function openingError(error: unknown): unknown {
  if (!(error instanceof Error) || error instanceof DocumentOpenCancelledError) return error;
  const code = error.message;
  if (causes[code]) return new Error(causes[code], { cause: error });
  if (!/^(?:[A-Z][a-z0-9]+){2,}$/.test(code)) return error;
  // A cause that already has words of its own.
  if (!statusText(code).endsWith(`(${code})`)) return error;
  if (/^(?:Invalid|Missing|Incomplete|Truncated|Unexpected|Duplicate|Corrupt|End)/.test(code))
    return new Error(`파일이 손상되었거나 끝까지 받지 못해 열 수 없습니다. (${code})`, {
      cause: error,
    });
  if (code.startsWith('Unsupported'))
    return new Error(`아직 지원하지 않는 내용이 든 문서라 열 수 없습니다. (${code})`, {
      cause: error,
    });
  return error;
}
