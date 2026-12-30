import { lessons } from '../data/lessons';
import { courseModules } from '../data/modules';
import { projects } from '../data/projects';
import { staticPages } from '../data/staticPages';

// A plain-text guide to the site for AI assistants: https://llmstxt.org/

const siteUrl = 'https://learn.quintonjason.com';

const link = (title: string, path: string, description: string) =>
  `- [${title}](${new URL(path, siteUrl)}): ${description}`;

const lessonsByPath = new Map(lessons.map((lesson) => [`/lessons/${lesson.slug}/`, lesson]));

const moduleSections = courseModules.map((courseModule) => {
  const links = courseModule.lessons.map(({ href }) => {
    const lesson = lessonsByPath.get(href);
    if (!lesson) throw new Error(`Module ${courseModule.number} links to a missing lesson: ${href}`);
    return link(lesson.title, href, lesson.summary);
  });
  return [`## Module ${Number(courseModule.number)}: ${courseModule.title}`, links.join('\n')];
});

// A lesson that isn't in a module yet should still be listed.
const modulePaths = new Set(courseModules.flatMap(({ lessons }) => lessons.map(({ href }) => href)));
const otherLessons = [...lessonsByPath].filter(([path]) => !modulePaths.has(path));

const sections = [
  '# ART 3020 Web Design Course Guide',
  '> A beginner web design course by Quinton Jason, covering HTML, CSS, JavaScript, accessibility, responsive design, UX, and publishing with GitHub Pages.',
  'The readers are design students who are new to code. Modules and their lessons are listed in the order they are taught, so earlier lessons show what a student has already covered.',
  '## Course pages',
  staticPages.map(({ title, path, description }) => link(title, path, description)).join('\n'),
  '## Projects',
  projects.map(({ title, slug, summary }) => link(title, `/projects/${slug}/`, summary)).join('\n'),
  ...moduleSections.flat(),
  ...(otherLessons.length > 0
    ? [
        '## More lessons',
        otherLessons.map(([path, { title, summary }]) => link(title, path, summary)).join('\n'),
      ]
    : []),
];

export function GET() {
  return new Response(`${sections.join('\n\n')}\n`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}
