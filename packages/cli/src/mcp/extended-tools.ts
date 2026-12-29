import { parseTableMergeRange } from '../table-merge-range.ts';
import * as z from 'zod/v4';
import type {
  McpServer,
  ToolCallback,
  ToolAnnotations,
  CallToolResult,
} from '@modelcontextprotocol/server';
import type { CLIHostDependencies } from '../types/host.ts';
import { parseObjectReference } from '../object-reference.ts';

export type InvokeCLI = (argv: string[], options?: CLIHostDependencies) => Promise<CallToolResult>;

// 스키마와 콜백의 타입 관계를 각 도구가 등록될 때까지 유지합니다.
export function defineDocumentTool<S extends z.ZodObject>(tool: {
  name: string;
  config: { title: string; description: string; inputSchema: S; annotations: ToolAnnotations };
  invoke: ToolCallback<S>;
}) {
  return {
    ...tool,
    register: (server: McpServer) => server.registerTool(tool.name, tool.config, tool.invoke),
  };
}

import { DOCUMENT_OPERATION_SPECS, validateDocumentOperations } from '../document-operations.ts';
import { CELL_BORDER_STYLES } from '../../../../js/cell-border-command.mjs';

const uint = () => z.number().int().min(0).max(0xffffffff);
const sha = () => z.string().regex(/^[a-f0-9]{64}$/iu);
const path = () => z.string().min(1);
export function validateMcpOcrExecutable(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || !value.isWellFormed() || value.includes('\0'))
    throw new TypeError('InvalidMcpOcrExecutable');
}

const ocrInputSchema = z.strictObject({
  inputPath: path(),
  reference: z.string().max(128).optional(),
  provider: z.enum(['tesseract', 'vision']).default('tesseract'),
  languages: z.string().min(1).max(128).default('kor+eng'),
  format: z.enum(['text', 'markdown']).default('text'),
});
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};
const writeNew = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};
const coordinateFields = new Set([
  'section',
  'paragraph',
  'startUnit',
  'endUnit',
  'atUnit',
  'charShapeId',
  'paraShapeId',
  'pictureNode',
  'unit',
  'rows',
  'columns',
  'width',
  'height',
  'rowHeight',
]);
const textFields = new Set(['expectedRangeText', 'expectedText', 'text']);
const choiceFields: Record<string, readonly [string, ...string[]]> = {
  alignment: ['LEFT', 'RIGHT', 'CENTER', 'JUSTIFY', 'DISTRIBUTE', 'DISTRIBUTE_SPACE'],
  type: ['PERCENT', 'FIXED', 'BETWEEN_LINES', 'AT_LEAST'],
  action: ['insert-row', 'delete-row', 'insert-column', 'delete-column'],
  affinity: ['forward', 'backward'],
};
// 값 검사는 validateDocumentOperations가 맡고, 여기서는 호출자에게 입력 모양만 알립니다.
const shapeFields: Record<string, string> = {
  margins:
    '{ left, right, indent, before, after } 중 바꿀 키만 넣습니다. 값은 원본 문단 모양의 정수 원값이며, 없거나 null인 키는 바꾸지 않습니다.',
  cells:
    '[{ section, listNode, width, height }] 배열입니다(최대 4096개, 같은 셀 중복 불가). listNode는 get_document_object로 표를 조회했을 때 나오는 "셀 원본" 값입니다.',
  styles: `{ borders, fills, diagonals? }입니다. borders와 fills는 비어 있어도 배열로 넣습니다. 각 항목에 section, tableNode, listNode가 필요합니다. tableNode는 표 reference의 마지막 숫자, listNode는 get_document_object의 "셀 원본" 값입니다. borders 항목은 edges(왼쪽 1, 오른쪽 2, 위 4, 아래 8의 합)와 style(${CELL_BORDER_STYLES.join(', ')})·width(1/100mm)·color 중 바꿀 값을 넣습니다. fills 항목의 fill은 { kind: "none" }, { kind: "solid", color }, { kind: "hatch", face, hatch, style }, { kind: "linear", colors: [시작, 끝], angle, centerX, centerY, step, stepCenter } 중 하나입니다. diagonals 항목은 directions(none, rising, falling, cross)·style·width·color 중 바꿀 값을 넣습니다. 색은 0xRRGGBB 정수입니다.`,
  identity:
    '같은 요청의 앞선 table-insert가 만든 표의 identity(10진 문자열)입니다. 파일을 다시 열면 재사용할 수 없습니다.',
  index: '0부터 시작하는 행 또는 열 번호입니다.',
  insertion:
    '{ character? }입니다. character는 새로 넣는 글자에만 적용할 서식이며 size(1/100pt), bold, italic, textColor, fonts 등 바꿀 속성만 넣습니다.',
  selector:
    '본문은 { section, paragraph }, 앞선 table-insert가 만든 셀은 { section, created_cell: { operation, row, column } }입니다. operation은 operations 배열에서 그 table-insert의 0부터 세는 위치입니다.',
};
const NOTE_PAYLOAD =
  'HWP5는 { body, resources: { paragraph, character, style } }입니다. HWPX는 format { number_type, user_char, prefix_char, suffix_char, superscript }도 필요하며 body_paragraphs와 initial_policies는 선택입니다.';
