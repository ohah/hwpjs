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

test('따로 적지 않은 이유 코드도 종류를 우리말로 알리고 코드를 함께 보인다', () => {
  const unsupported = '이 위치에서는 지원하지 않는 편집입니다. (UnsupportedSomething)';
  expect(statusText('UnsupportedSomething')).toBe(unsupported);
  expect(statusText('rejected-unapplied: UnsupportedSomething')).toBe(unsupported);
  expect(statusText('문단 분할 실패: UnsupportedSomething')).toBe(`문단 분할 실패: ${unsupported}`);
  expect(statusText('rejected-unapplied: StaleTarget')).toBe(
    '문서나 선택이 바뀌어 적용하지 않았습니다. (StaleTarget)',
  );
  expect(statusText('rejected-unapplied: UnsupportedLegacyCharacterDecorations')).toBe(
    '취소선이 있는 글자에는 밑줄을 함께 넣을 수 없습니다. 취소선을 먼저 지우세요.',
  );
});

test('편집할 때마다 나오는 내부 진행 표현을 드러내지 않는다', () => {
  for (const message of [
    '변경 적용 · 재조판 필요',
    '선택 교체 적용 · 재조판 필요',
    '문단 분할 적용 · 재조판 필요',
    '실행 취소/다시 실행 적용 · 화면 반영 완료',
    '실행 취소/다시 실행 적용 · 텍스트 복원 위치 없음',
    '서식 처리 · 화면 반영 완료',
    '클릭·드래그 선택 후 입력하세요. 변경 후 재조판이 필요합니다.',
  ])
    expect(statusText(message)).not.toMatch(/재조판|반영|복원/);
});

test('도구 상태만 새로 읽으라는 알림은 보일 말이 없다', () => {
  expect(statusText('서식 지원 정보를 확인했습니다.')).toBe('');
});

test('문장 뒤나 오류 이름 뒤에 붙은 코드도 풀어 쓴다', () => {
  expect(statusText('Error: UnsupportedDocumentSignature')).toBe(
    'HWP나 HWPX 문서가 아니어서 열 수 없습니다.',
  );
  expect(statusText('그림을 삭제하지 못했습니다. Error: ReadOnlyDocument')).toBe(
    '그림을 삭제하지 못했습니다. 읽기 전용 문서입니다.',
  );
  expect(statusText('SomethingElse')).toBe('작업을 마치지 못했습니다. (SomethingElse)');
  expect(statusText('문서 작업에 실패했습니다. UnsupportedParagraphControl')).toBe(
    '문서 작업에 실패했습니다. 표나 개체가 있는 자리라 문단을 나누거나 합칠 수 없습니다.',
  );
  expect(statusText('개체를 붙이지 못했습니다. (UnsupportedInsertCaretOwner)')).toBe(
    '개체를 붙이지 못했습니다. 이 자리에는 붙일 수 없습니다. 본문이나 표 안에 커서를 놓으세요.',
  );
  expect(statusText('SomePortUnavailable')).toBe(
    '지금 이 문서에서는 쓸 수 없습니다. (SomePortUnavailable)',
  );
});

test('편집을 다시 받을 때마다 나오는 안내는 방금 한 일의 결과를 지우지 않는다', () => {
  expect(statusText('클릭·드래그 선택 후 입력하세요. 변경 후 재조판이 필요합니다.')).toBe('');
});

test('모르는 안내는 그대로 둔다', () => {
  for (const message of [
    '커서 위치를 선택했습니다.',
    '실행 취소/다시 실행 실패: SomethingElse',
    '문단 분할 적용 · 재조판 필요 · 보호된 문단의 대기 입력은 적용되지 않았습니다.',
  ])
    expect(statusText(message)).toBe(message);
});
