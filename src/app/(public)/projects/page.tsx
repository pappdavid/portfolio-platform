import { Metadata } from 'next';
import { ProjectsContent } from '@/components/projects/projects-content';

const description =
  'Personal engineering projects with browser demos, source links where available, and local-first developer tools.';

export const metadata: Metadata = {
  title: 'Showcase — David Papp',
  description,
  openGraph: {
    title: 'Showcase — David Papp',
    description,
    url: '/projects',
    images: [
      {
        url: '/og-preview.jpg',
        width: 1024,
        height: 1024,
        alt: 'Illustrated terminal for David Papp’s portfolio'
      }
    ],
    type: 'website'
  },
  twitter: { card: 'summary', images: ['/og-preview.jpg'] }
};

export default function ProjectsPage() {
  return <ProjectsContent />;
}
