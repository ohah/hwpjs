import { isHwp5ChartCreateProfileVersion } from '../../../../js/hwp5-chart-create-profiles.mjs';
import {
  HWP5_CHART_PLAIN_ROOT_KEYS,
  hasPlainHwp5ChartMetadata,
  plainHwp5ChartStampTransition,
} from './hwp5-chart-plain-metadata.ts';
import { isOwnedImmutableObservation, ownObservation } from '../state/owned.ts';
import { validateFullSnapshotTextDelta, exactDisplayValue } from './full-snapshot-text-delta.ts';

// 내부 후보: origin 발급/등록은 하지 않는다. 기존 canonical origin의 소비자만 호출한다.

// 명시 producer schema의 plain body/table/picture 부분집합. 문서 식별자나 SHA로 선택하지 않는다.
// Typed current producer metadata only; never issues Native origin or edit authority.
const PLAIN_BOOLEAN_CAPABILITY_KEYS = [
  'imageInsertionAvailable',
  'cellImageInsertionAvailable',
  'createdCellImageInsertionAvailable',
  'hwp5InlineCellFramesAvailable',
  'equationInsertionAvailable',
  'cellEquationInsertionAvailable',
  'mergedCellEquationInsertionAvailable',
  'cellChartInsertionAvailable',
  'mergedCellChartInsertionAvailable',
  'createdCellEquationInsertionAvailable',
  'noteCreationAvailable',
  'controlInsertionAvailable',
  'fieldRemovalAvailable',
  'paragraphMoveAvailable',
  'noteDeletionAvailable',
  'hwp5TableDeletionAvailable',
  'originalTableDeletionAvailable',
  'createdTableDeletionAvailable',
  'chartCreationAvailable',
  'hwp5ChartLiteralEditAvailable',
  'hwp5ChartSeriesStructureAvailable',
  'hwp5ChartCategoryStructureAvailable',
  'createdCellInsetsAvailable',
  'chartObjectDeletionAvailable',
  'cellChartDeletionAvailable',
  'hwp5CellChartDataAvailable',
  'hwp5CellChartTitleAvailable',
  'hwp5CellChartDirectionAvailable',
  'hwp5CellChartBarGroupingAvailable',
  'hwp5CellChartSizeAvailable',
  'hwp5CellChartStructureAvailable',
  'hwp5CellChartRightAxisAvailable',
  'hwp5CellChartLineAreaAvailable',
  'hwpxPictureDeletionAvailable',
  'hwp5PictureDeletionAvailable',
  'hwp5DrawingDeletionAvailable',
  'hwp5EquationColorAvailable',
  'hwp5TextboxInnerInsetsAvailable',
  'hwp5TableCaptionSideAvailable',
  'hwp5DrawingOutlineColorAvailable',
  'hwp5DrawingOutlineWidthAvailable',
  'hwp5DrawingOutlineStyleAvailable',
  'hwp5DrawingFillColorAvailable',
  'hwp5TableCaptionLateralAvailable',
  'hwp5EquationDeletionAvailable',
  'hwpxDrawingDeletionAvailable',
  'hwp5HyperlinkInsertAvailable',
  'hwp5HyperlinkDiscoveryAvailable',
  'strictMeasuredSaveAvailable',
  'paragraphBreakAvailable',
  'originalCellVerticalAlignmentBatchAvailable',
] as const;
const ROOT_KEYS = new Set([
  ...PLAIN_BOOLEAN_CAPABILITY_KEYS,
  'hwp5ChartCreateProfileVersion',
  'hwp5ChartCreateComboVersion',
  'hwp5ChartCreateTitleVersion',
  'hwp5TextboxBodyFlowVersion',
  ...HWP5_CHART_PLAIN_ROOT_KEYS,
  'format',
  'version',
  'paragraphs',
  'totalParagraphs',
  'limited',
  'editorSessionAvailable',
  'observedDocInfoEditingAvailable',
  'observedDocInfoDiagnostics',
  'currentReferenceErrors',
  'tableCreationAvailable',
  'createdTableGridAvailable',
  'createdCellPropertiesAvailable',
  'createdCellVerticalAlignmentAvailable',
  'createdCellDiagonalAvailable',
  'sourceTableGridAvailable',
  'sourceTableCellWidthAvailable',
  'sourceTableCellHeightAvailable',
  'sourceTableCellSplitAvailable',
  'sourceTableCellMergeAvailable',
  'sourceTableCellMergeWithSpansAvailable',
  'sourceTableCellSplitProfile',
  'tableCreationResources',
  'createdTables',
  'normalizationEditingAvailable',
  'normalizationInfo',
  'documentWindowAvailable',
  'distributionEditingAvailable',
  'paragraphAlignmentAvailable',
  'paragraphMarginsAvailable',
  'paragraphSpacingAvailable',
  'characterPropertiesAvailable',
  'characterPropertiesRangesAvailable',
  'paragraphReplacementAvailable',
  'objectRangeReplacementAvailable',
  'characterUnderlineAvailable',
  'characterStrikeAvailable',
  'characterStrikeRangesAvailable',
  'characterUnderlineRangesAvailable',
  'characterUnderlineColorAvailable',
  'characterStrikeColorAvailable',
  'characterTextColorAvailable',
  'characterShadeAvailable',
  'characterEffectAvailable',
  'characterEffectExclusiveAvailable',
  'characterEffectRangesExclusiveAvailable',
  'characterOutlineAvailable',
  'characterOutlineRangesAvailable',
  'characterOutlineExtendedAvailable',
  'characterOutlineRangesExtendedAvailable',
  'characterEffectRangesAvailable',
  'characterFontAvailable',
  'characterFontNameAvailable',
  'namedFontTextAvailable',
  'characterPropertyTextAvailable',
  'namedFontPropertyTextAvailable',
  'richTypingScope',
  'createdCellTypingScope',
  'namedFontReplacementAvailable',
  'characterPropertyReplacementAvailable',
  'namedFontPropertyReplacementAvailable',
  'characterFontNameRangesAvailable',
  'characterFontRangesAvailable',
  'characterTextColorRangesAvailable',
  'characterShadeRangesAvailable',
  'textSourcePolicyAvailable',
  'readOnly',
  'characterShapes',
  'characterShapesError',
  'characterUnderlines',
  'characterUnderlinesError',
  'characterUnderlineStyles',
  'characterUnderlineStylesError',
  'characterTextColors',
  'characterTextColorsError',
  'fontFaces',
  'fontFacesError',
  'fontFaceMetadata',
  'fontFaceMetadataError',
  'characterFontReferences',
  'characterFontReferencesError',
  'characterFontMetrics',
  'characterFontMetricsError',
  'characterStrikes',
  'characterStrikesError',
  'characterStrikeStyles',
  'characterStrikeStylesError',
  'characterShades',
  'characterShadesError',
  'characterEffects',
  'characterEmphasisMarks',
  'characterEffectsError',
  'characterOutlines',
  'characterOutlinesError',
  'characterShadows',
  'characterShadowsError',
  'tables',
  'openedTables',
  'tableBindingsErrors',
  'hwp5BorderFillSources',
  'hwp5BorderFillSourceError',
  'tablePlacementsErrors',
  'tableLayoutSourceErrors',
  'cellLayoutSourceErrors',
  'tableAnchorErrors',
  'tableGeometryErrors',
  'paragraphFormatAvailable',
  'paragraphShapeCount',
  'paragraphShapeOptions',
  'paragraphBorders',
  'paragraphBordersError',
  'characterBorders',
  'characterBordersError',
  'pageSources',
  'pageSourceErrors',
  'pageBorders',
  'masterPageStamp',
  'pictureStamp',
  'sectionSources',
  'sectionSourceErrors',
  'currentParagraphFlows',
  'columnSources',
  'flowSourceErrors',
  'hwp5Memos',
  'hwp5MemoErrors',
  'structuralAnchorErrors',
  'pageAreaSources',
  'pageAreaSourceErrors',
  'masterPageSources',
  'masterPageRanges',
  'masterPageSourceErrors',
  'hwp5Notes',
  'hwp5NoteErrors',
  'hwp5NoteShapes',
  'hwp5NotePolicies',
  'hwp5NoteShapeErrors',
  'hwp5Captions',
  'hwp5CaptionErrors',
  'hwp5CaptionGeometryErrors',
  'hwp5Drawings',
  'hwp5DrawingErrors',
  'hwp5DrawingObjectExtraErrors',
  'hwp5PolygonPoints',
  'hwp5PolygonPointErrors',
  'hwp5CurvePoints',
  'hwp5CurvePointErrors',
  'hwp5DrawingComponents',
  'hwp5DrawingComponentErrors',
  'hwp5DrawingBodies',
  'hwp5DrawingBodyErrors',
  'hwp5DrawingMatrices',
  'hwp5DrawingMatrixErrors',
  'hwp5DrawingLocalTransforms',
  'hwp5DrawingLocalErrors',
  'hwp5DrawingCorners',
  'hwp5DrawingCornerErrors',
  'hwp5DrawingGeometry',
  'hwp5DrawingGeometryErrors',
  'hwp5DrawingStyles',
  'hwp5DrawingStyleErrors',
  'columnDisplaySources',
  'columnDisplayErrors',
  'automaticNumberErrors',
  'pageControlSources',
  'numberingDefinitions',
  'pageControlSourceErrors',
  'documentPropertySource',
  'documentPropertySourceError',
  'hwp5Pictures',
  'hwp5PictureErrors',
  'hwp5PictureTails',
  'hwp5PictureTailErrors',
  'hwp5PictureAbsentTails',
  'hwp5GroupGeometry',
  'hwp5FormSourcesAvailable',
  'hwp5Forms',
  'hwp5FormErrors',
  'hwp5FormPropertiesAvailable',
  'hwp5FormPropertyErrors',
  'hwp5FormTextEditAvailable',
  'hwp5FormTextLayoutRetentionAvailable',
  'hwp5CheckBoxStateEditAvailable',
  'hwp5RadioSelectAvailable',
  'hwp5UnnamedRadioSelectAvailable',
  'lines',
  'lineErrors',
  'pictures',
  'formulas',
  'formulaErrors',
  'formulaDefinitionAvailable',
  'equationAvailable',
  'equationErrors',
  'equationPaintAvailable',
  'equationSourceStylesAvailable',
  'equationPaintErrors',
  'equationPaintWarnings',
  'drawings',
  'containers',
  'objectDetails',
]);
const EMPTY_KEYS = [
  'createdTables',
  'hwp5Memos',
  'hwp5Notes',
  'hwp5NoteShapes',
  'hwp5NotePolicies',
  'hwp5Captions',
  'hwp5Forms',
  'hwp5DrawingBodies',
  'lines',
  'formulas',
  'drawings',
  'containers',
  'pageAreaSources',
  'masterPageSources',
  'hwp5PolygonPoints',
  'hwp5CurvePoints',
];
// Typing keeps paragraph order, so these reader hints stay valid.
const MERGE_NEIGHBOR_KEYS = ['nextMergeParagraph', 'previousMergeParagraph'] as const;
const OWNER_KEYS = new Set<string>([
  'section',
  'paragraph',
  'editable',
  'label',
  'text',
  'selectionOwner',
  'currentReference',
  'textSourcePolicyError',
  'characterRanges',
  'tableCell',
  'paraShapeId',
  'paragraphShape',
  'automaticNumbers',
  'automaticNumberPrefixes',
  'pageControls',
  'equations',
  'equationPaint',
  // Typing cannot change the tab settings of its paragraph or section.
  'tabDefinitionId',
  'tabDefinition',
  'sectionTabInterval',
  ...MERGE_NEIGHBOR_KEYS,
]);
// Reader runtime uses the same positive load request ticket for both ports.
// Null is its explicit unavailable value (including an older Native ABI), not
// a default generation. A populated scope must match this reply's body port.
function hasCanonicalCreatedCellTypingScope(content: any): boolean {
  if (!Object.hasOwn(content, 'createdCellTypingScope')) return true;
  const scope = content.createdCellTypingScope;
  return (
    scope === null ||
    (Number.isSafeInteger(scope) && scope >= 1 && scope === content.richTypingScope)
  );
}

