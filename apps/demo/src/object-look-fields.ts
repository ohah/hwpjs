import type { ChosenLook, ObjectLook } from '../../../web/preview/object-look.mjs';
import { fillFields } from './fill-fields.ts';

const MM = 7200 / 25.4;
const mm = (units: number) => String(Math.round((units / MM) * 100) / 100);
const units = (text: string) => Math.round(Number(text) * MM);
type Field = HTMLInputElement | HTMLSelectElement;
const wraps = { 0: '어울림', 1: '자리 차지', 2: '글 뒤로', 3: '글 앞으로' };
const lines = { 0: '없음', 1: '실선', 3: '파선', 2: '점선', 4: '일점쇄선', 5: '이점쇄선' };
const effects = { 0: '효과 없음', 1: '회색조', 2: '흑백' };
const captionSides = { 0: '왼쪽', 1: '오른쪽', 2: '위', 3: '아래' };
const numberings = { 0: '없음', 1: '그림', 2: '표', 3: '수식' };
const shadows = { 0: '없음', 1: '왼쪽 위', 2: '오른쪽 위', 3: '왼쪽 아래', 4: '오른쪽 아래' };

/**
 * 개체 속성 창의 탭과 입력란이다. 여러 개체의 값이 서로 다르면 비워 두고, 손댄 칸만 모아서 알린다.
 */
