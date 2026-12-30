import { readCurveTextSource } from './curve-text-content.mjs';

const printSourceOptions = Object.freeze({ includeGroupTextPrintSource: true });
export function attachDrawingTextBindings(editor, content) {
  content.drawingTextBindingErrors = [];
  content.drawingTextSnapshotErrors = [];
  content.drawings = [];
  content.curveTextSources = [];
  content.curveTextSourceErrors = [];
  const paragraphs = new Map(
    content.paragraphs.map((paragraph) => [
      `${paragraph.section}:${paragraph.paragraph}`,
      paragraph,
    ]),
  );
  for (const paragraph of content.paragraphs) {
    delete paragraph.drawingText;
    delete paragraph.drawingCaption;
  }
  for (const section of new Set(content.paragraphs.map((paragraph) => paragraph.section))) {
    let usingRequested = false;
    try {
      const allRows = editor.drawingTextBindings(section);
      const selectedDrawings = content.window
        ? new Set(
            allRows
              .filter((row) => paragraphs.has(`${section}:${row.paragraph - 1}`))
              .map((row) => row.drawingNode),
          )
        : null;
      const rows = selectedDrawings
        ? allRows.filter((row) => selectedDrawings.has(row.drawingNode))
        : allRows;
      if (rows.some((row) => !paragraphs.has(`${section}:${row.paragraph - 1}`)))
        throw new Error('DrawingTextDisplayBindingMismatch');
      const nodes = [...new Set(rows.map((row) => row.drawingNode))];
      let requested = null,
        batch = null;
      if (nodes.length && typeof editor.drawingTextRequested === 'function') {
        usingRequested = true;
        const limit = editor.drawingTextRequestedMaxNodes;
        if (!Number.isInteger(limit) || limit < 1 || limit > 1024)
          throw Error('InvalidDrawingTextRequestLimit');
        requested = new Map();
        for (let start = 0; start < nodes.length; start += limit) {
          const chunk = nodes.slice(start, start + limit);
          const result = editor.drawingTextRequested(section, chunk, printSourceOptions);
          if (!Array.isArray(result) || result.length !== chunk.length)
            throw Error('InvalidDrawingTextRequested');
          for (let index = 0; index < chunk.length; index++) {
            const entry = result[index];
            if (!entry || entry.node !== chunk[index] || requested.has(entry.node))
              throw Error('InvalidDrawingTextRequested');
            if (Object.hasOwn(entry, 'source') === Object.hasOwn(entry, 'unavailable'))
              throw Error('InvalidDrawingTextRequested');
            if (Object.hasOwn(entry, 'unavailable') && typeof entry.unavailable !== 'string')
              throw Error('InvalidDrawingTextRequested');
            if (entry.unavailable === 'OutOfMemory') throw Error('OutOfMemory');
            requested.set(entry.node, entry);
          }
        }
      } else if (rows.length && typeof editor.drawingTextSnapshots === 'function') {
        try {
          batch = new Map(
            editor
              .drawingTextSnapshots(section, printSourceOptions)
              .map((row) => [row.drawing_node, row]),
          );
        } catch {
          /* 구형 ABI의 개별 진단 경로를 그대로 유지합니다. */
        }
      }
      const bindingsByDrawing = new Map();
      for (const row of rows) {
        const bindings = bindingsByDrawing.get(row.drawingNode) ?? [];
        bindings.push(row);
        bindingsByDrawing.set(row.drawingNode, bindings);
        const paragraph = paragraphs.get(`${section}:${row.paragraph - 1}`);
        if (row.kind === 'caption')
          paragraph.drawingCaption = {
            drawingNode: row.drawingNode,
            captionNode: row.textNode,
            listNode: row.listNode,
          };
        else
          paragraph.drawingText = {
            drawingNode: row.drawingNode,
            textNode: row.textNode,
            listNode: row.listNode,
          };
      }
      for (const drawingNode of nodes) {
        try {
          const entry = requested?.get(drawingNode);
          if (requested && !entry) throw Error('InvalidDrawingTextRequested');
          if (entry && Object.hasOwn(entry, 'unavailable')) throw Error(entry.unavailable);
          const source = requested
            ? entry.source
            : (batch?.get(drawingNode) ??
              editor.drawingTextSnapshot(section, drawingNode, printSourceOptions));
          if (
            source.drawing_node !== drawingNode ||
            !paragraphs.has(`${section}:${source.paragraph - 1}`)
          )
            throw new Error('DrawingTextDisplayBindingMismatch');
          const bindings = bindingsByDrawing.get(drawingNode);
          const binding = bindings[0];
          const plainUnlinkedGroupText =
            source.plain_unlinked_group_text === true &&
            source.group_context != null &&
            source.caption == null &&
            bindings.length === 1 &&
            binding.kind !== 'caption' &&
            binding.textNode === source.text.node &&
            binding.listNode === source.text.list_node &&
            !paragraphs.get(`${section}:${binding.paragraph - 1}`).clipped;
          content.drawings.push({
            section,
            drawingNode,
            hostParagraph: source.paragraph - 1,
            anchorUnit: source.anchor_unit,
            source: protectedInlineTextBox(source),
            ...(plainUnlinkedGroupText ? { plainUnlinkedGroupText: true } : {}),
          });
        } catch (error) {
          if (usingRequested && error.message === 'OutOfMemory') throw error;
          if (error.message === 'UnsupportedDrawingTextAnchor') {
            const curve = readCurveTextSource(
              editor,
              section,
              drawingNode,
              bindingsByDrawing.get(drawingNode),
              paragraphs,
            );
            if (curve.state === 'bound') {
              content.curveTextSources.push(curve.item);
              continue;
            }
            if (curve.state === 'unavailable') {
              if (usingRequested && curve.error === 'OutOfMemory') throw Error('OutOfMemory');
              content.curveTextSourceErrors.push({
                section,
                curveNode: drawingNode,
                error: curve.error,
              });
            }
          }
          content.drawingTextSnapshotErrors.push({ section, drawingNode, error: error.message });
        }
      }
    } catch (error) {
      if (usingRequested && error.message === 'OutOfMemory') throw error;
      content.drawingTextBindingErrors.push({ section, error: error.message });
    }
  }
  return content;
}

