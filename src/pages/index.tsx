import Head from "next/head";
import Link from "next/link";
import type { GetServerSideProps } from "next";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { demoReport, type Report } from "@/lib/report";
import { downloadCard } from "@/lib/export-card";
import ReportLoading from "@/components/ReportLoading";

const chapters = ["Overview", "Rhythm", "Collaboration", "Projects", "Languages", "Recap"];
const number = new Intl.NumberFormat("en");
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => dateFormat.format(new Date(date));

interface HomeProps {
  instance: string | null;
  today: string;
}

export const getServerSideProps: GetServerSideProps<HomeProps> = async () => {
  const { gitLabBaseUrl } = await import("@/lib/gitlab");
  return {
    props: { instance: gitLabBaseUrl()?.href.replace(/\/$/, "") ?? null, today: new Date().toISOString() },
  };
};

export default function Home({ instance, today }: HomeProps) {
  const currentYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [report, setReport] = useState(() => demoReport(currentYear, today));
  const [chapter, setChapter] = useState(0);
  const currentChapter = chapters[chapter];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [nameOnCard, setNameOnCard] = useState("");
  const [exportMessage, setExportMessage] = useState("");
  const storyHeading = useRef<HTMLHeadingElement>(null);
  const shouldFocusReport = useRef(false);

  useEffect(() => {
    if (!loading && shouldFocusReport.current) {
      shouldFocusReport.current = false;
      storyHeading.current?.focus();
    }
  }, [loading, report]);

  function showReport(nextReport: Report) {
    setChapter(0);
    setExportMessage("");
    shouldFocusReport.current = true;
    setReport(nextReport);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const field = event.currentTarget.elements.namedItem("token") as HTMLInputElement;
    const token = field.value.trim();
    if (!token) {
      setError("Enter your GitLab personal access token.");
      field.focus();
      return;
    }
    field.value = "";
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/gitlab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, year }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not generate the report.");
      showReport(result as Report);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not generate the report.");
    } finally {
      setLoading(false);
    }
  }

  function chooseChapter(index: number) {
    setExportMessage("");
    setChapter(Math.max(0, Math.min(index, chapters.length - 1)));
  }

  function handleStoryKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      chooseChapter(chapter + (event.key === "ArrowLeft" ? -1 : 1));
    }
  }

  async function exportReport() {
    try {
      await downloadCard(report, nameOnCard);
      setExportMessage("PNG downloaded.");
    } catch {
      setExportMessage("Could not export the image. Try again.");
    }
  }

  return (
    <>
      <Head>
        <title>GitLab Wrapped · Your year in commits</title>
        <meta name="description" content="Turn your self-managed GitLab activity into a private year in review." />
        <meta name="referrer" content="no-referrer" />
        <link rel="icon" href="/wrap.png" type="image/png" />
      </Head>
      <header className="shell masthead">
        <Link className="wordmark" href="/" aria-label="GitLab Wrapped home">
          <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
          GitLab Wrapped
        </Link>
        <span className="masthead-label">Self-managed edition</span>
      </header>

      <main className="shell workspace">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">Your year<br />in <span>commits.</span></h1>
          <p className="lede">Replay a year of pushes, streaks and merge requests from your GitLab instance.</p>
          <form onSubmit={handleSubmit} className="connect">
            <div className="instance">
              <span className="instance-indicator" data-ready={Boolean(instance)} aria-hidden="true" />
              <span>{instance ? new URL(instance).host + new URL(instance).pathname.replace(/\/$/, "") : "GitLab instance not configured"}</span>
            </div>
            <div className="fields">
              <label>
                Year
                <select value={year} onChange={(event) => setYear(Number(event.target.value))} disabled={loading}>
                  {Array.from({ length: currentYear - 2011 + 1 }, (_, index) => currentYear - index)
                    .map((option) => <option key={option}>{option}</option>)}
                </select>
              </label>
              <label>
                Personal access token
                <input name="token" type="password" autoComplete="off" disabled={!instance || loading}
                  maxLength={512} placeholder="glpat-…" required={Boolean(instance)} aria-describedby="token-help" />
              </label>
            </div>
            {instance
              ? <p id="token-help" className="hint">Use <code>read_user</code> and <code>read_api</code>. Your token is used for this request only.</p>
              : <p id="token-help" className="hint">Set <code>GITLAB_URL</code> on this server to generate your own report.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="actions">
              <button type="submit" className="button primary" disabled={!instance || loading}>
                {loading ? "Generating…" : "Generate wrap"}<span aria-hidden="true">↗</span>
              </button>
              <button type="button" className="button secondary" disabled={loading}
                onClick={() => { setError(""); showReport(demoReport(year, today)); }}>
                Try demo
              </button>
            </div>
          </form>
        </section>

        <section className="story" aria-labelledby={loading ? "story-loading-title" : "story-title"} onKeyDown={handleStoryKeys}>
          {loading && <ReportLoading year={year} />}
          <div className="story-head" hidden={loading}>
            <div className="story-meta">
              <span>{report.demo ? "Demo report" : "Your report"}</span>
              <span>@{report.person.username} <b>·</b> {report.year}</span>
            </div>
            <nav aria-label="Story chapters" className="chapter-nav">
              {chapters.map((name, index) => (
                <button key={name} type="button"
                  aria-current={index === chapter ? "step" : undefined}
                  aria-label={name}
                  onClick={() => chooseChapter(index)}><span /></button>
              ))}
            </nav>
          </div>

          <div className="story-main" aria-live="polite" hidden={loading}>
            <h2 id="story-title" tabIndex={-1} ref={storyHeading}>{currentChapter}</h2>
            <div key={chapter + "-" + report.year + "-" + report.person.username} className="chapter">
              {currentChapter === "Overview" && (
                <>
                  <div className="lead-metric"><strong>{number.format(report.pushedCommits)}</strong><span>commits pushed to existing branches</span></div>
                  <MonthlyChart report={report} />
                  <div className="story-note">
                    {report.bestMonth ? report.bestMonth.name + " was the busiest month" : "No activity for the selected year"}
                    {report.bulkPushes > 0 && <span> · GitLab omitted commit counts for {report.bulkPushes} bulk pushes</span>}
                  </div>
                </>
              )}

              {currentChapter === "Rhythm" && (
                <>
                  <div className="lead-metric"><strong>{number.format(report.longestStreak)}</strong><span>days in a row</span></div>
                  <Calendar report={report} />
                  <p className="story-note">
                    {report.activeDays} active days
                    {report.bestDay ? " · Peak day " + dateLabel(report.bestDay.date) : ""}
                  </p>
                </>
              )}

              {currentChapter === "Collaboration" && (
                <>
                  <div className="lead-metric"><strong>{number.format(report.projectCount)}</strong><span>projects touched</span></div>
                  <dl className="story-list">
                    <div><dt>Merge requests opened</dt><dd>{number.format(report.mergeRequestsOpened)}</dd></div>
                    <div><dt>Your merge requests merged</dt><dd>{number.format(report.mergeRequestsMerged)}</dd></div>
                    <div><dt>Issues opened</dt><dd>{number.format(report.issuesOpened)}</dd></div>
                  </dl>
                </>
              )}

              {currentChapter === "Projects" && (
                <>
                  <h3 className="secondary-heading">Commits by project</h3>
                  {report.commitsByProject.length > 0 ? (
                    <dl className="story-list project-list" aria-label="Commits pushed by project" tabIndex={0}>
                      {report.commitsByProject.map(({ id, name, commits }) => (
                        <div key={id}><dt dir="auto">{name}</dt><dd>{number.format(commits)}</dd></div>
                      ))}
                    </dl>
                  ) : <p className="story-note">No pushed commits recorded by project for this year.</p>}
                  <p className="story-note">
                    Counts are from pushes to existing branches.
                    {report.bulkPushes > 0 && " Bulk pushes without commit counts are excluded."}
                  </p>
                </>
              )}

              {currentChapter === "Languages" && (
                <>
                  <h3 className="secondary-heading">Top languages</h3>
                  {report.topLanguages.length > 0 ? (
                    <ol className="language-list">
                      {report.topLanguages.map(({ name, share }) => (
                        <li key={name}>
                          <div><span>{name}</span><strong>{share}%</strong></div>
                          <progress max={100} value={share} aria-label={name} />
                        </li>
                      ))}
                    </ol>
                  ) : <p className="story-note">GitLab returned no language data for these projects.</p>}
                  {report.projectsAnalyzed > 0 && <p className="story-note">
                    {number.format(report.projectStars)} current stars across {report.projectsAnalyzed} analyzed projects
                  </p>}
                </>
              )}

              {currentChapter === "Recap" && (
                <>
                  <h3 className="secondary-heading recap-name">{report.person.name}</h3>
                  <dl className="story-list">
                    <div><dt>Activity events</dt><dd>{number.format(report.totalEvents)}</dd></div>
                    <div><dt>Pushes</dt><dd>{number.format(report.pushes)}</dd></div>
                    <div><dt>Longest streak</dt><dd>{report.longestStreak} days</dd></div>
                  </dl>
                  <div className="export-name">
                    <label htmlFor="export-name">Name on PNG</label>
                    <input id="export-name" type="text" value={nameOnCard} maxLength={60}
                      dir="auto" autoComplete="off" placeholder="Optional"
                      aria-describedby="export-name-help"
                      onChange={(event) => {
                        setNameOnCard(event.target.value);
                        setExportMessage("");
                      }} />
                    <p id="export-name-help">Leave blank to export anonymously.</p>
                  </div>
                  <button type="button" className="button export" onClick={exportReport}>
                    Download PNG <span aria-hidden="true">↓</span>
                  </button>
                  <p className="export-status" role="status">{exportMessage}</p>
                </>
              )}
            </div>
          </div>

          <div className="story-foot" hidden={loading}>
            <span className="chapter-count">{chapter + 1} / {chapters.length}</span>
            <div className="story-controls">
              <button type="button" aria-label="Previous chapter" onClick={() => chooseChapter(chapter - 1)}
                disabled={chapter === 0}>←</button>
              <button type="button" aria-label="Next chapter" onClick={() => chooseChapter(chapter + 1)}
                disabled={chapter === chapters.length - 1}>→</button>
            </div>
          </div>
        </section>
      </main>

      <footer className="shell footer">
        <span>GitLab activity is grouped by UTC date.</span>
        <a href="https://github.com/gabriel-pineda/git-wrapped-api" target="_blank" rel="noreferrer">Upstream API ↗</a>
      </footer>
    </>
  );
}

