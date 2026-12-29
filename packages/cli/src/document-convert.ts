import { documentSha256, openDocument } from './engine.ts';
import { createExperimentalHwp5Editor } from '../../../js/hwp5-editor.mjs';
import { readDocumentModel } from './document-model.ts';
import { LIMITS } from './model/common.ts';
import { createDocument, DOCUMENT_CREATE_LIMITS } from './document-create.ts';
import { detectDocumentFormat } from '../../../js/document-format.mjs';
import { convertHwp5ToHwpx, convertHwpxToHwp5 } from '../../../js/hwpx-convert.mjs';

import type {
  DocumentFormat,
  DocumentOpenOptions,
  OpenedDocument,
} from './types/native-document.ts';
import type { DocumentBlock, DocumentView, DocumentReadContext } from './types/document-view.ts';
import type { CreatedDocumentResult, DocumentCreateOptions } from './document-create.ts';
import type { ConversionLoss } from '../../core/src/conversion-losses.ts';

/** reject는 빠지는 것이 있으면 실패하고, report는 빼고 바꾼 뒤 목록을 남긴다. */
export type ConversionLossPolicy = 'reject' | 'report' | 'text-only';

export interface DocumentConvertOptions {
  bytes: Uint8Array;
  wasm: Uint8Array;
  to: DocumentFormat;
  lossPolicy?: ConversionLossPolicy;
  /** Use the literal RGB values on HWPX to HWP export, including older Hangul versions. */
  hwpxColors?: 'xml-rgb';
  allowStaleLayout?: boolean;
  expectedSha256?: string;
}
export interface DocumentConversionReport {
  hwpxColors?: 'xml-rgb';
  lossPolicy: ConversionLossPolicy;
  lossless: false;
  sourceFormat: DocumentFormat | null;
  targetFormat: DocumentFormat;
  preserved: string;
  notPreserved: string[];
  tableTraversal: string;
  bodyParagraphs?: number;
  emptyParagraphs?: number;
  flattenedTables: number;
  droppedObjectCount: number;
  lineBreakPolicy: string;
  sourceInventoryComplete?: boolean | null;
  sourceObjectsKnown?: boolean | null;
  warningCount?: number | null;
  warningCodes?: string[];
  warningDetailsOmitted?: number;
  /** 대상 형식에 옮기지 못한 것의 종류, 개수, 처음 나온 자리. */
  losses?: readonly ConversionLoss[];
  /** HWP를 다시 읽어 보존을 확인한 빈 그림·수식 틀과 외부 그림 경로. */
  sourceWarnings?: readonly ConversionLoss[];
  /** 변환 전 복사본에서 정리한 CFB 관리 정보만 기록한다. */
  sourceNormalization?: Record<string, number | string>;
}
export interface ConvertedDocumentResult extends Omit<CreatedDocumentResult, 'paragraphCount'> {
  /** 본문 글만 옮겼을 때의 문단 수. */
  paragraphCount?: number;
  sourceFormat: DocumentFormat;
  sourceSha256: string;
  lossPolicy: ConversionLossPolicy;
  lossless: false;
  report: DocumentConversionReport;
}
export interface DocumentConvertDependencies {
  openDocument?: (options: DocumentOpenOptions) => Promise<OpenedDocument>;
  readDocumentModel?: (context: DocumentReadContext) => Promise<DocumentView>;
  createDocument?: (options: DocumentCreateOptions) => Promise<CreatedDocumentResult>;
  toHwp5?: (
    wasm: Uint8Array,
    bytes: Uint8Array,
    hwpxColors?: 'xml-rgb',
  ) => ReturnType<NonNullable<DocumentConvertDependencies['toHwpx']>>;
  toHwpx?: (
    wasm: Uint8Array,
    bytes: Uint8Array,
  ) => Promise<{ bytes: Uint8Array; losses: readonly ConversionLoss[] }>;
}

const OMITTED = Object.freeze([
  '글자·문단 서식, 글꼴과 스타일',
  '표의 행·열·병합·셀 기하와 테두리·채우기',
  '이미지·도형·차트·수식·OLE 등의 개체',
  '머리말·꼬리말·각주·미주 등 본문 밖 영역',
  '용지·구역·단·페이지 배치 및 문서 메타데이터',
]);

