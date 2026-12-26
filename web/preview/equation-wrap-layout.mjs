import { floatingEquationSource } from './floating-equation.mjs';
import { layoutAroundObjects } from './object-reservations.mjs';

/** The formulas that the lines of the text go around, or that keep whole lines for themselves. */
export function wrappedEquations(content) {
  return content.paragraphs.flatMap((paragraph) =>
    paragraph.tableCell || paragraph.drawingText
      ? []
      : (paragraph.floatingEquationFrames ?? []).flatMap(({ node, place }) => {
          const unit = paragraph.equations?.find((equation) => equation.node === node)?.unit;
          if (!place || place.wrap > 1 || unit === undefined) return [];
          const { section } = paragraph;
          const source = floatingEquationSource(content, { section, equationNode: node });
          return [
            {
              id: `${section}:${node}`,
              section,
              node,
              paragraph: paragraph.paragraph,
              anchorUnit: unit,
              source: {
                ...source,
                // A new formula goes along with its text and lies on nothing else.
                position: { ...source.position, flags: [false, true, false, false] },
                flow: { ...source.flow, text_flow: 0 },
              },
            },
          ];
        }),
  );
}

/** The text makes room for the formulas, which are painted at their places in it. */
export function layoutWrappedEquations(content, equations, measure, layoutBody) {
  const lifted = (frame) =>
    frame.place?.wrap < 2 ? { ...frame, place: { ...frame.place, wrap: 3 } } : frame;
  // The body must not come here again.
  const body = {
    ...content,
    paragraphs: content.paragraphs.map((paragraph) =>
      paragraph.floatingEquationFrames
        ? {
            ...paragraph,
            floatingEquationFrames: paragraph.floatingEquationFrames.map(lifted),
          }
        : paragraph,
    ),
  };
  const page = {
    ...layoutAroundObjects(body, equations, measure, (flow) => layoutBody(body, flow)),
  };
  delete page.placeholderReservations;
  return page;
}
