import { storedBodyAdvances } from './stored-body-advances.mjs';
import { isFootnoteColumnReservation } from './footnote-column-reservation.mjs';
import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { isHwp5FloatingGroupCaption } from './hwp5-floating-group-caption.mjs';
import { paragraphKeepRows } from './paragraph-keep-rows.mjs';
import { paragraphStylePageBreaks } from './paragraph-style-page-break.mjs';
import { layoutContent } from './layout.mjs';
import { pageReferenceBoxes } from './page-reference-boxes.mjs';
import { withPageBreakMargins } from './hwpx-page-break-margins.mjs';
import { paginateBodyRows } from './page-row-flow.mjs';
import { composePageAreaBody } from './page-area-body-composition.mjs';
import { measureColumnContent } from './column-content-layout.mjs';
import { layoutPageSections } from './page-section-layout.mjs';
import { layoutTableBodyContent } from './table-body-content-layout.mjs';
import { layoutDrawingBodyContent } from './drawing-body-content-layout.mjs';
import { layoutColumnPictures, layoutPictureBodyContent } from './picture-body-content-layout.mjs';
import { selectFrontGroupPicture } from './front-group-picture.mjs';
import { layoutMixedInlineBody } from './mixed-inline-body-layout.mjs';
import { layoutMixedTableDrawingBody } from './mixed-table-drawing-body.mjs';
import { layoutDocumentEndnoteSections } from './document-endnote-sections.mjs';
import { layoutNoteBodyPages } from './note-body-page-layout.mjs';
import { layoutObjectFootnoteContent } from './object-footnote-content-layout.mjs';
import { layoutNotesApart } from './notes-apart-layout.mjs';
import { layoutHwp5ControlledPages } from './hwp5-controlled-page-layout.mjs';
import { layoutCreatedTableInlinePages } from './created-table-inline-page-layout.mjs';
import { selectNoteSourceTables } from './note-source-table-owners.mjs';
import { layoutInlineGroupBody } from './inline-group-body-layout.mjs';
import { layoutFloatingPictureGroupBody } from './floating-picture-group-body.mjs';
import { floatingTableOwnsPictureGroups } from './floating-table-picture-groups.mjs';
import { layoutInlineGroupTableCells } from './inline-group-table-cell-layout.mjs';
import { layoutChartPageContent } from './chart-page-layout.mjs';
import { layoutEllipseBody } from './ellipse-body-layout.mjs';
import { curvePageCompositionConnected } from './curve-page-composition-policy.mjs';
import { isOverlayTable, layoutOverlayTableBody } from './overlay-table-body-layout.mjs';
import { layoutGroupDrawingBody } from './group-drawing-body-layout.mjs';
import { layoutDrawingWrapBody } from './drawing-wrap-body-flow.mjs';
import { resolveDrawingWrapReservations } from './drawing-wrap-reservations.mjs';
import { drawingHasOwnWrap } from './drawing-own-wrap.mjs';
import { layeredPolygonAnchors } from './floating-polygon-anchor-units.mjs';
import { withoutTextlessShapes } from './textless-shape-anchors.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { liftListTables } from './list-tables.mjs';
import { layoutTableGroupBody } from './table-group-body-layout.mjs';
import { allowWideTables, hideBeyondPaper } from './wide-table-paper.mjs';
import { combinedRowPage, combinedRowY } from './combined-row-places.mjs';
import { columnSideTables, layoutColumnSideTables } from './column-side-tables.mjs';
import { layoutWrappedEquations, wrappedEquations } from './equation-wrap-layout.mjs';

// The exact inline path knows no marks of controls beside the objects, nor every kind of table and
// picture. What it refuses is laid out around the boxes of the drawings instead.
function layoutMixedDrawings(content, measure, maxRows, options) {
  const { columnBottom, paginateRows, rowY, minimumRowPage } = options;
  const exact = () =>
    layoutMixedInlineBody(content, measure, maxRows, { columnBottom, paginateRows });
  // Nor does it know the objects that stand outside this body and keep the lines clear of them.
  const page = rowY || minimumRowPage ? null : exact();
  if (page?.state === 'paginated') return page;
  const composed = layoutMixedTableDrawingBody(content, measure, maxRows, options);
  return composed.state === 'paginated' ? composed : (page ?? exact());
}

