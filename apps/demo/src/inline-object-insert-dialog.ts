import {
  checkedHwp5ChartCreateOptions,
  HWP5_COMBO_CHART_CREATE_PROFILE,
  type Hwp5ChartCreateOptions,
} from '../../../js/hwp5-chart-create.mjs';
import {
  HWP5_CHART_CREATE_PROFILE,
  HWP5_LINE_CHART_CREATE_PROFILE,
  HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE,
  HWP5_COLUMN_3D_CHART_CREATE_PROFILE,
  HWP5_BAR_3D_CHART_CREATE_PROFILE,
  HWP5_PIE_CHART_CREATE_PROFILE,
  hwp5ChartCreateOfPieType,
  HWP5_PIE_OF_PIE_CHART_CREATE_PROFILE,
  HWP5_BAR_OF_PIE_CHART_CREATE_PROFILE,
  HWP5_PIE_3D_CHART_CREATE_PROFILE,
  HWP5_DOUGHNUT_CHART_CREATE_PROFILE,
  HWP5_AREA_CHART_CREATE_PROFILE,
  HWP5_LINE_3D_CHART_CREATE_PROFILE,
  HWP5_AREA_3D_CHART_CREATE_PROFILE,
  hwp5ChartCreateSurfaceProfile,
  hwp5ChartCreateGroupedProfile,
  HWP5_PERCENT_STACKED_COLUMN_CHART_CREATE_PROFILE,
  HWP5_PERCENT_STACKED_BAR_CHART_CREATE_PROFILE,
  HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE,
  HWP5_STACKED_BAR_CHART_CREATE_PROFILE,
  HWP5_SURFACE_CHART_CREATE_PROFILE,
  HWP5_SURFACE_3D_CHART_CREATE_PROFILE,
  HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE,
  HWP5_SURFACE_3D_WIREFRAME_CHART_CREATE_PROFILE,
  HWP5_SCATTER_CHART_CREATE_PROFILE,
  hwp5ChartCreateScatterStyle,
  hwp5ChartCreateRadarStyle,
  HWP5_RADAR_STANDARD_CHART_CREATE_PROFILE,
  HWP5_RADAR_MARKER_CHART_CREATE_PROFILE,
  HWP5_RADAR_FILLED_CHART_CREATE_PROFILE,
  HWP5_SCATTER_LINE_CHART_CREATE_PROFILE,
  HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE,
  HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE,
  HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE,
  HWP5_BUBBLE_CHART_CREATE_PROFILE,
  HWP5_STOCK_HLC_CHART_CREATE_PROFILE,
  HWP5_STOCK_OHLC_CHART_CREATE_PROFILE,
  hwp5ChartCreateKind,
  supportsHwp5ChartCreateProfile,
} from '../../../js/hwp5-chart-create-profiles.mjs';
import { hwp5ChartRasterSize } from './hwp5-chart-raster-size.mjs';
import type { ChartRasterPayload } from './hwp5-chart-create-input-lane.ts';
import { checkedHwp5EquationInsertOptions } from '../../../js/hwp5-equation-insert.mjs';
import { createChartTypeOptions } from './inline-object-insert-chart-type-options.ts';
import { createInlineObjectInsertDataGrid } from './inline-object-insert-data-grid.ts';
import { createCellSizeUnitDraft, formatCellSize, parseCellSize } from './table-cell-size-units.ts';
import type {
  InlineObjectKind,
  EquationInsertOptions,
  ChartCreateOptions,
} from '../../../packages/core/src/commands/inline-object-insert.ts';
import {
  checkedEquationInsertOptions,
  checkedChartCreateOptions,
  checkedHwpxChartCreateTitle,
} from '../../../js/hwpx-inline-object-insert.mjs';