export function objectLookFields(doc: Document, looks: readonly ObjectLook[]) {
  const element = doc.createElement('div');
  const tabs = doc.createElement('div');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', '개체 속성');
  element.append(tabs);
  const pages: { tab: HTMLButtonElement; panel: HTMLElement }[] = [];
  const readers: ((chosen: ChosenLook) => void)[] = [];
  const all: Field[] = [];

  const select = (index: number, focus = false) =>
    pages.forEach(({ tab, panel }, at) => {
      const own = at === index;
      tab.setAttribute('aria-selected', String(own));
      tab.tabIndex = own ? 0 : -1;
      panel.hidden = !own;
      if (own && focus) tab.focus();
    });
  function page(title: string) {
    const index = pages.length,
      tab = doc.createElement('button'),
      panel = doc.createElement('div');
    tab.type = 'button';
    tab.textContent = title;
    tab.setAttribute('role', 'tab');
    tab.addEventListener('click', () => select(index));
    tab.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (step) select((index + step + pages.length) % pages.length, true);
    });
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-label', title);
    panel.className = 'hwp-dialog-fields';
    tabs.append(tab);
    element.append(panel);
    pages.push({ tab, panel });
    return panel;
  }
  /** 모든 개체에서 같은 값. 다르면 null. */
  const shared = <T>(read: (look: ObjectLook) => T): T | null => {
    const [first, ...rest] = looks.map(read);
    return rest.every((value) => value === first) ? first : null;
  };
  function add<T extends Field>(panel: HTMLElement, title: string, field: T): T {
    const label = doc.createElement('label');
    label.append(...(field.type === 'checkbox' ? [field, title] : [`${title} `, field]));
    panel.append(label);
    all.push(field);
    return field;
  }
  /** 손댄 칸의 값만 `take`로 보낸다. */
  const watch = (field: Field, take: (chosen: ChosenLook, text: string) => void) => {
    const before = field.value;
    readers.push((chosen) => {
      if (field.value !== before && field.value !== '') take(chosen, field.value);
    });
  };
  function number(
    panel: HTMLElement,
    title: string,
    value: number | null,
    [min, max, step]: readonly [number, number, number],
    take: (chosen: ChosenLook, value: number) => void,
    show: (value: number) => string = mm,
    read: (text: string) => number = units,
  ) {
    const field = doc.createElement('input');
    field.type = 'number';
    Object.assign(field, { min: String(min), max: String(max), step: String(step) });
    field.value = value === null ? '' : show(value);
    add(panel, title, field);
    watch(field, (chosen, text) => take(chosen, read(text)));
    return field;
  }
  function choice(
    panel: HTMLElement,
    title: string,
    names: Readonly<Record<string, string>>,
    value: number | string | null,
    take: (chosen: ChosenLook, value: string) => void,
  ) {
    const field = doc.createElement('select');
    const known = value !== null && Object.hasOwn(names, value);
    for (const [key, text] of [...(known ? [] : [['', '그대로']]), ...Object.entries(names)]) {
      const option = doc.createElement('option');
      option.value = key;
      option.textContent = text;
      field.append(option);
    }
    field.value = known ? String(value) : '';
    add(panel, title, field);
    watch(field, take);
    return field;
  }
  function color(
    panel: HTMLElement,
    title: string,
    value: string | null,
    take: (chosen: ChosenLook, value: string) => void,
  ) {
    const field = doc.createElement('input');
    field.type = 'color';
    field.value = value ?? '#000000';
    add(panel, title, field);
    watch(field, take);
    return field;
  }
  function check(
    panel: HTMLElement,
    title: string,
    value: boolean | null,
    take: (chosen: ChosenLook, value: boolean) => void,
  ) {
    const field = doc.createElement('input');
    field.type = 'checkbox';
    field.checked = value === true;
    field.indeterminate = value === null;
    add(panel, title, field);
    readers.push((chosen) => {
      if (!field.indeterminate && field.checked !== value) take(chosen, field.checked);
    });
    return field;
  }

  const size = [0.1, 2000, 0.1] as const,
    place = [-2000, 2000, 0.1] as const;
  const basic = page('기본');
  const width = number(
    basic,
    '너비 (mm)',
    shared((look) => look.width),
    size,
    (chosen, value) => {
      chosen.width = value;
    },
  );
  const height = number(
    basic,
    '높이 (mm)',
    shared((look) => look.height),
    size,
    (chosen, value) => {
      chosen.height = value;
    },
  );
  width.disabled = height.disabled = looks.some((look) => !look.sizable || look.fixedSize);
  /** 묶음 안의 개체는 묶음 안의 자리와 모양만 있다. */
  const whole = looks.every((look) => look.inside === undefined);
  const inLine = check(
    basic,
    '글자처럼 취급',
    shared((look) => look.inLine),
    (chosen, value) => {
      chosen.inLine = value;
    },
  );
  const placed = Object.fromEntries(
    Object.entries(wraps).filter(([key]) =>
      looks.every((look) => look.wraps.includes(Number(key))),
    ),
  );
  const floating = [
    choice(
      basic,
      '본문과의 배치',
      placed,
      shared((look) => look.wrap),
      (chosen, value) => {
        chosen.wrap = Number(value);
      },
    ),
    number(
      basic,
      '가로 위치 (mm)',
      shared((look) => look.horizontalOffset),
      place,
      (chosen, value) => {
        chosen.horizontalOffset = value;
      },
    ),
    number(
      basic,
      '세로 위치 (mm)',
      shared((look) => look.verticalOffset),
      place,
      (chosen, value) => {
        chosen.verticalOffset = value;
      },
    ),
  ];
  const stands = () => {
    for (const field of floating) field.disabled = inLine.checked;
  };
  inLine.addEventListener('change', stands);
  stands();
  const fixed = check(
    basic,
    '크기 고정',
    shared((look) => look.fixedSize),
    (chosen, value) => {
      chosen.fixedSize = value;
    },
  );
  fixed.disabled = looks.some((look) => !look.fixable);
  if (fixed.disabled) fixed.title = 'HWP 문서에서는 문단을 기준으로 놓은 개체만 고정합니다.';
  fixed.addEventListener('change', () => {
    width.disabled = height.disabled = fixed.checked || looks.some((look) => !look.sizable);
  });
  const guarded = check(
    basic,
    '개체 보호',
    shared((look) => look.locked),
    (chosen, value) => {
      chosen.locked = value;
    },
  );
  guarded.disabled = looks.some((look) => look.locked === null);
  guarded.title = guarded.disabled
    ? 'HWP 문서에는 개체 보호를 저장할 자리가 없습니다.'
    : '보호한 개체는 끌리거나 지워지지 않습니다.';
  const counted = choice(
    basic,
    '번호 종류',
    numberings,
    shared((look) => look.numbers),
    (chosen, value) => {
      chosen.numbers = Number(value);
    },
  );
  counted.disabled = looks.some((look) => look.numbers === null);
  if (!whole)
    for (const field of [inLine, floating[0], fixed, guarded, counted])
      field.closest('label')!.hidden = true;

  if (looks.every((look) => look.caption)) {
    const panel = page('캡션');
    const read = <T>(take: (caption: NonNullable<ObjectLook['caption']>) => T) =>
      shared((look) => take(look.caption!));
    choice(
      panel,
      '위치',
      captionSides,
      read((caption) => caption.side),
      (chosen, value) => {
        (chosen.caption ??= {}).side = Number(value);
      },
    );
    number(
      panel,
      '크기 (mm)',
      read((caption) => caption.width),
      [1, 1000, 0.1],
      (chosen, value) => {
        (chosen.caption ??= {}).width = value;
      },
    );
    number(
      panel,
      '개체와의 간격 (mm)',
      read((caption) => caption.gap),
      [0, 115, 0.1],
      (chosen, value) => {
        (chosen.caption ??= {}).gap = value;
      },
    );
    check(
      panel,
      '여백 부분까지 너비 확대',
      read((caption) => caption.whole),
      (chosen, value) => {
        (chosen.caption ??= {}).whole = value;
      },
    );
  }

  if (looks.every((look) => look.margins)) {
    const margins = page('여백');
    for (const [index, title] of ['왼쪽', '오른쪽', '위쪽', '아래쪽'].entries())
      number(
        margins,
        `${title} (mm)`,
        shared((look) => look.margins![index]),
        [0, 115, 0.1],
        (chosen, value) => {
          (chosen.margins ??= [])[index] = value;
        },
      );
  }

  if (looks.some((look) => look.line)) {
    const panel = page('선');
    const style = choice(
      panel,
      '종류',
      lines,
      shared((look) => look.line?.style ?? 0),
      (chosen, value) => {
        (chosen.line ??= {}).style = Number(value);
      },
    );
    const thickness = number(
      panel,
      '굵기 (mm)',
      shared((look) => look.line?.width ?? 0),
      [0.1, 20, 0.1],
      (chosen, value) => {
        (chosen.line ??= {}).width = value;
      },
    );
    color(
      panel,
      '색',
      shared((look) => look.line?.color ?? null),
      (chosen, value) => {
        (chosen.line ??= {}).color = value;
      },
    );
    // 선이 없던 개체는 굵기도 없다.
    style.addEventListener('change', () => {
      if (Number(style.value) && !Number(thickness.value)) thickness.value = '0.12';
    });
  }
  if (looks.some((look) => look.fill !== null)) {
    const panel = page('채우기');
    const none = () => {};
    const fill = fillFields(
      {
        choice: (title, names) => choice(panel, title, names, Object.keys(names)[0], none),
        number: (title, value, { min, max, step }) =>
          number(
            panel,
            title,
            value,
            [Number(min), Number(max), Number(step)],
            none,
            String,
            Number,
          ),
        color: (title, value) => color(panel, title, value, none),
      },
      shared((look) => look.fill),
    );
    readers.push((chosen) => {
      const word = fill.chosen();
      if (word) chosen.fill = word;
    });
  }
  if (looks.some((look) => look.picture)) {
    const panel = page('그림');
    const level = [-100, 100, 1] as const;
    number(
      panel,
      '밝기 (%)',
      shared((look) => look.picture?.brightness ?? 0),
      level,
      (chosen, value) => {
        (chosen.picture ??= {}).brightness = value;
      },
      String,
      Number,
    );
    number(
      panel,
      '대비 (%)',
      shared((look) => look.picture?.contrast ?? 0),
      level,
      (chosen, value) => {
        (chosen.picture ??= {}).contrast = value;
      },
      String,
      Number,
    );
    choice(
      panel,
      '효과',
      effects,
      shared((look) => look.picture?.effect ?? 0),
      (chosen, value) => {
        (chosen.picture ??= {}).effect = Number(value);
      },
    );
  }
  if (looks.some((look) => look.shadow)) {
    const panel = page('그림자');
    const read = <T>(take: (shadow: Exclude<ObjectLook['shadow'], null | false>) => T) =>
      shared((look) => (look.shadow ? take(look.shadow) : null));
    const kind = choice(
      panel,
      '종류',
      shadows,
      read((shadow) => shadow.kind),
      (chosen, value) => {
        (chosen.shadow ??= {}).kind = Number(value);
      },
    );
    color(
      panel,
      '색',
      read((shadow) => shadow.color),
      (chosen, value) => {
        (chosen.shadow ??= {}).color = value;
      },
    );
    const far = [
      number(
        panel,
        '가로 이동 (mm)',
        read((shadow) => shadow.x),
        [0, 50, 0.1],
        (chosen, value) => {
          (chosen.shadow ??= {}).x = value;
        },
      ),
      number(
        panel,
        '세로 이동 (mm)',
        read((shadow) => shadow.y),
        [0, 50, 0.1],
        (chosen, value) => {
          (chosen.shadow ??= {}).y = value;
        },
      ),
    ];
    // 새 그림자는 보일 만큼 떨어뜨린다.
    kind.addEventListener('change', () => {
      if (Number(kind.value) && far.every((field) => !Number(field.value)))
        for (const field of far) field.value = '1.5';
    });
  }
  select(0);
  return {
    element,
    first: width.disabled ? pages[0].tab : width,
    /** 선이나 채우기 탭을 펴고 그 단추를 준다. 그런 탭이 없는 개체면 null. */
    show(name: 'line' | 'fill') {
      const title = { line: '선', fill: '채우기' }[name];
      const index = pages.findIndex(({ tab }) => tab.textContent === title);
      if (index < 0) return null;
      select(index);
      return pages[index].tab;
    },
    /** 범위를 벗어난 첫 칸. 그 칸이 있는 탭을 연다. */
    wrong(): HTMLElement | null {
      const field = all.find((item) => !item.disabled && !item.validity.valid && !stepOnly(item));
      if (!field) return null;
      select(pages.findIndex(({ panel }) => panel.contains(field)));
      return field;
    },
    chosen(): ChosenLook {
      const chosen: ChosenLook = {};
      for (const read of readers) read(chosen);
      return chosen;
    },
  };
}
/** 눈금에 맞지 않는 값은 그대로 받는다. */
const stepOnly = ({ validity }: Field) =>
  validity.stepMismatch &&
  !validity.rangeOverflow &&
  !validity.rangeUnderflow &&
  !validity.badInput;
