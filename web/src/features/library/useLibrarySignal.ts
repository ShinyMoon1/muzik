import { useEffect, useState } from "react";

import { onFavoritesChanged, onLibraryChanged } from "./libraryEvents";

/** Re-render a page when any part of the shared library changes. */
export function useLibrarySignal(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    const offLibrary = onLibraryChanged(bump);
    const offFavorites = onFavoritesChanged(bump);
    return () => {
      offLibrary();
      offFavorites();
    };
  }, []);
  return version;
}