function MonthlyChart({ report }: { report: Report }) {
  const peak = Math.max(1, ...report.months.map((month) => month.events));
  return (
    <ul className="monthly-chart" aria-label="Activity events by month">
      {report.months.map((month) => (
        <li title={month.name + " · " + month.events + " events"} key={month.name} aria-label={month.name + ": " + month.events}>
          <div className="chart-track">
            <div className="chart-bar" data-peak={month.events > 0 && month.name === report.bestMonth?.name}
              style={{ height: Math.max(3, month.events * 100 / peak) + "%" }} />
          </div>
          <span aria-hidden="true">{month.name.slice(0, 3)}</span>
        </li>
      ))}
    </ul>
  );
}

function Calendar({ report }: { report: Report }) {
  const firstDay = new Date(report.year + "-01-01").getUTCDay();
  const offset = (firstDay + 6) % 7;
  return (
    <div className="calendar" role="img" aria-label={report.activeDays + " active days in " + report.year}>
      {Array.from({ length: offset }, (_, i) => <i key={"blank-" + i} data-level="blank" />)}
      {report.days.map((day) => (
        <i key={day.date} title={dateLabel(day.date) + " · " + day.events + " events"}
          data-level={Math.min(day.events, 3)} />
      ))}
    </div>
  );
}
