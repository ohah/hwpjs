import type { Hwp5Sdk, HwpxSdk } from '../../../document/src/types/native.ts';
export type { DocumentFormat, Hwp5Sdk, HwpxSdk } from '../../../document/src/types/native.ts';

export type NativeEditor = { format: 'hwp5'; sdk: Hwp5Sdk } | { format: 'hwpx'; sdk: HwpxSdk };

export interface DocumentOpenOptions {
  bytes: Uint8Array;
  wasm: Uint8Array;
  expectedSha256?: string;
  chartLiteralCanvasProvider?: Hwp5ChartCanvasProvider;
}
export interface TextTarget {
  section: number;
  paragraph: number;
}
export interface ReplaceTextInput {
  target: unknown;
  oldText: unknown;
  newText: unknown;
}
export interface ReplaceTextResult extends TextTarget {
  changed: boolean;
  startUnit: number;
  endUnit: number;
}
export interface SaveOptions {
  allowStaleLayout?: boolean;
}
export interface Hwp5SaveResult {
  bytes: Uint8Array;
  layoutRequiresReflow: boolean;
}
interface DocumentBase {
  nativeExports?: readonly string[];
  sourceSha256: string;
  sectionCount: number;
  replaceText: (input: ReplaceTextInput) => ReplaceTextResult;
  close: () => void;
}
export type Hwp5OpenedDocument = DocumentBase & {
  format: 'hwp5';
  sdk: Hwp5Sdk;
  save: (options?: SaveOptions) => Hwp5SaveResult;
};
export type HwpxOpenedDocument = DocumentBase & {
  format: 'hwpx';
  sdk: HwpxSdk;
  save: (options?: SaveOptions) => Uint8Array;
};
export type OpenedDocument = Hwp5OpenedDocument | HwpxOpenedDocument;

type SharedMutationMethods =
  | 'supportsCreatedCellTypingAbi'
  | 'createdCellTypingCapabilities'
  | 'spliceCreatedCell'
  | 'createdTables'
  | 'historyRevision'
  | 'historyV2Available'
  | 'supportsAtomicFormatting'
  | 'atomicFormattingCapabilities'
  | 'queryFormatting'
  | 'applyFormattingPatch'
  | 'splice'
  | 'replaceParagraphRanges'
  | 'splitParagraph'
  | 'mergeParagraph'
  | 'setCharacterProperties'
  | 'setCharacterFormat'
  | 'setParagraphFormat'
  | 'setParagraphAlignment'
  | 'setParagraphMargins'
  | 'setParagraphSpacing'
  | 'setCellSizes'
  | 'setCellStyles'
  | 'resizePicture'
  | 'insertTable'
  | 'editCreatedTableGrid'
  | 'supportsCreatedTableGrid'
  | 'enableHistoryV2'
  | 'supportsSourceTableCellSplit'
  | 'sourceTableCellSplitCapabilities'
  | 'sourceTableCellSplitBinding'
  | 'splitSourceTableCells'
  | 'tableBindings'
  | 'tablePlacements'
  | 'paragraphFlow';
type Hwp5MutationSdk = Pick<
  Hwp5Sdk,
  | SharedMutationMethods
  | 'text'
  | 'supportsCurrentSourceReferences'
  | 'currentReferences'
  | 'currentText'
  | 'currentSourceReferences'
  | 'supportsNoteDeletionAbi'
  | 'deleteNote'
  | 'supportsNoteCreationAbi'
  | 'insertNote'
  | 'supportsChartCreationAbi'
  | 'chartCreateProfileVersion'
  | 'chartCreateComboVersion'
  | 'createChart'
  | 'historyStats'
  | 'supportsHwp5ChartLiteralEditAbi'
  | 'captureHwp5ChartData'
  | 'isHwp5ChartDataCurrent'
  | 'editHwp5ChartData'
  | 'validateTextSourcePolicy'
  | 'writeParagraphBulletDefinition'
  | 'paragraphBulletDefinitions'
>;
type HwpxMutationSdk = Pick<
  HwpxSdk,
  | 'chartCreateComboVersion'
  | 'chartPoints'
  | 'chartPointBatchLimits'
  | 'setChartPoints'
  | 'inlineObjectOwner'
  | 'inlineObjectPlacementVersion'
  | 'supportsChartCreationAbi'
  | 'supportsNoteCreationAbi'
  | 'insertNote'
  | 'supportsNoteDeletionAbi'
  | 'deleteNote'
  | 'supportsEquationInsertionAbi'
  | 'chartCreateProfileVersion'
  | 'createChart'
  | 'insertEquation'
  | SharedMutationMethods
  | 'anchorText'
  | 'writeParagraphBulletDefinition'
  | 'paragraphBulletDefinitions'
  | 'enableHistoryV2'
>;
interface OperationDocumentBase {
  nativeExports?: readonly string[];
  sourceSha256: string;
  sectionCount: number;
  // Native 경계의 저장 응답은 서비스의 런타임 검증 후에만 바이트로 인정합니다.
  save: (options: SaveOptions) => unknown | Promise<unknown>;
  close: () => void | Promise<void>;
}
export type OperationDocument = OperationDocumentBase &
  ({ format: 'hwp5'; sdk: Hwp5MutationSdk } | { format: 'hwpx'; sdk: HwpxMutationSdk });
interface Hwp5ChartCanvas {
  width: number;
  height: number;
  getContext(kind: '2d'): unknown;
}

export interface Hwp5ChartCanvasProvider {
  createCanvas(
    width: number,
    height: number,
  ): Hwp5ChartCanvas &
    (
      | { convertToBlob(options: { type: 'image/png' }): Promise<Blob> }
      | { toBlob(callback: (blob: Blob | null) => void, type: 'image/png'): void }
    );
}

export interface OperationDependencies {
  hwp5ChartCanvasProvider?: Hwp5ChartCanvasProvider;
  loadHwp5ChartCanvasProvider?: () => Promise<Hwp5ChartCanvasProvider>;
  openDocument?: (input: DocumentOpenOptions) => Promise<OperationDocument>;
}