export function isPlainOwnerBaseline(content: any, section: number, paragraph: number): boolean {
  try {
    if (
      !isOwnedImmutableObservation(content as unknown) ||
      !hasPlainHwp5ChartMetadata(content) ||
      content.format !== 'hwp5' ||
      content.readOnly ||
      content.limited !== false ||
      !Array.isArray(content.paragraphs) ||
      !Number.isSafeInteger(content.totalParagraphs) ||
      content.paragraphs.length !== content.totalParagraphs ||
      content.window ||
      content.viewKind ||
      (Object.hasOwn(content, 'sourceTableGridAvailable') &&
        typeof content.sourceTableGridAvailable !== 'boolean') ||
      (Object.hasOwn(content, 'sourceTableCellWidthAvailable') &&
        typeof content.sourceTableCellWidthAvailable !== 'boolean') ||
      (Object.hasOwn(content, 'sourceTableCellHeightAvailable') &&
        typeof content.sourceTableCellHeightAvailable !== 'boolean') ||
      (Object.hasOwn(content, 'sourceTableCellMergeWithSpansAvailable') &&
        typeof content.sourceTableCellMergeWithSpansAvailable !== 'boolean') ||
      (Object.hasOwn(content, 'sourceTableCellMergeAvailable') &&
        typeof content.sourceTableCellMergeAvailable !== 'boolean') ||
      (Object.hasOwn(content, 'sourceTableCellSplitAvailable') &&
        typeof content.sourceTableCellSplitAvailable !== 'boolean') ||
      (Object.hasOwn(content, 'sourceTableCellSplitProfile') &&
        ![
          'single-unmerged-source-cell',
          'single-source-cell-with-spans',
          'source-cells-with-spans',
        ].includes(content.sourceTableCellSplitProfile)) ||
      (Object.hasOwn(content, 'hwp5ChartCreateProfileVersion') &&
        ((content.hwp5ChartCreateProfileVersion !== 0 &&
          !isHwp5ChartCreateProfileVersion(content.hwp5ChartCreateProfileVersion)) ||
          Object.is(content.hwp5ChartCreateProfileVersion, -0))) ||
      (Object.hasOwn(content, 'hwp5ChartCreateComboVersion') &&
        content.hwp5ChartCreateComboVersion !== 1) ||
      (Object.hasOwn(content, 'hwp5ChartCreateTitleVersion') &&
        content.hwp5ChartCreateTitleVersion !== 1) ||
      (Object.hasOwn(content, 'hwp5TextboxBodyFlowVersion') &&
        content.hwp5TextboxBodyFlowVersion !== 1) ||
      !hasCanonicalCreatedCellTypingScope(content) ||
      Object.keys(content).some((k) => !ROOT_KEYS.has(k))
    )
      return false;
    for (const key of [
      ...PLAIN_BOOLEAN_CAPABILITY_KEYS,
      'equationAvailable',
      'equationPaintAvailable',
      'equationSourceStylesAvailable',
    ])
      if (Object.hasOwn(content, key) && typeof content[key] !== 'boolean') return false;
    for (const key of ['equationErrors', 'equationPaintErrors', 'equationPaintWarnings'])
      if (Object.hasOwn(content, key) && (!Array.isArray(content[key]) || content[key].length))
        return false;
    for (const key of EMPTY_KEYS)
      if (!Array.isArray(content[key]) || content[key].length !== 0) return false;
    // Snapshots made before master pages were read apart do not have this list.
    if (
      Object.hasOwn(content, 'masterPageRanges') &&
      (!Array.isArray(content.masterPageRanges) || content.masterPageRanges.length !== 0)
    )
      return false;
    for (const [key, value] of Object.entries(content))
      if (
        /note|memo|caption|formula|field|formpropert|container|polygon|curve/i.test(key) &&
        Array.isArray(value) &&
        value.length
      )
        return false;
    if (
      !Array.isArray(content.hwp5Drawings) ||
      content.hwp5Drawings.some((d: any) => d.source?.kind_id !== 0x24706963)
    )
      return false;
    if (
      !Array.isArray(content.currentParagraphFlows) ||
      content.currentParagraphFlows.some(
        (f: any) =>
          f.generated !== false ||
          !['body', 'table_cell'].includes(f.host) ||
          f.memo_index !== null ||
          f.memo_node !== null,
      )
    )
      return false;
    if (content.currentParagraphFlows.length !== content.paragraphs.length) return false;
    const flows = new Map<string, any>();
    for (const flow of content.currentParagraphFlows) {
      if (
        !Number.isSafeInteger(flow.section) ||
        !Number.isSafeInteger(flow.paragraph) ||
        !Number.isSafeInteger(flow.source_node) ||
        flow.section < 0 ||
        flow.paragraph < 0 ||
        flow.source_node < 0
      )
        return false;
      const key = flow.section + ':' + flow.paragraph;
      if (flows.has(key)) return false;
      flows.set(key, flow);
    }
    let owner: any;
    let visibleUnits = 0;
    let count = 0;
    let scope: any, epoch: any;
    for (const row of content.paragraphs) {
      if (typeof row.text !== 'string') return false;
      for (const key of ['equations', 'equationPaint'])
        if (Object.hasOwn(row, key) && (!Array.isArray(row[key]) || row[key].length)) return false;
      visibleUnits += row.text.length;
      if (!Number.isSafeInteger(visibleUnits) || visibleUnits > 100000) return false;
      const flow = flows.get(row.section + ':' + row.paragraph);
      const ref = row.currentReference;
      if (!flow || ref?.id !== String(flow.source_node) || ref.section !== row.section)
        return false;
      flows.delete(row.section + ':' + row.paragraph);
      if (!ref || ref.kind !== 'original' || row.clipped || row.textSourcePolicyError) return false;
      if (scope === undefined) {
        scope = ref.scope;
        epoch = ref.epoch;
      } else if (ref.scope !== scope || ref.epoch !== epoch) return false;
      if (row.fieldLabels?.length || row.manualFormulaResults?.length) return false;
      if (row.section === section && row.paragraph === paragraph) {
        owner = row;
        if (Object.keys(row).some((k) => !OWNER_KEYS.has(k))) return false;
        for (const key of MERGE_NEIGHBOR_KEYS)
          // Null is the end of its text list.
          if (
            Object.hasOwn(row, key) &&
            row[key] !== null &&
            (!Number.isSafeInteger(row[key]) || row[key] < 0)
          )
            return false;
        for (const key of ['automaticNumbers', 'automaticNumberPrefixes', 'pageControls'])
          if (!Array.isArray(row[key]) || row[key].length) return false;
        if (
          flow.host === 'table_cell'
            ? !row.tableCell || row.tableCell.listNode !== flow.list_node
            : row.tableCell !== undefined
        )
          return false;
        count++;
      }
    }
    return (
      flows.size === 0 &&
      count === 1 &&
      !owner.sourceOffsets &&
      owner.editable === true &&
      typeof owner.text === 'string' &&
      owner.text.length > 0 &&
      owner.text.isWellFormed() &&
      ![...owner.text].some((c) => c.charCodeAt(0) < 32 || c === '\ufffc')
    );
  } catch {
    return false;
  }
}