const payloadShapes: Record<string, string> = {
  'equation-insert': '{ script, width, height, baseLine, baseUnit, version, font }입니다.',
  'footnote-insert': NOTE_PAYLOAD,
  'endnote-insert': NOTE_PAYLOAD,
};

function operationSchema() {
  const variants = Object.entries(DOCUMENT_OPERATION_SPECS).map(([kind, spec]) => {
    const fields: Record<string, z.ZodType> = {
      kind: z.literal(kind),
      coordinates: z.literal('current-transaction'),
    };
    const field = (name: string): z.ZodType => {
      if (kind === 'page-settings') {
        if (name === 'scope') return z.enum(['section', 'document']);
        if (name === 'section') return uint();
        return z
          .strictObject({
            orientation: z.enum(['widely', 'narrowly']),
            width: uint(),
            height: uint(),
            gutter_type: z.enum(['left_only', 'left_right', 'top_bottom']),
            margin: z.strictObject({
              header: uint(),
              footer: uint(),
              gutter: uint(),
              left: uint(),
              right: uint(),
              top: uint(),
              bottom: uint(),
            }),
          })
          .describe('HWP5/HWPX 원본 축 HWPUNIT 정수 전체 값. 단위 변환·축 전치 없음.');
      }
      if (kind.startsWith('form-')) {
        if (name === 'reference') return z.string().min(1).max(128);
        if (name === 'expectedState' || name === 'state')
          return kind === 'form-radio-select'
            ? z.enum(['UNCHECKED', 'CHECKED'])
            : z.enum(['UNCHECKED', 'CHECKED', 'INDETERMINATE']);
        return z.string();
      }
      if (kind === 'source-table-cell-split') {
        if (name === 'reference')
          return z
            .string()
            .min(1)
            .max(128)
            .describe(
              '같은 원본 read_document structure의 table reference. 앞선 변경 후 자동 재대상화하지 않습니다.',
            );
        if (name === 'equalizeRows') return z.boolean();
        if (name === 'mode') return z.enum(['each', 'merge-then-split']);
        if (name === 'rows' || name === 'columns') return z.number().int().min(1).max(63);
        return uint();
      }
      if (name === 'edit') {
        const definition = z.strictObject({
          marker: uint(),
          alignment: z.enum(['LEFT', 'CENTER', 'RIGHT']),
          useInstanceWidth: z.boolean(),
          autoIndent: z.boolean(),
          widthAdjust: z.number().int().min(-1000000).max(1000000),
          textOffsetType: z.enum(['PERCENT', 'HWPUNIT']),
          textOffset: z.number().int().min(-1000000).max(1000000),
          charShapeId: uint(),
        });
        return z
          .discriminatedUnion('mode', [
            z.strictObject({ mode: z.literal('create'), definition, apply: z.boolean() }),
            z.strictObject({
              mode: z.literal('update'),
              id: uint(),
              definition,
              apply: z.boolean(),
            }),
          ])
          .describe(
            'HWPX 문자 글머리표 정의 생성·수정. update는 같은 ID의 모든 문단에 영향을 줍니다.',
          );
      }
      if (coordinateFields.has(name)) return uint();
      if (textFields.has(name)) return z.string();
      if (Object.hasOwn(choiceFields, name)) return z.enum(choiceFields[name]);
      if (name === 'cellTexts')
        return z
          .array(z.array(z.string()).min(1).max(4096))
          .min(1)
          .max(4096)
          .describe(
            '표 생성 시 rows × columns의 행 우선 초기 본문입니다. 각 셀은 한 문단 문자열입니다.',
          );
      if (name === 'value') return z.number().finite();
      if (name === 'properties')
        return z
          .strictObject({
            size: z.number().int().min(0).max(409600).nullable().optional(),
            bold: z.boolean().nullable().optional(),
            italic: z.boolean().nullable().optional(),
            ...(kind === 'character-properties'
              ? {
                  underline: z.enum(['none', 'bottom', 'center', 'top']).nullable().optional(),
                  textColor: z
                    .string()
                    .regex(/^#[0-9a-fA-F]{6}$/)
                    .nullable()
                    .optional(),
                  fontName: z
                    .strictObject({
                      language: z.enum([
                        'hangul',
                        'latin',
                        'hanja',
                        'japanese',
                        'other',
                        'symbol',
                        'user',
                      ]),
                      name: z.string().min(1),
                    })
                    .nullable()
                    .optional(),
                }
              : {}),
          })
          .describe('글자 크기 size는 1/100pt 단위입니다.');
      if (name === 'ranges')
        return z
          .array(
            z.strictObject({
              section: uint(),
              paragraph: uint(),
              startUnit: uint(),
              endUnit: uint(),
              expectedRangeText: z.string(),
            }),
          )
          .min(1)
          .max(4096);
      if (kind === 'chart-data-edit' && name === 'reference')
        return z
          .string()
          .min(1)
          .max(128)
          .describe('원본 structure의 HWP5 drawing 또는 HWPX chart 참조');
      if (kind === 'chart-data-edit' && name === 'edits')
        return z
          .array(z.unknown())
          .min(1)
          .max(20480)
          .describe(
            'HWPX 계열 이름 변경은 [{series_name:{plotNode,seriesNode,expected,value}}] 한 항목을 받습니다. 개체 상세의 계열 위치와 현재 이름을 사용합니다. HWPX point 편집 및 HWP5 계열 ordinal 편집의 입력은 기존과 동일합니다.',
          );
      if (kind === 'chart-create' && name === 'payload')
        return z
          .unknown()
          .nonoptional()
          .describe(
            'HWPX 조합 차트는 size와 data를 받습니다. data에는 categories, series, combo가 필요합니다. combo={}는 공유 축, combo={secondary_axis:{minimum,maximum}}는 오른쪽 축입니다. series 항목에 name, values, family(column/line), value_axis(primary/secondary)를 지정합니다. 막대 계열을 먼저 primary에 놓고, 꺾은선 계열은 오른쪽 축이 있을 때 secondary를 사용합니다. values와 축 경계는 숫자 문자열입니다. 조합에서는 chart를 생략합니다. 기존 HWPX 단일 유형과 HWP5 profile 페이로드도 지원합니다.',
          );
      if (name === 'resources')
        return z.strictObject({
          paragraph: uint(),
          character: uint(),
          style: uint(),
          border_fill: uint(),
        });
      const shape = name === 'payload' ? payloadShapes[kind] : shapeFields[name];
      return shape ? z.unknown().nonoptional().describe(shape) : z.unknown().nonoptional();
    };
    for (const name of spec.required) if (!Object.hasOwn(fields, name)) fields[name] = field(name);
    for (const name of spec.optional) fields[name] = field(name).optional();
    return z.strictObject(fields);
  });
  const [first, ...rest] = variants;
  if (!first) throw new Error('MissingDocumentOperationSpecs');
  return z
    .array(z.discriminatedUnion('kind', [first, ...rest]))
    .max(256)
    .refine((value) => {
      try {
        validateDocumentOperations(value);
        return true;
      } catch {
        return false;
      }
    }, '작업 종류·좌표·원문 조건·예산을 확인하세요.');
}

// 같은 CLI 호스트를 호출하며 별도 편집 엔진이나 저장 경로를 만들지 않습니다.
export function extendedDocumentTools({
  invoke,
  wasm,
  ocrExecutable,
}: {
  invoke: InvokeCLI;
  wasm: string[];
  ocrExecutable?: string;
}) {
  if (ocrExecutable !== undefined) validateMcpOcrExecutable(ocrExecutable);
  return [
    defineDocumentTool({
      name: 'edit_document_table_grid',
      config: {
        title: '원본 표의 행·열 편집 및 셀 병합',
        description:
          '같은 원본 SHA를 포함한 표 reference와 현재 행·열 수를 확인해 행 또는 열 하나를 삽입·삭제합니다. index는 0부터 시작하며 삽입은 축 끝도 허용합니다. HWP5/HWPX 모두 allowStaleLayout 동의가 필요합니다. 새 파일만 게시하며 layoutRequiresReflow와 previewStale은 true입니다. 셀 병합은 action=merge와 0부터 시작하는 양끝 포함 range(예: 0,0:1,2)를 사용합니다. HWP5는 관측형 표만 지원하며, HWPX는 덮이는 셀의 문단을 시작 셀에 이어 붙입니다.',
        inputSchema: z
          .strictObject({
            inputPath: path(),
            outputPath: path(),
            reference: z
              .string()
              .min(1)
              .max(128)
              .refine((value) => {
                try {
                  return parseObjectReference(value).kind === 'table';
                } catch {
                  return false;
                }
              }, '표 참조가 필요합니다.'),
            action: z.enum(['insert-row', 'delete-row', 'insert-column', 'delete-column', 'merge']),
            index: uint().optional(),
            range: z.string().max(48).optional(),
            expectedRows: uint().min(1),
            expectedColumns: uint().min(1),
            layout: z.enum(['spec6', 'observed8']).optional(),
            allowStaleLayout: z.boolean().default(false),
          })
          .refine(({ action, index, range, expectedRows, expectedColumns, layout, reference }) => {
            if (action === 'merge') {
              if (index !== undefined) return false;
              try {
                const { format } = parseObjectReference(reference);
                if (format === 'hwp5' ? layout === 'spec6' : layout === 'observed8') return false;
                parseTableMergeRange(range, expectedRows, expectedColumns);
                return true;
              } catch {
                return false;
              }
            }
            if (index === undefined || range !== undefined) return false;
            const axis = action.endsWith('row') ? expectedRows : expectedColumns;
            return action.startsWith('insert')
              ? index <= axis && axis < 0xffffffff
              : index < axis && axis > 1;
          }, '행·열 인덱스 또는 예상 크기가 범위를 벗어났습니다.'),
        annotations: writeNew,
      },
      invoke: ({
        inputPath,
        outputPath,
        reference,
        action,
        index,
        range,
        expectedRows,
        expectedColumns,
        layout,
        allowStaleLayout = false,
      }) =>
        invoke([
          'edit-table-grid',
          `--ref=${reference}`,
          `--action=${action}`,
          action === 'merge' ? `--range=${range}` : `--index=${index}`,
          `--rows=${expectedRows}`,
          `--columns=${expectedColumns}`,
          `--output=${outputPath}`,
          ...(layout === undefined ? [] : [`--layout=${layout}`]),
          ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'delete_document_table',
      config: {
        title: '지정한 표 전체를 새 문서에서 삭제',
        description:
          '원본 SHA가 포함된 표 reference로 표 자체와 셀 내용을 제거합니다. 셀 비우기와 다릅니다. 다른 개체와 공유 자원은 보존하며 새 파일만 저장합니다. 전체 재조판은 수행하지 않으므로 allowStaleLayout 동의가 필요합니다. 열린 편집기 undo에는 추가되지 않습니다.',
        inputSchema: z.strictObject({
          inputPath: path(),
          outputPath: path(),
          reference: z
            .string()
            .min(1)
            .max(128)
            .refine((value) => {
              try {
                return parseObjectReference(value).kind === 'table';
              } catch {
                return false;
              }
            }, '표 참조가 필요합니다.'),
          allowStaleLayout: z.boolean().default(false),
        }),
        annotations: writeNew,
      },
      invoke: ({ inputPath, outputPath, reference, allowStaleLayout = false }) =>
        invoke([
          'delete-table',
          `--ref=${reference}`,
          `--output=${outputPath}`,
          ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'insert_document_image',
      config: {
        title: '본문 문단에 새 PNG 또는 JPEG 삽입',
        description:
          'get_document_paragraph의 Native target과 expectedText 원문 및 SHA를 사용해 기존 최상위 본문 문단에 인라인 그림을 삽입합니다. unit은 UTF-16 좌표, width/height는 HWPUNIT(1/7200인치)입니다. 표 셀·글상자 등 중첩 문맥은 지원하지 않습니다. 새 파일만 저장하며 전체 재조판과 열린 세션 undo는 제공하지 않습니다.',
        inputSchema: z.strictObject({
          inputPath: path(),
          outputPath: path(),
          expectedSha256: sha(),
          target: z.string().regex(/^s\d+:p\d+$/u),
          unit: uint(),
          expectedText: z.string().max(1024 * 1024),
          imagePath: path(),
          width: uint().min(1).max(0x7fffffff),
          height: uint().min(1).max(0x7fffffff),
          allowStaleLayout: z.boolean().default(false),
        }),
        annotations: writeNew,
      },
      invoke: ({
        inputPath,
        outputPath,
        expectedSha256,
        target,
        unit,
        expectedText,
        imagePath,
        width,
        height,
        allowStaleLayout = false,
      }) =>
        invoke([
          'insert-image',
          `--target=${target}`,
          `--unit=${unit}`,
          `--expect-text=${expectedText}`,
          `--expect-sha256=${expectedSha256}`,
          `--image=${imagePath}`,
          `--width=${width}`,
          `--height=${height}`,
          `--output=${outputPath}`,
          ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'export_document_html',
      config: {
        title: '문서의 의미 구조를 HTML로 내보내기',
        description:
          '문단·표·이미지·머리말/꼬리말 등 관측된 의미 구조를 새 HTML 파일로 내보냅니다. 지원하는 내장 raster 이미지는 data URI로 포함할 수 있습니다. 원본 서식이나 페이지 배치의 완전 재현은 아니며 누락·미지원 이미지는 경고와 참조로 표시합니다. 외부 이미지를 가져오거나 스크립트를 실행하지 않습니다.',
        inputSchema: z.strictObject({
          inputPath: path(),
          outputPath: path(),
          embedImages: z.enum(['supported', 'none']).default('supported'),
        }),
        annotations: writeNew,
      },
      invoke: ({ inputPath, outputPath, embedImages = 'supported' }) =>
        invoke([
          'export-html',
          `--output=${outputPath}`,
          `--embed-images=${embedImages}`,
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'replace_document_image',
      config: {
        title: '문서 그림을 새 파일에서 교체',
        description:
          '원본 SHA에 결속된 이미지 reference를 사용해 PNG 또는 JPEG로 교체하고 새 문서를 저장합니다. 참조는 list_document_images 또는 read_document로 확인합니다. 기존 파일은 덮어쓰지 않으며 미리보기는 오래된 상태가 됩니다. 그림 삽입이나 열린 세션 undo가 아닙니다.',
        inputSchema: z.strictObject({
          inputPath: path(),
          outputPath: path(),
          reference: z
            .string()
            .min(1)
            .max(128)
            .refine((value) => {
              try {
                return parseObjectReference(value).kind === 'image';
              } catch {
                return false;
              }
            }, '같은 원본의 이미지 참조가 필요합니다.'),
          imagePath: path(),
        }),
        annotations: writeNew,
      },
      invoke: ({ inputPath, outputPath, reference, imagePath }) =>
        invoke([
          'replace-image',
          `--ref=${reference}`,
          `--image=${imagePath}`,
          `--output=${outputPath}`,
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'get_document_paragraph',
      config: {
        title: '문단 편집 원문과 좌표 조회',
        description:
          '같은 원본의 Native 문단을 조회합니다. target은 read_document structure의 s<section>:p<NativeOrdinal>입니다. expectedText JSON ASCII 문자열은 apply_document_changes의 원문 조건에 복사할 수 있습니다. 표시 본문과 편집 원문·UTF16 좌표는 다릅니다.',
        inputSchema: z.strictObject({
          inputPath: path(),
          target: z.string().min(1),
          expectedSha256: sha().optional(),
          format: z.enum(['text', 'markdown']).default('text'),
        }),
        annotations: readOnly,
      },
      invoke: ({ inputPath, target, expectedSha256, format = 'text' }) =>
        invoke([
          'paragraph',
          `--target=${target}`,
          `--format=${format}`,
          ...(expectedSha256 === undefined ? [] : [`--expect-sha256=${expectedSha256}`]),
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'apply_document_changes',
      config: {
        title: '문서 변경 묶음을 새 파일에 저장',
        description:
          '명시한 작업들을 독립 Native 세션에서 순서대로 적용하고 한 번 저장합니다. coordinates는 current-transaction 필수이며 직전 작업 이후 실제 Native 좌표입니다. 구조 변경 뒤 문단 번호를 자동 보정하지 않습니다. HWPX chart-create/equation-insert/footnote-insert/endnote-insert/note-delete는 selector로 Native owner를 조회하며, created_cell.operation은 선행 table-insert 결과 identity만 참조합니다. chart payload의 values/x_values/bubble_sizes는 유한 숫자 어휘 문자열이며 size,data,선택 chart 프로필을 명시합니다. HWP5 footnote-insert/endnote-insert는 최상위 본문, body와 resources가 있는 payload 및 호환 WASM이 필요합니다. HWP5 note-delete는 같은 최상위 본문의 Native 원문과 코드 17 주석 참조 시작 위치를 받습니다. HWP5 chart-create의 profile,width,height,categories,series,preview payload는 호스트 Canvas 공급자와 호환 WASM이 있을 때만 사용할 수 있습니다. selector는 최상위 본문의 section과 0부터 시작하는 Native paragraph이며 unit은 원문 UTF-16 좌표입니다. 기존 차트의 chart-data-edit는 첫 작업으로 한 번 지정합니다. HWP5 drawing 참조는 category/value/coordinate edits 또는 단독 series_name{series,expected,value}를 받고 같은 Canvas 공급자로 렌더링합니다. HWPX chart 참조는 edits에 point 배열 순번과 정확한 expected 및 value 문자열을 받으며 ZIP 차트 XML과 OLE fallback을 함께 갱신합니다. HWP5 수식 생성은 이 경로에서 지원하지 않습니다. expectedText와 expectedRangeText는 get_document_paragraph로 확인한 Native 원문 조건입니다. 실패하면 새 파일을 게시하지 않습니다. 기존 원본·출력은 덮어쓰지 않습니다. HWP5 오래된 배치 허용은 새 조판 생성을 뜻하지 않습니다.',
        inputSchema: z.strictObject({
          inputPath: path(),
          outputPath: path(),
          expectedSha256: sha(),
          operations: operationSchema(),
          allowStaleLayout: z.boolean().default(false),
        }),
        annotations: writeNew,
      },
      invoke: ({ inputPath, outputPath, expectedSha256, operations, allowStaleLayout = false }) =>
        invoke([
          'apply',
          `--operations=${JSON.stringify(operations)}`,
          `--output=${outputPath}`,
          `--expect-sha256=${expectedSha256}`,
          ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'create_document',
      config: {
        title: 'HWP5/HWPX 새 문서 생성',
        description:
          '공통 Native 생성기로 새 문서를 만들고 선택한 초기 본문 문자열을 넣습니다. 기존 템플릿 파일을 복사하지 않습니다. 출력은 새 경로여야 하며 HWP5 본문 초기화의 배치 무효화는 allowStaleLayout을 명시해야 합니다.',
        inputSchema: z.strictObject({
          outputPath: path(),
          format: z.enum(['hwp5', 'hwpx']),
          text: z.string().default(''),
          allowStaleLayout: z.boolean().default(false),
        }),
        annotations: writeNew,
      },
      invoke: ({ outputPath, format, text = '', allowStaleLayout = false }) =>
        invoke(
          [
            'create',
            `--format=${format}`,
            `--output=${outputPath}`,
            ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
            ...wasm,
          ],
          { creationText: text },
        ),
    }),
    defineDocumentTool({
      name: 'convert_document',
      config: {
        title: '문서 내용을 다른 형식의 새 문서로 이관',
        description:
          'HWP와 HWPX를 양방향으로 변환하며 서식·표·그림을 함께 옮깁니다. 기본 lossPolicy reject는 빠지는 것이 하나라도 있으면 파일을 만들지 않고 목록과 함께 실패하며, report는 빼고 바꾼 뒤 목록을 보고합니다. text-only를 명시하면 관측 본문 문자열·빈 문단·Unicode를 새 문서에 이관하며 표 구조·서식·개체·머리말·꼬리말 등은 보존하지 않습니다. 손실 보고서를 함께 반환합니다. 원본 조판이나 무손실 변환으로 간주하지 마세요.',
        inputSchema: z.strictObject({
          inputPath: path(),
          outputPath: path(),
          to: z.enum(['hwp5', 'hwpx']),
          expectedSha256: sha().optional(),
          lossPolicy: z.enum(['reject', 'report', 'text-only']).default('reject'),
          hwpxColors: z
            .literal('xml-rgb')
            .optional()
            .describe(
              'HWPX를 HWP로 변환할 때 구버전 색상 자동 보정을 끄고 XML의 RGB 값을 그대로 사용합니다. 본문만 변환할 때는 사용할 수 없습니다.',
            ),
          allowStaleLayout: z.boolean().default(false),
        }),
        annotations: writeNew,
      },
      invoke: ({
        inputPath,
        outputPath,
        to,
        expectedSha256,
        lossPolicy = 'reject',
        hwpxColors,
        allowStaleLayout = false,
      }) =>
        invoke([
          'convert',
          `--to=${to}`,
          `--output=${outputPath}`,
          `--loss-policy=${lossPolicy}`,
          ...(hwpxColors ? [`--hwpx-colors=${hwpxColors}`] : []),
          ...(expectedSha256 === undefined ? [] : [`--expect-sha256=${expectedSha256}`]),
          ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
          ...wasm,
          '--',
          inputPath,
        ]),
    }),
    defineDocumentTool({
      name: 'ocr_document',
      config: {
        title: '문서 그림의 로컬 OCR',
        description:
          '구역 그림 전체 또는 지정한 이미지 reference만 로컬 공급자로 인식합니다. 기본 tesseract는 설치된 실행 파일과 언어 자료가 필요하며 vision은 macOS 전용입니다. 공급자를 자동 대체하거나 외부 서버로 업로드하지 않습니다. 언어·도구 부재와 실제 빈 인식 결과를 구분합니다. 일부 그림 실패는 성공 텍스트와 함께 오류로 보고합니다.',
        inputSchema: ocrInputSchema,
        annotations: { ...readOnly, readOnlyHint: false },
      },
      invoke: (input) => {
        // 직접 호출도 SDK와 같은 경계를 지켜 CLI/파일 접근 전에 거부합니다.
        const parsed = ocrInputSchema.safeParse(input);
        if (!parsed.success)
          return Promise.resolve({
            isError: true,
            content: [{ type: 'text' as const, text: 'InvalidMcpOcrInput' }],
          });
        const { inputPath, reference, provider, languages, format } = parsed.data;
        return invoke([
          'ocr',
          `--provider=${provider}`,
          `--languages=${languages}`,
          `--format=${format}`,
          ...(reference === undefined ? [] : [`--ref=${reference}`]),
          ...(provider === 'tesseract' && ocrExecutable !== undefined
            ? [`--executable=${ocrExecutable}`]
            : []),
          ...wasm,
          '--',
          inputPath,
        ]);
      },
    }),
  ];
}
