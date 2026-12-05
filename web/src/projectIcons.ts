import type { Project } from '../../src/shared/types';

const colors = ['#f0adad', '#f2b981', '#e8cd80', '#a9d3a7', '#8ed2cd', '#a0c3ed', '#ccaeed'];

function projectColor(title: string) {
  let hash = 2166136261;
  for (let i = 0; i < title.length; i++) hash = Math.imul(hash ^ title.charCodeAt(i), 16777619);
  return colors[(hash >>> 0) % colors.length];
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
    color: projectColor(project.title),
  }));
}
