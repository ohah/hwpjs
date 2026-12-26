import {
  masterPageFacts,
  masterPageNumbers,
  masterPagePackage,
  readMasterPages,
  withPageNumbers,
} from './master-page-documents.mjs';
import { readHwp5MasterPages } from './hwp5-master-page-facts.mjs';
import { readPackageParts } from './package-parts.mjs';

const KEPT_DOCUMENTS = 4;

/** The master pages of every section with their words, or null where they cannot change. */
export function masterPagesOf(editor) {
  // In HWP5 the other name tells how the master pages are drawn.
  const read = editor.masterPageLines ?? editor.masterPages;
  if (typeof read !== 'function') return null;
  const pages = Array.from({ length: editor.sectionCount() }, (_, section) => read(section));
  return pages.every(Boolean) ? pages : null;
}

/** Whether a package can have master pages at all, without copying the document. */
const hasMasterParts = (bytes) =>
  [...readPackageParts(bytes).keys()].some((name) => /masterpage/i.test(name));

/**
 * Each master page as a small document of its own, opened by `open(bytes)` when a page shows it.
 * The document that is edited does not hold these pages.
 */
export function createMasterPageRuntime(open) {
  // How the documents of the open file are made: `{ masters, format, make(key, lengths) }`.
  let source = null;
  const documents = new Map();
  const close = async (entry) => {
    try {
      await (await entry).runtime.dispose();
    } catch {
      /* A document that did not open has nothing to close. */
    }
  };
  const reset = () => {
    for (const entry of documents.values()) close(entry);
    documents.clear();
    source = null;
  };
  async function document(key, lengths) {
    if (!source?.masters.has(key)) throw Error('UnknownMasterPage');
    const id = JSON.stringify([key, lengths]);
    let entry = documents.get(id);
    documents.delete(id);
    entry ??= (async () => {
      const runtime = open();
      const bytes = await source.make(key, lengths);
      const loaded = await runtime.request({ kind: 'load', format: source.format, bytes });
      if (loaded.error) throw Error(loaded.error);
      return { runtime, content: loaded.content };
    })();
    documents.set(id, entry);
    for (const old of documents.keys()) {
      if (documents.size <= KEPT_DOCUMENTS) break;
      close(documents.get(old));
      documents.delete(old);
    }
    return entry;
  }
  return {
    reset,
    /**
     * `opened` is the document as it was opened, `current` makes the package of its present state.
     * `added` tells that master pages may have come since.
     */
    async read(opened, current, added = false) {
      reset();
      if (!added && !hasMasterParts(opened)) return { sections: [], masters: [] };
      const found = await readMasterPages(current());
      const make = (key, lengths) => masterPagePackage(found, key, lengths);
      source = { masters: found.masters, format: 'hwpx', make };
      return masterPageFacts(found);
    },
    /** The same for an open HWP file, whose engine makes the documents. */
    readHwp5(editor) {
      reset();
      const found = readHwp5MasterPages(editor);
      const make = (key, lengths) => {
        const { section, page } = found.masters.get(key);
        return editor.masterPageDocument(section, page, lengths);
      };
      source = { masters: found.masters, format: 'hwp5', make };
      return masterPageFacts(found);
    },
    async content({ key, number, total }) {
      const texts = masterPageNumbers(source?.masters.get(key) ?? { numbers: [] }, {
        number,
        total,
      });
      const { content } = await document(
        key,
        texts.map((text) => text.length),
      );
      return { ...content, paragraphs: withPageNumbers(content.paragraphs, texts) };
    },
    async bytes({ key, resource, section, node }) {
      const entry = [...documents].find(([id]) => JSON.parse(id)[0] === key)?.[1];
      if (!entry) throw Error('UnknownMasterPage');
      const { runtime } = await entry;
      const answer = await runtime.request(
        resource === 'picture'
          ? { kind: 'picture-bytes', section, pictureNode: node }
          : { kind: 'table-background-bytes', section, listNode: node },
      );
      if (answer.error) throw Error(answer.error);
      return answer.bytes;
    },
  };
}
