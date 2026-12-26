// 도형 좌표를 독립 작성한 장식 아이콘이다. 외부 코드나 이미지 자산을 사용하지 않는다.
type Part = readonly [keyof SVGElementTagNameMap, Readonly<Record<string, string>>];
const line = (d: string): Part => ['path', { d }];
const paper: Part = [
  'rect',
  { x: '7', y: '4', width: '18', height: '25', rx: '1', fill: 'var(--hwp-icon-paper, white)' },
];
const icons = {
  undo: [line('M12 7 5 13l7 6M5 13h13a9 9 0 0 1 9 9')],
  redo: [line('m20 7 7 6-7 6m7-6H14a9 9 0 0 0-9 9')],
  bold: [line('M10 5v22h8a6 6 0 0 0 0-12h-8m0-10h7a5 5 0 0 1 0 10')],
  italic: [line('M14 5h12M6 27h12M21 5 11 27')],
  underline: [line('M9 5v12a7 7 0 0 0 14 0V5M6 28h20')],
  strike: [line('M23 8c-2-5-15-5-15 2 0 4 5 5 8 6s8 2 8 6c0 7-14 7-17 2M4 16h24')],
  'text-color': [
    line('m8 23 8-19 8 19M11 16h10'),
    ['rect', { x: '5', y: '27', width: '22', height: '3', fill: 'currentColor', stroke: 'none' }],
  ],
  'align-left': [line('M5 6h22M5 12h14M5 18h22M5 24h14')],
  'align-center': [line('M5 6h22M9 12h14M5 18h22M9 24h14')],
  'align-right': [line('M5 6h22M13 12h14M5 18h22M13 24h14')],
  'align-justify': [line('M5 6h22M5 12h22M5 18h22M5 24h14')],
  'align-distribute': [line('M5 6h22M5 12h22M5 18h22M5 24h22M3 28V2m26 0v26')],
  'align-distribute-space': [line('M5 6h22M5 12h22M5 18h22M5 24h22M11 10v16m10-16v16')],
  save: [line('M16 4v17m-6-6 6 6 6-6M6 23v5h20v-5')],
  cut: [
    ['circle', { cx: '8', cy: '23', r: '4' }],
    ['circle', { cx: '24', cy: '23', r: '4' }],
    line('m11 20 13-15M21 20 8 5m6 11 4-4'),
  ],
  copy: [
    ['rect', { x: '5', y: '4', width: '17', height: '23', rx: '1' }],
    [
      'rect',
      { x: '10', y: '8', width: '17', height: '23', rx: '1', fill: 'var(--hwp-icon-paper, white)' },
    ],
    line('M14 13h9m-9 4h9m-9 4h9m-9 4h6'),
  ],
  paste: [
    [
      'rect',
      { x: '6', y: '7', width: '21', height: '23', rx: '2', fill: 'var(--hwp-icon-warm, #f1e0b8)' },
    ],
    [
      'rect',
      { x: '11', y: '3', width: '10', height: '7', rx: '2', fill: 'var(--hwp-icon-paper, white)' },
    ],
    line('M11 15h11m-11 5h11m-11 5h8'),
  ],
  'format-copy': [paper, line('M11 10h9m-9 4h7m-7 4h5m3 8 9-12 3 3-10 11-4 1z')],
  'toggle-marks': [
    line('M5 11h22M5 21h22M11 5v22M21 5v22'),
    ['rect', { x: '2', y: '8', width: '28', height: '16', rx: '1', 'stroke-dasharray': '2 3' }],
  ],
  'toggle-paragraph-marks': [line('M25 7v12H8m5-5-5 5 5 5M6 6h2m4 0h2m4 0h2')],
  'toggle-grid': [
    ['rect', { x: '4', y: '4', width: '24', height: '24' }],
    line('M10 4v24M16 4v24M22 4v24M4 10h24M4 16h24M4 22h24'),
  ],
  'character-properties': [line('m5 26 8-20 8 20M8 20h10M25 7v15m-4-5 4 5 4-5')],
  'paragraph-style': [line('M5 7h12M5 13h8M5 19h8M5 25h12'), line('m17 21 5-13 5 13m-8.5-4h7')],
  'paragraph-properties': [line('M4 6h24M4 11h18M4 16h24M4 21h13m2 4 4 4 6-9')],
  'insert-table': [
    ['rect', { x: '3', y: '5', width: '26', height: '23', rx: '1' }],
    ['rect', { x: '3', y: '5', width: '26', height: '6', fill: 'var(--hwp-icon-accent, #6586ad)' }],
    line('M3 17h26M3 23h26M11 11v17M20 11v17'),
  ],
  'insert-shape': [
    ['rect', { x: '3', y: '4', width: '14', height: '13', rx: '1' }],
    ['circle', { cx: '23', cy: '12', r: '7', fill: 'var(--hwp-icon-paper, white)' }],
    ['path', { d: 'm9 29 9-17 10 17z', fill: 'var(--hwp-icon-accent, #6586ad)' }],
  ],
  'insert-image': [
    [
      'rect',
      { x: '3', y: '5', width: '26', height: '23', rx: '1', fill: 'var(--hwp-icon-soft, #edf3fa)' },
    ],
    ['circle', { cx: '22', cy: '12', r: '3', fill: 'var(--hwp-icon-warm, #f1e0b8)' }],
    line('m5 25 8-10 6 7 4-4 4 7'),
  ],
  'object-properties': [
    ['rect', { x: '6', y: '6', width: '20', height: '20', rx: '1' }],
    ['rect', { x: '3', y: '3', width: '26', height: '26', 'stroke-dasharray': '2 3' }],
    line('m15 21 4 4 8-11'),
  ],
  'object-to-front': [
    ['rect', { x: '4', y: '4', width: '16', height: '16', rx: '1' }],
    [
      'rect',
      {
        x: '12',
        y: '12',
        width: '16',
        height: '16',
        rx: '1',
        fill: 'var(--hwp-icon-accent, #6586ad)',
      },
    ],
  ],
  'object-to-back': [
    [
      'rect',
      {
        x: '4',
        y: '4',
        width: '16',
        height: '16',
        rx: '1',
        fill: 'var(--hwp-icon-accent, #6586ad)',
      },
    ],
    [
      'rect',
      {
        x: '12',
        y: '12',
        width: '16',
        height: '16',
        rx: '1',
        fill: 'var(--hwp-icon-paper, white)',
      },
    ],
  ],
  'object-forward': [
    ['rect', { x: '4', y: '13', width: '15', height: '15', rx: '1' }],
    line('M25 26V6m-4 5 4-5 4 5'),
  ],
  'object-backward': [
    ['rect', { x: '4', y: '4', width: '15', height: '15', rx: '1' }],
    line('M25 6v20m-4-5 4 5 4-5'),
  ],
  'objects-left': [line('M5 4v24M9 8h18v6H9zM9 18h10v6H9z')],
  'objects-center': [line('M16 4v4m0 6v4m0 6v4M7 8h18v6H7zM11 18h10v6H11z')],
  'objects-right': [line('M27 4v24M5 8h18v6H5zM13 18h10v6H13z')],
  'objects-top': [line('M4 5h24M8 9h6v18H8zM18 9h6v10h-6z')],
  'objects-middle': [line('M4 16h4m6 0h4m6 0h4M8 7h6v18H8zM18 11h6v10h-6z')],
  'objects-bottom': [line('M4 27h24M8 5h6v18H8zM18 13h6v10h-6z')],
  'objects-same-width': [line('M7 6h18v6H7zM7 20h18v6H7zM7 16h18M10 14l-3 2 3 2M22 14l3 2-3 2')],
  'objects-same-height': [line('M6 7h6v18H6zM20 7h6v18h-6zM16 7v18M14 10l2-3 2 3M14 22l2 3 2-3')],
  'objects-same-size': [line('M4 9h10v14H4zM18 9h10v14H18zM15 14h2M15 18h2')],
  'insert-symbol': [
    line(
      'M10 27H4v-4c5-2 4-6 1-9-4-6 1-11 6-11m11 24h6v-4c-5-2-4-6-1-9 4-6-1-11-6-11M11 3h10M4 6l24 21M4 27 28 6',
    ),
  ],
  'insert-link': [
    ['circle', { cx: '13', cy: '12', r: '9' }],
    line(
      'M4 12h18M13 3c-6 5-6 13 0 18m0-18c6 5 6 13 0 18m5-1 4-4c5-4 10 2 6 6l-4 4c-4 4-10-2-6-6m1 3 7-5',
    ),
  ],
  'delete-note': [paper, line('M10 14h12')],
  'insert-footnote': [paper, line('M11 9h10m-10 4h10m-10 4h10M9 23h14m-12 3h8m-8-5 2-2v5')],
  'insert-endnote': [paper, line('M11 9h10m-10 4h10m-10 4h10M9 23h14m-11 3h8m-5-6v6m-2-6h4')],
  'insert-header': [
    paper,
    ['rect', { x: '10', y: '7', width: '12', height: '4', fill: 'var(--hwp-icon-warm, #f1e0b8)' }],
    line('M11 16h10m-10 4h10m-10 4h8'),
  ],
  'insert-footer': [
    paper,
    ['rect', { x: '10', y: '22', width: '12', height: '4', fill: 'var(--hwp-icon-warm, #f1e0b8)' }],
    line('M11 9h10m-10 4h10m-10 4h8'),
  ],
  find: [
    line('M3 21 7 8h5l2 11m4 0 2-11h5l4 13M8 8V5h4v3m8 0V5h4v3M14 17h4'),
    ['circle', { cx: '9', cy: '22', r: '6', fill: 'var(--hwp-icon-soft, #edf3fa)' }],
    ['circle', { cx: '23', cy: '22', r: '6', fill: 'var(--hwp-icon-soft, #edf3fa)' }],
    line('M6 22a3 3 0 0 1 3-3m11 3a3 3 0 0 1 3-3'),
  ],
  'insert-chart': [
    line('M4 4v24h25'),
    ['rect', { x: '8', y: '17', width: '4', height: '8' }],
    [
      'rect',
      { x: '16', y: '12', width: '4', height: '13', fill: 'var(--hwp-icon-accent, #6586ad)' },
    ],
    ['rect', { x: '24', y: '7', width: '4', height: '18' }],
  ],
  'edit-equation': [line('M5 5h21M5 27h21M24 5 12 16l12 11M5 21l4 5 5-13h12')],
  more: [
    ['circle', { cx: '7', cy: '16', r: '1.6', fill: 'currentColor' }],
    ['circle', { cx: '16', cy: '16', r: '1.6', fill: 'currentColor' }],
    ['circle', { cx: '25', cy: '16', r: '1.6', fill: 'currentColor' }],
  ],
} as const satisfies Readonly<Record<string, readonly Part[]>>;
export type ShellIcon = keyof typeof icons;

export function createShellIcon(doc: Document, name: ShellIcon): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({
    viewBox: '0 0 32 32',
    width: '28',
    height: '28',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  }))
    svg.setAttribute(key, value);
  svg.setAttribute('class', 'hwp-demo-symbol');
  svg.dataset.icon = name;
  for (const [tag, attributes] of icons[name]) {
    const child = doc.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) child.setAttribute(key, value);
    svg.append(child);
  }
  return svg;
}
