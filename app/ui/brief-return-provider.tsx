"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { createFlowHandoff } from "@/lib/research-flow-handoff";
import type { BriefSearch } from "@/lib/saved-briefs";

type BriefReturn = { runId: string; search: BriefSearch; scrollY: number };
const BriefReturnContext = createContext<{
  ownerId: string | null;
  flow: ReturnType<typeof createFlowHandoff>;
  open: (entry: BriefReturn) => void;
  take: () => BriefReturn | null;
} | null>(null);

export function BriefReturnProvider({ ownerId, children }: { ownerId: string | null; children: ReactNode }) {
  const pathname = usePathname();
  const entry = useRef<(BriefReturn & { visited: boolean }) | null>(null);
  const value = useMemo(() => ({
    ownerId,
    flow: createFlowHandoff(),
    open(next: BriefReturn) {
      if (ownerId) entry.current = { ...next, visited: false };
    },
    take() {
      if (!entry.current?.visited) return null;
      const previous = entry.current;
      entry.current = null;
      return previous;
    },
  }), [ownerId]);

  useEffect(() => {
    if (pathname !== "/flow") value.flow.clear();
    const previous = entry.current;
    if (!previous || pathname === "/briefs") return;
    if (pathname === `/decisions/${encodeURIComponent(previous.runId)}`) previous.visited = true;
    else entry.current = null;
  }, [pathname, value]);

  return <BriefReturnContext.Provider value={value}>{children}</BriefReturnContext.Provider>;
}

export function useBriefReturn() {
  return useContext(BriefReturnContext);
}
