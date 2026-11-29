import type { ObjectBodyFlow } from '../packages/core/src/commands/object-body-flow-dto.ts';
export interface Hwp5TextboxBodyFlowWitness {
  readonly schemaVersion: 1;
  readonly format: 'hwp5';
  readonly selector: Readonly<{ kind: 'textbox'; section: number; node: number }>;
  readonly owner: Readonly<{
    control_node: number;
    component_node: number;
    paragraph_node: number;
    paragraph: number;
    anchor_unit: number;
    instance_id: number;
    source_sha256: readonly number[];
  }>;
  readonly ticket: Readonly<
    Record<'document' | 'generation' | 'owner' | 'epoch', Readonly<{ lo: number; hi: number }>>
  >;
  readonly viewEpoch: Readonly<{ lo: number; hi: number }>;
  readonly historyRevision: number;
  readonly flags: number;
  readonly flow: ObjectBodyFlow | null;
  readonly editable: boolean;
  readonly reason: string | null;
}
export function checkedHwp5TextboxBodyFlow(value: unknown): Hwp5TextboxBodyFlowWitness;
export function checkedHwp5TextboxBodyFlowRequest(value: unknown): Readonly<{
  schemaVersion: 1;
  witness: Hwp5TextboxBodyFlowWitness;
  flow: ObjectBodyFlow;
}>;
