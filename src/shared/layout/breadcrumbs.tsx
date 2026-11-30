import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/** Lets a detail page add its own name to the header breadcrumbs (Inventory › Items › Acrylic resin). */
const CrumbContext = createContext<{ tail: string | null; setTail: (v: string | null) => void }>({
  tail: null,
  setTail: () => {},
});

export function CrumbProvider({ children }: { children: ReactNode }) {
  const [tail, setTail] = useState<string | null>(null);
  return <CrumbContext.Provider value={{ tail, setTail }}>{children}</CrumbContext.Provider>;
}

export const useCrumbTail = () => useContext(CrumbContext).tail;

export function usePageCrumb(name: string | null | undefined) {
  const { setTail } = useContext(CrumbContext);
  useEffect(() => {
    setTail(name ?? null);
    return () => setTail(null);
  }, [name, setTail]);
}
