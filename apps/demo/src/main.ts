import { createDocumentSearchRelay } from './document-search-relay.ts';
import { createObjectActivationRelay } from './object-activation-relay.ts';
import { createDemoSurfaceEnvironment } from './surface-environment.ts';
import { createCanvasSurface } from '@hwpjs/vanilla';
import { createElement, createRef, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CanvasSurface, type CanvasSurfaceHandle } from '@hwpjs/react';
import { mount, unmount } from 'svelte';
import { CanvasEditor, type CanvasSurface as SvelteSurface } from '@hwpjs/svelte';
import { mountDemo, type MountDemoHost } from './demo-controller.ts';
import { createPageStatusRelay, type DemoPageStatusHost } from './page-status.ts';
import type { DemoFramework } from './shell-contract.ts';
import './shell.css';
import './demo-viewport.css';
import './editor-layout.css';

type TableSurface = Pick<
  ReturnType<typeof createCanvasSurface>,
  'registerCellBlockMenu' | 'setTableExtension' | 'setParagraphHanging' | 'setParagraphIndent'
>;
type ParagraphIndent = Parameters<TableSurface['setParagraphIndent']>[0];
type ParagraphHanging = Parameters<TableSurface['setParagraphHanging']>[0];
/** What the demo adds to editing, given again to each surface the framework creates. */
function createSurfaceRelay() {
  const menus = new Map<HTMLElement, (input: HTMLElement) => boolean>();
  let surface: TableSurface | undefined;
  let extend: (() => Promise<boolean>) | undefined;
  let hang: ParagraphHanging;
  let indent: ParagraphIndent;
  return {
    connect(next: TableSurface) {
      surface = next;
      for (const [menu, ownsInput] of menus) next.registerCellBlockMenu(menu, ownsInput);
      next.setTableExtension(extend);
      next.setParagraphHanging(hang);
      next.setParagraphIndent(indent);
    },
    setExtension(run: (() => Promise<boolean>) | undefined) {
      extend = run;
      surface?.setTableExtension(run);
    },
    setIndent(run: ParagraphIndent) {
      indent = run;
      surface?.setParagraphIndent(run);
    },
    setHanging(run: ParagraphHanging) {
      hang = run;
      surface?.setParagraphHanging(run);
    },
    register(menu: HTMLElement, ownsInput: (input: HTMLElement) => boolean = () => true) {
      menus.set(menu, ownsInput);
      surface?.registerCellBlockMenu(menu, ownsInput);
    },
    dispose() {
      surface = undefined;
      extend = undefined;
      hang = undefined;
      indent = undefined;
      menus.clear();
    },
  };
}

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw Error('DemoRootMissing');
const segment = location.pathname.split('/').filter(Boolean).at(-1);
const framework: DemoFramework =
  segment === 'headless' || segment === 'react' || segment === 'svelte' ? segment : 'vanilla';
