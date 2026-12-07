import { summarizeActivity, type Contribution, type Report } from "@/lib/report";

const PER_PAGE = 100;
const MAX_PAGES = 500;
const PROJECT_SAMPLE = 8;
const PROJECT_BATCH_SIZE = 4;
const DAY_MS = 86_400_000;

export class GitLabError extends Error {
  constructor(public readonly status: number, message: string, public readonly upstreamStatus?: number) {
    super(message);
  }
}

export function gitLabBaseUrl(): URL | null {
  const configured = process.env.GITLAB_URL?.trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      return null;
    }
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url;
  } catch {
    return null;
  }
}

class GitLabClient {
  private readonly signal = AbortSignal.timeout(45_000);

  constructor(private readonly base: URL, private readonly token: string) {}

  async get<T>(path: string, params: Record<string, string> = {}) {
    const url = new URL(this.base);
    url.pathname = this.base.pathname.replace(/\/$/, "") + "/api/v4/" + path;
    url.search = new URLSearchParams(params).toString();

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", "PRIVATE-TOKEN": this.token },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([this.signal, AbortSignal.timeout(12_000)]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        const errors: Record<number, [number, string]> = {
          401: [401, "GitLab rejected the token. Check its scopes and expiration, then try again."],
          403: [403, "GitLab denied access. Give the token the read_user and read_api scopes."],
          429: [429, "GitLab is rate-limiting requests. Wait a moment and try again."],
        };
        const [status, message] = errors[response.status] ??
          [502, "GitLab could not return the requested data. Check the instance configuration."];
        throw new GitLabError(status, message, response.status);
      }

      return { data: await response.json() as T, headers: response.headers };
    } catch (error) {
      if (error instanceof GitLabError) throw error;
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new GitLabError(504, "The GitLab request timed out. Try again in a moment.");
      }
      throw new GitLabError(502, "Could not read the GitLab API. Check the instance URL and TLS certificate.");
    }
  }

  async list<T>(path: string, params: Record<string, string>) {
    const records: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data, headers } = await this.get<T[]>(path, {
        ...params, page: String(page), per_page: String(PER_PAGE),
      });
      if (!Array.isArray(data)) {
        throw new GitLabError(502, "GitLab returned an unexpected list response.");
      }
      records.push(...data);
      const next = headers.get("x-next-page");
      if (next === "" || (next === null && data.length < PER_PAGE)) return records;
    }
    throw new GitLabError(502, "GitLab returned more activity than the report can process.");
  }
}

async function getProjectData<T>(gitlab: GitLabClient, path: string): Promise<T | null> {
  try {
    return (await gitlab.get<T>(path)).data;
  } catch (error) {
    if (error instanceof GitLabError) return null;
    throw error;
  }
}

interface Event {
  id: number;
  created_at: string;
  project_id: number | null;
  action_name: string;
  target_type: string | null;
  push_data?: { action: string; commit_count: number; ref_type?: string; ref_count?: number };
}

interface MergeRequest {
  id: number;
  project_id: number;
  target_project_id?: number;
  created_at: string;
  merged_at: string | null;
}

