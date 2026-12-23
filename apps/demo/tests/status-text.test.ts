import { expect, test } from 'bun:test';
import { statusText } from '../src/status-text.ts';

test('결과 코드와 이유 코드를 사용자가 읽을 말로 바꾼다', () => {
  expect(statusText('committed-with-snapshot')).toBe('적용했습니다.');
  expect(statusText('rejected-unapplied: ProtectedAnchorRange')).toBe(
    '표나 그림 같은 개체가 든 범위에는 적용할 수 없습니다.',
  );
  expect(statusText('rejected-unapplied: UnknownReason')).toBe(
    '적용하지 못했습니다. (UnknownReason)',
  );
  expect(statusText('입력이 적용되지 않았습니다: ProtectedInlineControl')).toBe(
    '입력이 적용되지 않았습니다: 표나 그림 같은 개체가 든 범위에는 적용할 수 없습니다.',
  );
});

test('편집할 때마다 나오는 내부 진행 표현을 드러내지 않는다', () => {
  for (const message of [
    '변경 적용 · 재조판 필요',
    '선택 교체 적용 · 재조판 필요',
    '문단 분할 적용 · 재조판 필요',
    '실행 취소/다시 실행 적용 · 화면 반영 완료',
    '실행 취소/다시 실행 적용 · 텍스트 복원 위치 없음',
    '클릭·드래그 선택 후 입력하세요. 변경 후 재조판이 필요합니다.',
  ])
    expect(statusText(message)).not.toMatch(/재조판|반영|복원/);
});

test('모르는 안내와 코드는 그대로 둔다', () => {
  for (const message of [
    '커서 위치를 선택했습니다.',
    '실행 취소/다시 실행 실패: SomethingElse',
    'SomethingElse',
    '문단 분할 적용 · 재조판 필요 · 보호된 문단의 대기 입력은 적용되지 않았습니다.',
  ])
    expect(statusText(message)).toBe(message);
});
