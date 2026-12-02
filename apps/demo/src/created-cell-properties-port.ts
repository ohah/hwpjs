import {
  EDIT_CREATED_CELL_PROPERTIES_COMMAND,
  SET_CREATED_TABLE_DEFAULT_INSETS_COMMAND,
  type CreatedTableDefaultInsetsSelection,
  type CreatedTableDefaultInsetsTarget,
  type OriginalTableDefaultInsetsPatch,
  type CreatedCellPropertiesPayload,
  type CellInsetsPatch,
  type CellInsetsValue,
  type CommandResult,
  type HeadlessEditor,
} from '@hwpjs/core';
// @ts-ignore Canonical shared request admission; no Native authority is minted here.
import {
  createdCellPropertiesMessage,
  captureCreatedCellPropertiesPatch,
} from '../../../js/created-cell-properties.mjs';
import { checkedCellInsetsPatch } from '../../../js/original-cell-insets.mjs';
import type {
  GeneratedTableGridHost,
  GeneratedTableGridSelection,
} from './generated-table-grid-port.ts';
export type CreatedCellPropertiesPatch = Pick<
  CreatedCellPropertiesPayload,
  'size' | 'appearance' | 'verticalAlignment'
>;
export interface CreatedCellPropertiesHost extends GeneratedTableGridHost {
  captureCreatedCellPropertiesSelection?():
    | (GeneratedTableGridSelection & {
        tableDefaultInsets?: CreatedTableDefaultInsetsSelection | null;
        bindDialog(element: HTMLDialogElement): boolean;
      })
    | null;
}
type InsetAxes = readonly [number, number, number, number];
export type CreatedCellInsetsCapture = Readonly<{
  observation: CellInsetsValue;
  expected: Readonly<{ useCell: boolean; cell: InsetAxes }>;
  writable: boolean;
}>;
export type CreatedTableDefaultInsetsCapture = Readonly<{ margins: InsetAxes; writable: boolean }>;
const insetAxes = (input: unknown): input is InsetAxes =>
  Array.isArray(input) &&
  input.length === 4 &&
  input.every((axis) => Number.isInteger(axis) && axis >= 0 && axis <= 32767);

