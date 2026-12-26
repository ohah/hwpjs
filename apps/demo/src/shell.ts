// @ts-ignore The same focus policy is used by Canvas and both menus.
import { DEMO_COMMAND_REGISTRY } from './command-support.ts';
import {
  OBJECT_ALIGNMENT_COMMANDS,
  OBJECT_ORDER_COMMANDS,
  isObjectArrangeCommand,
  type ObjectArrangeCommand,
} from './object-arrange-commands.ts';
import { changesObject } from './extended-edit-commands.ts';
import { fontLanguageLabels, selectionFontNameTooltip } from './formatting-observation-label.ts';
import type { CharacterFontLanguage } from '@hwpjs/core';
import { createShellIcon, type ShellIcon } from './shell-icons.ts';
import { createToolScroller } from './tool-scroller.ts';
import { createDocumentOpenUI, exampleAvailability } from './document-open-ui.ts';
import { VIEW_ZOOM_LEVELS, isMenuZoomPercent } from './view-zoom.ts';
import { DocumentOpenCancelledError } from './document-open-consent.ts';
import type {
  DemoAction,
  DemoCommand,
  DemoFixture,
  DemoFramework,
  DemoShellOptions,
  DemoTraceEntry,
} from './shell-contract.ts';
import { goToMenus, moveThroughMenus } from './menu-keyboard.ts';
import { actionAvailability, demoRoute, fontSizePoints } from './shell-model.ts';