export class DocumentConversionError extends Error {
  readonly code: string;
  readonly report: DocumentConversionReport;
  constructor(code: string, report: DocumentConversionReport, options?: ErrorOptions) {
    super(code, options);
    this.name = 'DocumentConversionError';
    this.code = code;
    this.report = report;
  }
}

function bodyText(model: DocumentView, report: DocumentConversionReport): string {
  if (model?.version !== 1 || !Array.isArray(model.sections) || !Array.isArray(model.unplaced))
    throw new DocumentConversionError('InvalidConversionModel', report);
  if (
    model.coverage?.unreadableSections !== 0 ||
    model.coverage?.paragraphTotal !== model.coverage?.observedParagraphs ||
    model.unplaced.length !== 0
  )
    throw new DocumentConversionError('TextOnlySourceIncomplete', report);
  const lines: string[] = [];
  const seen = new Set<DocumentBlock>();
  const stack: { block: DocumentBlock; depth: number }[] = [];
  let units = 0;
  for (let i = model.sections.length - 1; i >= 0; i--) {
    const body = model.sections[i]?.body;
    if (!Array.isArray(body)) throw new DocumentConversionError('InvalidConversionModel', report);
    for (let j = body.length - 1; j >= 0; j--) stack.push({ block: body[j], depth: 0 });
  }
  while (stack.length) {
    const next = stack.pop();
    if (!next) throw new DocumentConversionError('InvalidConversionModel', report);
    const { block, depth } = next;
    if (!block || typeof block !== 'object' || seen.has(block) || depth > LIMITS.maxDepth)
      throw new DocumentConversionError('InvalidConversionModel', report);
    seen.add(block);
    if (seen.size > LIMITS.maxBlocks)
      throw new DocumentConversionError('ConversionBlockLimitExceeded', report);
    if (block.type === 'paragraph') {
      if (typeof block.displayText !== 'string' || !block.displayText.isWellFormed())
        throw new DocumentConversionError('TextOnlySourceIncomplete', report);
      units += block.displayText.length + (lines.length ? 1 : 0);
      if (units > DOCUMENT_CREATE_LIMITS.maxTextBytes)
        throw new DocumentConversionError('ConversionTextLimitExceeded', report);
      lines.push(block.displayText);
      if (lines.length > DOCUMENT_CREATE_LIMITS.maxParagraphs)
        throw new DocumentConversionError('ConversionParagraphLimitExceeded', report);
      if (block.displayText === '') report.emptyParagraphs = (report.emptyParagraphs ?? 0) + 1;
    } else if (block.type === 'table') {
      report.flattenedTables++;
      if (!Array.isArray(block.cells))
        throw new DocumentConversionError('InvalidConversionModel', report);
      for (let i = block.cells.length - 1; i >= 0; i--) {
        const cell = block.cells[i];
        if (cell?.contentState !== 'observed' || !Array.isArray(cell.blocks))
          throw new DocumentConversionError('TextOnlySourceIncomplete', report);
        for (let j = cell.blocks.length - 1; j >= 0; j--)
          stack.push({ block: cell.blocks[j], depth: depth + 1 });
      }
    } else {
      const kind = block.type === 'unknown' ? block.kind : block.type;
      if (typeof kind !== 'string')
        throw new DocumentConversionError('InvalidConversionModel', report);
      report.droppedObjectCount++;
    }
  }
  report.bodyParagraphs = lines.length;
  return lines.join('\n');
}

function sourceWarningCode(row: ConversionLoss): string | undefined {
  if (!Number.isSafeInteger(row.count) || row.count < 1) return;
  const { kind, preservedEmptyPicture, preservedEmptyEquation, preservedPictureLink } = row;
  if (
    row.blockedLinkCount !== undefined ||
    row.discardedLineStarts !== undefined ||
    row.embeddedFontLinks !== undefined ||
    row.storedFontLinks !== undefined ||
    row.fieldMetadataCount !== undefined
  )
    return;
  if (row.preservedUnclosedClick !== undefined || row.unclosedClickStarts !== undefined) {
    if (
      row.preservedUnclosedClick === true &&
      row.unclosedClickStarts === 1 &&
      row.count === 1 &&
      row.section === 0 &&
      row.paragraph !== undefined &&
      Number.isSafeInteger(row.paragraph) &&
      row.paragraph >= 0 &&
      kind === 'unknown_field' &&
      preservedEmptyPicture === undefined &&
      preservedEmptyEquation === undefined &&
      preservedPictureLink === undefined
    )
      return 'PreservedUnclosedClick';
    return;
  }
  if (preservedPictureLink !== undefined) {
    if (
      kind === 'linked_picture' &&
      preservedPictureLink === true &&
      preservedEmptyPicture === undefined &&
      preservedEmptyEquation === undefined
    )
      return 'PreservedPictureLink';
    return;
  }
  if (kind !== 'missing_binary') return;
  if (preservedEmptyPicture === true && preservedEmptyEquation === undefined)
    return 'PreservedEmptyPicture';
  if (preservedEmptyEquation === true && preservedEmptyPicture === undefined)
    return 'PreservedEmptyEquation';
}

