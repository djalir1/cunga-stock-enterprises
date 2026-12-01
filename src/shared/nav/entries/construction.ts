import { lazy } from 'react';
import { Building2, ClipboardList, FileSignature, HardHat, Users } from 'lucide-react';
import { defineNav } from '../types';

const Projects = lazy(() => import('@/construction/pages/Projects'));
const ProjectDetail = lazy(() => import('@/construction/pages/ProjectDetail'));
const Materials = lazy(() => import('@/construction/pages/Materials'));
const Properties = lazy(() => import('@/construction/pages/Properties'));
const Contracts = lazy(() => import('@/construction/pages/Contracts'));
const ContractDetail = lazy(() => import('@/construction/pages/ContractDetail'));
const Labour = lazy(() => import('@/construction/pages/Labour'));

export default defineNav({
  pages: [
    { key: 'projects', section: 'construction', order: 10, path: '/construction/projects', icon: HardHat, labelKey: 'nav.pages.projects', division: 'construction',
      perm: 'projects.view', screen: Projects },
    { key: 'materials', section: 'construction', order: 20, path: '/construction/materials', icon: ClipboardList, labelKey: 'nav.pages.materials', division: 'construction',
      perm: ['materials.request', 'materials.approve'], screen: Materials },
    { key: 'properties', section: 'construction', order: 30, path: '/construction/properties', icon: Building2, labelKey: 'nav.pages.properties', division: 'construction',
      perm: ['properties.manage', 'contracts.manage', 'projects.view'], screen: Properties },
    { key: 'contracts', section: 'construction', order: 40, path: '/construction/contracts', icon: FileSignature, labelKey: 'nav.pages.contracts', division: 'construction',
      perm: ['contracts.manage', 'finance.view'], screen: Contracts },
    { key: 'labour', section: 'construction', order: 50, path: '/construction/labour', icon: Users, labelKey: 'nav.pages.labour', division: 'construction',
      perm: ['labour.manage', 'finance.view'], screen: Labour },
  ],
  routes: [
    { path: '/construction/projects/:id', screen: ProjectDetail },
    { path: '/construction/contracts/:id', screen: ContractDetail },
  ],
});
