interface ContextMenuCommand {
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
  readonly reason?: string | undefined;
  readonly pressed?: string | undefined;
}

interface ContextMenuRegistry {
  commands(): readonly ContextMenuCommand[];
  execute(id: string): void;
  subscribe?(listener: () => void): () => void;
  keepsObjectFocus?(): boolean;
  keepsCellBlockFocus?(): boolean;
}

export function isContextMenuKey(
  event: Pick<KeyboardEvent, 'key'> &
    Partial<
      Pick<
        KeyboardEvent,
        | 'defaultPrevented'
        | 'isComposing'
        | 'keyCode'
        | 'repeat'
        | 'altKey'
        | 'ctrlKey'
        | 'metaKey'
        | 'shiftKey'
      >
    >,
): boolean;

export function createDocumentContextMenu(options: {
  registry: ContextMenuRegistry;
  document: Document;
  targets: readonly HTMLElement[];
  commandIds?: readonly string[];
}): {
  openAt(x: number, y: number): boolean;
  registerObjectContextMenu(register: (menu: HTMLElement, current: () => boolean) => void): void;
  registerCellBlockMenu(
    register: (menu: HTMLElement, ownsInput: (input: HTMLElement) => boolean) => void,
  ): void;
  close(): void;
};
