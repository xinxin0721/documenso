import { useEffect, useMemo } from 'react';

import { useSessionStorage } from './use-session-storage';

/**
 * A context-aware bulk selection hook that automatically clears the selection
 * when the context (e.g. teamUrl, folderId, status) changes.
 *
 * Uses an additional sessionStorage key (`${key}-context`) to persist the last
 * context so that stale selections are detected even across component remounts.
 */
export function useBulkSelection(key: string, contextKey: string) {
  const [rowSelection, setRowSelection] = useSessionStorage<Record<string, boolean>>(key, {});
  const [selectionContext, setSelectionContext] = useSessionStorage<string>(
    `${key}-context`,
    '',
  );

  useEffect(() => {
    if (selectionContext !== '' && selectionContext !== contextKey) {
      setRowSelection({});
    }

    if (selectionContext !== contextKey) {
      setSelectionContext(contextKey);
    }
  }, [contextKey, selectionContext, setRowSelection, setSelectionContext]);

  const selectedIds = useMemo(() => {
    return Object.keys(rowSelection).filter((id) => rowSelection[id]);
  }, [rowSelection]);

  return { rowSelection, setRowSelection, selectedIds } as const;
}
