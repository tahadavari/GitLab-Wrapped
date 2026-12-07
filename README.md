# GitLab Wrapped

**Your year in commits, on your own GitLab instance.**

GitLab Wrapped turns a year of activity into six interactive chapters, from your push activity to the projects you worked on most. Run it beside your self-managed GitLab instance and download a recap card you can share.

[Quick start](#quick-start) · [What's in a wrap](#whats-in-a-wrap) · [Deployment](#deployment) · [Privacy](#privacy)

![GitLab Wrapped home page with a demo year's activity chart](docs/overview.png)

*The screenshots use demo data. Select **Try demo** to explore the report without an instance or access token.*

## Quick start

You'll need **Node.js 22 or later** and a GitLab instance the app can reach.

```sh
git clone https://github.com/tahadavari/GitLab-Wrapped.git
cd GitLab-Wrapped
npm ci
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local` in place of `cp` and `npm.cmd` if PowerShell blocks the npm script shim.

Set `GITLAB_URL` in `.env.local` to the canonical URL of your GitLab instance, including its installation subpath if it has one.

```dotenv
GITLAB_URL=https://gitlab.example.internal
```

```sh
npm run dev -- --hostname 127.0.0.1
```

1. Open [localhost:3000](http://localhost:3000).
2. In your GitLab account, create a [personal access token](https://docs.gitlab.com/user/profile/personal_access_tokens/) with `read_user` and `read_api`.
3. Pick a year, enter the token and select **Generate wrap**.

While GitLab responds, an animated commit graph shows that the request is in progress. The loading state respects the browser's reduced-motion preference.

![Animated commit graph shown while the report loads](docs/loading.png)

## What's in a wrap

| Chapter | What you get |
| --- | --- |
| **Overview** | Pushed commit count and an activity chart for the year |
| **Rhythm** | Daily calendar, longest active streak and peak day |
| **Collaboration** | Projects touched, opened issues, and merge requests opened or merged |
| **Projects** | Pushed commits by project, sorted from highest to lowest |
| **Languages** | Top languages and current star counts across up to eight accessible projects |
| **Recap** | Yearly totals and a downloadable 1200 × 800 PNG |

Use the chapter controls or the arrow keys to move through a report. On **Recap**, leave **Name on PNG** blank for an anonymous card or type a display name of your choice. The PNG includes aggregate metrics. Project names, per-project counts and GitLab usernames stay out of the image and filename.

### How the numbers are calculated

- **Pushed commits** sum the counts GitLab reports in pushes to existing branches. Branch creation and tag events can include older history, so they contribute activity without increasing the commit total. The metric counts pushes from your account and can include commits written by others or pushed more than once. Bulk pushes without commit details are flagged in the report.
- **Activity** combines visible events with authored merge requests opened in the selected year. The calendar and streaks use UTC dates and one count per event. GitLab removes activity events older than three years.
- **Merge requests merged** counts requests you authored that merged during the selected year, even when someone else merged them or you opened them earlier.
- **Projects** use the recorded push counts. When GitLab withholds a project's name, the report displays its ID.
- **Languages and stars** use current project metadata. Language shares are weighted by the square root of the project's commit count, or its event count when it has no recorded commits.

## Deployment

Each deployment connects to one GitLab instance. Restart the app after changing `GITLAB_URL`.

| Variable | Purpose |
| --- | --- |
| `GITLAB_URL` | Instance base URL, such as `https://example.internal/gitlab`. Omit it for demo-only use. |
| `NODE_EXTRA_CA_CERTS` | Optional path to a PEM certificate for an internal CA. Set it in the Node process environment before startup. |
| `GITHUB_TOKEN` | Optional token for the inherited GitHub endpoint at `GET /api/stats`. GitLab reports use the token entered in the form. |

### Node.js

```sh
npm ci
npm run build
npm start -- --hostname 127.0.0.1
```

### Docker

```sh
docker build -t gitlab-wrapped .
docker run --rm -p 127.0.0.1:3000:3000 --env-file .env.local gitlab-wrapped
```

The Node host or container must be able to resolve and reach the configured GitLab instance. If you use an internal CA with Docker, mount the CA file into the container and set `NODE_EXTRA_CA_CERTS` to that in-container path. The app expects the canonical instance URL and rejects GitLab redirects.

For a shared installation, place the app behind an HTTPS reverse proxy and keep request bodies out of the proxy logs.

## Privacy

The app uses the personal access token for read-only GitLab API requests during report generation. It does not persist the token or report. The generated report stays in the open browser tab, and the PNG is rendered in the browser. Review the card before sharing activity metrics outside your team.

## API and development

`POST /api/gitlab` accepts a JSON body with `token` and an integer `year`. It returns the generated report with `Cache-Control: private, no-store`. Use the same token scopes as the web form.

```powershell
$token = Read-Host 'GitLab access token' -MaskInput
$body = @{ token = $token; year = [DateTime]::UtcNow.Year } | ConvertTo-Json -Compress
try {
    Invoke-RestMethod http://127.0.0.1:3000/api/gitlab -Method Post -ContentType 'application/json' -Body $body
} finally {
    Remove-Variable token, body
}
```

```sh
npm run lint
npm run typecheck
npm run build
```

| Path | Responsibility |
| --- | --- |
| `src/pages/index.tsx` | Report form, story navigation and chapters |
| `src/components/ReportLoading.tsx` | Animated Git commit graph while a report loads |
| `src/pages/api/gitlab.ts` | Report request validation and response |
| `src/lib/gitlab.ts` | GitLab API fetching, pagination and project metadata |
| `src/lib/report.ts` | Yearly aggregation and demo data |
| `src/lib/export-card.ts` | Browser-side PNG rendering |

GitLab references: [Events API](https://docs.gitlab.com/api/events/) · [Merge Requests API](https://docs.gitlab.com/api/merge_requests/) · [Projects API](https://docs.gitlab.com/api/projects/) · [Token scopes](https://docs.gitlab.com/security/tokens/access_token_scopes/)

## Credits and license

The report experience was inspired by [Git Wrapped](https://git-wrapped.com/) and adapts the MIT-licensed [Git Wrapped API](https://github.com/gabriel-pineda/git-wrapped-api). See the [MIT license](LICENSE).
