const KEPT = 32;

/**
 * The pictures that the OLE objects of the open document keep of themselves. `decode` makes a bitmap
 * of a metafile, and `changed` is called when one can be painted.
 */
export function createOlePreviews({ decode, changed }) {
  let read = null,
    owner = null;
  const entries = new Map();
  return {
    connect(next) {
      read = next;
      entries.clear();
    },
    /** Whether a picture is still on its way. */
    pending: () => [...entries.values()].some((entry) => entry.loading),
    chartWithoutPicture(document, { section, node }, source) {
      const entry = entries.get(source?.binary_item_id);
      return (
        document === owner &&
        entry?.chartWithoutPicture === true &&
        entry.section === section &&
        entry.node === node
      );
    },
    /** The bitmap of an object of `document`, or null while there is none. */
    bitmap(document, { section, node }, source) {
      if (document !== owner) {
        entries.clear();
        owner = document;
      }
      // Edits move the nodes, while the stored part keeps its name.
      const id = source?.binary_item_id;
      if (!read || !id) return null;
      const known = entries.get(id);
      if (known) return known.bitmap;
      if (entries.size >= KEPT) return null;
      const entry = { bitmap: null, loading: true };
      entries.set(id, entry);
      Promise.resolve()
        .then(() => read(section, node))
        .then((bytes) => {
          if (entries.get(id) !== entry) return null;
          if (bytes?.chartWithoutPicture === true) {
            Object.assign(entry, { loading: false, section, node, chartWithoutPicture: true });
            changed();
            return null;
          }
          return bytes ? decode(bytes) : null;
        })
        .then((bitmap) => {
          if (!bitmap || entries.get(id) !== entry) return;
          entry.bitmap = bitmap;
          entry.loading = false;
          changed();
        })
        .catch((error) => {
          // An edit in between makes the answer stale, and the next paint asks again.
          if (error?.message === 'StaleSurfaceResource' && entries.get(id) === entry)
            entries.delete(id);
        })
        .finally(() => {
          entry.loading = false;
        });
      return null;
    },
  };
}
