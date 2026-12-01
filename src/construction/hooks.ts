import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { must, useDivision } from '@/shared/hooks/useData';
import type { Project, ProjectCost } from './types';

export const useConstruction = () => useDivision('construction');

/** Projects with their cost totals and health (RLS: site supervisors see only their sites) */
export function useProjectCosts() {
  return useQuery({
    queryKey: ['construction', 'project-costs'],
    queryFn: async () => must(await supabase.from('project_costs').select('*').order('name')) as ProjectCost[],
  });
}

export function useProjects() {
  return useQuery({
    queryKey: ['construction', 'projects'],
    staleTime: 60_000,
    queryFn: async () => must(await supabase.from('projects').select('*, client:customers(name), site:locations(name)').order('name')) as Project[],
  });
}

/** The Hardware division id (site supervisors don't have Hardware access, but may read its products for requests) */
export function useHardwareDivisionId() {
  return useQuery({
    queryKey: ['division-id', 'hardware'],
    staleTime: Infinity,
    queryFn: async () => (must(await supabase.from('divisions').select('id').eq('code', 'hardware').maybeSingle()) as { id: string } | null)?.id ?? null,
  });
}

/** Clamp a progress value for bars */
export const pct = (n: number | null | undefined) => Math.max(0, Math.min(100, Number(n ?? 0)));
