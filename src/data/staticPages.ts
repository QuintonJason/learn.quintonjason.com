/**
 * Every page that isn't a lesson or a project brief.
 * The sitemap and llms.txt are both built from this list.
 */
export type StaticPage = {
  path: string;
  title: string;
  description: string;
};

export const staticPages: StaticPage[] = [
  {
    path: '/',
    title: 'Home',
    description: 'Course overview, with shortcuts to lessons by problem.',
  },
  {
    path: '/start-here/',
    title: 'Start Here',
    description: 'First-day setup: GitHub, VS Code, GitHub Desktop, starter files, and GitHub Pages.',
  },
  {
    path: '/modules/',
    title: 'Course Modules',
    description: 'The full class sequence, with in-class focus, project checkpoints, and exit checks.',
  },
  {
    path: '/lessons/',
    title: 'Lessons',
    description: 'All lessons, with search and topic filters.',
  },
  {
    path: '/projects/',
    title: 'Projects',
    description: 'All project briefs, with starter files, requirements, and rubrics.',
  },
  {
    path: '/debugging/',
    title: 'Common Fixes',
    description:
      'Fixes for missing CSS, broken images, GitHub Pages updates, JavaScript, carousels, forms, and mobile layouts.',
  },
  {
    path: '/resources/',
    title: 'Resources',
    description: 'Curated links for tools, HTML, CSS, accessibility, layout practice, and animation.',
  },
  {
    path: '/project-planner/',
    title: 'Project Planner',
    description: 'A printable template for planning goals, audience, pages, content, and tasks.',
  },
  {
    path: '/accessibility-checklist/',
    title: 'Accessibility Checklist',
    description: 'Checks for headings, alt text, labels, keyboard navigation, focus, contrast, and reduced motion.',
  },
  {
    path: '/qa-checklist/',
    title: 'Final QA Checklist',
    description: 'Checks for links, images, responsive layout, console errors, validation, and the live site.',
  },
  {
    path: '/how-to-submit/',
    title: 'How To Submit Projects',
    description: 'What to turn in: the GitHub repository, live URL, and required files.',
  },
  {
    path: '/im-behind/',
    title: "I'm Behind",
    description: 'A recovery path for students who need to catch up.',
  },
];