/** Physical-page flow for the currently supported single-section body path. */
// Keep the first paper size, including when a merged section has more than one declaration.
function sectionPageSettings(content) {
  const settings = content.pageSettings;
  if (!Array.isArray(settings) || settings.length < 2) return content;
  const sections = new Set();
  const first = settings.filter((setting) => {
    const known = sections.has(setting?.section_ordinal);
    sections.add(setting?.section_ordinal);
    return !known;
  });
  if (first.length === settings.length) return content;
  return { ...withPageBreakMargins(content, first), pageSettings: first };
}

export function layoutPageContent(
  content,
  measure,
  maxRows = DISPLAY_BOUNDS.maxRows,
  options = {},
) {
  const { wideTables = false, ...rest } = options;
  if (typeof wideTables !== 'boolean')
    return { state: 'unavailable', error: 'InvalidWideTablePolicy' };
  const listTables = liftListTables(content, measure, maxRows);
  if (listTables)
    return (
      listTables.failure ??
      listTables.complete(
        layoutPageContent(listTables.content, listTables.measure, maxRows, options),
      )
    );
  const layout = wideTables
    ? hideBeyondPaper(
        layoutPageBody(allowWideTables(content), measure, maxRows, rest),
        // A part of a document is cut at the paper edge where the whole document is.
        content.sectionWays &&
          content.pageSettings?.some(({ section_ordinal: section }) =>
            content.sectionWays.cutPaper.has(section),
          )
          ? () => true
          : undefined,
      )
    : layoutPageBody(content, measure, maxRows, rest);
  if (
    layout.state === 'paginated' ||
    layout.error?.startsWith('Pending') ||
    options.columnBottom ||
    options.paginateRows ||
    !content.pageSettings?.length ||
    !content.paragraphFlows?.some((flow) => ['footnote', 'endnote'].includes(flow.host))
  )
    return layout;
  const apart = layoutNotesApart(
    { ...content, pageSettings: sectionPageSettings(content).pageSettings },
    measure,
    maxRows,
    (body, bodyMeasure, budget, own) =>
      layoutPageContent(body, bodyMeasure, budget, { ...options, ...own }),
  );
  return apart.state === 'paginated' ? apart : layout;
}