export function mergeExclusiveOwnerWindow(
  beforeState: any,
  packet: any,
  origin: any,
  expected: any,
) {
  const baseline = beforeState.content;
  if (!isPlainOwnerBaseline(baseline, packet?.receipt?.section, packet?.receipt?.paragraph))
    return null;
  try {
    if (
      !isOwnedImmutableObservation(baseline as unknown) ||
      !origin ||
      origin.authority() !== true ||
      origin.kind !== 'exclusive-text' ||
      !origin.ownerWindowDelta ||
      origin.ownerWindowDelta !== packet
    )
      return null;
    for (const k of ['editorId', 'documentId', 'generation', 'requestId', 'operationRevision'])
      if (origin.context[k] !== expected.context[k]) return null;
    if (
      origin.sequence !== expected.sequence ||
      origin.beforeRevision !== expected.revision ||
      origin.beforeEpoch !== expected.epoch ||
      origin.referenceScope !== expected.referenceScope
    )
      return null;
    const r = packet.receipt,
      w = packet.window;
    const ownerFlow = baseline.currentParagraphFlows.find(
      (f: any) => f.section === r.section && f.paragraph === r.paragraph,
    );
    if (!ownerFlow || ownerFlow.parent_node !== r.parentNode) return null;
    if (
      r.totalUnits > 4096 ||
      r.totalUnits < 1 ||
      !w.text.isWellFormed() ||
      r.epoch !== origin.nativeEpoch ||
      r.revision !== origin.nativeRevision
    )
      return null;
    const refs = baseline.paragraphs;
    let owners = 0;
    const paragraphs = refs.map((row: any) => {
      if (
        !isOwnedImmutableObservation(row as unknown) ||
        row.currentReference?.kind !== 'original' ||
        row.currentReference.scope !== expected.referenceScope ||
        row.currentReference.epoch !== expected.epoch
      )
        throw Error('StaleBaseline');
      const reference = { ...row.currentReference, epoch: r.epoch };
      if (row.section !== r.section || row.paragraph !== r.paragraph)
        return { ...row, currentReference: reference };
      owners++;
      if (row.text.length === 0 || !exactDisplayValue(reference, packet.reference))
        throw Error('IneligibleOwner');
      const text = w.text.slice(0, -1),
        characterRanges: any[] = [];
      if (!text.length) throw Error('EmptyOwnerTransition');
      for (let i = 0; i < r.runs.length; i++) {
        const start = Math.min(text.length, r.runs[i].start_unit),
          end = Math.min(text.length, r.runs[i + 1]?.start_unit ?? r.totalUnits),
          charShapeId = r.runs[i].char_shape_id;
        if (start === end) {
          if (start === text.length) characterRanges.push({ start, end, charShapeId });
          continue;
        }
        const last = characterRanges.at(-1);
        if (last?.charShapeId === charShapeId) last.end = end;
        else characterRanges.push({ start, end, charShapeId });
      }
      return { ...row, currentReference: reference, text, characterRanges };
    });
    if (owners !== 1) return null;
    const chartStamps = plainHwp5ChartStampTransition(baseline, {
      beforeEpoch: expected.epoch,
      beforeRevision: expected.revision,
      epoch: r.epoch,
      revision: r.revision,
    });
    if (chartStamps === null) return null;
    const next = ownObservation({ ...baseline, ...chartStamps, paragraphs })();
    if (!validateFullSnapshotTextDelta(baseline, next, packet)) return null;
    return next;
  } catch {
    return null;
  }
}
