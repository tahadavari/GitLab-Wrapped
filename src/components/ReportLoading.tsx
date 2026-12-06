const commits = [
  [7, 67], [23, 67], [39, 27], [48, 67], [61, 27], [77, 67], [93, 67],
];

export default function ReportLoading({ year }: { year: number }) {
  return (
    <div className="story-loading">
      <div className="story-meta">
        <span>GitLab activity</span>
        <span>{year}</span>
      </div>
      <div className="loading-body">
        <div className="commit-graph" aria-hidden="true">
          <div className="commit-rail" />
          <div className="commit-branch" />
          {commits.map(([x, y], index) => (
            <span key={x} className="commit-node" data-branch={y === 27}
              style={{ left: x + "%", top: y + "%", animationDelay: index * 160 + "ms" }} />
          ))}
        </div>
        <h2 id="story-loading-title">Building your wrap</h2>
        <p role="status">Reading your commits and project activity from GitLab…</p>
      </div>
      <div className="loading-trail" aria-hidden="true"><span /></div>
    </div>
  );
}
