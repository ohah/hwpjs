import type { ConversionLoss, SaveResult } from '@hwpjs/core';
import { DEMO_COMMAND_REGISTRY } from './command-support.ts';
import { createDialogLayer } from './dialog-layer.ts';
import { documentDownloadName } from './download-name.ts';
import './message-dialog.css';

type Format = SaveResult['format'];
const formats: readonly (readonly [Format, string])[] = [
  ['hwp5', 'HWP 5.0 (.hwp)'],
  ['hwpx', 'HWPX (.hwpx)'],
];
const names: Readonly<Record<ConversionLoss['kind'], string>> = {
  linked_picture: '파일 밖에 연결한 그림',
  missing_binary: '파일에서 찾지 못한 그림이나 개체',
  video: '동영상',
  unknown_object: '옮길 수 없는 개체',
  unknown_control: '알 수 없는 조판 부호',
  unknown_field: '알 수 없는 필드의 종류',
  unknown_form: '알 수 없는 양식 개체',
  damaged_object: '읽지 못한 개체',
  damaged_control: '읽지 못한 조판 부호',
  picture_effect: '그림 효과',
  word_layout: 'MS 워드 호환 문서의 배치 설정',
  tracked_change: '변경 내용 추적',
  history: '문서 이력',
  script: '스크립트',
  xml_template: 'XML 템플릿',
  formatting: '일부 서식이나 배치 설정',
  chart: '차트',
  gradient_position: '그러데이션 색의 자리',
};
/** 처음 나온 자리는 사람이 세는 번호로 적는다. */
export function conversionLossText({
  kind,
  count,
  section,
  paragraph,
  preservedEmptyPicture,
  preservedEmptyEquation,
  preservedPictureLink,
  unclosedClickStarts,
  blockedLinkCount,
  discardedLineStarts,
  embeddedFontLinks = 0,
  storedFontLinks = 0,
  fieldMetadataCount = 0,
}: ConversionLoss): string {
  const place =
    section === undefined || paragraph === undefined
      ? ''
      : ` (${section > 0 ? `${section + 1}구역 ` : ''}${paragraph + 1}번째 문단${count > 1 ? '부터' : ''})`;
  if (kind === 'unknown_field' && (blockedLinkCount || unclosedClickStarts)) {
    const details = [];
    if (blockedLinkCount) details.push(`차단된 링크 ${blockedLinkCount}개`);
    if (unclosedClickStarts) details.push(`끝 표식이 없는 누름틀 ${unclosedClickStarts}개`);
    return details.join(', ') + place;
  }
  if (kind === 'formatting' && (embeddedFontLinks || fieldMetadataCount)) {
    const details = [];
    if (storedFontLinks)
      details.push(`HWPJS에서 복원할 수 있는 내장 글꼴 연결 ${storedFontLinks}개`);
    const missing = embeddedFontLinks - storedFontLinks;
    if (missing > 0) details.push(`저장할 수 없는 내장 글꼴 연결 ${missing}개`);
    if (fieldMetadataCount) details.push(`필드 부가 정보 ${fieldMetadataCount}개`);
    const rest = count - embeddedFontLinks - fieldMetadataCount;
    if (rest > 0) details.push(`기타 서식이나 배치 설정 ${rest}개`);
    return details.join(', ') + place;
  }
  if (kind === 'formatting' && discardedLineStarts)
    return `문단 길이를 넘는 줄 시작 위치 ${discardedLineStarts}개${place}`;
  const label =
    preservedPictureLink && kind === 'linked_picture'
      ? '경로를 유지한 외부 그림'
      : preservedEmptyEquation && kind === 'missing_binary'
        ? '원본의 빈 수식 틀'
        : preservedEmptyPicture && kind === 'missing_binary'
          ? '원본의 빈 그림 틀'
          : (names[kind] ?? kind);
  return `${label} ${count}개${place}`;
}

export interface SaveAsChoice {
  readonly name: string;
  readonly result: SaveResult;
}
/**
 * 이름과 형식을 묻고 저장할 파일을 만든다. 형식을 바꾸며 빠지는 것이 있으면 내려받기 전에 목록으로
 * 보여 주고 다시 묻는다. `save`가 null을 주면 저장을 그만둔 것이다.
 */