// 크기가 보호된 인라인 사각형에 원래 점만 남은 경우가 있다.
// 글의 마지막 너비가 공통 크기를 확인해 줄 때만 표시용 사본을 바꾼다.
function protectedInlineTextBox(source) {
  const { geometry: g, rendering: r, rectangle: rect, text } = source;
  if (
    source.size_protected !== true ||
    !g?.treat_as_character ||
    source.flow?.text_wrap !== 1 ||
    source.group_context !== null ||
    source.caption !== null ||
    text?.editable !== false ||
    text.last_width !== g.width ||
    g.width_relative !== 4 ||
    g.height_relative !== 2 ||
    !(g.width > 0 && g.height > 0) ||
    source.transform_identity !== true ||
    r?.matrix_error !== null ||
    r.angle !== 0 ||
    r.reverse !== null ||
    !equalPair(r.flip, false, false) ||
    !equalPair(r.center, 0, 0) ||
    !Array.isArray(r.matrix) ||
    r.matrix.length !== 6 ||
    ![1, 0, 0, 0, 1, 0].every((value, i) => r.matrix[i] === value) ||
    source.rectangle_ratio_invalid !== false ||
    source.rectangle_ratio !== 0 ||
    rect?.present !== true ||
    rect.unknown_children !== 0 ||
    ![0, 1, 2, 3].every((i) => rect.point_present?.[i] === true)
  )
    return source;
  const width = rect.points?.[2]?.[0],
    height = rect.points?.[2]?.[1];
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= g.width ||
    height <= g.height
  )
    return source;
  const box = (w, h) => [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const points = box(width, height);
  for (const corners of [rect.points, source.rendering_corners]) {
    if (
      !Array.isArray(corners) ||
      corners.length !== 4 ||
      !points.every(([x, y], i) => equalPair(corners[i], x, y))
    )
      return source;
  }
  return { ...source, rendering_corners: box(g.width, g.height) };
}

function equalPair(values, x, y) {
  return Array.isArray(values) && values.length === 2 && values[0] === x && values[1] === y;
}