function layoutPageBody(
  content,
  measure,
  maxRows = DISPLAY_BOUNDS.maxRows,
  {
    pageNumbers,
    minimumCellHeight,
    rowY,
    minimumRowPage,
    columnBottom,
    paginateRows,
    footnotePictureWrap = false,
    chartDisplay,
  } = {},
) {
  content = paragraphStylePageBreaks(sectionPageSettings(content));
  const shapes = withoutTextlessShapes(content);
  if (shapes) {
    content = shapes.content;
    measure = shapes.measure(measure);
  }
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (columnBottom !== undefined && typeof columnBottom !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (paginateRows !== undefined && typeof paginateRows !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (
    content.pageSettingsError ||
    content.paragraphFlowErrors?.length ||
    !content.pageSettings?.length
  )
    return unavailable('AmbiguousPageSettings');
  if (content.curveTextSourceErrors?.length) {
    const source = content.curveTextSourceErrors[0],
      evidence = {};
    if (Number.isSafeInteger(source?.section) && source.section >= 0)
      evidence.section = source.section;
    if (Number.isSafeInteger(source?.curveNode) && source.curveNode >= 0)
      evidence.drawingNode = source.curveNode;
    if (typeof source?.error === 'string') evidence.sourceError = source.error.slice(0, 256);
    return { ...unavailable('IncompleteCurveTextSources'), ...evidence };
  }
  if (content.curveTextSources?.length) {
    const connected = curvePageCompositionConnected(content, [
      pageNumbers,
      minimumCellHeight,
      rowY,
      minimumRowPage,
      columnBottom,
      paginateRows,
    ]);
    if (!connected)
      return {
        ...unavailable('UnsupportedCurveTextPageComposition'),
        section: content.curveTextSources[0].section,
        drawingNode: content.curveTextSources[0].curveNode,
      };
  }
  if (content.ellipseSourceErrors?.length) return unavailable('IncompleteEllipseSources');
  const floatingGroupEllipses =
    content.ellipses?.length &&
    content.ellipses.every((item) => {
      const group = item.source?.common?.group_context;
      return (
        group &&
        content.containers?.some(
          (root) =>
            root.section === item.section &&
            root.containerNode === group.root_anchor &&
            root.source?.group_context === null &&
            root.source.geometry?.treat_as_character === false &&
            [0, 1].includes(root.source.flow?.text_wrap),
        )
      );
    });
  if (content.ellipses?.length && !floatingGroupEllipses)
    return layoutEllipseBody(
      content,
      measure,
      maxRows,
      (body, bodyMeasure, budget) =>
        layoutPageContent(body, bodyMeasure, budget, {
          pageNumbers,
          minimumCellHeight,
          rowY,
          minimumRowPage,
          columnBottom,
          paginateRows,
          chartDisplay,
        }),
      { minimumCellHeight },
    );
  // 글 앞과 글 뒤의 다각형도 표가 든 문단에서는 자리 글자의 주인입니다.
  const layeredPolygons = layeredPolygonAnchors(content);
  if (layeredPolygons.length)
    content = {
      ...content,
      floatingDrawingAnchors: [...(content.floatingDrawingAnchors ?? []), ...layeredPolygons],
    };
  const wrappedPolygons = (content.polygons ?? []).filter(
    (polygon) => polygon.source?.hwpxPolygon === true && drawingHasOwnWrap(polygon),
  );
  if (wrappedPolygons.length) {
    const floatingGroups = content.containers?.some(
      (root) =>
        root.source?.group_context === null && root.source.geometry?.treat_as_character === false,
    );
    if (
      content.drawings?.some(
        (drawing) =>
          drawing.source?.group_context === null &&
          drawing.source.geometry?.treat_as_character !== false,
      ) ||
      [rowY, minimumRowPage, columnBottom, paginateRows].some((value) => value !== undefined)
    )
      return unavailable('UnsupportedPolygonWrapComposition');
    const anchors = new Set();
    for (const polygon of wrappedPolygons) {
      const host = content.paragraphs.find(
        (p) => p.section === polygon.section && p.paragraph === polygon.hostParagraph,
      );
      const key = `${polygon.section}:${polygon.hostParagraph}:${polygon.anchorUnit}`;
      if (
        !host ||
        host.tableCell ||
        host.drawingText ||
        host.drawingCaption ||
        host.text[polygon.anchorUnit] !== '\ufffc' ||
        anchors.has(key)
      )
        return unavailable('UnsupportedPolygonWrapAnchor');
      anchors.add(key);
    }
    const body = {
      ...content,
      polygons: content.polygons.filter((p) => !wrappedPolygons.includes(p)),
      floatingDrawingAnchors: [
        ...(content.floatingDrawingAnchors ?? []),
        ...wrappedPolygons.map((polygon) => ({
          section: polygon.section,
          paragraph: polygon.hostParagraph,
          anchorUnit: polygon.anchorUnit,
          node: polygon.drawingNode,
        })),
      ],
    };
    const bodyMeasure = (text, paragraph, unit, kind) =>
      kind === 'text' &&
      text === '\ufffc' &&
      anchors.has(`${paragraph.section}:${paragraph.paragraph}:${unit}`)
        ? { width: 0, height: textMeasurement(measure('', paragraph, unit, kind)).height }
        : measure(text, paragraph, unit, kind);
    const layout = (source, measureBody, budget, flowOptions) =>
      layoutPageContent(source, measureBody, budget, {
        chartDisplay,
        pageNumbers,
        minimumCellHeight,
        ...flowOptions,
      });
    if (floatingGroups)
      return layoutFloatingPictureGroupBody(body, bodyMeasure, maxRows, layout, wrappedPolygons);
    if (body.drawings?.some((drawing) => drawing.source?.group_context === null))
      return body.containers?.length
        ? layoutGroupDrawingBody(body, bodyMeasure, maxRows, layout, wrappedPolygons)
        : layoutDrawingBodyContent(body, bodyMeasure, maxRows, layout, { wrappedPolygons });
    const flow = (options) =>
      layoutDrawingWrapBody(
        wrappedPolygons,
        content.paragraphs,
        (flowOptions) => layout(body, bodyMeasure, maxRows, flowOptions),
        {
          measure: bodyMeasure,
          resolveReservations: (page) =>
            resolveDrawingWrapReservations(wrappedPolygons, content.paragraphs, page, {
              ...content,
              drawings: [...(content.drawings ?? []), ...wrappedPolygons],
            }),
          ...options,
        },
      );
    const strict = flow();
    // A shape beside a line that did not move out of its way says more than an empty box.
    return strict.error === 'IncompleteDrawingWrapFlow' ? flow({ placeholders: true }) : strict;
  }
  if (content.pictureCaptionErrors?.length) return unavailable('AmbiguousPictureCaptionContent');
  if (content.containerCaptionErrors?.length)
    return unavailable('AmbiguousContainerCaptionContent');
  if (content.pictures?.some((p) => p.captionPartial))
    return unavailable('IncompletePictureCaptionContent');
  if (content.oleSourceErrors?.length) return unavailable('IncompleteOlePageContent');
  if (content.oles?.length) {
    if (typeof chartDisplay === 'function') {
      if ([rowY, minimumRowPage, columnBottom, paginateRows].some((value) => value !== undefined))
        return unavailable('UnsupportedNestedChartPageFlow');
      return layoutChartPageContent(
        content,
        measure,
        maxRows,
        chartDisplay,
        (body, bodyMeasure, limit, options) =>
          layoutPageContent(body, bodyMeasure, limit, {
            pageNumbers,
            minimumCellHeight,
            ...options,
          }),
      );
    }
    return {
      ...unavailable('UnsupportedOlePageContent'),
      section: content.oles[0].section,
      oleNode: content.oles[0].oleNode,
    };
  }
  // Only the object note path below forwards the square wrap to the body
  // together with its own reservation for the foot of each column.
  const wrapsAboveNotes =
    footnotePictureWrap === true &&
    columnBottom === undefined &&
    paginateRows !== undefined &&
    content.tables?.length &&
    content.floatingDrawingAnchors?.length &&
    !content.paragraphFlows?.some(({ host }) => ['header', 'footer', 'endnote'].includes(host));
  // A reservation must never silently disappear in an unconnected paginator.
  if (
    (columnBottom !== undefined || paginateRows !== undefined) &&
    (content.createdTables?.length ||
      content.pageSettings.length > 1 ||
      content.hwp5PageNumberSource?.page_controls?.length ||
      content.hwp5PageNumberSource?.section_starts?.length ||
      (!wrapsAboveNotes &&
        content.paragraphFlows?.some((flow) => ['footnote', 'endnote'].includes(flow.host))))
  )
    return unavailable('UnsupportedPageColumnReservation');
  if (content.createdTables?.length) {
    if (pageNumbers !== undefined) return unavailable('UnsupportedCreatedTablePageNumbers');
    if (
      content.hwp5PageNumberSource?.page_controls?.length ||
      content.hwp5PageNumberSource?.section_starts?.length
    )
      return layoutHwp5ControlledPages(content, measure, maxRows, layoutPageContent);
    if (
      content.pageSettings.length > 1 &&
      !content.paragraphFlows?.some((flow) => ['footnote', 'endnote'].includes(flow.host))
    )
      return layoutPageSections(content, measure, maxRows, layoutPageContent);
    return content.paragraphFlows?.some((flow) => ['footnote', 'endnote'].includes(flow.host))
      ? layoutNoteBodyPages(content, measure, maxRows)
      : layoutCreatedTableInlinePages(content, measure, maxRows);
  }
  if (
    content.hwp5PageNumberSource?.page_controls?.length ||
    content.hwp5PageNumberSource?.section_starts?.length
  ) {
    if (pageNumbers !== undefined) return unavailable('UnsupportedHwp5ControlledPageOverride');
    return layoutHwp5ControlledPages(content, measure, maxRows, layoutPageContent);
  }
  if (content.paragraphFlows?.some((flow) => ['footnote', 'endnote'].includes(flow.host))) {
    // Footnotes are section-local. Document-end endnotes cannot be scoped this way.
    if (
      ['hwp5', 'hwpx'].includes(content.format) &&
      content.pageSettings.length > 1 &&
      !content.paragraphFlows.some((flow) => flow.host === 'endnote')
    ) {
      if (pageNumbers !== undefined) return unavailable('UnsupportedSectionPageNumbers');
      return layoutPageSections(content, measure, maxRows, layoutPageContent);
    }
    const objects =
      content.tables?.length ||
      content.drawings?.length ||
      content.pictures?.length ||
      content.lines?.length ||
      content.containers?.length ||
      content.curveTextSources?.length;
    const drawingsOnly =
      content.drawings?.length &&
      !['tables', 'pictures', 'lines', 'containers', 'curveTextSources'].some(
        (key) => content[key]?.length,
      );
    if (
      (!objects || drawingsOnly) &&
      content.pageSettings.length > 1 &&
      content.format === 'hwp5'
    ) {
      if (pageNumbers !== undefined) return unavailable('UnsupportedSectionPageNumbers');
      return drawingsOnly
        ? layoutDrawingBodyContent(content, measure, maxRows, layoutDocumentEndnoteSections)
        : layoutDocumentEndnoteSections(content, measure, maxRows);
    }
    // The body and its notes make the pages that repeat a header or footer.
    const areas =
      content.pageSettings.length === 1 &&
      content.paragraphFlows.some((flow) => ['header', 'footer'].includes(flow.host));
    if (!objects && !areas) return layoutNoteBodyPages(content, measure, maxRows);
    if (areas)
      return composePageAreaBody(content, measure, maxRows, layoutPageContent, {
        pageNumbers,
        minimumCellHeight,
        rowY,
        minimumRowPage,
      });
    if (
      content.tables?.length &&
      !content.floatingDrawingAnchors?.length &&
      !content.inlineObjectAnchors?.length &&
      !content.drawings?.length &&
      !content.pictures?.length &&
      !content.lines?.length &&
      !content.containers?.length &&
      !content.curveTextSources?.length &&
      selectNoteSourceTables(content, { floatingNotes: true }).state === 'selected'
    )
      return layoutNoteBodyPages(content, measure, maxRows);
    // What keeps the lines clear of an object holds for the text above footnotes too.
    return layoutObjectFootnoteContent(
      content,
      measure,
      maxRows,
      (body, bodyMeasure, budget, own) =>
        layoutPageContent(body, bodyMeasure, budget, {
          rowY,
          minimumRowPage,
          paginateRows,
          ...own,
        }),
    );
  }
  if (content.pageSettings.length > 1) {
    if (pageNumbers !== undefined) return unavailable('UnsupportedSectionPageNumbers');
    return layoutPageSections(content, measure, maxRows, layoutPageContent);
  }
  if (content.paragraphFlows?.some((flow) => ['header', 'footer'].includes(flow.host)))
    return composePageAreaBody(content, measure, maxRows, layoutPageContent, {
      pageNumbers,
      minimumCellHeight,
      rowY,
      minimumRowPage,
      columnBottom,
      paginateRows,
    });
  // What keeps the lines clear of objects that stand outside this body holds beside its own objects.
  const layoutBody = (body, bodyMeasure, budget, options) =>
    layoutPageContent(body, bodyMeasure, budget, {
      ...options,
      rowY: combinedRowY(options?.rowY, rowY),
      minimumRowPage: combinedRowPage(options?.minimumRowPage, minimumRowPage),
      columnBottom,
      ...(paginateRows ? { paginateRows } : {}),
    });
  // Drawings that take their place in a line of the text.
  const inLine = (content.drawings ?? []).filter(
    (d) => d.source?.group_context === null && d.source.geometry?.treat_as_character === true,
  );
  const inlineOptions = {
    columnBottom,
    paginateRows,
    rowY,
    minimumRowPage,
    layoutPlainBody: (body, bodyMeasure, budget, options) =>
      layoutBody(body, bodyMeasure, budget, options),
  };
  const outermost = !(rowY || minimumRowPage || columnBottom || paginateRows);
  const formulas = outermost ? wrappedEquations(content) : [];
  if (formulas.length) {
    const page = layoutWrappedEquations(content, formulas, measure, (body, flow) =>
      layoutBody(body, measure, maxRows, flow),
    );
    if (page.state === 'paginated') return page;
  }
  const side = outermost ? columnSideTables(content) : [];
  if (side.length) {
    const page = layoutColumnSideTables(content, side, measure, maxRows, layoutBody);
    if (page.state === 'paginated') return page;
  }
  if (content.tables?.some(isOverlayTable))
    return layoutOverlayTableBody(content, measure, maxRows, (body, bodyMeasure, budget) =>
      layoutPageContent(body, bodyMeasure, budget, {
        pageNumbers,
        minimumCellHeight,
        rowY,
        minimumRowPage,
        columnBottom,
        paginateRows,
        chartDisplay,
      }),
    );
  if (
    content.containers?.some(
      (row) =>
        row.source?.group_context === null && row.source.geometry?.treat_as_character === true,
    )
  ) {
    const options = { rowY, minimumRowPage, columnBottom, paginateRows };
    const reserved = Object.values(options).some((value) => value !== undefined);
    const hostedByCells = () =>
      content.containers
        .filter((row) => row.source?.group_context === null)
        .every((root) =>
          content.paragraphs.some(
            (p) => p.section === root.section && p.paragraph === root.hostParagraph && p.tableCell,
          ),
        );
    const groups = () => {
      if (content.drawings?.some((d) => d.source?.group_context === null))
        return reserved
          ? unavailable('UnsupportedNestedGroupDrawingReservations')
          : layoutGroupDrawingBody(content, measure, maxRows, layoutBody);
      if (!hostedByCells()) return layoutInlineGroupBody(content, measure, maxRows, options);
      return reserved
        ? unavailable('UnsupportedCellGroupReservations')
        : layoutInlineGroupTableCells(content, measure, maxRows);
    };
    const page = groups();
    if (page.state === 'paginated') return page;
    if (inLine.length) {
      const composed = layoutMixedTableDrawingBody(content, measure, maxRows, inlineOptions);
      if (composed.state === 'paginated') return composed;
    }
    if (!content.tables?.length) return page;
    // Not every kind of table and object has a place beside groups there.
    const delegated = layoutTableGroupBody(content, measure, maxRows, (body, bodyMeasure) =>
      layoutPageContent(body, bodyMeasure, maxRows, {
        ...options,
        pageNumbers,
        minimumCellHeight,
        chartDisplay,
      }),
    );
    return delegated.state === 'paginated' ? delegated : page;
  }
  const captionedHwp5Groups = content.containers?.some((row) =>
    isHwp5FloatingGroupCaption(content, row),
  );
  const standaloneDrawings = content.drawings?.some((row) => row.source?.group_context === null);
  if (captionedHwp5Groups && standaloneDrawings)
    return [rowY, minimumRowPage, columnBottom, paginateRows].some((value) => value !== undefined)
      ? unavailable('UnsupportedNestedGroupDrawingReservations')
      : layoutGroupDrawingBody(content, measure, maxRows, layoutBody);
  if (
    !standaloneDrawings &&
    (captionedHwp5Groups ||
      content.containers?.some(
        (root) =>
          root.source?.group_context === null &&
          root.source.geometry?.treat_as_character === false &&
          [0, 1].includes(root.source.flow?.text_wrap),
      )) &&
    !floatingTableOwnsPictureGroups(content)
  )
    return [rowY, minimumRowPage, paginateRows].some((value) => value !== undefined) ||
      (columnBottom !== undefined &&
        !(['hwp5', 'hwpx'].includes(content.format) && isFootnoteColumnReservation(columnBottom)))
      ? unavailable('UnsupportedFloatingGroupReservations')
      : layoutFloatingPictureGroupBody(content, measure, maxRows, layoutBody);
  if (content.drawings?.length) {
    if (!inLine.length) return layoutDrawingBodyContent(content, measure, maxRows, layoutBody);
    if (!content.tables?.length)
      return layoutMixedTableDrawingBody(content, measure, maxRows, inlineOptions);
    const floating = content.drawings.filter((d) => !inLine.includes(d));
    if (!floating.length || content.drawings.some((d) => d.source?.group_context !== null))
      return layoutMixedDrawings(content, measure, maxRows, inlineOptions);
    // Drawings in the text line stay in the body, and the others take their place around it.
    return layoutDrawingBodyContent(
      { ...content, drawings: floating },
      measure,
      maxRows,
      layoutBody,
      { retainedDrawings: inLine },
    );
  }
  if (content.tables?.length)
    return layoutTableBodyContent(content, measure, maxRows, {
      minimumCellHeight,
      rowY,
      minimumRowPage,
      columnBottom,
      paginateRows,
    });
  const frontGroup = selectFrontGroupPicture(content);
  if (frontGroup) {
    const { section, hostParagraph, anchorUnit, containerNode } = frontGroup.root;
    const body = {
      ...content,
      pictures: [],
      floatingDrawingAnchors: [
        ...(content.floatingDrawingAnchors ?? []),
        { section, paragraph: hostParagraph, anchorUnit, node: containerNode },
      ],
    };
    const bodyMeasure = (text, paragraph, unit, kind) =>
      kind === 'text' &&
      text === '\ufffc' &&
      paragraph.section === section &&
      paragraph.paragraph === hostParagraph &&
      unit === anchorUnit
        ? { width: 0, height: textMeasurement(measure('', paragraph, unit, kind)).height }
        : measure(text, paragraph, unit, kind);
    return layoutPageContent(body, bodyMeasure, maxRows, {
      rowY,
      minimumRowPage,
      columnBottom,
      paginateRows,
      pageNumbers,
    });
  }
  if (content.pictures?.length) {
    const options = { rowY, minimumRowPage, columnBottom, paginateRows };
    return (
      layoutColumnPictures(content, measure, options, (textMeasure, textOptions) =>
        layoutPageContent({ ...content, pictures: [] }, textMeasure, maxRows, textOptions),
      ) ?? layoutPictureBodyContent(content, measure, maxRows, options)
    );
  }
  if (
    content.tables?.length ||
    content.pictures?.length ||
    content.paragraphs.some((p) => p.tableCell || p.clipped)
  )
    return unavailable('UnsupportedPageObjects');
  const setting = content.pageSettings[0];
  if (!Number.isSafeInteger(setting.section_ordinal) || setting.section_ordinal < 0)
    return unavailable('AmbiguousPageSettings');
  if (content.paragraphs.some((p) => p.section !== setting.section_ordinal))
    return unavailable('UnsupportedPageSections');
  const reference = pageReferenceBoxes(setting, { x: 20, y: 20 });
  if (reference.state !== 'placed') return unavailable(reference.state);
  const body = content;
  const bodyFlows = content.paragraphFlows ?? [];
  const columnZones = !bodyFlows.every((flow) => flow.single_column === true);
  const measured = columnZones
    ? measureColumnContent(body, reference.boxes.page, bodyFlows, measure, maxRows)
    : layoutContent(body, reference.boxes.page.width, measure, maxRows, { documentBody: true });
  if (measured.state === 'unavailable') return measured;
  const options = {
    columnZones,
    measureRow: measured.measureRow,
    maxRows,
    rowY,
    minimumRowPage,
    columnBottom,
  };
  const rows =
    !columnZones && rowY === undefined && columnBottom === undefined && minimumRowPage === undefined
      ? paragraphKeepRows(
          measured.limited
            ? measured.rows
            : storedBodyAdvances(body, measured.rows, bodyFlows, reference.boxes.page),
          bodyFlows,
          reference.boxes.page.height,
        )
      : measured.rows;
  const paginated = paginateRows
    ? paginateRows(rows, setting, bodyFlows, options, paginateBodyRows)
    : paginateBodyRows(rows, setting, bodyFlows, options);
  if (paginated.state !== 'paginated') return paginated;
  return {
    ...paginated,
    pages: paginated.pages.map((page) => ({ ...page, section: setting.section_ordinal })),
    limited: measured.limited || paginated.limited,
    pageLayoutMode: 'measured-body',
  };
}
