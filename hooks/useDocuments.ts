import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { onDatabaseProblem } from '../lib/storage/db';
import { UNDO_DELETE_MS, Workspace } from '../lib/documents/workspace';

const PROBLEMS = {
  blocked: 'Please close the other tabs of MKtoPDF and reload this one.',
  outdated: 'Please reload this tab. A newer version of MKtoPDF is open.',
};

/** The documents and everything that can be done with them. */
export function useDocuments(workspace: Workspace) {
  const state = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const active = state.docs.find((doc) => doc.id === state.activeId)!;
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const stopProblems = onDatabaseProblem((problem) =>
      toast.error(PROBLEMS[problem], { id: 'database', duration: Infinity }));
    if (!workspace.getSnapshot().persistent) {
      toast.warning('Your documents cannot be loaded or stored. Only the open document is kept.', { id: 'no-documents', duration: 10000 });
    }
    const disconnect = workspace.connect(() => toast.info('This document was deleted in another tab.'));
    return () => {
      disconnect();
      stopProblems();
    };
  }, [workspace]);

  // Closing now would decide the question about the two versions.
  const asking = !!state.conflict;
  useEffect(() => {
    if (!asking) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [asking]);

  const restore = useCallback(async (id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    await workspace.restore(id);
    workspace.open(id);
  }, [workspace]);

  const remove = useCallback((id: string) => {
    const title = workspace.get(id)?.title;
    void workspace.remove(id);
    const toastId = `deleted-${id}`;
    toast('Document deleted', {
      id: toastId,
      description: title,
      duration: UNDO_DELETE_MS,
      action: { label: 'Undo', onClick: () => void restore(id) },
    });
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      toast.dismiss(toastId);
      void workspace.purge(id);
    }, UNDO_DELETE_MS));
  }, [workspace, restore]);

  return {
    ...state,
    active,
    open: workspace.open,
    create: workspace.create,
    rename: workspace.rename,
    duplicate: workspace.duplicate,
    setContent: workspace.setContent,
    resolveConflict: workspace.resolveConflict,
    remove,
    restore,
  };
}