/** 문서 모델이 아닌, 삽입 요청 한 건의 임시 입력 폼입니다. */
export function createInlineObjectInsertDialog(
  root: HTMLElement,
  kind: InlineObjectKind,
  callbacks: {
    onInsert(options: EquationInsertOptions | ChartCreateOptions | Hwp5ChartCreateOptions): void;
    onPreview?(options: Hwp5ChartCreateOptions): void;
    onDraftChange?(): void;
    onDismiss(): void;
    chartCreateProfileVersion?: unknown;
    chartCreateComboVersion?: unknown;
    chartCreateTitleVersion?: unknown;
    format?: string;
    cellWidth?: number;
    chartCell?: { width: number };
    equationCell?: { width: number };
    /** The box that a script needs, in HWPUNIT with the baseline in percent. */
    equationBox?(input: { script: string; font: string; baseUnit: number }): Promise<{
      readonly width: number;
      readonly height: number;
      readonly baseLine: number;
    } | null>;
    /** The caret stands in the text of a box, a header or a note. */
    apart?: { readonly height: number };
  },
) {
  const doc = root.ownerDocument,
    dialog = doc.createElement('dialog');
  const chart = kind === 'chart';
  const hwp5 = callbacks.format === 'hwp5',
    hwp5Chart = hwp5 && chart;
  const titleChart = chart && (hwp5 || callbacks.format === 'hwpx');
  const hwp5Profiles = [
    [HWP5_CHART_CREATE_PROFILE, '기본 막대 차트'],
    [HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE, '세로 누적 막대 차트'],
    [HWP5_STACKED_BAR_CHART_CREATE_PROFILE, '가로 누적 막대 차트'],
    [HWP5_PERCENT_STACKED_COLUMN_CHART_CREATE_PROFILE, '세로 100% 누적 막대 차트'],
    [HWP5_PERCENT_STACKED_BAR_CHART_CREATE_PROFILE, '가로 100% 누적 막대 차트'],
    [HWP5_LINE_CHART_CREATE_PROFILE, '기본 선 차트'],
    ['spec24-registered-png-presentation-stacked-line-v1', '누적 꺾은선 차트'],
    ['spec24-registered-png-presentation-percent-stacked-line-v1', '100% 누적 꺾은선 차트'],
    [HWP5_LINE_3D_CHART_CREATE_PROFILE, '3D 꺾은선 차트'],
    ['spec24-registered-png-presentation-stacked-line-3d-v1', '3D 누적 꺾은선 차트'],
    ['spec24-registered-png-presentation-percent-stacked-line-3d-v1', '3D 100% 누적 꺾은선 차트'],
    [HWP5_AREA_3D_CHART_CREATE_PROFILE, '3D 영역 차트'],
    ['spec24-registered-png-presentation-stacked-area-3d-v1', '3D 누적 영역 차트'],
    ['spec24-registered-png-presentation-percent-stacked-area-3d-v1', '3D 100% 누적 영역 차트'],
    [HWP5_SURFACE_CHART_CREATE_PROFILE, '평면 표면형 차트'],
    [HWP5_SURFACE_3D_CHART_CREATE_PROFILE, '3D 표면형 차트'],
    [HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE, '평면 표면형 차트 (등고선)'],
    [HWP5_SURFACE_3D_WIREFRAME_CHART_CREATE_PROFILE, '3D 표면형 차트 (격자선)'],
    [HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE, '가로 묶은 막대 차트'],
    [HWP5_COLUMN_3D_CHART_CREATE_PROFILE, '3D 묶은 막대 차트 (세로)'],
    ['spec24-registered-png-presentation-stacked-column-3d-v1', '3D 누적 막대 차트 (세로)'],
    [
      'spec24-registered-png-presentation-percent-stacked-column-3d-v1',
      '3D 100% 누적 막대 차트 (세로)',
    ],
    [HWP5_BAR_3D_CHART_CREATE_PROFILE, '3D 묶은 막대 차트 (가로)'],
    ['spec24-registered-png-presentation-stacked-bar-3d-v1', '3D 누적 막대 차트 (가로)'],
    [
      'spec24-registered-png-presentation-percent-stacked-bar-3d-v1',
      '3D 100% 누적 막대 차트 (가로)',
    ],
    [HWP5_PIE_CHART_CREATE_PROFILE, '기본 원형 차트'],
    [HWP5_PIE_OF_PIE_CHART_CREATE_PROFILE, '분할 원형 차트 (보조 원형)'],
    [HWP5_BAR_OF_PIE_CHART_CREATE_PROFILE, '분할 원형 차트 (보조 막대)'],
    [HWP5_PIE_3D_CHART_CREATE_PROFILE, '3D 원형 차트'],
    [HWP5_DOUGHNUT_CHART_CREATE_PROFILE, '기본 도넛 차트'],
    [HWP5_AREA_CHART_CREATE_PROFILE, '기본 영역 차트'],
    ['spec24-registered-png-presentation-stacked-area-v1', '누적 영역 차트'],
    ['spec24-registered-png-presentation-percent-stacked-area-v1', '100% 누적 영역 차트'],
    [HWP5_SCATTER_CHART_CREATE_PROFILE, '기본 분산형 차트'],
    [HWP5_RADAR_STANDARD_CHART_CREATE_PROFILE, '방사형 차트 (기본)'],
    [HWP5_RADAR_MARKER_CHART_CREATE_PROFILE, '방사형 차트 (표식)'],
    [HWP5_RADAR_FILLED_CHART_CREATE_PROFILE, '방사형 차트 (채움)'],
    [HWP5_SCATTER_LINE_CHART_CREATE_PROFILE, '분산형 차트 (직선)'],
    [HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE, '분산형 차트 (직선과 표식)'],
    [HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE, '분산형 차트 (곡선)'],
    [HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE, '분산형 차트 (곡선과 표식)'],
    [HWP5_BUBBLE_CHART_CREATE_PROFILE, '기본 버블 차트'],
    [HWP5_STOCK_HLC_CHART_CREATE_PROFILE, '주식형 (고가·저가·종가)'],
    [HWP5_STOCK_OHLC_CHART_CREATE_PROFILE, '주식형 (시가·고가·저가·종가)'],
  ] as const;
  const availableHwp5Profiles = hwp5Profiles.filter(([profile]) =>
    supportsHwp5ChartCreateProfile(callbacks.chartCreateProfileVersion, profile),
  );
  let busy = false,
    unavailable = false,
    previewBusy = false;
  dialog.className = 'inline-object-insert-dialog';
  const heading = doc.createElement('h2');
  heading.id = 'inline-object-insert-heading';
  heading.textContent = chart ? '새 차트 만들기' : '새 수식 삽입';
  dialog.setAttribute('aria-labelledby', heading.id);
  const scope = doc.createElement('p');
  scope.id = 'inline-object-insert-scope';
  scope.className = 'inline-object-insert-scope';
  const equationCell = hwp5 && !chart ? callbacks.equationCell : undefined;
  const chartCell = hwp5Chart ? callbacks.chartCell : undefined;
  const added = chart ? '차트를' : '수식을';
  scope.textContent = callbacks.apart
    ? `글상자나 머리말, 각주의 커서 위치에 글자처럼 ${added} 넣습니다.`
    : chartCell
      ? '표 셀의 커서 위치에 글자처럼 차트를 삽입합니다. 차트 높이에 따라 행이 늘어납니다.'
      : equationCell
        ? '표 셀의 커서 위치에 글자처럼 수식을 삽입합니다. 수식 높이에 따라 행이 늘어납니다.'
        : hwp5Chart
          ? 'HWP5 일반 본문 커서에 선택한 종류의 차트를 만듭니다. 외부 프로그램의 표시 호환성은 아직 확인되지 않았습니다.'
          : hwp5
            ? 'HWP5 일반 본문 커서에 수식을 삽입합니다. 검정색과 일반 모드를 기본값으로 사용합니다. 저장 호환성은 후속 검증 대상입니다.'
            : 'HWPX 본문이나 표 셀에서 커서가 있는 위치에 삽입합니다. 글자를 선택한 경우에는 먼저 선택을 해제하세요.';
  dialog.setAttribute('aria-describedby', scope.id);
  const form = doc.createElement('form');
  form.noValidate = true;
  const status = doc.createElement('p');
  const fields = new Map<string, HTMLInputElement | HTMLTextAreaElement>();
  function section(title: string) {
    const group = doc.createElement('fieldset'),
      legend = doc.createElement('legend');
    legend.textContent = title;
    group.append(legend);
    form.append(group);
    return group;
  }
  function field(
    group: HTMLElement,
    name: string,
    labelText: string,
    value: string,
    multiline = false,
    hint = '',
  ) {
    const label = doc.createElement('label'),
      caption = doc.createElement('span');
    const input = multiline ? doc.createElement('textarea') : doc.createElement('input');
    caption.textContent = labelText;
    input.name = name;
    input.value = value;
    input.id = 'inline-object-insert-' + name;
    label.htmlFor = input.id;
    input.required = name !== 'script';
    if (['width', 'height', 'baseUnit'].includes(name)) input.inputMode = 'decimal';
    if (name === 'baseLine') input.inputMode = 'numeric';
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      if (!busy && !unavailable) status.textContent = '';
    });
    label.append(caption, input);
    if (hint) {
      const help = doc.createElement('small');
      help.id = input.id + '-help';
      help.textContent = hint;
      input.setAttribute('aria-describedby', help.id);
      label.append(help);
    }
    fields.set(name, input);
    group.append(label);
    return input;
  }
  const data = section(chart ? '차트 데이터' : '수식 내용');
  let profileChoice: HTMLSelectElement | undefined;
  let comboChoice: HTMLOptionElement | undefined;
  let hwp5ComboAvailable = callbacks.chartCreateComboVersion === 1;
  if (hwp5Chart) {
    const label = doc.createElement('label');
    label.textContent = '차트 종류';
    profileChoice = doc.createElement('select');
    profileChoice.setAttribute('aria-label', 'HWP5 차트 생성 방식');
    for (const [value, text] of [['', '생성 방식을 선택하세요'], ...availableHwp5Profiles]) {
      const option = doc.createElement('option');
      option.value = value;
      option.textContent = text;
      profileChoice.append(option);
    }
    comboChoice = doc.createElement('option');
    comboChoice.value = HWP5_COMBO_CHART_CREATE_PROFILE;
    comboChoice.textContent = '조합 · 세로 막대 및 꺾은선';
    if (hwp5ComboAvailable) profileChoice.append(comboChoice);
    label.append(profileChoice);
    data.append(label);
  }
  let titleVersion = callbacks.chartCreateTitleVersion;
  let titleComposing = false;
  const titleAvailable = () => titleChart && titleVersion === 1;
  const titleInput = titleChart ? field(data, 'title', '차트 제목 (선택)', '', true) : undefined;
  if (titleInput) {
    (titleInput as HTMLTextAreaElement).rows = 1;
    titleInput.required = false;
    titleInput.setAttribute('aria-label', '차트 제목 (선택)');
    titleInput.addEventListener('compositionstart', () => {
      titleComposing = true;
      updateEnabled();
    });
    titleInput.addEventListener('compositionend', () => {
      titleComposing = false;
      updateEnabled();
    });
  }
  let grid: ReturnType<typeof createInlineObjectInsertDataGrid> | undefined;
  let chartTypes: ReturnType<typeof createChartTypeOptions> | undefined;
  if (chart) {
    if (!hwp5Chart) {
      chartTypes = createChartTypeOptions(data, (profile) => {
        grid?.setProfile(profile);
        if (!busy && !unavailable) status.textContent = '';
      });
      chartTypes.setProfileVersion(callbacks.chartCreateProfileVersion);
      chartTypes.setComboVersion(callbacks.chartCreateComboVersion);
    }
    grid = createInlineObjectInsertDataGrid(
      data,
      () => {
        if (!busy && !unavailable) status.textContent = '';
      },
      {
        hwp5: hwp5Chart,
        multipleRings: supportsHwp5ChartCreateProfile(
          callbacks.chartCreateProfileVersion,
          HWP5_DOUGHNUT_CHART_CREATE_PROFILE,
          2,
        ),
      },
    );
  } else {
    field(
      data,
      'script',
      '수식 스크립트',
      'a + b',
      true,
      '예: x over y. 빈 수식도 삽입할 수 있습니다. 수식의 크기를 자동 계산하지 않습니다.',
    );
  }
  const selectedHwp5Profile = () =>
    hwp5ComboAvailable && profileChoice?.value === HWP5_COMBO_CHART_CREATE_PROFILE
      ? HWP5_COMBO_CHART_CREATE_PROFILE
      : availableHwp5Profiles.find(([profile]) => profile === profileChoice?.value)?.[0];
  const hwp5GridProfile = () => {
    const profile = selectedHwp5Profile();
    if (!profile) return undefined;
    if (profile === HWP5_COMBO_CHART_CREATE_PROFILE) return 'combo' as const;
    const grouped = hwp5ChartCreateGroupedProfile(profile);
    if (grouped) return grouped;
    const surface = hwp5ChartCreateSurfaceProfile(profile);
    if (surface) return surface;
    const kind = hwp5ChartCreateKind(profile);
    const of_pie_type = hwp5ChartCreateOfPieType(profile);
    if (of_pie_type) return { kind: 'ofPieChart', of_pie_type } as const;
    if (kind === 'stockChart')
      return {
        kind,
        stock_layout:
          profile === HWP5_STOCK_OHLC_CHART_CREATE_PROFILE ? 'openHighLowClose' : 'highLowClose',
      } as const;
    if (kind === 'bubbleChart') return { kind } as const;
    const radar_style = hwp5ChartCreateRadarStyle(profile);
    if (radar_style) return { kind: 'radarChart', radar_style } as const;
    const scatter_style = hwp5ChartCreateScatterStyle(profile);
    if (scatter_style) return { kind: 'scatterChart', scatter_style } as const;
    if (kind === 'areaChart' || kind === 'line3DChart' || kind === 'area3DChart')
      return { kind, grouping: 'standard' } as const;
    if (kind === 'pieChart' || kind === 'pie3DChart' || kind === 'doughnutChart')
      return { kind } as const;
    return undefined;
  };
  const size = section('크기');
  size.className = 'inline-object-insert-size';
  const cellWidth = chart && callbacks.format === 'hwpx' ? callbacks.cellWidth : chartCell?.width;
  // A chart of 5:3 that fits in the height of the box or the header.
  const boxWidth = callbacks.apart ? Math.round((callbacks.apart.height * 5) / 3) : 20000;
  const chartWidth = Math.min(20000, boxWidth, cellWidth ?? 20000);
  // A narrow HWP5 cell starts with the ordinary 5:3 chart, not a tall one.
  const chartHeight = Math.max(
    chartCell || callbacks.apart ? 1 : 6000,
    Math.round((chartWidth * 3) / 5),
  );
  const sizeDraft = createCellSizeUnitDraft({
    width: chart ? chartWidth : Math.min(6000, equationCell?.width ?? 6000),
    height: chart ? chartHeight : 2000,
  });
  const baseDraft = createCellSizeUnitDraft({ width: 1000, height: 1000 });
  baseDraft.changeUnit('pt');
  field(size, 'width', '너비 (mm)', sizeDraft.read().width);
  field(size, 'height', '높이 (mm)', sizeDraft.read().height);
  const sizeHelp = doc.createElement('small');
  const lineWidth = equationCell?.width ?? cellWidth;
  sizeHelp.textContent =
    lineWidth === undefined
      ? 'mm 단위로 소수 둘째 자리까지 입력하세요.'
      : callbacks.apart
        ? `글 너비는 ${formatCellSize(lineWidth, 'mm')} mm입니다.`
        : `이 줄에 남은 너비는 ${formatCellSize(lineWidth, 'mm')} mm입니다. ${chart ? '차트' : '수식'} 높이에 따라 행이 늘어날 수 있습니다.`;
  size.append(sizeHelp);
  if (!chart) {
    const advanced = doc.createElement('details'),
      summary = doc.createElement('summary');
    summary.textContent = '고급 설정';
    advanced.append(summary);
    form.append(advanced);
    field(advanced, 'baseLine', '기준선', '85');
    field(advanced, 'baseUnit', '기본 글자 크기 (pt)', baseDraft.read().width);
    field(advanced, 'version', '수식 버전', 'Equation Version 60');
    field(advanced, 'font', '글꼴', 'HYhwpEQ');
    if (hwp5) {
      const color = field(advanced, 'colorRgb', '수식 색상', '#000000');
      if (color.tagName === 'INPUT') (color as HTMLInputElement).type = 'color';
      if (!equationCell) {
        const line = field(advanced, 'lineMode', '줄 모드', '');
        if (line.tagName === 'INPUT') {
          (line as HTMLInputElement).type = 'checkbox';
          line.required = false;
        }
      }
    }
  }
  status.className = 'inline-object-insert-status';
  status.id = 'inline-object-insert-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const actions = doc.createElement('div');
  actions.className = 'inline-object-insert-actions';
  const submit = doc.createElement('button');
  submit.type = 'submit';
  const actionText = chart ? '차트 만들기' : '수식 삽입';
  submit.textContent = actionText;
  submit.className = 'inline-object-insert-primary';
  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.textContent = '취소';
  const dismiss = () => {
    if (!busy) callbacks.onDismiss();
  };
  cancel.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    dismiss();
  });
  const value = (name: string) => fields.get(name)!.value;
  function invalid(name: string, message: string): never {
    const input = fields.get(name)!;
    input.setAttribute('aria-invalid', 'true');
    const details = input.closest('details');
    if (details) details.open = true;
    input.focus();
    throw Error(message);
  }
  function baseline() {
    const raw = value('baseLine').trim(),
      n = Number(raw);
    if (
      !(hwp5 ? /^-?\d+$/ : /^\d+$/).test(raw) ||
      !Number.isSafeInteger(n) ||
      n < (hwp5 ? -32768 : 0) ||
      n > (hwp5 ? 32767 : 4294967295)
    )
      invalid(
        'baseLine',
        hwp5
          ? '기준선은 -32,768~32,767의 정수로 입력하세요.'
          : '기준선은 0~4,294,967,295의 정수로 입력하세요.',
      );
    return n;
  }
  function dimension(name: 'width' | 'height' | 'baseUnit') {
    const raw = value(name).trim(),
      unit = name === 'baseUnit' ? 'pt' : 'mm',
      parsed = parseCellSize(raw, unit);
    if (parsed === null || parsed < 1 || parsed > 2147483647)
      invalid(
        name,
        `크기는 0보다 큰 ${unit} 값으로 소수 둘째 자리까지 입력하세요. 허용 범위보다 큰 값은 사용할 수 없습니다.`,
      );
    const draft = name === 'baseUnit' ? baseDraft : sizeDraft;
    const axis = name === 'height' ? 'height' : 'width';
    draft.edit(axis, raw);
    const points = draft.points();
    return parseCellSize(axis === 'width' ? points.widthPoints : points.heightPoints, 'pt')!;
  }
  function collect() {
    const size = { width: dimension('width'), height: dimension('height') };
    if (equationCell && size.width > equationCell.width)
      invalid(
        'width',
        `수식 너비를 ${formatCellSize(equationCell.width, 'mm')} mm 이하로 입력하세요.`,
      );
    if (cellWidth !== undefined && size.width > cellWidth)
      invalid(
        'width',
        `차트 너비를 ${callbacks.apart ? '글' : '셀 안쪽'} 너비(${formatCellSize(cellWidth, 'mm')} mm) 이하로 입력하세요.`,
      );
    let options: EquationInsertOptions | ChartCreateOptions | Hwp5ChartCreateOptions;
    if (chart) {
      const profile = hwp5Chart ? hwp5GridProfile() : chartTypes?.read();
      let title = titleAvailable() ? titleInput?.value : undefined;
      if (title) {
        try {
          title = checkedHwpxChartCreateTitle(title);
        } catch {
          invalid('title', '차트 제목은 줄바꿈이나 탭 없이 128자, UTF-8 512바이트까지 입력하세요.');
        }
      }
      const data = grid!.collect();
      try {
        options = checkedChartCreateOptions({
          ...size,
          ...data,
          ...(profile && profile !== 'combo' ? { chart: profile } : {}),
          ...(!hwp5Chart && title ? { title } : {}),
        });
      } catch (error) {
        const message = (error as Error).message;
        grid!.focus();
        throw Error(
          message === 'InvalidChartCombination'
            ? '세로 막대 계열과 꺾은선 계열을 각각 하나 이상 순서대로 입력하세요.'
            : message === 'InvalidChartCombinationBounds'
              ? '오른쪽 값 축의 최솟값은 최댓값보다 작아야 하며 모든 꺾은선 값이 범위 안에 있어야 합니다.'
              : message === 'InvalidChartStockValues'
                ? '주가 값은 저가 ≤ 시가·종가 ≤ 고가 순서를 지켜야 합니다.'
                : message === 'InvalidChartNumber'
                  ? '숫자를 확인하세요. 원형 값과 버블 크기는 0 이상이어야 합니다.'
                  : '범주·계열 이름과 데이터 크기를 확인하세요. 이름은 UTF-8 4,096바이트 이하이며 차트별 배열 크기와 역할이 일치해야 합니다.',
        );
      }
      if (hwp5Chart) {
        const profile = selectedHwp5Profile();
        if (!profile) throw Error('HWP5 차트 생성 방식을 선택하세요.');
        try {
          options = checkedHwp5ChartCreateOptions({
            ...size,
            ...data,
            profile,
            ...(title ? { title } : {}),
            preview: hwp5ChartRasterSize(size, !!chartCell),
          });
        } catch (error) {
          if ((error as Error).message === 'InvalidChartRadarCategoryCount') {
            grid!.focus();
            throw Error('방사형 차트는 범주가 세 개 이상 필요합니다.');
          }
          if ((error as Error).message === 'InvalidChartScatterPointCount') {
            grid!.focus();
            throw Error('표식 없는 분산형 차트는 계열마다 점이 두 개 이상 필요합니다.');
          }
          throw error;
        }
      }
    } else {
      const input = {
        ...size,
        script: value('script'),
        baseLine: baseline(),
        baseUnit: dimension('baseUnit'),
        version: value('version'),
        font: value('font'),
      };
      try {
        options = hwp5
          ? checkedHwp5EquationInsertOptions({
              ...input,
              colorRgb: Number.parseInt(value('colorRgb').slice(1), 16),
              lineMode: equationCell ? false : (fields.get('lineMode') as HTMLInputElement).checked,
            })
          : checkedEquationInsertOptions(input);
      } catch {
        invalid(
          'script',
          '수식과 세부 설정의 문자를 확인하세요. 수식은 UTF-8 1MB, 버전과 글꼴은 각각 128바이트까지 입력할 수 있습니다.',
        );
      }
    }
    return options!;
  }
  const showError = (error: unknown) => {
    const message = (error as Error).message;
    status.textContent =
      message === 'InvalidChartAreaCategoryCount'
        ? '영역 차트에는 범주가 두 개 이상 필요합니다.'
        : message;
  };
  // The size follows the script until somebody writes one.
  const sized = ['width', 'height', 'baseLine'],
    written = new Set<string>();
  let fitted = '',
    fitting = 0;
  const fitKey = () => ['script', 'font', 'baseUnit'].map((name) => value(name)).join('\n');
  const mayFit = () =>
    !chart && !!callbacks.equationBox && !written.has('width') && !written.has('height');
  async function fitEquation() {
    const key = fitKey(),
      baseUnit = parseCellSize(value('baseUnit').trim(), 'pt');
    if (!mayFit() || key === fitted || !value('script').trim() || !baseUnit) return;
    fitted = key;
    const box = await callbacks.equationBox!({
      script: value('script'),
      font: value('font'),
      baseUnit,
    }).catch(() => null);
    if (!box || !mayFit() || key !== fitKey() || unavailable) return;
    const width = Math.min(box.width, lineWidth ?? box.width);
    fields.get('width')!.value = formatCellSize(width, 'mm');
    fields.get('height')!.value = formatCellSize(box.height, 'mm');
    if (!written.has('baseLine')) fields.get('baseLine')!.value = String(box.baseLine);
  }
  if (!chart && callbacks.equationBox)
    form.addEventListener('input', (event) => {
      const name = [...fields].find(([, input]) => input === event.target)?.[0];
      if (name && sized.includes(name)) written.add(name);
      doc.defaultView!.clearTimeout(fitting);
      fitting = doc.defaultView!.setTimeout(() => void fitEquation(), 200);
    });
  let awaited = false;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy || previewBusy || unavailable || (titleAvailable() && titleComposing)) return;
    if (awaited) return;
    if (mayFit() && fitKey() !== fitted) {
      // The script went in just before Enter.
      awaited = true;
      void fitEquation().finally(() => {
        awaited = false;
        if (dialog.isConnected) form.requestSubmit();
      });
      return;
    }
    try {
      const options = collect();
      callbacks.onInsert(options);
    } catch (error) {
      const message = (error as Error).message;
      status.textContent =
        message === 'ChartCreateProfileUnavailable'
          ? '현재 엔진은 선택한 차트 종류 생성을 지원하지 않습니다. 기본 막대 차트를 선택하거나 엔진 연결을 확인하세요.'
          : message;
    }
  });
  const previewButton = hwp5Chart && callbacks.onPreview ? doc.createElement('button') : undefined;
  const previewSlot = hwp5Chart ? doc.createElement('figure') : undefined;
  let previewURL: string | undefined;
  const clearPreview = () => {
    if (previewURL) doc.defaultView?.URL.revokeObjectURL(previewURL);
    previewURL = undefined;
    previewSlot?.replaceChildren();
  };
  const updateEnabled = () => {
    const blocked = busy || previewBusy || unavailable;
    const chosen = !hwp5Chart || selectedHwp5Profile() !== undefined;
    submit.disabled = blocked || !chosen || (titleAvailable() && titleComposing);
    if (previewButton) previewButton.disabled = submit.disabled;
    if (profileChoice) profileChoice.disabled = blocked;
    cancel.disabled = busy;
    for (const input of fields.values()) input.disabled = blocked;
    if (titleInput) {
      titleInput.disabled = blocked || !titleAvailable();
      if (titleInput.parentElement) titleInput.parentElement.hidden = !titleAvailable();
    }
    grid?.setDisabled(blocked);
    chartTypes?.setDisabled(blocked);
  };
  if (previewButton) {
    previewButton.type = 'button';
    previewButton.textContent = '미리보기';
    previewButton.addEventListener('click', () => {
      if (previewButton.disabled) return;
      try {
        callbacks.onPreview!(collect() as Hwp5ChartCreateOptions);
      } catch (error) {
        showError(error);
      }
    });
    actions.append(previewButton);
  }
  profileChoice?.addEventListener('change', () => {
    grid?.setProfile(hwp5GridProfile());
    clearPreview();
    callbacks.onDraftChange?.();
    updateEnabled();
  });
  form.addEventListener('input', () => {
    clearPreview();
    callbacks.onDraftChange?.();
  });
  if (previewSlot) form.append(previewSlot);
  if (profileChoice && availableHwp5Profiles.length) {
    // 막대 차트가 골라진 채 열어 바로 넣을 수 있게 합니다.
    profileChoice.value = availableHwp5Profiles[0]![0];
    grid?.setProfile(hwp5GridProfile());
  }
  updateEnabled();
  actions.append(cancel, submit);
  form.append(status, actions);
  dialog.append(heading, scope, form);
  root.append(dialog);
  dialog.showModal();
  if (grid) grid.focus();
  else fields.get('script')!.focus();
  return {
    setBusy(next: boolean) {
      busy = next;
      dialog.setAttribute('aria-busy', String(busy));
      submit.disabled = busy || unavailable;
      cancel.disabled = busy;
      submit.textContent = busy ? (chart ? '차트 만드는 중…' : '수식 삽입 중…') : actionText;
      for (const input of fields.values()) input.disabled = busy || unavailable;
      grid?.setDisabled(busy || unavailable);
      chartTypes?.setDisabled(busy || unavailable);
      status.textContent = busy ? '처리 중입니다. 결과를 확인할 때까지 기다려주세요.' : '';
      updateEnabled();
      // Out of the way meanwhile, so that what is typed next goes to the document.
      if (busy) dialog.close();
      else if (!dialog.open && dialog.isConnected) dialog.showModal();
    },
    setPreviewBusy(next: boolean) {
      previewBusy = next;
      updateEnabled();
      if (!unavailable) status.textContent = next ? '차트 미리보기를 준비하고 있습니다.' : '';
    },
    showPreview(payload: ChartRasterPayload) {
      clearPreview();
      if (!previewSlot || unavailable) return;
      const image = doc.createElement('img'),
        caption = doc.createElement('figcaption');
      image.alt = '새 HWP5 차트 미리보기';
      previewURL = doc.defaultView!.URL.createObjectURL(
        new Blob([payload.bytes.slice().buffer], { type: 'image/png' }),
      );
      image.src = previewURL;
      image.width = payload.pixel_width;
      image.height = payload.pixel_height;
      caption.textContent = '미리보기이며 실제 차트의 글꼴과 모양은 다를 수 있습니다.';
      previewSlot.append(image, caption);
    },
    setUnavailable(reason: string) {
      unavailable = true;
      submit.disabled = true;
      status.textContent = reason;
      for (const input of fields.values()) input.disabled = true;
      grid?.setDisabled(true);
      chartTypes?.setDisabled(true);
      clearPreview();
      updateEnabled();
    },
    setChartTitleVersion(version: unknown) {
      if (titleVersion === version) return;
      titleVersion = version;
      updateEnabled();
    },
    setChartProfileVersion(version: unknown, comboVersion?: unknown) {
      chartTypes?.setProfileVersion(version);
      chartTypes?.setComboVersion(comboVersion);
      const available = comboVersion === 1;
      if (!profileChoice || !comboChoice || hwp5ComboAvailable === available) return;
      hwp5ComboAvailable = available;
      if (available) {
        profileChoice.append(comboChoice);
      } else {
        const selected = profileChoice.value === HWP5_COMBO_CHART_CREATE_PROFILE;
        comboChoice.remove();
        if (selected) {
          profileChoice.value = '';
          grid?.setProfile(undefined);
          clearPreview();
          callbacks.onDraftChange?.();
        }
      }
      updateEnabled();
    },
    destroy() {
      clearPreview();
      dialog.close();
      dialog.remove();
    },
    focus() {
      if (grid && !busy && !unavailable) grid.focus();
      else (Array.from(fields.values()).find((input) => !input.disabled) ?? cancel).focus();
    },
  };
}