const frameworks: readonly [DemoFramework, string][] = [
  ['headless', 'Headless'],
  ['vanilla', 'Vanilla'],
  ['react', 'React'],
  ['svelte', 'Svelte'],
];
type Tool = readonly [DemoCommand, string, ShellIcon];
// 표시 순서만 소유한다. 지원 여부와 실행은 기존 명령 가용성 경로가 결정한다.
const toolGroups: readonly (readonly [string, readonly Tool[]])[] = [
  ['문서', [['new-document', DEMO_COMMAND_REGISTRY['new-document'].label, 'insert-header']]],
  [
    '클립보드',
    [
      ['cut', '오려두기', 'cut'],
      ['copy', '복사하기', 'copy'],
      ['paste', '붙이기', 'paste'],
      ['format-copy', '모양 복사', 'format-copy'],
    ],
  ],
  [
    '표시 부호와 격자',
    [
      ['toggle-marks', '조판 부호', 'toggle-marks'],
      ['toggle-paragraph-marks', '문단 부호', 'toggle-paragraph-marks'],
      ['toggle-grid', '격자 보기', 'toggle-grid'],
    ],
  ],
  [
    '글자와 문단 모양',
    [
      ['character-properties', '글자 모양', 'character-properties'],
      ['paragraph-properties', '문단 모양', 'paragraph-properties'],
      ['paragraph-style', '스타일', 'paragraph-style'],
    ],
  ],
  [
    '표와 개체',
    [
      ['insert-table', '표', 'insert-table'],
      ['table-cell-properties', '표/셀 속성', 'insert-table'],
      ['insert-shape', '도형', 'insert-shape'],
      ['insert-image', '그림', 'insert-image'],
      ['object-properties', '개체 속성', 'object-properties'],
      ['select-behind-text-object', '글 뒤 개체 선택', 'object-properties'],
    ],
  ],
  [
    '문자표와 링크',
    [
      ['insert-symbol', '문자표', 'insert-symbol'],
      ['insert-link', '하이퍼링크', 'insert-link'],
    ],
  ],
  [
    '각주와 미주',
    [
      ['insert-footnote', '각주', 'insert-footnote'],
      ['insert-endnote', '미주', 'insert-endnote'],
      ['delete-note', '현재 주석 삭제', 'delete-note'],
    ],
  ],
  [
    '머리말과 꼬리말',
    [
      ['insert-header', '머리말', 'insert-header'],
      ['insert-footer', '꼬리말', 'insert-footer'],
    ],
  ],
  [
    '찾기',
    [
      ['find', '찾기', 'find'],
      ['replace', '바꾸기', 'find'],
    ],
  ],
];
const extraTools: readonly Tool[] = [
  ['save', '저장하기', 'save'],
  ['insert-chart', '차트', 'insert-chart'],
  ['insert-equation', '수식', 'edit-equation'],
  ['edit-chart-data', DEMO_COMMAND_REGISTRY['edit-chart-data'].label, 'insert-chart'],
  ['edit-equation', DEMO_COMMAND_REGISTRY['edit-equation'].label, 'edit-equation'],
  ['word-count', '문서 통계', 'paragraph-properties'],
];
const commands = [...toolGroups.flatMap(([, tools]) => tools), ...extraTools];
const menus: readonly [string, readonly DemoCommand[]][] = [
  [
    '파일',
    ['new-document', 'insert-document', 'save', 'save-as', 'document-info', 'print-preview'],
  ],
  [
    '편집',
    [
      'undo',
      'redo',
      'cut',
      'copy',
      'paste',
      'format-copy',
      'find',
      'find-next',
      'replace',
      'go-to',
    ],
  ],
  [
    '보기',
    [
      'zoom-in',
      'zoom-out',
      'toggle-marks',
      'toggle-paragraph-marks',
      'toggle-transparent-lines',
      'toggle-grid',
      'outline-view',
    ],
  ],
  [
    '입력',
    [
      'insert-image',
      'insert-table',
      'insert-shape',
      'insert-chart',
      'insert-equation',
      'insert-caption',
      'insert-band',
      'insert-link',
      'insert-click-field',
      'insert-bookmark',
      'cross-reference',
      'insert-date',
      'insert-dutmal',
      'insert-overlap',
      'insert-symbol',
    ],
  ],
  [
    '서식',
    [
      'bold',
      'italic',
      'underline',
      'strike',
      'text-color',
      'font-name',
      'character-properties',
      'paragraph-properties',
      'paragraph-style',
      'drop-cap',
      'paragraph-bullets',
      'paragraph-number',
      'paragraph-number-shape',
      'restart-paragraph-number',
      'paragraph-outline',
      'outline-shape',
      'deepen-number',
      'raise-number',
      'move-paragraph-up',
      'move-paragraph-down',
      'align-left',
      'align-center',
      'align-right',
      'align-justify',
      'align-distribute',
      'align-distribute-space',
    ],
  ],
  [
    '쪽',
    [
      'insert-page-break',
      'insert-column-break',
      'section-break',
      'page-settings',
      'section-settings',
      'master-page',
      'edit-page-restart',
      'insert-header',
      'insert-footer',
      'page-area-options',
      'page-area-pages',
      'insert-page-number',
      'insert-new-number',
      'hide-page-parts',
      'column-settings',
      'page-border',
      'delete-page-area',
    ],
  ],
  [
    '표',
    [
      'insert-table',
      'table-cell-block',
      'table-cell-block-extend',
      'table-cell-merge',
      'table-cell-split',
      'table-cell-width-equal',
      'table-cell-height-equal',
      'table-cell-properties',
      'table-cell-appearance',
      'table-cell-picture',
      'table-fill',
      'table-sum',
      'table-average',
      'table-product',
      'table-divide',
      'table-join',
      'table-flip-rows',
      'table-flip-columns',
      'table-transpose',
      'delete-original-table',
      'generated-table-insert-row-before',
      'generated-table-insert-row',
      'generated-table-delete-row',
      'generated-table-insert-column-before',
      'generated-table-insert-column',
      'generated-table-delete-column',
      'object-properties',
      'select-behind-text-object',
      'select-group-object',
      'object-group',
      'object-ungroup',
      'object-points',
      'object-turn-right',
      'object-turn-left',
      'object-turn',
      'object-flip-horizontal',
      'object-flip-vertical',
    ],
  ],
  ['검토', ['insert-comment', 'delete-comment']],
  ['도구', ['make-contents', 'refresh-fields', 'edit-chart-data', 'edit-equation', 'word-count']],
];
const labels = new Map<DemoCommand, string>([
  ...commands.map(([id, label]) => [id, label] as [DemoCommand, string]),
  ['print-preview', DEMO_COMMAND_REGISTRY['print-preview'].label],
  ['insert-page-break', DEMO_COMMAND_REGISTRY['insert-page-break'].label],
  ['insert-column-break', DEMO_COMMAND_REGISTRY['insert-column-break'].label],
  ['page-settings', DEMO_COMMAND_REGISTRY['page-settings'].label],
  ['table-cell-width-equal', '셀 너비를 같게'],
  ['delete-original-table', DEMO_COMMAND_REGISTRY['delete-original-table'].label],
  ['paragraph-bullets', DEMO_COMMAND_REGISTRY['paragraph-bullets'].label],
  ['paragraph-number', DEMO_COMMAND_REGISTRY['paragraph-number'].label],
  ['paragraph-number-shape', DEMO_COMMAND_REGISTRY['paragraph-number-shape'].label],
  ['restart-paragraph-number', DEMO_COMMAND_REGISTRY['restart-paragraph-number'].label],
  ['deepen-number', DEMO_COMMAND_REGISTRY['deepen-number'].label],
  ['raise-number', DEMO_COMMAND_REGISTRY['raise-number'].label],
  ['move-paragraph-up', '문단 위로 옮기기'],
  ['move-paragraph-down', '문단 아래로 옮기기'],
  ['insert-document', DEMO_COMMAND_REGISTRY['insert-document'].label],
  ['save-as', DEMO_COMMAND_REGISTRY['save-as'].label],
  ['zoom-in', '확대'],
  ['zoom-out', '축소'],
  ['undo', '실행 취소'],
  ['redo', '다시 실행'],
  ['find-next', '다시 찾기'],
  ['replace', '찾아 바꾸기'],
  ['bold', '굵게'],
  ['italic', '기울임'],
  ['underline', '밑줄'],
  ['strike', '취소선'],
  ['text-color', '글자 색'],
  ['font-name', '언어별 글꼴'],
  ['align-left', '왼쪽 정렬'],
  ['align-center', '가운데 정렬'],
  ['align-right', '오른쪽 정렬'],
  ['align-justify', '양쪽 정렬'],
  [
    'generated-table-insert-row-before',
    DEMO_COMMAND_REGISTRY['generated-table-insert-row-before'].label,
  ],
  ['generated-table-insert-row', DEMO_COMMAND_REGISTRY['generated-table-insert-row'].label],
  ['generated-table-delete-row', DEMO_COMMAND_REGISTRY['generated-table-delete-row'].label],
  [
    'generated-table-insert-column-before',
    DEMO_COMMAND_REGISTRY['generated-table-insert-column-before'].label,
  ],
  ['generated-table-insert-column', DEMO_COMMAND_REGISTRY['generated-table-insert-column'].label],
  ['generated-table-delete-column', DEMO_COMMAND_REGISTRY['generated-table-delete-column'].label],
  ['table-cell-height-equal', DEMO_COMMAND_REGISTRY['table-cell-height-equal'].label],
  ['table-cell-appearance', DEMO_COMMAND_REGISTRY['table-cell-appearance'].label],
  ['table-cell-picture', DEMO_COMMAND_REGISTRY['table-cell-picture'].label],
  ['table-cell-background', DEMO_COMMAND_REGISTRY['table-cell-background'].label],
  ['table-cell-border', DEMO_COMMAND_REGISTRY['table-cell-border'].label],
  ['align-distribute', DEMO_COMMAND_REGISTRY['align-distribute'].label],
  ['align-distribute-space', DEMO_COMMAND_REGISTRY['align-distribute-space'].label],
  ['set-font-size', '글자 크기'],
  ['set-zoom', '확대'],
  ['insert-comment', '메모'],
  ['insert-caption', '캡션 넣기'],
  ['insert-band', '문단 띠'],
  ['insert-click-field', '누름틀 넣기'],
  ['insert-bookmark', '책갈피'],
  ['delete-comment', '메모 지우기'],
  ['page-area-options', '머리말/꼬리말 넣기'],
  ['page-area-pages', '머리말/꼬리말 적용 쪽'],
  ['insert-page-number', '쪽 번호 넣기'],
  ['insert-new-number', '새 번호로 시작'],
  ['hide-page-parts', '쪽 감추기'],
  ['column-settings', '다단 설정'],
  ['page-border', '쪽 테두리/배경'],
  ['document-info', DEMO_COMMAND_REGISTRY['document-info'].label],
  ['make-contents', DEMO_COMMAND_REGISTRY['make-contents'].label],
  ['drop-cap', DEMO_COMMAND_REGISTRY['drop-cap'].label],
  ['cross-reference', DEMO_COMMAND_REGISTRY['cross-reference'].label],
  ...(
    [
      'refresh-fields',
      'follow-link',
      'go-to',
      'outline-view',
      'outline-shape',
      'paragraph-outline',
    ] as const
  ).map((id) => [id, DEMO_COMMAND_REGISTRY[id].label] as [DemoCommand, string]),
  ['section-break', DEMO_COMMAND_REGISTRY['section-break'].label],
  ['section-settings', DEMO_COMMAND_REGISTRY['section-settings'].label],
  ['master-page', DEMO_COMMAND_REGISTRY['master-page'].label],
  ['delete-page-area', '머리말/꼬리말 지우기'],
  ['word-count', '문서 통계'],
]);
let instance = 0;

