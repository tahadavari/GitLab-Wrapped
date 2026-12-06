import type { NextApiRequest, NextApiResponse } from "next";
import { fetchGitLabReport, GitLabError, gitLabBaseUrl } from "@/lib/gitlab";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST to generate a report." });
  }
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    return res.status(415).json({ error: "Send an application/json body." });
  }

  const currentYear = new Date().getUTCFullYear();
  const { token, year } = req.body ?? {};
  if (typeof token !== "string" || !/^[\x21-\x7e]{1,512}$/.test(token)) {
    return res.status(400).json({ error: "Enter a valid GitLab personal access token." });
  }
  if (!Number.isInteger(year) || year < 2011 || year > currentYear) {
    return res.status(400).json({ error: "Choose a year from 2011 through " + currentYear + "." });
  }

  const base = gitLabBaseUrl();
  if (!base) {
    return res.status(503).json({ error: "Set GITLAB_URL on the Wrap server to connect an instance." });
  }

  try {
    const report = await fetchGitLabReport(base, token, year);
    return res.status(200).json(report);
  } catch (error) {
    if (error instanceof GitLabError) return res.status(error.status).json({ error: error.message });
    return res.status(502).json({ error: "GitLab returned data that could not be processed." });
  }
}
