import assert from 'node:assert/strict';
import test from 'node:test';
import { openingError } from '../src/opening-error.ts';
import { statusText } from '../src/status-text.ts';

test('열지 못한 파일은 편집이나 값이 아니라 파일의 문제로 알린다', () => {
  const said = (code) => statusText(openingError(Error(code)).message);
  assert.match(said('UnsupportedHwp3Document'), /HWP 3\.0.*다시 저장/);
  assert.match(said('MissingMimeType'), /HWP나 HWPX 문서가 아니어서/);
  assert.match(said('InvalidMiniChain'), /손상되었거나 .*\(InvalidMiniChain\)$/);
  assert.match(said('UnsupportedParagraphList'), /지원하지 않는 내용이 든 문서.*\(Unsupported/);
  // 이미 풀어 쓴 이유와 우리 코드가 아닌 말은 그대로 둔다.
  assert.equal(said('UnsupportedEncryption'), '지원하지 않는 방식으로 암호화한 문서입니다.');
  assert.equal(openingError(Error('그림을 읽지 못했습니다.')).message, '그림을 읽지 못했습니다.');
});
