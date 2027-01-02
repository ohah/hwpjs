// Header and table attribute values only. The owning native session remains authoritative.
const HEADER_READS = new Set([
  'characterShapes',
  'characterShapes:fontSpace',
  'characterUnderlines',
  'characterUnderlineStyles',
  'characterStrikes',
  'characterStrikeStyles',
  'characterTextColors',
  'characterShades',
  'characterEffects',
  'characterEmphasisMarks',
  'characterOutlines',
  'characterShadows',
  'fontFaces',
  'fontFaceMetadata',
  'characterFontReferences',
  'characterFontMetrics',
  'paragraphShapeIds',
  'paragraphBorderSources',
  'characterBorderSources',
  'paragraphShapes',
  'tabDefinitions',
  'tableCreationResources',
]);
// 원본 표의 속성입니다. 본문 글자를 고쳐도 바뀌지 않습니다.
const TABLE_READS = new Set([
  'tableCellMargin',
  'tableGeometry',
  'tableCaption',
  'tablePagination',
]);
const KEPT_GENERATIONS = 4;
const READ_ONLY_REQUESTS = new Set([
  'picture-bytes',
  'table-background-bytes',
  'ole-preview',
  'master-pages',
  'master-page-content',
  'master-page-bytes',
  'query-edit-range',
  'query-split-range',
]);

/** `given` holds header values of another document with the very same header, and takes more. */
export function createDisplayResourceCache(given) {
  // The header values of the document as it was opened, for others that share its header.
  const opened = given ?? new Map();
  let untouched = false;
  let owner = null,
    facade = null,
    failed = false,
    textOnlyHistory = false,
    pendingHistoryRoot = null,
    moved = false,
    currentKey = null;
  const values = new Map();
  // Header values of earlier generations, which undoing brings back.
  const generations = new Map();
  const forget = () => {
    generations.clear();
    currentKey = null;
  };
  const invalidate = () => {
    values.clear();
    forget();
  };
  const headerValues = () => [...values].filter(([key]) => HEADER_READS.has(key));
  const resourceKey = (editor) => {
    try {
      return editor.displayResourceKey?.() ?? null;
    } catch {
      return null;
    }
  };
  /** Keeps the header values when the engine names the same resources, or ones known from before. */
  const follow = (editor) => {
    const key = resourceKey(editor);
    if (moved) {
      moved = false;
      if (key === null || key !== currentKey) {
        const known = key === null ? undefined : generations.get(key);
        for (const [name] of headerValues()) values.delete(name);
        for (const [name, value] of known ?? []) values.set(name, value);
      }
    }
    currentKey = key;
  };
  const remember = () => {
    if (currentKey === null) return;
    generations.delete(currentKey);
    generations.set(currentKey, headerValues());
    while (generations.size > KEPT_GENERATIONS) generations.delete(generations.keys().next().value);
  };
  return {
    invalidate() {
      invalidate();
      textOnlyHistory = false;
      pendingHistoryRoot = null;
    },
    beginRequest(message, { format, editor, historyEnabled }) {
      failed = false;
      pendingHistoryRoot = null;
      if (message.kind !== 'enable' && !READ_ONLY_REQUESTS.has(message.kind)) untouched = false;
      if (format !== 'hwpx' || owner !== editor) textOnlyHistory = false;
      const textSplice = format === 'hwpx' && editor && historyEnabled && message.kind === 'splice';
      const textHistoryTravel =
        format === 'hwpx' &&
        owner === editor &&
        editor &&
        historyEnabled &&
        textOnlyHistory &&
        (message.kind === 'undo' || message.kind === 'redo');
      if (format === 'hwpx' && editor && !historyEnabled && message.kind === 'enable')
        pendingHistoryRoot = editor;
      else if (!textSplice && !textHistoryTravel && !READ_ONLY_REQUESTS.has(message.kind))
        textOnlyHistory = false;
      if (textSplice || textHistoryTravel || READ_ONLY_REQUESTS.has(message.kind)) return;
      if (
        format === 'hwpx' &&
        owner === editor &&
        editor &&
        historyEnabled &&
        currentKey !== null
      ) {
        // The engine names its header resources anew whenever an edit may have changed them.
        for (const key of values.keys()) if (!HEADER_READS.has(key)) values.delete(key);
        moved = true;
      } else invalidate();
    },
    finishRequest(error = false, metadata) {
      if (error || failed) {
        invalidate();
        textOnlyHistory = false;
        pendingHistoryRoot = null;
        return;
      }
      remember();
      if (
        pendingHistoryRoot &&
        owner === pendingHistoryRoot &&
        Number.isInteger(metadata?.historyRevision) &&
        metadata.historyRevision >= 0 &&
        metadata.historyRevision < 0xffffffff &&
        Array.isArray(metadata.historyRevisions) &&
        metadata.historyRevisions.length === 1 &&
        metadata.historyRevisions[0] === metadata.historyRevision
      ) {
        // 새 이력의 시작 이후 알려진 본문 작업만 있는 구간에 한정합니다.
        textOnlyHistory = true;
      }
      pendingHistoryRoot = null;
    },
    /** The header values of the opened document. Those of an edited one are not among them. */
    opened: () => opened,
    reset() {
      invalidate();
      untouched = false;
      if (!given) opened.clear();
      owner = facade = null;
      pendingHistoryRoot = null;
      failed = textOnlyHistory = false;
    },
    view(editor) {
      if (owner !== editor) {
        invalidate();
        textOnlyHistory = false;
        if (pendingHistoryRoot !== editor) pendingHistoryRoot = null;
        owner = editor;
        facade = null;
        untouched = true;
        if (!given) opened.clear();
      }
      if (!editor) return editor;
      follow(editor);
      if (!facade)
        facade = new Proxy(Object.create(null), {
          get(_, key) {
            const method = Reflect.get(editor, key, editor);
            if (typeof method !== 'function') return method;
            if (TABLE_READS.has(key))
              return (...args) => {
                if (owner !== editor) throw new Error('StaleDisplayResourceOwner');
                // 읽지 못하는 표는 매번 같은 오류를 냅니다. 다른 값까지 버릴 이유는 아닙니다.
                const id = `${key}:${args.join(':')}`;
                if (!values.has(id)) values.set(id, structuredClone(method.apply(editor, args)));
                return structuredClone(values.get(id));
              };
            if (!HEADER_READS.has(key)) return method.bind(editor);
            return (...args) => {
              if (owner !== editor) throw new Error('StaleDisplayResourceOwner');
              const fontSpace =
                key === 'characterShapes' &&
                args.length === 1 &&
                args[0]?.includeFontSpace === true;
              if (args.length && !fontSpace) return method.apply(editor, args);
              const id = fontSpace ? 'characterShapes:fontSpace' : key;
              try {
                if (!values.has(id)) {
                  const known = given && untouched ? opened.get(id) : undefined;
                  values.set(id, known ?? structuredClone(method.apply(editor, args)));
                  if (untouched) opened.set(id, values.get(id));
                }
                return structuredClone(values.get(id));
              } catch (error) {
                failed = true;
                invalidate();
                throw error;
              }
            };
          },
        });
      return facade;
    },
  };
}
