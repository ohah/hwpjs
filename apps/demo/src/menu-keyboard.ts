export interface MenuPlace {
  readonly menu: number;
  /** Null for the title of the menu itself. */
  readonly item: number | null;
}

/** Where an arrow, Home or End goes from a title or an item. `items` counts what a menu offers. */
export function nextMenuPlace(
  key: string,
  { menu, item }: MenuPlace,
  menus: number,
  items: (menu: number) => number,
): MenuPlace | null {
  const side = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  if (side) return { menu: (menu + side + menus) % menus, item: item === null ? null : 0 };
  if (item === null && (key === 'Home' || key === 'End'))
    return { menu: key === 'Home' ? 0 : menus - 1, item: null };
  const count = ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key) ? items(menu) : 0;
  if (!count) return null;
  if (key === 'Home' || (key === 'ArrowDown' && item === null)) return { menu, item: 0 };
  if (key === 'End' || item === null) return { menu, item: count - 1 };
  return { menu, item: (item + (key === 'ArrowDown' ? 1 : -1) + count) % count };
}

/** Arrow keys among the titles and the items of the document menus. Enter stays with the button. */
export function moveThroughMenus(nav: HTMLElement, event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
    return;
  const target = event.target as HTMLElement;
  if (target.closest('input,select,textarea')) return;
  const menus = Array.from(nav.children).filter(
    (node): node is HTMLDetailsElement => node.tagName === 'DETAILS',
  );
  const menu = menus.findIndex((node) => node.contains(target));
  if (menu < 0) return;
  const title = (at: number) => menus[at].querySelector<HTMLElement>('summary')!;
  const offered = (at: number) => {
    menus[at].open = true;
    return Array.from(
      menus[at].querySelectorAll<HTMLElement>('button:not(:disabled),summary'),
    ).filter((node) => node !== title(at) && node.checkVisibility());
  };
  const item = target === title(menu) ? null : offered(menu).indexOf(target);
  if (item !== null && item < 0) return;
  const next = nextMenuPlace(event.key, { menu, item }, menus.length, (at) => offered(at).length);
  if (!next) return;
  event.preventDefault();
  if (next.menu !== menu && menus[menu].open) {
    menus[menu].open = false;
    menus[next.menu].open = true;
  }
  (next.item === null
    ? title(next.menu)
    : (offered(next.menu)[next.item] ?? title(next.menu))
  ).focus();
}

let cameFrom: HTMLElement | null = null;

/** F10 goes from the document to the menus, as in other programs, and Escape goes back. */
export function goToMenus(nav: HTMLElement, event: KeyboardEvent): void {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const target = event.target as HTMLElement;
  if (event.key === 'F10') {
    event.preventDefault();
    if (!nav.contains(target)) cameFrom = target;
    nav.querySelector<HTMLElement>('summary')?.focus();
  } else if (event.key === 'Escape' && target.tagName === 'SUMMARY' && nav.contains(target)) {
    event.preventDefault();
    cameFrom?.focus();
    cameFrom = null;
  }
}
