/** What a floating formula keeps for its place, in the form that drawings have. */
export function floatingEquationSource(
  content: unknown,
  target: Readonly<{ section: number; equationNode: number }>,
): Readonly<Record<string, unknown>> | null;
