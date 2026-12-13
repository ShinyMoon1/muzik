const LIBRARY_EVENT = "muzik:library-changed";
const FAVORITES_EVENT = "muzik:favorites-changed";

export function emitLibraryChanged(): void {
  window.dispatchEvent(new Event(LIBRARY_EVENT));
}

export function onLibraryChanged(handler: () => void): () => void {
  window.addEventListener(LIBRARY_EVENT, handler);
  return () => window.removeEventListener(LIBRARY_EVENT, handler);
}

export function emitFavoritesChanged(): void {
  window.dispatchEvent(new Event(FAVORITES_EVENT));
}

export function onFavoritesChanged(handler: () => void): () => void {
  window.addEventListener(FAVORITES_EVENT, handler);
  return () => window.removeEventListener(FAVORITES_EVENT, handler);
}