export async function fetchGitLabReport(base: URL, token: string, year: number): Promise<Report> {
  const gitlab = new GitLabClient(base, token);
  const { data: user } = await gitlab.get<{ id: number; name: string; username: string }>("user");
  if (!Number.isSafeInteger(user?.id) || typeof user.name !== "string" || typeof user.username !== "string") {
    throw new GitLabError(502, "GitLab returned an unexpected user response.");
  }

  const now = new Date();
  const start = new Date(Date.UTC(year, 0, 1));
  const nextYear = new Date(Date.UTC(year + 1, 0, 1));
  const end = new Date(Math.min(now.getTime(), nextYear.getTime() - 1));
  const [events, opened, merged] = await Promise.all([
    gitlab.list<Event>("users/" + user.id + "/events", {
      after: new Date(start.getTime() - 2 * DAY_MS).toISOString().slice(0, 10),
      before: new Date(end.getTime() + 2 * DAY_MS).toISOString().slice(0, 10),
      sort: "asc",
    }),
    gitlab.list<MergeRequest>("merge_requests", {
      scope: "created_by_me", state: "all",
      created_after: start.toISOString(), created_before: nextYear.toISOString(),
    }),
    gitlab.list<MergeRequest>("merge_requests", {
      scope: "created_by_me", state: "merged", updated_after: start.toISOString(),
    }),
  ]);

  const contributions: Contribution[] = events
    .filter((event) => !(event.target_type === "MergeRequest" && event.action_name === "opened"))
    .map((event) => {
      const push = event.push_data;
      const isPush = Boolean(push && (push.action === "pushed" || push.action === "created"));
      // Creating a ref can report existing history, including commits already counted on other branches.
      const commits = push?.action === "pushed" && push.ref_type === "branch" &&
        Number.isSafeInteger(push.commit_count) ? Math.max(0, push.commit_count) : 0;
      return {
        id: "event:" + event.id,
        time: event.created_at,
        projectId: event.project_id ?? null,
        commits,
        bulkPush: Boolean(isPush && push?.ref_count && !push.commit_count),
        kind: isPush ? "push" : event.target_type === "Issue" && event.action_name === "opened" ? "issue" : undefined,
      };
    });

  for (const mr of opened) {
    contributions.push({
      id: "mr:" + mr.id, time: mr.created_at,
      projectId: mr.target_project_id ?? mr.project_id ?? null, kind: "mergeRequest",
    });
  }

  const { activeProjects, ...stats } = summarizeActivity(year, contributions, now);
  const mergeRequestsMerged = new Set(merged.filter((mr) => {
    const date = Date.parse(mr.merged_at ?? "");
    return date >= start.getTime() && date <= end.getTime();
  }).map((mr) => mr.id)).size;

  const scores = new Map<string, number>();
  const projectNames = new Map<number, string>();
  let projectStars = 0;
  let projectsAnalyzed = 0;
  const projectsWithCommits = activeProjects.filter((project) => project.commits > 0);
  const projectsToRead = activeProjects.slice(0, Math.max(projectsWithCommits.length, PROJECT_SAMPLE));

  // Read project names in small batches. Language analysis still uses the most active projects.
  for (let index = 0; index < projectsToRead.length; index += PROJECT_BATCH_SIZE) {
    const batch = await Promise.all(projectsToRead.slice(index, index + PROJECT_BATCH_SIZE).map(async (project, offset) => {
      const path = "projects/" + project.id;
      const [details, languages] = await Promise.all([
        getProjectData<{ path_with_namespace?: string; star_count?: number }>(gitlab, path),
        index + offset < PROJECT_SAMPLE ? getProjectData<Record<string, number>>(gitlab, path + "/languages") : null,
      ]);
      return { project, details, languages };
    }));

    for (const { project, details, languages } of batch) {
      if (details?.path_with_namespace) projectNames.set(project.id, details.path_with_namespace);
      if (!details || !languages) continue;
      projectsAnalyzed++;
      projectStars += details.star_count ?? 0;
      const weight = Math.sqrt(project.commits || project.events);
      for (const [language, share] of Object.entries(languages)) {
        if (Number.isFinite(share) && share > 0) {
          scores.set(language, (scores.get(language) ?? 0) + share * weight);
        }
      }
    }
  }

  const commitsByProject = projectsWithCommits.map(({ id, commits }) => ({
    id, commits, name: projectNames.get(id) ?? "Project #" + id,
  }));

  const totalScore = Array.from(scores.values()).reduce((sum, score) => sum + score, 0);
  const topLanguages = Array.from(scores.entries())
    .sort(([a, left], [b, right]) => right - left || a.localeCompare(b))
    .slice(0, 3)
    .map(([name, score]) => ({ name, share: Math.round(score * 100 / totalScore) }));

  return {
    ...stats, year, demo: false, person: { name: user.name, username: user.username },
    mergeRequestsMerged, commitsByProject, topLanguages, projectStars, projectsAnalyzed,
  };
}
