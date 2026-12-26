export type FillParts =
  | Readonly<{ kind: 'solid'; color: string }>
  | Readonly<{ kind: 'pattern'; style: string; color: string; second: string }>
  | Readonly<{
      kind: 'gradient';
      style: string;
      angle: number;
      x: number;
      y: number;
      color: string;
      second: string;
    }>;
export const HATCHES: readonly string[];
export const GRADIENTS: readonly string[];
export function fillWord(plan: unknown): string;
export function readFillWord(word: string | null | undefined): FillParts | null;
export function fillEdit(word: string): {
  value: number;
  color?: number;
  second?: number;
  width?: number;
  x?: number;
  y?: number;
};