export function askSaveAs(
  root: HTMLElement,
  signal: AbortSignal,
  options: {
    readonly name: string;
    readonly format: Format;
    save(format: Format, hwpxColors?: 'xml-rgb'): Promise<SaveResult | null>;
  },
): Promise<SaveAsChoice | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  const doc = root.ownerDocument;
  let finish: (choice?: SaveAsChoice) => void = () => {};
  const layer = createDialogLayer(root, {
    role: 'save-as-dialog',
    title: DEMO_COMMAND_REGISTRY['save-as'].label,
    mode: 'modal',
    onDismiss: () => finish(),
  });
  layer.element.className += ' hwp-message-dialog';
  const field = (text: string, control: HTMLElement) => {
    const label = doc.createElement('label');
    label.append(doc.createTextNode(text), control);
    return label;
  };
  const input = doc.createElement('input'),
    select = doc.createElement('select');
  input.type = 'text';
  input.dataset.role = 'save-as-name';
  input.autocomplete = 'off';
  input.value = options.name.replace(/\.(?:hwp|hwpx)$/i, '');
  select.dataset.role = 'save-as-format';
  for (const [value, text] of formats) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = text;
    option.disabled = false;
    select.append(option);
  }
  select.value = options.format;
  const report = doc.createElement('div'),
    message = doc.createElement('p'),
    list = doc.createElement('ul');
  report.dataset.role = 'save-as-losses';
  report.setAttribute('role', 'status');
  report.hidden = true;
  report.append(message, list);
  const accept = doc.createElement('button'),
    cancel = doc.createElement('button');
  accept.type = cancel.type = 'button';
  accept.dataset.role = 'accept-save-as';
  cancel.dataset.role = 'cancel-save-as';
  accept.textContent = '저장';
  cancel.textContent = '취소';
  const colors = doc.createElement('input');
  colors.type = 'checkbox';
  colors.checked = false;
  colors.dataset.role = 'save-as-xml-rgb';
  const colorChoice = field('구형 한글 문서의 색상 자동 보정 끄기', colors);
  colorChoice.hidden = true;
  colorChoice.title =
    '구형 HWPX가 한컴 뷰어에 표시되는 색상을 유지하도록 XML의 RGB 값을 그대로 사용합니다.';
  layer.body.append(field('파일 이름', input), field('파일 형식', select), colorChoice, report);
  layer.footer.append(accept, cancel);
  layer.setDefaultButton(accept);
  let ready: SaveResult | null = null,
    working = false;
  const forget = () => {
    ready = null;
    report.hidden = true;
    accept.textContent = '저장';
  };
  return new Promise((resolve, reject) => {
    let settled = false;
    const close = () => {
      settled = true;
      signal.removeEventListener('abort', aborted);
      layer.destroy();
    };
    finish = (choice) => {
      if (settled) return;
      close();
      resolve(choice);
    };
    const aborted = () => finish();
    const run = async () => {
      if (working || settled) return;
      const format: Format = select.value === 'hwpx' ? 'hwpx' : 'hwp5';
      const name = documentDownloadName(input.value.trim() || 'document', format);
      if (ready?.format === format) return finish({ name, result: ready });
      working = accept.disabled = select.disabled = colors.disabled = true;
      try {
        const result = await (options.format === 'hwpx' && format === 'hwp5' && colors.checked
          ? options.save(format, 'xml-rgb')
          : options.save(format));
        if (settled) return;
        if (!result) return finish();
        if (result.format !== format) throw Error('UnsupportedSaveFormat');
        if (!result.losses?.length) return finish({ name, result });
        ready = result;
        const slot =
          format === 'hwp5' &&
          result.losses.length === 1 &&
          result.losses[0].kind === 'missing_binary'
            ? result.losses[0]
            : undefined;
        const frame = slot?.preservedEmptyEquation
          ? '수식'
          : slot?.preservedEmptyPicture
            ? '그림'
            : undefined;
        const linked =
          format === 'hwp5' &&
          result.losses.length === 1 &&
          result.losses[0].kind === 'linked_picture' &&
          result.losses[0].preservedPictureLink;
        const field =
          result.losses.length === 1 && result.losses[0].kind === 'unknown_field'
            ? result.losses[0]
            : undefined;
        const click = field?.unclosedClickStarts && !field.blockedLinkCount;
        const blocked = field?.blockedLinkCount;
        const truncated = result.losses.length === 1 && result.losses[0].discardedLineStarts;
        const tracking =
          format === 'hwpx' && result.losses.some((loss) => loss.kind === 'tracked_change');
        message.textContent = tracking
          ? '아래 항목은 HWPX에서 일부 기능을 잃을 수 있습니다. HWPJS에서 원본 정보를 복원하기 위해 작성자 이름과 변경 기록이 파일에 남을 수 있습니다.'
          : click
            ? (field.preservedUnclosedClick
                ? '누름틀 시작 표식과 해당 문단을 유지합니다. '
                : '누름틀 시작 표식을 유지합니다. ') +
              '원본에 끝 표식이 없어 편집 범위를 확인할 수 없습니다.'
            : blocked
              ? '실행 위험이 있는 링크는 빠집니다. 표시된 글은 남습니다.' +
                (field?.unclosedClickStarts
                  ? ' 누름틀 시작 표식은 남지만 끝 표식이 없어 편집 범위를 확인할 수 없습니다.'
                  : '')
              : truncated
                ? '문단 길이를 넘는 줄 시작 위치는 빠집니다. 문단의 글은 유지되며 줄바꿈이 달라질 수 있습니다.'
                : linked
                  ? '그림의 위치와 연결 경로는 유지됩니다. 그림을 보려면 원래 경로에 그림 파일이 있어야 합니다.'
                  : frame
                    ? '원본에 ' +
                      frame +
                      ' 데이터가 비어 있습니다. 빈 ' +
                      frame +
                      ' 틀과 문서에 포함된 파일은 유지됩니다.'
                    : (format === 'hwpx' ? 'HWPX' : 'HWP') +
                      '로 바꾸면 다음은 빠집니다. 지금 문서는 그대로 남습니다.';
        const fonts = result.losses.some((loss) => loss.embeddedFontLinks);
        const metadata = result.losses.some((loss) => loss.fieldMetadataCount);
        if (fonts || metadata) {
          const details = [];
          if (fonts)
            details.push('한컴에서 HWP 파일을 열면 내장 글꼴 대신 다른 글꼴이 보일 수 있습니다.');
          if (metadata) details.push('한컴에서 필드의 추가 속성을 사용하지 못할 수 있습니다.');
          if (
            result.losses.length > 1 ||
            result.losses.some(
              (loss) => loss.count > (loss.embeddedFontLinks ?? 0) + (loss.fieldMetadataCount ?? 0),
            )
          )
            details.push('목록의 다른 항목은 빠지거나 달라질 수 있습니다.');
          details.push('원본 HWPX는 그대로 남습니다.');
          message.textContent = details.join(' ');
        }
        list.replaceChildren(
          ...result.losses.map((loss) => {
            const row = doc.createElement('li');
            row.textContent = conversionLossText(loss);
            return row;
          }),
        );
        report.hidden = false;
        accept.textContent =
          tracking || fonts || metadata
            ? '확인하고 저장'
            : click
              ? '시작 표식 유지하고 저장'
              : linked
                ? '외부 그림 연결 유지하고 저장'
                : frame
                  ? '빈 ' + frame + ' 틀 유지하고 저장'
                  : '빼고 저장';
      } catch (error) {
        if (settled) return;
        close();
        reject(error);
      } finally {
        working = accept.disabled = select.disabled = colors.disabled = false;
      }
    };
    signal.addEventListener('abort', aborted, { once: true });
    accept.addEventListener('click', () => void run());
    cancel.addEventListener('click', () => finish());
    colors.addEventListener('change', forget);
    select.addEventListener('change', () => {
      colors.checked = false;
      colorChoice.hidden = options.format !== 'hwpx' || select.value !== 'hwp5';
      forget();
    });
    layer.element.addEventListener('close', () => finish());
    layer.show(input);
    input.select?.();
  });
}

const failures: Readonly<Record<string, string>> = {
  DistributionDocument: '배포용 문서는 HWPX로 바꿔 저장할 수 없습니다.',
  UnsupportedEncryption: '암호가 걸린 문서는 다른 형식으로 저장할 수 없습니다.',
  HwpxXmlColorsUnsupported: '현재 엔진은 구형 문서의 색상 자동 보정을 끌 수 없습니다.',
  Hwp5ConversionUnsupported: '지금 엔진에는 HWP로 바꾸는 기능이 없습니다.',
  HwpxConversionUnsupported: '지금 엔진에는 HWPX로 바꾸는 기능이 없습니다.',
  UnsupportedSaveFormat: '이 문서는 그 형식으로 저장할 수 없습니다.',
};
export const saveAsFailure = (error: unknown): Error =>
  error instanceof Error && Object.hasOwn(failures, error.message)
    ? new Error(failures[error.message], { cause: error })
    : error instanceof Error
      ? error
      : new Error('저장하지 못했습니다.');
