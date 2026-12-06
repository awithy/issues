import type { Project } from '../../src/shared/types';

/** The mockup's hues, shared by project icons, avatars, and label dots. Red is excluded: it signals danger and bugs. */
export const hues = ['#7c8cff', '#4cc38a', '#f0b45a', '#b48cff', '#5fa8ff', '#5fc8c0'];

export function stableColor(text: string, palette = hues) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return palette[(hash >>> 0) % palette.length];
}

export function projectsWithIcons(projects: Project[]) {
  const entries = projects.map(project => {
    const [first, second = ''] = project.title.normalize().toUpperCase();
    return { project, first, second };
  });
  const counts = new Map<string, number>();
  for (const { first } of entries) counts.set(first, (counts.get(first) ?? 0) + 1);
  return entries.map(({ project, first, second }) => ({
    project,
    initials: counts.get(first) === 1 ? first : first + second,
    color: stableColor(project.title),
  }));
}
