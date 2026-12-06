export interface Contribution {
  id: string;
  time: string;
  projectId: number | null;
  commits?: number;
  bulkPush?: boolean;
  kind?: "push" | "mergeRequest" | "issue";
}

interface ProjectActivity {
  id: number;
  events: number;
  commits: number;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DAY_MS = 86_400_000;

export function summarizeActivity(year: number, contributions: Contribution[], now: Date) {
  const start = Date.UTC(year, 0, 1);
  const end = Math.min(now.getTime(), Date.UTC(year + 1, 0, 1) - 1);
  const days = Array.from({ length: Math.floor((end - start) / DAY_MS) + 1 }, (_, index) => ({
    date: new Date(start + index * DAY_MS).toISOString().slice(0, 10),
    events: 0,
  }));
  const months = MONTHS.map((name) => ({ name, events: 0 }));
  const projects = new Map<number, ProjectActivity>();
  const seen = new Set<string>();
  let totalEvents = 0;
  let pushedCommits = 0;
  let bulkPushes = 0;
  let pushes = 0;
  let issuesOpened = 0;
  let mergeRequestsOpened = 0;

  for (const contribution of contributions) {
    const time = Date.parse(contribution.time);
    if (!Number.isFinite(time) || time < start || time > end || seen.has(contribution.id)) {
      continue;
    }
    seen.add(contribution.id);
    days[Math.floor((time - start) / DAY_MS)].events += 1;
    months[new Date(time).getUTCMonth()].events += 1;
    totalEvents += 1;
    pushedCommits += contribution.commits ?? 0;
    bulkPushes += Number(contribution.bulkPush === true);
    pushes += Number(contribution.kind === "push");
    issuesOpened += Number(contribution.kind === "issue");
    mergeRequestsOpened += Number(contribution.kind === "mergeRequest");

    if (contribution.projectId !== null) {
      const project = projects.get(contribution.projectId) ?? {
        id: contribution.projectId,
        events: 0,
        commits: 0,
      };
      project.events += 1;
      project.commits += contribution.commits ?? 0;
      projects.set(project.id, project);
    }
  }

  let streak = 0;
  let longestStreak = 0;
  let bestDay = days[0];
  for (const day of days) {
    streak = day.events > 0 ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
    if (day.events > bestDay.events) bestDay = day;
  }
  const bestMonth = months.reduce((best, month) => month.events > best.events ? month : best);
  const activeProjects = Array.from(projects.values())
    .sort((a, b) => b.commits - a.commits || b.events - a.events || a.id - b.id);

  return {
    activeProjects, days, months, totalEvents, pushedCommits, bulkPushes, pushes,
    issuesOpened, mergeRequestsOpened, longestStreak,
    projectCount: activeProjects.length,
    activeDays: days.filter((day) => day.events > 0).length,
    bestDay: bestDay.events ? bestDay : null,
    bestMonth: bestMonth.events ? bestMonth : null,
  };
}

type ActivitySummary = Omit<ReturnType<typeof summarizeActivity>, "activeProjects">;

export interface Report extends ActivitySummary {
  year: number;
  person: { name: string; username: string };
  mergeRequestsMerged: number;
  commitsByProject: { id: number; name: string; commits: number }[];
  topLanguages: { name: string; share: number }[];
  projectStars: number;
  projectsAnalyzed: number;
  demo: boolean;
}

export function demoReport(year: number, today: string): Report {
  const contributions: Contribution[] = [];
  for (let day = 0; day < 366; day++) {
    const date = new Date(Date.UTC(year, 0, day + 1));
    if (date.getUTCFullYear() !== year) break;
    const density = [5, 6, 8, 7, 4, 8, 9, 6, 9, 10, 8, 5][date.getUTCMonth()];
    const count = (day * 79 + Math.floor(day / 5) * 17) % 13;
    if (count >= density || day % 17 === 0) continue;

    const time = date.toISOString();
    const id = String(day);
    const projectId = day % 8 + 1;
    contributions.push({ id, time, projectId, kind: "push", commits: 1 + (day * 13) % 9 });
    if (day % 3 === 0) {
      contributions.push({ id: id + "-mr", time, projectId, kind: "mergeRequest" });
    }
    if (day % 5 === 0) {
      contributions.push({ id: id + "-issue", time, projectId, kind: "issue" });
    }
  }

  const { activeProjects, ...stats } = summarizeActivity(year, contributions, new Date(today));
  return {
    ...stats, year, demo: true, person: { name: "Alex Morgan", username: "alex" },
    mergeRequestsMerged: Math.floor(stats.mergeRequestsOpened * 0.85),
    projectStars: 58,
    projectsAnalyzed: activeProjects.length,
    commitsByProject: activeProjects
      .filter((project) => project.commits > 0)
      .map(({ id, commits }) => ({ id, commits, name: "demo/project-" + id })),
    topLanguages: [
      { name: "TypeScript", share: 54 },
      { name: "Python", share: 27 },
      { name: "Go", share: 12 },
    ],
  };
}