/** Uses the existing generated-cell lease; never issues an original-cell selection. */
export function createCreatedCellPropertiesPort(
  editor: HeadlessEditor,
  getHost: () => CreatedCellPropertiesHost | undefined,
) {
  let disposed = false,
    pending = false;
  const issued = new WeakMap<
    object,
    {
      current(): boolean;
      state: unknown;
      bindDialog?: (element: HTMLDialogElement) => boolean;
      tableDefaults?: CreatedTableDefaultInsetsSelection | null;
      token: readonly unknown[];
      version: number;
    }
  >();
  const insetReceipts = new WeakMap<CreatedCellInsetsCapture, { cell: object; key: string }>();
  const tableReceipts = new WeakMap<
    CreatedTableDefaultInsetsCapture,
    { cell: object; target: CreatedTableDefaultInsetsTarget }
  >();
  const tokenOf = (state: any) =>
    ['editorId', 'documentId', 'generation', 'operationRevision', 'viewRevision'].map(
      (key) => state.token[key],
    );
  function capture() {
    const state = editor.getEditorState();
    const host = getHost();
    const selected = host?.captureCreatedCellPropertiesSelection
      ? host.captureCreatedCellPropertiesSelection()
      : host?.captureGeneratedTableGridSelection?.();
    if (disposed || !selected || selected.state !== state || selected.current() !== true)
      throw Error('StaleCreatedCellProperties');
    const content = state.content as any;
    const address = selected.createdCell;
    const tables = content?.createdTables?.filter(
      (table: any) => table.section === selected.section && table.identity === address.identity,
    );
    if (!Array.isArray(tables) || tables.length !== 1 || tables[0].partial)
      throw Error('InvalidCreatedCellPropertiesTarget');
    const cells = tables[0].cells?.filter(
      (cell: any) => cell.row === address.row && cell.column === address.column,
    );
    if (
      !Array.isArray(cells) ||
      cells.length !== 1 ||
      ![cells[0].width, cells[0].height].every(
        (n) => Number.isInteger(n) && n > 0 && n <= 0xffffffff,
      )
    )
      throw Error('InvalidCreatedCellPropertiesTarget');
    const alignment = cells[0].verticalAlignment;
    const value = Object.freeze({
      state,
      section: selected.section,
      identity: address.identity,
      row: address.row,
      column: address.column,
      expected: Object.freeze({ width: cells[0].width, height: cells[0].height }),
      verticalAlignment: alignment === 0 || alignment === 1 || alignment === 2 ? alignment : null,
    });
    if (editor.getEditorState() !== state || selected.current() !== true)
      throw Error('StaleCreatedCellProperties');
    issued.set(value, {
      state,
      bindDialog:
        'bindDialog' in selected && typeof selected.bindDialog === 'function'
          ? selected.bindDialog.bind(selected)
          : undefined,
      current: selected.current.bind(selected),
      tableDefaults:
        'tableDefaultInsets' in selected
          ? (selected.tableDefaultInsets as CreatedTableDefaultInsetsSelection | null | undefined)
          : undefined,
      token: tokenOf(state),
      version: state.stateVersion,
    });
    return value;
  }
  const current = (value: ReturnType<typeof capture>) => {
    const lease = issued.get(value),
      now = editor.getEditorState();
    if (
      disposed ||
      !lease ||
      lease.state !== now ||
      lease.version !== now.stateVersion ||
      !lease.current() ||
      !lease.token.every((n, i) => n === tokenOf(now)[i])
    )
      throw Error('StaleCreatedCellProperties');
  };
  return {
    capture,
    isCurrent(value: ReturnType<typeof capture>) {
      try {
        current(value);
        return true;
      } catch {
        return false;
      }
    },
    bindDialog(value: ReturnType<typeof capture>, element: HTMLDialogElement) {
      const lease = issued.get(value);
      return !!lease?.bindDialog && lease.bindDialog(element) === true;
    },
    async readInsets(value: ReturnType<typeof capture>): Promise<CreatedCellInsetsCapture | null> {
      current(value);
      const content = value.state.content as { createdCellInsetsAvailable?: boolean } | undefined;
      if (content?.createdCellInsetsAvailable !== true) return null;
      const { section, identity, row, column } = value;
      const reply = await editor.readResource(
        { kind: 'created-cell-insets', target: { section, identity, row, column } },
        { token: value.state.token },
      );
      current(value);
      if (reply.error || reply.kind !== 'created-cell-insets') return null;
      const raw = reply.capture as
        | {
            address?: { section: number; identity: string; row: number; column: number };
            expected?: { useCell: boolean; cell: InsetAxes };
            effective?: InsetAxes;
            tableDefaults?: InsetAxes;
            frame?: { width: number; height: number };
          }
        | undefined;
      const tableDefaults =
        raw?.tableDefaults === undefined ? ([0, 0, 0, 0] as const) : raw.tableDefaults;
      if (
        !raw ||
        raw.address?.section !== section ||
        raw.address.identity !== identity ||
        raw.address.row !== row ||
        raw.address.column !== column ||
        reply.historyRevision !== value.state.nativeHistoryRevision ||
        !raw.frame ||
        raw.frame.width !== value.expected.width ||
        raw.frame.height !== value.expected.height ||
        typeof raw.expected?.useCell !== 'boolean' ||
        !insetAxes(raw.expected.cell) ||
        !insetAxes(raw.effective) ||
        !insetAxes(tableDefaults) ||
        !raw.effective.every(
          (n, i) => n === (raw.expected!.useCell ? raw.expected!.cell[i] : tableDefaults[i]),
        ) ||
        typeof reply.key !== 'string' ||
        !/^[1-9][0-9]{0,19}$/u.test(reply.key) ||
        /\s/u.test(reply.key)
      )
        throw Error('InvalidCreatedCellInsetsReply');
      const inset: CreatedCellInsetsCapture = Object.freeze({
        observation: Object.freeze({
          mode: raw.expected.useCell ? 'custom' : 'inherit',
          effective: Object.freeze(raw.effective),
          tableDefaults: Object.freeze(tableDefaults),
          frame: value.expected,
        }),
        expected: Object.freeze({
          useCell: raw.expected.useCell,
          cell: Object.freeze(raw.expected.cell),
        }),
        writable: true,
      });
      insetReceipts.set(inset, { cell: value, key: reply.key });
      return inset;
    },
    async readTableDefaults(
      value: ReturnType<typeof capture>,
    ): Promise<CreatedTableDefaultInsetsCapture | null> {
      current(value);
      const selected = issued.get(value)?.tableDefaults;
      if (!selected) return null;
      const reply = await editor.getCreatedTableDefaultInsets(selected);
      current(value);
      if (reply.state !== 'available') return null;
      const capture = Object.freeze({
        margins: reply.observation.margins,
        writable: !reply.observation.readOnly,
      });
      tableReceipts.set(capture, { cell: value, target: reply.target });
      return capture;
    },
    async applyTableDefaults(
      value: ReturnType<typeof capture>,
      defaults: CreatedTableDefaultInsetsCapture,
      patch: OriginalTableDefaultInsetsPatch,
    ) {
      if (pending) throw Error('CreatedCellPropertiesPending');
      current(value);
      const receipt = tableReceipts.get(defaults);
      if (!receipt || receipt.cell !== value) throw Error('StaleCreatedTableDefaultInsets');
      tableReceipts.delete(defaults);
      issued.delete(value);
      pending = true;
      try {
        return await editor.dispatchCommand(SET_CREATED_TABLE_DEFAULT_INSETS_COMMAND, {
          target: receipt.target,
          patch,
        });
      } finally {
        pending = false;
      }
    },
    async applyInsets(
      value: ReturnType<typeof capture>,
      inset: CreatedCellInsetsCapture,
      patch: CellInsetsPatch,
    ) {
      if (pending) throw Error('CreatedCellPropertiesPending');
      current(value);
      const receipt = insetReceipts.get(inset);
      if (!receipt || receipt.cell !== value) throw Error('StaleCreatedCellInsets');
      const checked = checkedCellInsetsPatch(patch);
      insetReceipts.delete(inset);
      issued.delete(value);
      pending = true;
      try {
        const result = await editor.requestExperimental(
          { kind: 'created-cell-insets-apply', key: receipt.key, patch: checked },
          { mutation: true, token: value.state.token },
        );
        if (!('status' in result) || !('state' in result))
          throw Error('InvalidCreatedCellInsetsResult');
        return result as CommandResult;
      } finally {
        pending = false;
      }
    },
    async apply(value: ReturnType<typeof capture>, patch: CreatedCellPropertiesPatch) {
      if (pending) throw Error('CreatedCellPropertiesPending');
      const safePatch = captureCreatedCellPropertiesPatch(patch);
      current(value);
      const message = createdCellPropertiesMessage(
        {
          section: value.section,
          identity: value.identity,
          row: value.row,
          column: value.column,
          expected: value.expected,
          ...safePatch,
        },
        value.state,
      );
      current(value);
      pending = true;
      // Consume before dispatch: uncertain results never replay the old lease.
      issued.delete(value);
      try {
        const { kind: _kind, ...payload } = message;
        return await editor.dispatchCommand(EDIT_CREATED_CELL_PROPERTIES_COMMAND, payload);
      } finally {
        pending = false;
      }
    },
    dispose() {
      disposed = true;
    },
  };
}
