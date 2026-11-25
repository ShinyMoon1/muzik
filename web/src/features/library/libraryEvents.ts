const EVENT_NAME = "muzik:library-changed";

export function emitLibraryChanged(): void {
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function onLibraryChanged(handler: () => void): () => void {
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