/** Import is side-effect free. Call only at the platform mount boundary.
 * The returned surfaceMount is owned by the public vanilla/React/Svelte host.
 * The shell never creates Canvas/input/Worker, loads bytes, or stores selection.
 * Caller imports shell.css, injects the catalog, subscribes update() to core,
 * mounts the real host and detaches that host before destroy().
 */
export function createDemoShell(root: HTMLElement, options: DemoShellOptions) {
  // Validate before touching the host DOM.
  const routes = frameworks.map(([id, label]) => ({
    id,
    label,
    href: demoRoute(options.routes[id]),
  }));
  exampleAvailability(options.fixtures); // Validate before touching host DOM.
  const doc = root.ownerDocument,
    prefix = `hwp-demo-${++instance}`;
  let closed = false;
  const removals: (() => void)[] = [];
  const listen = (node: EventTarget, type: string, handler: (event: Event) => void) => {
    node.addEventListener(type, handler);
    removals.push(() => node.removeEventListener(type, handler));
  };
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = '',
    text = '',
  ): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const shell = el('section', 'hwp-demo');
  shell.setAttribute('aria-label', 'HWP 문서 편집기 데모');
  shell.dataset.framework = options.framework;
  const titlebar = el('header', 'hwp-demo-titlebar');
  const brand = el('span', 'hwp-demo-brand', 'H');
  brand.setAttribute('aria-hidden', 'true');
  const title = el('h1', 'hwp-demo-title');
  const frameworkNav = el('nav', 'hwp-demo-frameworks');
  frameworkNav.setAttribute('aria-label', '실제 프레임워크 예제');
  for (const route of routes) {
    const link = el('a', '', route.label);
    link.href = route.href;
    if (route.id === options.framework) link.setAttribute('aria-current', 'page');
    frameworkNav.append(link);
  }
  titlebar.append(brand, title, frameworkNav);
  const reason = el('p', 'hwp-demo-reason');
  reason.id = `${prefix}-reason`;
  reason.setAttribute('role', 'status');
  reason.setAttribute('aria-live', 'polite');
  const announce = (text: string) => {
    if (!closed) reason.textContent = text;
  };
  const reportError = (error: unknown) => {
    if (closed) return;
    announce(
      error instanceof DocumentOpenCancelledError
        ? ''
        : '요청을 완료하지 못했습니다. 문서 상태를 확인하세요.',
    );
    // An error reporter must not turn an asynchronous UI intent into an
    // unhandled rejection or recursively notify itself.
    try {
      options.onError?.(error);
    } catch {
      /* Reporter failure is contained. */
    }
  };
  const invoke = (callback: () => void | Promise<void>) => {
    if (closed) return;
    // The banner describes the last request only.
    announce('');
    try {
      const result = callback();
      if (result && typeof result.then === 'function') result.catch(reportError);
    } catch (error) {
      reportError(error);
    }
  };
  const availabilityNodes: {
    command: DemoCommand;
    node: HTMLButtonElement | HTMLInputElement | HTMLSelectElement;
    description: HTMLElement;
  }[] = [];
  const bindCommand = (
    node: HTMLButtonElement | HTMLInputElement | HTMLSelectElement,
    command: DemoCommand,
  ) => {
    const description = el('span', 'hwp-demo-sr');
    description.id = `${prefix}-command-${availabilityNodes.length}`;
    node.setAttribute('aria-describedby', description.id);
    node.dataset.command = command;
    availabilityNodes.push({ node, command, description });
    return description;
  };
  const dispatch = (action: DemoAction) =>
    invoke(() => {
      const available = actionAvailability(
        options.getState(),
        action.command,
        Boolean(options.onAction),
      );
      if (closed) return;
      if (!available.enabled) {
        announce(available.reason || '현재 사용할 수 없습니다.');
        return;
      }
      return options.onAction?.(action);
    });
  let selectedFontLanguage: CharacterFontLanguage | null = null;
  const objectPropertiesFocusTargets: HTMLElement[] = [];
  // These work on the selected object, so pressing them must not end its selection.
  const retainsObject = (command: DemoCommand) =>
    ['object-properties', 'copy', 'cut'].includes(command) ||
    isObjectArrangeCommand(command) ||
    changesObject(command);
  const shapeCopyFocusTargets: HTMLElement[] = [];
  const commandButton = (
    command: DemoCommand,
    label = labels.get(command) ?? DEMO_COMMAND_REGISTRY[command].label,
    icon?: ShellIcon,
    beforeDispatch?: () => void,
  ) => {
    const node = el('button', icon ? 'hwp-demo-tool' : 'hwp-demo-button');
    node.type = 'button';
    node.setAttribute('aria-label', label);
    if (icon) node.append(createShellIcon(doc, icon));
    node.append(el('span', '', label));
    const description = bindCommand(node, command);
    if (command === 'format-copy') shapeCopyFocusTargets.push(node);
    if (retainsObject(command)) objectPropertiesFocusTargets.push(node);
    // Pointer toolbar interaction retains the host's selection/focus. Keyboard
    // activation is still a normal button click; the bridge revalidates tokens.
    listen(node, 'pointerdown', (event) => {
      if ((event as PointerEvent).button === 0 && !node.disabled) event.preventDefault();
    });
    listen(node, 'click', () => {
      beforeDispatch?.();
      dispatch(
        command === 'font-name'
          ? { command, language: selectedFontLanguage ?? 'representative' }
          : ({ command } as DemoAction),
      );
    });
    return { node, description };
  };
  const toolbar = el('div', 'hwp-demo-tools');
  toolbar.id = `${prefix}-basic-toolbar`;
  const formatbar = el('div', 'hwp-demo-formatbar');
  formatbar.id = `${prefix}-format-toolbar`;
  const menuNav = el('nav', 'hwp-demo-menus');
  menuNav.setAttribute('aria-label', '문서 메뉴');
  listen(menuNav, 'keydown', (event) => moveThroughMenus(menuNav, event as KeyboardEvent));
  listen(shell, 'keydown', (event) => goToMenus(menuNav, event as KeyboardEvent));
  const zoomChoices: { node: HTMLButtonElement; percent: number }[] = [];
  const disclosures: { details: HTMLDetailsElement; summary: HTMLElement; popup: HTMLElement }[] =
    [];
  const trackDisclosure = (
    details: HTMLDetailsElement,
    summary: HTMLElement,
    popup: HTMLElement,
    refreshOnOpen = false,
  ) => {
    disclosures.push({ details, summary, popup });
    listen(details, 'toggle', () => {
      summary.setAttribute('aria-expanded', String(details.open));
      if (details.open) {
        for (const row of disclosures) if (row.details !== details) row.details.open = false;
        if (refreshOnOpen) update();
      }
    });
    summary.setAttribute('aria-expanded', 'false');
    listen(details, 'keydown', (event) => {
      // A closed menu leaves the key to the way back to the document.
      if ((event as KeyboardEvent).key === 'Escape' && details.open) {
        event.preventDefault();
        details.open = false;
        summary.focus();
      }
    });
  };
  let tableMenu: HTMLDetailsElement | undefined;
  for (const [label, items] of menus) {
    const details = el('details', 'hwp-demo-menu'),
      summary = el('summary', '', label),
      popup = el('div', 'hwp-demo-popup');
    popup.id = `${prefix}-menu-${disclosures.length}`;
    summary.setAttribute('aria-controls', popup.id);
    // Only the entry trigger and ShapeCopy buttons may retain a cell block.
    // Binding the whole Edit menu would also admit unrelated commands.
    if (items.includes('format-copy')) shapeCopyFocusTargets.push(summary);
    if (items.some(retainsObject)) objectPropertiesFocusTargets.push(summary);
    for (const id of items) {
      const opensDialog = id === 'print-preview' || id === 'insert-document' || id === 'save-as';
      const button = commandButton(
        id,
        undefined,
        undefined,
        opensDialog || id === 'select-behind-text-object' || id === 'select-group-object'
          ? () => {
              details.open = false;
              summary.focus();
            }
          : undefined,
      );
      if (opensDialog) button.node.setAttribute('aria-haspopup', 'dialog');
      popup.append(button.node, button.description);
      if (!opensDialog)
        listen(button.node, 'click', () => {
          details.open = false;
        });
    }
    if (label === '보기') {
      const scales = el('details', 'hwp-demo-view-menu'),
        heading = el('summary', '', '배율'),
        choices = el('div', 'hwp-demo-zoom-choices');
      for (const percent of VIEW_ZOOM_LEVELS) {
        const button = el('button', 'hwp-demo-button', `${percent}%`);
        button.type = 'button';
        button.dataset.zoomPercent = String(percent);
        const description = bindCommand(button, 'set-zoom');
        zoomChoices.push({ node: button, percent });
        listen(button, 'click', () => {
          details.open = false;
          dispatch({ command: 'set-zoom', percent });
        });
        choices.append(button, description);
      }
      scales.append(heading, choices);
      const toolbarMenu = el('details', 'hwp-demo-view-menu');
      toolbarMenu.append(el('summary', '', '도구 상자'));
      for (const [bar, label] of [
        [toolbar, '기본 도구 상자'],
        [formatbar, '서식 도구 상자'],
      ] as const) {
        const toggle = el('button', 'hwp-demo-button', label);
        toggle.type = 'button';
        toggle.setAttribute('aria-controls', bar.id);
        toggle.setAttribute('aria-pressed', 'true');
        listen(toggle, 'click', () => {
          bar.hidden = !bar.hidden;
          toggle.setAttribute('aria-pressed', String(!bar.hidden));
          details.open = false;
          summary.focus();
        });
        toolbarMenu.append(toggle);
      }
      popup.append(scales, toolbarMenu);
    }
    if (items.includes('table-cell-merge')) tableMenu = details;
    details.append(summary, popup);
    menuNav.append(details);
    trackDisclosure(details, summary, popup, items.includes('print-preview'));
  }
  listen(doc, 'pointerdown', (event) => {
    if (
      !disclosures.some((row) => row.details.contains(event.target as Node)) &&
      !openUI.containsExampleTarget(event.target as Node)
    )
      for (const row of disclosures) row.details.open = false;
  });
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', '문서 도구');
  const primaryTools = el('div', 'hwp-demo-tool-groups');
  // Tools for selected objects are there while they can do something.
  const arrangeCommands = [
    ...Object.keys(OBJECT_ORDER_COMMANDS),
    ...Object.keys(OBJECT_ALIGNMENT_COMMANDS),
  ] as ObjectArrangeCommand[];
  const arrangeGroup = el('div', 'hwp-demo-tool-group');
  arrangeGroup.setAttribute('role', 'group');
  arrangeGroup.setAttribute('aria-label', '개체 순서와 맞춤');
  arrangeGroup.hidden = true;
  const arrangeTools = arrangeCommands.map((command) => {
    const item = commandButton(command, DEMO_COMMAND_REGISTRY[command].label, command);
    arrangeGroup.append(item.node, item.description);
    return item.node;
  });
  for (const [groupLabel, tools] of toolGroups) {
    const group = el('div', 'hwp-demo-tool-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', groupLabel);
    for (const [id, label, icon] of tools) {
      const item = commandButton(id, label, icon);
      if (label.length > 7 || /\S{5}/.test(label)) item.node.dataset.wide = '';
      group.append(item.node, item.description);
    }
    primaryTools.append(group);
    // Beside the tool for the properties of an object, so that few other tools make room for it.
    if (groupLabel === '표와 개체') primaryTools.append(arrangeGroup);
  }
  const extra = el('details', 'hwp-demo-menu hwp-demo-extra-tools');
  const extraSummary = el('summary');
  extraSummary.append(createShellIcon(doc, 'more'), el('span', '', '추가 도구'));
  extraSummary.setAttribute('aria-label', '추가 도구');
  const extraPopup = el('div', 'hwp-demo-popup');
  extraPopup.id = `${prefix}-extra-tools`;
  extraSummary.setAttribute('aria-controls', extraPopup.id);
  for (const [id, label, icon] of extraTools) {
    const item = commandButton(id, label, icon);
    extraPopup.append(item.node, item.description);
    listen(item.node, 'click', () => {
      extra.open = false;
    });
  }
  extra.append(extraSummary, extraPopup);
  trackDisclosure(extra, extraSummary, extraPopup);
  const toolStrip = createToolScroller(primaryTools);
  toolbar.append(toolStrip.element, extra);
  formatbar.setAttribute('role', 'group');
  formatbar.setAttribute('aria-label', '글자와 문단 서식');
  const formatGroup = (label: string) => {
    const group = el('div', 'hwp-demo-format-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    formatbar.append(group);
    return group;
  };
  const formatButton = (command: DemoCommand, label: string, icon: ShellIcon) => {
    const item = commandButton(command, label, icon);
    item.node.className = 'hwp-demo-format-tool';
    item.node.children[1].className = 'hwp-demo-sr';
    return item;
  };
  const historyGroup = formatGroup('실행 취소와 다시 실행');
  for (const id of ['undo', 'redo'] as const) {
    const item = formatButton(id, labels.get(id)!, id);
    historyGroup.append(item.node, item.description);
  }
  const language = el('select');
  const fontCommand = commandButton('font-name', '글꼴 선택');
  const font = fontCommand.node;
  font.dataset.role = 'format-font-picker';
  font.setAttribute('aria-haspopup', 'dialog');
  language.setAttribute('aria-label', '글꼴 적용 언어');
  language.title = '대표는 모든 언어, 각 언어는 해당 언어의 글꼴 적용 대상입니다.';
  const representative = el('option', '', '대표');
  representative.value = '';
  language.append(representative);
  for (const [key, label] of Object.entries(fontLanguageLabels)) {
    const option = el('option', '', label);
    option.value = key;
    language.append(option);
  }
  listen(language, 'change', () => {
    selectedFontLanguage = Object.hasOwn(fontLanguageLabels, language.value)
      ? (language.value as CharacterFontLanguage)
      : null;
    update();
  });
  font.setAttribute('aria-label', '현재 글꼴');
  const sizeForm = el('form', 'hwp-demo-size'),
    sizeLabel = el('label', '', '크기 (pt)'),
    size = el('input');
  size.type = 'text';
  size.inputMode = 'decimal';
  size.maxLength = 12;
  size.id = `${prefix}-font-size`;
  sizeLabel.htmlFor = size.id;
  size.setAttribute('aria-label', '글자 크기 (pt)');
  const applySize = el('button', 'hwp-demo-button', '적용');
  applySize.type = 'submit';
  listen(applySize, 'pointerdown', (event) => {
    if ((event as PointerEvent).button === 0 && !applySize.disabled) event.preventDefault();
  });
  const sizeDescription = bindCommand(size, 'set-font-size'),
    applyDescription = bindCommand(applySize, 'set-font-size');
  sizeForm.append(sizeLabel, size, applySize, sizeDescription, applyDescription);
  listen(sizeForm, 'submit', (event) => {
    event.preventDefault();
    if (closed) return;
    const points = fontSizePoints(size.value);
    if (points === null) {
      announce('글자 크기는 0보다 크고 4096 이하인 pt 값으로 소수 둘째 자리까지 입력하세요.');
      return;
    }
    dispatch({ command: 'set-font-size', points });
  });
  formatbar.append(language, font, fontCommand.description, sizeForm);
  const characterGroup = formatGroup('문자 서식');
  const alignmentGroup = formatGroup('문단 정렬');
  for (const [id, label] of [
    ['bold', '굵게'],
    ['italic', '기울임'],
    ['underline', '밑줄'],
    ['strike', '취소선'],
    ['text-color', '글자 색'],
    ['font-name', '언어별 글꼴'],
    ['align-left', '왼쪽 정렬'],
    ['align-center', '가운데 정렬'],
    ['align-right', '오른쪽 정렬'],
    ['align-justify', '양쪽 정렬'],
    ['align-distribute', DEMO_COMMAND_REGISTRY['align-distribute'].label],
    ['align-distribute-space', DEMO_COMMAND_REGISTRY['align-distribute-space'].label],
  ] as const) {
    const item = formatButton(id, label, id === 'font-name' ? 'character-properties' : id);
    const group = id.startsWith('align-') ? alignmentGroup : characterGroup;
    group.append(item.node, item.description);
  }
  const picker = el('div', 'hwp-demo-file-options');
  picker.dataset.role = 'save-options-mount';
  const openUI = createDocumentOpenUI(shell, {
    id: prefix,
    fixtures: options.fixtures,
    getState: options.getState,
    fileConnected: Boolean(options.onOpenFile),
    fixtureConnected: Boolean(options.onOpenFixture),
    onSelected: () => {
      disclosures[0].details.open = false;
      disclosures[0].summary.focus();
    },
    onFile: (file) => invoke(() => options.onOpenFile?.(file)),
    onFixture: (id) => invoke(() => options.onOpenFixture?.(id)),
  });
  const fileActions = el('div', 'hwp-demo-file-actions');
  fileActions.append(openUI.fileAction, openUI.examplesAction);
  titlebar.replaceChildren(openUI.directFileAction, openUI.fileReason, brand, title, frameworkNav);
  disclosures[0].popup.className += ' hwp-demo-file-popup';
  disclosures[0].popup.append(fileActions, picker);
  shell.append(openUI.file);
  const support = el('details', 'hwp-demo-support'),
    supportTitle = el('summary', '', '도구 지원 안내'),
    supportList = el('ul');
  support.append(supportTitle, supportList);
  disclosures[menus.length - 1].popup.className += ' hwp-demo-tools-popup';
  disclosures[menus.length - 1].popup.append(support);
  const workspace = el('main', 'hwp-demo-workspace');
  workspace.id = `${prefix}-workspace`;
  const surfaceMount = options.framework === 'headless' ? null : el('div', 'hwp-demo-surface');
  const headlessMount =
    options.framework === 'headless' ? el('div', 'hwp-demo-headless-controls') : null;
  if (headlessMount) {
    headlessMount.setAttribute('aria-label', '헤드리스 명령 예제');
    workspace.append(headlessMount);
  }
  const ruler = el('div', 'hwp-demo-ruler');
  ruler.dataset.role = 'page-ruler';
  ruler.hidden = true;
  const empty = el(
    'p',
    'hwp-demo-empty',
    options.framework === 'headless'
      ? '문서를 열고 headless 콜백 흐름을 확인하세요.'
      : '파일이나 예제를 열어 문서 편집을 시작하세요.',
  );
  if (surfaceMount) {
    surfaceMount.dataset.role = 'surface-mount';
    surfaceMount.setAttribute('aria-label', '문서 Canvas 호스트');
    workspace.append(ruler, empty, surfaceMount);
  } else workspace.append(empty);
  const tracePanel = el('section', 'hwp-demo-trace'),
    traceTitle = el('h2', '', '콜백 기록'),
    trace = el('ol');
  trace.setAttribute('aria-label', 'Headless 콜백 기록');
  tracePanel.append(traceTitle, trace);
  tracePanel.hidden = options.framework !== 'headless';
  workspace.append(tracePanel);
  const statusbar = el('footer', 'hwp-demo-statusbar'),
    status = el('output'),
    page = el('span'),
    selection = el('span'),
    zoomLabel = el('label', '', '확대'),
    zoom = el('select');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  page.setAttribute('aria-label', '문서 쪽');
  selection.setAttribute('aria-label', '선택 상태');
  zoom.id = `${prefix}-zoom`;
  zoomLabel.htmlFor = zoom.id;
  for (const percent of VIEW_ZOOM_LEVELS) {
    const option = el('option', '', `${percent}%`);
    option.value = String(percent);
    zoom.append(option);
  }
  const zoomDescription = bindCommand(zoom, 'set-zoom');
  listen(zoom, 'change', () => {
    if (closed) return;
    const percent = Number(zoom.value);
    if (isMenuZoomPercent(percent)) dispatch({ command: 'set-zoom', percent });
  });
  statusbar.append(page, selection, status, zoomLabel, zoom, zoomDescription);
  shell.append(titlebar, menuNav, toolbar, formatbar, reason, workspace, statusbar);
  root.append(shell);
  const update = ({ resetFormatDraft = false }: { resetFormatDraft?: boolean } = {}) => {
    if (closed) return;
    const state = options.getState();
    if (closed) return;
    title.textContent = state.title || '문서 편집기';
    status.textContent = state.status;
    page.textContent = state.pageLabel || '쪽 정보 없음';
    selection.textContent = state.selectionLabel || '선택 없음';
    language.value = selectedFontLanguage ?? '';
    language.disabled = state.busy === true;
    font.dataset.language = selectedFontLanguage ?? 'representative';
    const languageValue = selectedFontLanguage
      ? state.fontNames?.[selectedFontLanguage]
      : undefined;
    const names = state.fontNames ? Object.values(state.fontNames) : [];
    const common =
      names.length === 7 &&
      names.every(
        (value) => value.kind === 'single' && value.name === (names[0] as { name?: string }).name,
      )
        ? names[0]
        : undefined;
    const shown = languageValue ?? common;
    font.textContent = shown
      ? shown.kind === 'mixed'
        ? '혼합 글꼴'
        : shown.kind === 'unknown'
          ? '글꼴 정보 미관측'
          : shown.name === null
            ? '원본 이름 미관측'
            : shown.name === ''
              ? '빈 원본 이름'
              : shown.name
      : state.fontNames
        ? names.every((value) => value.kind === 'unknown')
          ? '글꼴 정보 미관측'
          : names.some((value) => value.kind === 'mixed')
            ? '혼합 글꼴'
            : '언어별 글꼴'
        : state.fontName || '글꼴 정보 미관측';
    font.title = state.fontNames
      ? selectionFontNameTooltip(state.fontNames)
      : state.fontNameTitle || '';
    font.setAttribute(
      'aria-label',
      selectedFontLanguage
        ? `현재 ${fontLanguageLabels[selectedFontLanguage]} 글꼴`
        : '언어별 글꼴 요약',
    );
    size.placeholder = state.fontSizeHint || '';
    size.dataset.observation = state.fontSizeStatus || 'unknown';
    // Only an ordinary toolbar draft; never write into the host's input/selection.
    if (resetFormatDraft || (doc.activeElement !== size && doc.activeElement !== applySize))
      size.value = state.fontSizePoints == null ? '' : String(state.fontSizePoints);
    zoom.value = state.zoomPercent == null ? '' : String(state.zoomPercent);
    shell.setAttribute('aria-busy', String(state.busy === true));
    for (const { node, command, description } of availabilityNodes) {
      const value = actionAvailability(state, command, Boolean(options.onAction));
      node.disabled = !value.enabled;
      const label = node.getAttribute('aria-label') || node.textContent || '';
      description.textContent = value.enabled ? '' : value.reason || '현재 사용할 수 없습니다.';
      const shortcut = node.dataset.shortcutLabel;
      const hint = shortcut ? `${label} (${shortcut})` : label;
      node.title = value.enabled ? hint : `${hint} — ${description.textContent}`;
      if (value.pressed !== undefined) node.setAttribute('aria-pressed', String(value.pressed));
      else node.removeAttribute('aria-pressed');
    }
    for (const node of arrangeTools) node.hidden = node.disabled;
    arrangeGroup.hidden = arrangeTools.every((node) => node.hidden);
    toolStrip.update();
    const fontAvailability = actionAvailability(state, 'font-name', Boolean(options.onAction));
    font.title = [
      state.fontNames ? selectionFontNameTooltip(state.fontNames) : state.fontNameTitle || '',
      fontAvailability.enabled ? '' : fontAvailability.reason || '현재 사용할 수 없습니다.',
    ]
      .filter(Boolean)
      .join(' · ');
    for (const { node, percent } of zoomChoices)
      node.setAttribute('aria-pressed', String(percent === (state.zoomPercent ?? 100)));
    supportList.replaceChildren();
    const supportedList = new Set<DemoCommand>();
    for (const { command } of availabilityNodes) {
      if (supportedList.has(command)) continue;
      supportedList.add(command);
      const available = actionAvailability(state, command, Boolean(options.onAction));
      if (!available.enabled)
        supportList.append(el('li', '', `${labels.get(command) || command}: ${available.reason}`));
    }
    supportTitle.textContent = `도구 지원 안내 (${supportList.childElementCount})`;
    openUI.update();
    empty.hidden = Boolean(state.documentLabel); // Placeholder is a sibling, not host content.
  };
  const destroy = () => {
    if (closed) return;
    closed = true;
    openUI.destroy();
    toolStrip.destroy();
    for (const remove of removals.splice(0)) remove();
    shell.remove();
  };
  try {
    update();
  } catch (error) {
    destroy();
    throw error;
  }
  return {
    element: shell,
    frameworkNav,
    surfaceMount,
    rulerMount: surfaceMount ? ruler : null,
    headlessMount,
    saveOptionsMount: picker,
    tableMenu,
    shapeCopyFocusTargets: Object.freeze(shapeCopyFocusTargets),
    objectPropertiesFocusTargets: Object.freeze(objectPropertiesFocusTargets),
    update,
    destroy,
    /** Preserve an available selection; never touch the document/host subtree. */
    setFixtures(entries: readonly DemoFixture[]) {
      if (closed) return;
      openUI.setFixtures(entries);
      update();
    },
    /** Caller passes a bounded, already redacted trace projection from callbacks. */
    setTrace(entries: readonly DemoTraceEntry[]) {
      if (closed) return;
      trace.replaceChildren();
      for (const entry of entries.slice(-100)) {
        const row = el('li');
        row.append(el('strong', '', entry.event), doc.createTextNode(` ${entry.detail}`));
        trace.append(row);
      }
    },
  };
}
