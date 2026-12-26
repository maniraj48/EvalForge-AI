import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const SIDEBAR_STORAGE_KEY = 'evalforge-sidebar-open';

interface WorkspaceContextValue {
  refreshKey: number;
  triggerHomeRefresh: () => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    return saved === 'false' ? false : true;
  });

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(sidebarOpen));
  }, [sidebarOpen]);

  const triggerHomeRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{ refreshKey, triggerHomeRefresh, sidebarOpen, setSidebarOpen, toggleSidebar }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