/** 서식과 개체를 함께 옮기는 변환. 엔진에 없으면 지원하지 않는 변환으로 알린다. */
async function wholeDocument(
  convert: NonNullable<DocumentConvertDependencies['toHwpx']>,
  wasm: Uint8Array,
  bytes: Uint8Array,
  report: DocumentConversionReport,
): Promise<Uint8Array> {
  let converted;
  try {
    converted = await convert(wasm, bytes);
  } catch (error) {
    const known =
      error instanceof Error &&
      [
        'DistributionDocument',
        'UnsupportedEncryption',
        'LimitExceeded',
        'HwpxXmlColorsUnsupported',
      ].includes(error.message);
    throw new DocumentConversionError(
      known ? error.message : 'UnsupportedDocumentConversion',
      report,
      { cause: error },
    );
  }
  let { losses } = converted;
  const sourceCode =
    !report.sourceNormalization &&
    losses.length === 1 &&
    (report.targetFormat === 'hwp5' || losses[0].preservedUnclosedClick === true)
      ? sourceWarningCode(losses[0])
      : undefined;
  if (sourceCode) {
    report.sourceWarnings = losses;
    report.warningCount = losses[0].count;
    report.warningCodes = [sourceCode];
    losses = [];
  }
  // 문단을 세는 것은 본문 글만 옮길 때다.
  delete report.bodyParagraphs;
  delete report.emptyParagraphs;
  Object.assign(report, {
    preserved:
      report.targetFormat === 'hwp5'
        ? '글꼴·글자·문단·테두리 모양, 스타일, 구역·쪽 설정, 표, 그림, 수식, 각주·미주'
        : '글꼴·글자·문단·테두리 모양, 스타일, 구역·쪽·단 설정, 표, 그림, 도형, 수식, 각주·미주, 필드',
    notPreserved: losses.map(({ kind, count }) => `${kind} ${count}`),
    tableTraversal: '표의 행·열·병합·셀 영역을 그대로 옮김',
    lineBreakPolicy: '유효한 줄 배치 기록을 옮기고 필요하면 다시 조판',
    losses,
  });
  if (report.targetFormat === 'hwpx' && losses.some(({ kind }) => kind === 'tracked_change'))
    report.preserved +=
      ' (HWPJS에서 원본 정보를 복원하기 위해 작성자 이름과 변경 기록이 파일에 남을 수 있습니다.)';
  if (sourceCode === 'PreservedUnclosedClick')
    report.preserved +=
      ' (누름틀 시작 표식과 해당 문단을 유지했습니다. 원본에 끝 표식이 없어 편집 범위를 확인할 수 없습니다.)';
  if (sourceCode === 'PreservedPictureLink')
    report.preserved +=
      ' (외부 그림은 경로와 틀만 유지하며 같은 위치에 원본 그림 파일이 필요합니다)';
  if (losses.length && report.lossPolicy === 'reject')
    throw new DocumentConversionError('ConversionLossRejected', report);
  if (
    !converted.bytes.byteLength ||
    converted.bytes.byteLength > DOCUMENT_CREATE_LIMITS.maxBinaryBytes
  )
    throw new DocumentConversionError('InvalidConvertedDocumentOutput', report);
  return converted.bytes;
}

