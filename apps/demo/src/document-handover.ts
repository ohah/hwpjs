/**
 * Each framework example is a page of its own. The open document goes along to the next one: it waits
 * in the storage of the browser while the page changes and is taken out again at once.
 */
export interface HandedDocument {
  readonly name: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Whether it has changes that are in no file. */
  readonly unsaved: boolean;
}
export interface HandoverStore {
  put(value: HandedDocument & { at: number }): Promise<void>;
  /** Takes the document out. */
  take(): Promise<(HandedDocument & { at: number }) | undefined>;
}

/** What nobody took in this time belongs to a page that never came up. */
const FRESH = 60_000;

export function browserHandoverStore(factory: IDBFactory | undefined): HandoverStore | null {
  if (!factory) return null;
  const NAME = 'hwpjs-demo-handover',
    TABLE = 'document';
  const run = <T>(work: (table: IDBObjectStore, settle: (value: T) => void) => void) =>
    new Promise<T>((resolve, reject) => {
      const opening = factory.open(NAME, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(TABLE);
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const database = opening.result,
          change = database.transaction(TABLE, 'readwrite');
        let value: T;
        change.oncomplete = () => {
          database.close();
          resolve(value);
        };
        change.onerror = change.onabort = () => {
          database.close();
          reject(change.error);
        };
        work(change.objectStore(TABLE), (next) => {
          value = next;
        });
      };
    });
  return {
    put: (value) => run<void>((table) => void table.put(value, TABLE)),
    take: () =>
      run((table, settle) => {
        const reading = table.get(TABLE);
        reading.onsuccess = () => settle(reading.result);
        table.delete(TABLE);
      }),
  };
}

export function createDocumentHandover(options: {
  store: HandoverStore | null;
  /** The open document as a file, or null when it has to stay here. */
  capture(): Promise<HandedDocument | null>;
  /** Leaves for the page without another question. */
  leave(href: string): void;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  let leaving = false;
  return {
    /** Follows a plain click on a link to another example. */
    follow(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement;
      if (
        !options.store ||
        !link ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        link.getAttribute('aria-current') === 'page'
      )
        return;
      event.preventDefault();
      if (leaving) return;
      leaving = true;
      const { store } = options;
      void (async () => {
        try {
          const document = await options.capture();
          if (document) await store.put({ ...document, at: now() });
          options.leave(link.href);
        } catch {
          // The browser goes there itself and asks about what is not saved.
          link.ownerDocument.defaultView?.location.assign(link.href);
        } finally {
          leaving = false;
        }
      })();
    },
    /** The document that the page before this one left here. */
    async receive(): Promise<HandedDocument | null> {
      try {
        const found = await options.store?.take();
        return found && now() - found.at < FRESH ? found : null;
      } catch {
        return null;
      }
    },
  };
}
