import {
  createPlaceholderPageLayout,
  layoutPlaceholderPart,
} from './object-placeholder-layout.mjs';
import { compareContents } from './moved-content.mjs';
import { continuePages, learnedBy, relayoutPages } from './windowed-page-layout.mjs';

// A document that is laid out within this time gains nothing from being taken apart.
const SHORT_TIME = 100;
// One that does not come apart is not tried again at every letter.
const RETRY_AFTER = 8;
const LONG_TIME = 2500;
// Where the whole takes this long, a try costs little beside it.
const WORTH_TRIES = 1000;
const MAX_FAILURES = 2;
const OWN_SIZES = ['checkBoxes', 'formTexts', 'createdTables'];

const sameList = (one, two) =>
  one.length === two.length && one.every((value, index) => Object.is(value, two[index]));

const sameText = (one, two) => {
  const change = compareContents(one, two);
  return Boolean(change) && change.from < 0 && !change.objects.size;
};

/** The objects that keep their place as a box, under the numbers they have after an edit. */
function movedChoice(choice, { section, firstNode, nodes }) {
  if (!choice || !nodes) return choice;
  const selected = new Set();
  for (const name of choice.selected) {
    const [own, node] = name.split(':').map(Number);
    selected.add(own === section && node >= firstNode ? `${own}:${node + nodes}` : name);
  }
  return { ...choice, selected };
}

/**
 * Lays out the pages of a document again and again while it is edited. An edit touches few pages,
 * so the others are taken over. `environment` lists what the size of the letters depends on.
 */
export function createPageLayoutSession({
  layoutWhole = createPlaceholderPageLayout(),
  now = () => Date.now(),
  shortTime = SHORT_TIME,
  retryAfter = RETRY_AFTER,
  report,
} = {}) {
  // The last pages that are right to the end, and those that are not there yet.
  let basis = null,
    pending = null,
    waiting = 0,
    failures = 0;
  const whole = (content, measure, options, environment) => {
    const started = now();
    const layout = layoutWhole(content, measure, undefined, options);
    const time = now() - started;
    const eligible =
      layout.state === 'paginated' &&
      !content.window &&
      !OWN_SIZES.some((key) => content[key]?.length) &&
      time >= shortTime;
    // What is put on the pages later replaces lists of the layout, not of this copy.
    pending = null;
    basis = eligible
      ? {
          content,
          layout: { ...layout },
          lines: layout.rows,
          measure,
          options,
          environment,
          time,
          choice: layoutWhole.choice(),
        }
      : null;
    return layout;
  };
  const partWith = (next) => (content, measure, moves) => {
    const options = moves ? next : basis.options,
      { choice } = basis;
    try {
      return layoutPlaceholderPart(
        content,
        measure,
        options,
        moves ? movedChoice(choice, moves) : choice,
      );
    } catch (error) {
      // What only a part cannot measure is left to the layout of the whole document.
      if (!(error instanceof RangeError)) throw error;
      return { state: 'unavailable', error: error.message };
    }
  };
  const take = (content, measure, options, environment, result, layout) => ({
    content,
    layout,
    lines: layout.rows,
    measure,
    options,
    environment,
    choice: movedChoice(basis.choice, result.moves),
    companion: result.companion,
    learned: result.learned,
    time: basis.time,
    part: result.rest ? undefined : result.part,
  });
  const step = () => {
    const { rest, state, failed } = pending;
    if (failed) {
      basis = pending = null;
      return true;
    }
    const done = continuePages(rest);
    if (done === null) {
      pending.failed = true;
      return null;
    }
    if (!done) return false;
    basis = { ...state, layout: rest.layout, lines: rest.layout.rows, ...learnedBy(rest) };
    pending = null;
    return true;
  };
  const again = (content, measure, options, environment) => {
    const result = relayoutPages(basis, content, measure, partWith(options), {
      report,
      // Looking for what the parts depend on pays off when the whole document takes seconds.
      search: basis.time > LONG_TIME,
    });
    if (!result || result.unchanged) return result;
    const state = take(content, measure, options, environment, result, result.layout);
    if (result.rest) pending = { rest: result.rest, state };
    else [basis, pending] = [state, null];
    return result;
  };
  return {
    layout(content, measure, options, environment = []) {
      const known =
        basis?.choice &&
        content.format === basis.content.format &&
        sameList(environment, basis.environment);
      if (!known) return whole(content, measure, options, environment);
      if (waiting > 0) {
        waiting--;
        return whole(content, measure, options, environment);
      }
      if (pending && sameText(pending.state.content, content)) return { ...pending.rest.layout };
      let result = again(content, measure, options, environment);
      if (!result && pending) {
        // The text changed somewhere else before the pages behind the last change were ready.
        while (pending && !step());
        result = basis && again(content, measure, options, environment);
      }
      if (result?.unchanged) {
        pending = null;
        return { ...basis.layout };
      }
      if (result) {
        failures = 0;
        return { ...result.layout };
      }
      const retry =
        basis?.time > LONG_TIME || (basis?.time > WORTH_TRIES && failures < MAX_FAILURES);
      failures++;
      waiting = retry ? 0 : retryAfter;
      return whole(content, measure, options, environment);
    },
    /** Whether pages behind the last change still are as they were before it. */
    pending: () => Boolean(pending),
    /** Lays out some of those pages. True when none is left, null when it needs all pages anew. */
    step: () => !pending || step(),
    /** Lines that were set again in their place, while the text they show is not saved yet. */
    setLines(before, after) {
      const state = pending?.state ?? basis;
      if (state?.lines === before) state.lines = after;
    },
    /** The text that is saved now, and whose lines were set in their place. */
    adopt(before, content, lines) {
      const state = pending?.state ?? basis;
      if (!state || state.lines !== lines) return;
      const flows = ['paragraphs', 'paragraphFlows', 'currentParagraphFlows'];
      const own = Object.keys(state.content).some(
        (key) =>
          !flows.includes(key) &&
          state.content[key] !== before[key] &&
          state.content[key] !== content[key],
      );
      if (own) return;
      if (pending) {
        pending.state = { ...state, content };
        Object.assign(pending.rest, {
          content,
          layout: { ...pending.rest.layout, rows: lines },
        });
      } else
        basis = {
          ...state,
          content,
          layout: { ...state.layout, rows: lines },
          part: undefined,
          outline: undefined,
          traits: undefined,
        };
    },
    /** Whether the last pages were put together from those before. */
    windowed: () => basis?.companion !== undefined,
    clear() {
      basis = pending = null;
      waiting = failures = 0;
    },
  };
}
