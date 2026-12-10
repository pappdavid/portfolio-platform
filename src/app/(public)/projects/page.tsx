import { Metadata } from 'next';
import { ProjectsContent } from '@/components/projects/projects-content';

export const metadata: Metadata = {
  title: 'Showcase — David Papp',
  description:
    'Personal engineering projects with browser demos, source links where available, and local-first developer tools.'
};

export default function ProjectsPage() {
  return <ProjectsContent />;
}