const hosts: Record<Exclude<DemoFramework, 'headless'>, MountDemoHost> = {
  vanilla: (root, editor, onStatus) =>
    createCanvasSurface({ root, editor, onStatus, environment: createDemoSurfaceEnvironment() }),
  react: (root, editor, onStatus) => {
    const pages = createPageStatusRelay(),
      relay = createSurfaceRelay(),
      objectActivations = createObjectActivationRelay(),
      documentSearch = createDocumentSearchRelay();
    const tree = createRoot(root),
      ref = createRef<CanvasSurfaceHandle>();
    tree.render(
      createElement(
        StrictMode,
        null,
        createElement(CanvasSurface, {
          editor,
          environment: createDemoSurfaceEnvironment(),
          onStatus,
          onReady: (surface) => {
            pages.connect(surface as DemoPageStatusHost);
            relay.connect(surface);
            objectActivations.connect(surface);
            documentSearch.connect(surface);
          },
          ref,
          style: { height: '100%' },
        }),
      ),
    );
    return {
      getPageStatus: pages.getPageStatus,
      getPageGeometry: pages.getPageGeometry,
      getParagraphRuler: pages.getParagraphRuler,
      subscribePageStatus: pages.subscribePageStatus,
      getPrintAvailability: () =>
        ref.current?.getPrintAvailability() ?? { available: false, reason: 'detached' },
      openPrintPreview: (options) => {
        if (!ref.current) throw Error('PrintSurfaceDetached');
        return ref.current.openPrintPreview(options);
      },
      focus: () => ref.current?.focus() ?? false,
      captureBodyMultilinePaste: () => ref.current?.surface?.captureBodyMultilinePaste?.() ?? null,
      keepSelection: () => ref.current?.surface?.keepSelection?.() ?? null,
      offerPaste: (text, html) => ref.current?.surface?.offerPaste?.(text, html) ?? false,
      captureStyledPaste: () => ref.current?.surface?.captureStyledPaste?.() ?? null,
      captureCreatedCellPaste: () => ref.current?.surface?.captureCreatedCellPaste?.() ?? null,
      captureParagraphRangePaste: () =>
        ref.current?.surface?.captureParagraphRangePaste?.() ?? null,
      canPasteInput: () => ref.current?.surface?.canPasteInput() ?? false,
      canRequestHistory: (kind) => ref.current?.surface?.canRequestHistory(kind) ?? false,
      requestHistory: (kind) => ref.current?.surface?.requestHistory(kind) ?? false,
      commitComposition: () => ref.current?.surface?.commitComposition?.() ?? false,
      captureCellBlockEdit: () => ref.current?.surface?.captureCellBlockEdit?.() ?? null,
      captureTableEdit: () => ref.current?.surface?.captureTableEdit?.() ?? null,
      isInputSettling: () => ref.current?.surface?.isInputSettling?.() ?? false,
      whenInputSettled: (run, hold) => ref.current?.surface?.whenInputSettled?.(run, hold) ?? false,
      setDisplayOptions: (value) => ref.current?.surface?.setDisplayOptions(value) ?? false,
      getDisplayOptions: () => ref.current?.surface?.getDisplayOptions(),
      getContextPicture: () => ref.current?.surface?.getContextPicture(),
      captureInlineObjectInsertCaret: (purpose) =>
        ref.current?.surface?.captureInlineObjectInsertCaret(purpose) ?? null,
      startDrawing: (kind, done) => ref.current?.surface?.startDrawing?.(kind, done) ?? false,
      cancelDrawing: () => ref.current?.surface?.cancelDrawing?.(),
      selectDrawnShape: async (shape) =>
        (await ref.current?.surface?.selectDrawnShape?.(shape)) ?? false,
      getPageArea: (kind) => ref.current?.surface?.getPageArea?.(kind) ?? null,
      getBulletAt: (event) => ref.current?.surface?.getBulletAt?.(event) ?? null,
      getTextSelection: () => ref.current?.surface?.getTextSelection?.() ?? null,
      closeTextSelection: (atStart) => ref.current?.surface?.closeTextSelection?.(atStart) ?? false,
      selectText: async (anchor, focus) =>
        (await ref.current?.surface?.selectText?.(anchor, focus)) ?? false,
      getPageOpening: () => ref.current?.surface?.getPageOpening?.() ?? null,
      getPlacePage: (place) => ref.current?.surface?.getPlacePage?.(place) ?? null,
      getObjectPlace: () => ref.current?.surface?.getObjectPlace?.() ?? null,
      getCaretLineWidth: () => ref.current?.surface?.getCaretLineWidth?.() ?? null,
      capturePictureReplacementSelection: () =>
        ref.current?.surface?.capturePictureReplacementSelection() ?? null,
      captureCellAppearanceSelection: () =>
        ref.current?.surface?.captureCellAppearanceSelection?.() ?? null,
      captureSourceTableGridSelection: () =>
        ref.current?.surface?.captureSourceTableGridSelection?.() ?? null,
      captureGeneratedTableGridSelection: () =>
        ref.current?.surface?.captureGeneratedTableGridSelection?.() ?? null,
      canEditCellProperties: (section, listNode) =>
        ref.current?.surface?.canEditCellProperties(section, listNode) === true,
      captureOriginalCellPropertiesSelection: () =>
        ref.current?.surface?.captureOriginalCellPropertiesSelection?.() ?? null,
      captureOriginalCellAlignmentBlock: () =>
        ref.current?.surface?.captureOriginalCellAlignmentBlock?.() ?? null,
      captureCreatedCellPropertiesSelection: () =>
        ref.current?.surface?.captureCreatedCellPropertiesSelection() ?? null,
      captureCreatedTableDeletionSelection: () =>
        ref.current?.surface?.captureCreatedTableDeletionSelection() ?? null,
      captureCaretFormatting: () => ref.current?.surface?.captureCaretFormatting?.() ?? null,
      captureSelectionFormatting: () =>
        ref.current?.surface?.captureSelectionFormatting?.() ?? null,
      captureRangeFormatting: (property) =>
        ref.current?.surface?.captureRangeFormatting?.(property) ?? null,
      canTransferSelection: (cut, clipboard) =>
        ref.current?.surface?.canTransferSelection?.(cut, clipboard) ?? false,
      selectionHoldsObject: () => ref.current?.surface?.selectionHoldsObject?.() ?? false,
      captureSelectedPicture: () => ref.current?.surface?.captureSelectedPicture?.() ?? null,
      captureSelectedObject: () => ref.current?.surface?.captureSelectedObject?.() ?? null,
      canPasteObject: () => ref.current?.surface?.canPasteObject?.() ?? false,
      copiedObjectIsCertain: () => ref.current?.surface?.copiedObjectIsCertain?.() ?? false,
      pasteObject: (html) => ref.current?.surface?.pasteObject?.(html) ?? false,
      forgetCopiedObject: () => ref.current?.surface?.forgetCopiedObject?.(),
      transferSelection: (options) =>
        ref.current?.surface?.transferSelection?.(options) ?? Promise.resolve(false),
      captureTransferSelection: (options) =>
        ref.current?.surface?.captureTransferSelection?.(options) ?? null,
      focusForPaste: () => ref.current?.surface?.focusForPaste() ?? false,
      canRequestBlockSelection: () => ref.current?.surface?.canRequestBlockSelection() ?? false,
      requestBlockSelection: () => ref.current?.surface?.requestBlockSelection() ?? false,
      canRequestCellBlock: (requireFocus) =>
        ref.current?.surface?.canRequestCellBlock(requireFocus) ?? false,
      requestCellBlock: (extend, fromContext) =>
        ref.current?.surface?.requestCellBlock(extend, fromContext) ?? false,
      setTableExtension: relay.setExtension,
      setParagraphHanging: relay.setHanging,
      setParagraphIndent: relay.setIndent,
      captureTableCell: () => ref.current?.surface?.captureTableCell?.() ?? null,
      placeCaretInTableCell: (place) =>
        ref.current?.surface?.placeCaretInTableCell?.(place) ?? false,
      hasCellBlock: () => ref.current?.surface?.hasCellBlock() ?? false,
      getCellBlockReach: () => ref.current?.surface?.getCellBlockReach?.() ?? null,
      getCellBlockPlace: () => ref.current?.surface?.getCellBlockPlace?.() ?? null,
      selectCellBlock: (block) => ref.current?.surface?.selectCellBlock?.(block) ?? false,
      registerCellBlockMenu: relay.register,
      registerObjectActivation: objectActivations.register,
      selectDocumentText: documentSearch.select,
      captureDocumentTextCaret: documentSearch.captureCaret,
      prepareDocumentTextReadView: documentSearch.prepareRead,
      registerObjectPropertiesRequest: objectActivations.registerProperties,
      getSelectedObject: objectActivations.getSelectedObject,
      captureSelectedEquationColor: () =>
        ref.current?.surface?.captureSelectedEquationColor() ?? null,
      captureSelectedDrawingOutlineColor: () =>
        ref.current?.surface?.captureSelectedDrawingOutlineColor() ?? null,
      captureSelectedDrawingOutlineWidth: () =>
        ref.current?.surface?.captureSelectedDrawingOutlineWidth() ?? null,
      captureSelectedDrawingOutlineStyle: () =>
        ref.current?.surface?.captureSelectedDrawingOutlineStyle() ?? null,
      captureSelectedDrawingFillColor: () =>
        ref.current?.surface?.captureSelectedDrawingFillColor() ?? null,
      prepareObjectContextMenu: (event) => ref.current?.surface?.prepareObjectContextMenu(event),
      hasSelectedChartPlaceholder: () =>
        ref.current?.surface?.hasSelectedChartPlaceholder() ?? false,
      requestSelectedObjectProperties: objectActivations.requestSelectedObjectProperties,
      resumeObjectSelection: objectActivations.resumeObjectSelection,
      canDeleteSelectedChart: objectActivations.canDeleteSelectedChart,
      requestDeleteSelectedChart: objectActivations.requestDeleteSelectedChart,
      canDeleteSelectedPicture: objectActivations.canDeleteSelectedPicture,
      requestDeleteSelectedPicture: objectActivations.requestDeleteSelectedPicture,
      canDeleteSelectedDrawing: objectActivations.canDeleteSelectedDrawing,
      canDeleteSelectedEquation: objectActivations.canDeleteSelectedEquation,
      requestDeleteSelectedDrawing: objectActivations.requestDeleteSelectedDrawing,
      requestDeleteSelectedEquation: objectActivations.requestDeleteSelectedEquation,
      requestBehindTextObjectSelection: objectActivations.requestBehindTextObjectSelection,
      requestGroupSelection: objectActivations.requestGroupSelection,
      holdSelectedObjects: objectActivations.holdSelectedObjects,
      canOrderSelectedObject: objectActivations.canOrderSelectedObject,
      orderSelectedObject: objectActivations.orderSelectedObject,
      canAlignSelectedObjects: objectActivations.canAlignSelectedObjects,
      alignSelectedObjects: objectActivations.alignSelectedObjects,
      canChangeSelectedObjects: objectActivations.canChangeSelectedObjects,
      changeSelectedObjects: objectActivations.changeSelectedObjects,
      registerObjectPropertiesControl: objectActivations.registerObjectPropertiesControl,
      registerObjectContextMenu: objectActivations.registerObjectContextMenu,
      subscribeObjectSelection: objectActivations.subscribeObjectSelection,
      captureSourceTableCellSplit: () =>
        ref.current?.surface?.captureSourceTableCellSplit() ?? null,
      captureSourceTableCellMerge: () =>
        ref.current?.surface?.captureSourceTableCellMerge() ?? null,
      captureSourceTableCellWidth: () =>
        ref.current?.surface?.captureSourceTableCellWidth() ?? null,
      captureSourceTableCellHeight: () =>
        ref.current?.surface?.captureSourceTableCellHeight() ?? null,
      getSourceTableCellHeightAvailability: () =>
        ref.current?.surface?.getSourceTableCellHeightAvailability() ?? {
          available: false,
          reason: 'SourceTableCellHeightUnavailable',
        },
      getSourceTableCellWidthAvailability: () =>
        ref.current?.surface?.getSourceTableCellWidthAvailability() ?? {
          available: false,
          reason: 'SourceTableCellWidthInputPending',
        },
      setScale: (value) => ref.current?.setScale(value) ?? false,
      dispose: () => {
        pages.dispose();
        relay.dispose();
        objectActivations.dispose();
        documentSearch.dispose();
        tree.unmount();
      },
    };
  },
  svelte: (root, editor, onStatus) => {
    const pages = createPageStatusRelay(),
      relay = createSurfaceRelay(),
      objectActivations = createObjectActivationRelay(),
      documentSearch = createDocumentSearchRelay();
    let surface: SvelteSurface | undefined;
    const component = mount(CanvasEditor, {
      target: root,
      props: {
        editor,
        environment: createDemoSurfaceEnvironment(),
        onStatus,
        style: 'height:100%',
        onReady: (value: SvelteSurface) => {
          surface = value;
          pages.connect(value as DemoPageStatusHost);
          relay.connect(value);
          objectActivations.connect(value);
          documentSearch.connect(value);
        },
      },
    });
    return {
      getPageStatus: pages.getPageStatus,
      getPageGeometry: pages.getPageGeometry,
      getParagraphRuler: pages.getParagraphRuler,
      subscribePageStatus: pages.subscribePageStatus,
      getPrintAvailability: () =>
        surface?.getPrintAvailability() ?? { available: false, reason: 'detached' },
      openPrintPreview: (options) => {
        if (!surface) throw Error('PrintSurfaceDetached');
        return surface.openPrintPreview(options);
      },
      focus: () => surface?.focus() ?? false,
      captureBodyMultilinePaste: () => surface?.captureBodyMultilinePaste?.() ?? null,
      keepSelection: () => surface?.keepSelection?.() ?? null,
      offerPaste: (text, html) => surface?.offerPaste?.(text, html) ?? false,
      captureStyledPaste: () => surface?.captureStyledPaste?.() ?? null,
      captureCreatedCellPaste: () => surface?.captureCreatedCellPaste?.() ?? null,
      captureParagraphRangePaste: () => surface?.captureParagraphRangePaste?.() ?? null,
      canPasteInput: () => surface?.canPasteInput() ?? false,
      canRequestHistory: (kind) => surface?.canRequestHistory(kind) ?? false,
      requestHistory: (kind) => surface?.requestHistory(kind) ?? false,
      commitComposition: () => surface?.commitComposition?.() ?? false,
      captureCellBlockEdit: () => surface?.captureCellBlockEdit?.() ?? null,
      captureTableEdit: () => surface?.captureTableEdit?.() ?? null,
      isInputSettling: () => surface?.isInputSettling?.() ?? false,
      whenInputSettled: (run, hold) => surface?.whenInputSettled?.(run, hold) ?? false,
      setDisplayOptions: (value) => surface?.setDisplayOptions(value) ?? false,
      getDisplayOptions: () => surface?.getDisplayOptions(),
      getContextPicture: () => surface?.getContextPicture(),
      captureInlineObjectInsertCaret: (purpose) =>
        surface?.captureInlineObjectInsertCaret(purpose) ?? null,
      startDrawing: (kind, done) => surface?.startDrawing?.(kind, done) ?? false,
      cancelDrawing: () => surface?.cancelDrawing?.(),
      selectDrawnShape: async (shape) => (await surface?.selectDrawnShape?.(shape)) ?? false,
      getPageArea: (kind) => surface?.getPageArea?.(kind) ?? null,
      getBulletAt: (event) => surface?.getBulletAt?.(event) ?? null,
      getTextSelection: () => surface?.getTextSelection?.() ?? null,
      closeTextSelection: (atStart) => surface?.closeTextSelection?.(atStart) ?? false,
      selectText: async (anchor, focus) => (await surface?.selectText?.(anchor, focus)) ?? false,
      getPageOpening: () => surface?.getPageOpening?.() ?? null,
      getPlacePage: (place) => surface?.getPlacePage?.(place) ?? null,
      getObjectPlace: () => surface?.getObjectPlace?.() ?? null,
      getCaretLineWidth: () => surface?.getCaretLineWidth?.() ?? null,
      capturePictureReplacementSelection: () =>
        surface?.capturePictureReplacementSelection() ?? null,
      captureCellAppearanceSelection: () => surface?.captureCellAppearanceSelection?.() ?? null,
      captureSourceTableGridSelection: () => surface?.captureSourceTableGridSelection?.() ?? null,
      captureGeneratedTableGridSelection: () =>
        surface?.captureGeneratedTableGridSelection?.() ?? null,
      canEditCellProperties: (section, listNode) =>
        surface?.canEditCellProperties(section, listNode) === true,
      captureOriginalCellPropertiesSelection: () =>
        surface?.captureOriginalCellPropertiesSelection?.() ?? null,
      captureOriginalCellAlignmentBlock: () =>
        surface?.captureOriginalCellAlignmentBlock?.() ?? null,
      captureCreatedCellPropertiesSelection: () =>
        surface?.captureCreatedCellPropertiesSelection() ?? null,
      captureCreatedTableDeletionSelection: () =>
        surface?.captureCreatedTableDeletionSelection() ?? null,
      captureCaretFormatting: () => surface?.captureCaretFormatting?.() ?? null,
      captureSelectionFormatting: () => surface?.captureSelectionFormatting?.() ?? null,
      captureRangeFormatting: (property) => surface?.captureRangeFormatting?.(property) ?? null,
      canTransferSelection: (cut, clipboard) =>
        surface?.canTransferSelection?.(cut, clipboard) ?? false,
      selectionHoldsObject: () => surface?.selectionHoldsObject?.() ?? false,
      captureSelectedPicture: () => surface?.captureSelectedPicture?.() ?? null,
      captureSelectedObject: () => surface?.captureSelectedObject?.() ?? null,
      canPasteObject: () => surface?.canPasteObject?.() ?? false,
      copiedObjectIsCertain: () => surface?.copiedObjectIsCertain?.() ?? false,
      pasteObject: (html) => surface?.pasteObject?.(html) ?? false,
      forgetCopiedObject: () => surface?.forgetCopiedObject?.(),
      transferSelection: (options) =>
        surface?.transferSelection?.(options) ?? Promise.resolve(false),
      captureTransferSelection: (options) => surface?.captureTransferSelection?.(options) ?? null,
      focusForPaste: () => surface?.focusForPaste() ?? false,
      canRequestBlockSelection: () => surface?.canRequestBlockSelection() ?? false,
      requestBlockSelection: () => surface?.requestBlockSelection() ?? false,
      canRequestCellBlock: (requireFocus) => surface?.canRequestCellBlock(requireFocus) ?? false,
      requestCellBlock: (extend, fromContext) =>
        surface?.requestCellBlock(extend, fromContext) ?? false,
      setTableExtension: relay.setExtension,
      setParagraphHanging: relay.setHanging,
      setParagraphIndent: relay.setIndent,
      captureTableCell: () => surface?.captureTableCell?.() ?? null,
      placeCaretInTableCell: (place) => surface?.placeCaretInTableCell?.(place) ?? false,
      hasCellBlock: () => surface?.hasCellBlock() ?? false,
      getCellBlockReach: () => surface?.getCellBlockReach?.() ?? null,
      getCellBlockPlace: () => surface?.getCellBlockPlace?.() ?? null,
      selectCellBlock: (block) => surface?.selectCellBlock?.(block) ?? false,
      registerCellBlockMenu: relay.register,
      registerObjectActivation: objectActivations.register,
      selectDocumentText: documentSearch.select,
      captureDocumentTextCaret: documentSearch.captureCaret,
      prepareDocumentTextReadView: documentSearch.prepareRead,
      registerObjectPropertiesRequest: objectActivations.registerProperties,
      getSelectedObject: objectActivations.getSelectedObject,
      captureSelectedEquationColor: () => surface?.captureSelectedEquationColor() ?? null,
      captureSelectedDrawingOutlineColor: () =>
        surface?.captureSelectedDrawingOutlineColor() ?? null,
      captureSelectedDrawingOutlineWidth: () =>
        surface?.captureSelectedDrawingOutlineWidth() ?? null,
      captureSelectedDrawingOutlineStyle: () =>
        surface?.captureSelectedDrawingOutlineStyle() ?? null,
      captureSelectedDrawingFillColor: () => surface?.captureSelectedDrawingFillColor() ?? null,
      prepareObjectContextMenu: (event) => surface?.prepareObjectContextMenu(event),
      hasSelectedChartPlaceholder: () => surface?.hasSelectedChartPlaceholder() ?? false,
      requestSelectedObjectProperties: objectActivations.requestSelectedObjectProperties,
      resumeObjectSelection: objectActivations.resumeObjectSelection,
      canDeleteSelectedChart: objectActivations.canDeleteSelectedChart,
      requestDeleteSelectedChart: objectActivations.requestDeleteSelectedChart,
      canDeleteSelectedPicture: objectActivations.canDeleteSelectedPicture,
      requestDeleteSelectedPicture: objectActivations.requestDeleteSelectedPicture,
      canDeleteSelectedDrawing: objectActivations.canDeleteSelectedDrawing,
      canDeleteSelectedEquation: objectActivations.canDeleteSelectedEquation,
      requestDeleteSelectedDrawing: objectActivations.requestDeleteSelectedDrawing,
      requestDeleteSelectedEquation: objectActivations.requestDeleteSelectedEquation,
      requestBehindTextObjectSelection: objectActivations.requestBehindTextObjectSelection,
      requestGroupSelection: objectActivations.requestGroupSelection,
      holdSelectedObjects: objectActivations.holdSelectedObjects,
      canOrderSelectedObject: objectActivations.canOrderSelectedObject,
      orderSelectedObject: objectActivations.orderSelectedObject,
      canAlignSelectedObjects: objectActivations.canAlignSelectedObjects,
      alignSelectedObjects: objectActivations.alignSelectedObjects,
      canChangeSelectedObjects: objectActivations.canChangeSelectedObjects,
      changeSelectedObjects: objectActivations.changeSelectedObjects,
      registerObjectPropertiesControl: objectActivations.registerObjectPropertiesControl,
      registerObjectContextMenu: objectActivations.registerObjectContextMenu,
      subscribeObjectSelection: objectActivations.subscribeObjectSelection,
      captureSourceTableCellSplit: () => surface?.captureSourceTableCellSplit() ?? null,
      captureSourceTableCellMerge: () => surface?.captureSourceTableCellMerge() ?? null,
      captureSourceTableCellWidth: () => surface?.captureSourceTableCellWidth() ?? null,
      captureSourceTableCellHeight: () => surface?.captureSourceTableCellHeight() ?? null,
      getSourceTableCellHeightAvailability: () =>
        surface?.getSourceTableCellHeightAvailability() ?? {
          available: false,
          reason: 'SourceTableCellHeightUnavailable',
        },
      getSourceTableCellWidthAvailability: () =>
        surface?.getSourceTableCellWidthAvailability() ?? {
          available: false,
          reason: 'SourceTableCellWidthInputPending',
        },
      setScale: (value) => surface?.setScale(value) ?? false,
      dispose: () => {
        pages.dispose();
        relay.dispose();
        objectActivations.dispose();
        documentSearch.dispose();
        surface = undefined;
        return unmount(component);
      },
    };
  },
};
const demo = await mountDemo(
  root,
  framework,
  framework === 'headless' ? undefined : hosts[framework],
);
window.addEventListener(
  'pagehide',
  () => {
    void demo.dispose();
  },
  { once: true },
);