// 원본의 해시를 확인한 엄격 열기가 거부된 경우에만 사용한다. 편집 및
// 본문 추출에는 적용하지 않고, 할당된 스트림을 복구하는 경우도 허용하지 않는다.
async function normalizedCopy(wasm: Uint8Array<ArrayBuffer>, bytes: Uint8Array<ArrayBuffer>) {
  const sdk = await createExperimentalHwp5Editor(wasm, bytes, { normalizeObservedCfb: true });
  try {
    const info = sdk.normalizationInfo();
    const allowed = new Set([
      'original_root_created',
      'zero_fat_tail_slots',
      'zero_mini_tail_slots',
      'zero_unused_entries',
    ]);
    if (!info.normalized || !info.deviations) throw new Error('RepairedSourceUnsupported');
    const deviations: Record<string, number | string> = {};
    for (const [name, value] of Object.entries(info.deviations)) {
      if (value === 0 || value === '0') continue;
      if (!allowed.has(name) || (typeof value !== 'number' && typeof value !== 'string'))
        throw new Error('RepairedSourceUnsupported');
      deviations[name] = value;
    }
    if (!Object.keys(deviations).length) throw new Error('RepairedSourceUnsupported');
    return { bytes: sdk.save().bytes, deviations };
  } finally {
    sdk.close();
  }
}

export async function convertDocument(
  input: unknown = {},
  dependencies: DocumentConvertDependencies = {},
): Promise<ConvertedDocumentResult> {
  if (!input || typeof input !== 'object') throw new TypeError('InvalidConversionInput');
  const {
    bytes,
    wasm,
    to,
    lossPolicy = 'reject',
    hwpxColors,
    allowStaleLayout = false,
    expectedSha256,
  } = input as Record<string, unknown>;
  if (to !== 'hwp5' && to !== 'hwpx') throw new TypeError('InvalidDocumentFormat');
  if (lossPolicy !== 'reject' && lossPolicy !== 'report' && lossPolicy !== 'text-only')
    throw new TypeError('InvalidLossPolicy');
  if (
    hwpxColors !== undefined &&
    (hwpxColors !== 'xml-rgb' || to !== 'hwp5' || lossPolicy === 'text-only')
  )
    throw new TypeError('InvalidHwpxColors');
  if (typeof allowStaleLayout !== 'boolean') throw new TypeError('InvalidAllowStaleLayout');
  if (!(wasm instanceof Uint8Array)) throw new TypeError('ExpectedWasmUint8Array');
  if (!wasm.byteLength || wasm.byteLength > DOCUMENT_CREATE_LIMITS.maxBinaryBytes)
    throw new RangeError('WasmLimitExceeded');
  if (!(bytes instanceof Uint8Array)) throw new TypeError('ExpectedUint8Array');
  if (expectedSha256 !== undefined && typeof expectedSha256 !== 'string')
    throw new TypeError('InvalidExpectedSha256');
  const binary = Uint8Array.from(wasm);
  const open = dependencies.openDocument ?? openDocument;
  const collect = dependencies.readDocumentModel ?? readDocumentModel;
  const create = dependencies.createDocument ?? createDocument;
  const toHwpx = dependencies.toHwpx ?? convertHwp5ToHwpx;
  const sourceBytes = Uint8Array.from(bytes);
  let document: OpenedDocument;
  let copy: Awaited<ReturnType<typeof normalizedCopy>> | undefined;
  let originalSha256: string | undefined;
  try {
    document = await open({ bytes: sourceBytes, wasm: binary, expectedSha256 });
  } catch (error) {
    if (
      dependencies.openDocument ||
      to !== 'hwpx' ||
      lossPolicy === 'text-only' ||
      !(error instanceof Error) ||
      error.message !== 'RepairedSourceUnsupported' ||
      detectDocumentFormat(sourceBytes) !== 'hwp5'
    )
      throw error;
    originalSha256 = await documentSha256(sourceBytes);
    copy = await normalizedCopy(binary, sourceBytes);
    document = await openDocument({ bytes: copy.bytes, wasm: binary });
  }
  let source: { format: DocumentFormat; sourceSha256: string } | undefined;
  const report: DocumentConversionReport = {
    lossPolicy,
    lossless: false,
    sourceFormat: null,
    targetFormat: to,
    preserved: '관측된 본문 문단 문자열·순서·빈 문단·Unicode만 보존',
    notPreserved: [...OMITTED],
    tableTraversal: '관측된 셀 순서로 본문을 평탄화하며 표 구조는 보존하지 않음',
    bodyParagraphs: 0,
    emptyParagraphs: 0,
    flattenedTables: 0,
    droppedObjectCount: 0,
    lineBreakPolicy: 'CRLF와 CR은 공통 생성 정책에 따라 LF 문단 경계로 정규화',
  };
  let failed = false,
    failure: unknown;
  let text: string | undefined, whole: Uint8Array | undefined;
  try {
    const { format: sourceFormat, sourceSha256, sectionCount, sdk } = document;
    source = { format: sourceFormat, sourceSha256: originalSha256 ?? sourceSha256 };
    report.sourceFormat = sourceFormat;
    if (!['hwp5', 'hwpx'].includes(sourceFormat))
      throw new DocumentConversionError('InvalidConversionSourceFormat', report);
    if (sourceFormat === to) throw new DocumentConversionError('SameDocumentFormat', report);
    if (lossPolicy !== 'text-only') {
      const toHwp5 = dependencies.toHwp5 ?? convertHwpxToHwp5;
      const convert =
        to === 'hwpx'
          ? toHwpx
          : hwpxColors
            ? (wasm: Uint8Array, bytes: Uint8Array) => toHwp5(wasm, bytes, hwpxColors)
            : toHwp5;
      if (hwpxColors) report.hwpxColors = hwpxColors;
      if (copy) {
        report.sourceNormalization = copy.deviations;
        report.warningCodes = ['NormalizedCfbCopy'];
        report.warningCount = 1;
      }
      whole = await wholeDocument(convert, binary, copy?.bytes ?? sourceBytes, report);
      if (copy) {
        const checked = await openDocument({ bytes: whole, wasm: binary });
        try {
          if (checked.format !== to || checked.sectionCount !== sectionCount)
            throw new DocumentConversionError('InvalidConvertedDocumentOutput', report);
        } finally {
          await checked.close();
        }
      }
    } else {
      const model = await collect({ format: sourceFormat, sourceSha256, sectionCount, sdk });
      if (model?.format !== sourceFormat || model.sourceSha256 !== sourceSha256)
        throw new DocumentConversionError('InvalidConversionModel', report);
      report.sourceInventoryComplete = model.coverage?.inventoryComplete ?? null;
      report.sourceObjectsKnown = model.coverage?.objectsKnown ?? null;
      report.warningCount = Array.isArray(model.warnings) ? model.warnings.length : null;
      report.warningCodes = Array.isArray(model.warnings)
        ? model.warnings.slice(0, 64).map((row) => row.code)
        : [];
      report.warningDetailsOmitted = Math.max(0, (report.warningCount ?? 0) - 64);
      text = bodyText(model, report);
    }
  } catch (error) {
    failed = true;
    failure = error;
  }
  try {
    await document.close();
  } catch (error) {
    if (failed)
      throw new AggregateError([failure, error], 'DocumentConversionAndCloseFailed', {
        cause: failure,
      });
    throw new Error('DocumentConversionCloseFailed', { cause: error });
  }
  if (failed) throw failure;
  if (source && whole)
    return {
      schemaVersion: 1,
      bytes: whole,
      format: to,
      layoutRequiresReflow: true,
      sourceFormat: source.format,
      sourceSha256: source.sourceSha256,
      lossPolicy,
      lossless: false,
      report,
    };
  if (!source || text === undefined || lossPolicy !== 'text-only')
    throw new DocumentConversionError('MissingConversionText', report);
  let output: CreatedDocumentResult;
  try {
    output = await create({ format: to, text, wasm: binary, allowStaleLayout });
    if (
      output?.format !== to ||
      !(output.bytes instanceof Uint8Array) ||
      !output.bytes.byteLength ||
      output.bytes.byteLength > DOCUMENT_CREATE_LIMITS.maxBinaryBytes ||
      typeof output.layoutRequiresReflow !== 'boolean' ||
      detectDocumentFormat(output.bytes) !== to
    )
      throw new Error('InvalidConvertedDocumentOutput');
  } catch (error) {
    throw new DocumentConversionError(
      error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code
        : error instanceof Error
          ? error.message
          : 'ConversionCreationFailed',
      report,
      {
        cause: error,
      },
    );
  }
  return {
    ...output,
    sourceFormat: source.format,
    sourceSha256: source.sourceSha256,
    lossPolicy,
    lossless: false,
    report,
  };
}
