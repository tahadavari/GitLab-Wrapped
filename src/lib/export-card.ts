import type { Report } from "@/lib/report";

type CardStats = Pick<Report, "year" | "demo" | "pushedCommits" | "longestStreak" | "projectCount" | "months">;

export async function downloadCard(report: CardStats, nameOnCard: string) {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 800;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");

  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue("--" + name).trim();
  const number = new Intl.NumberFormat("en");
  const purple = color("story-accent");
  const white = color("story-text");
  const muted = color("story-muted");
  const sans = styles.getPropertyValue("--font-display").trim();
  const mono = styles.getPropertyValue("--font-mono").trim();

  context.fillStyle = color("story-bg");
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = color("story-line");
  context.lineWidth = 2;
  context.strokeRect(38, 38, 1124, 724);

  const text = (value: string, x: number, y: number, font: string, fill: string, width = 1030) => {
    context.font = font;
    context.fillStyle = fill;
    context.fillText(value, x, y, width);
  };

  text("GITLAB WRAPPED / " + report.year, 82, 125, "600 26px " + mono, purple);
  text(nameOnCard.trim() || "Year in review", 78, 250, "700 104px " + sans, white);
  if (report.demo) text("DEMO DATA", 83, 300, "400 24px " + mono, muted);
  context.beginPath();
  context.moveTo(82, 345);
  context.lineTo(1118, 345);
  context.stroke();

  const metrics = [
    { label: "Commits pushed", value: report.pushedCommits },
    { label: "Longest streak · days", value: report.longestStreak },
    { label: "Projects touched", value: report.projectCount },
  ];
  metrics.forEach(({ label, value }, index) => {
    const x = 82 + index * 350;
    text(number.format(value), x, 496, "700 82px " + sans, white, 310);
    text(label, x, 539, "400 22px " + mono, muted, 310);
  });

  const peak = Math.max(1, ...report.months.map((month) => month.events));
  report.months.forEach((month, index) => {
    const height = 12 + month.events * 100 / peak;
    context.fillStyle = month.events === 0 ? color("story-line") : purple;
    context.fillRect(82 + index * 87, 715 - height, 79, height);
  });

  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!image) throw new Error("PNG export failed.");

  const url = URL.createObjectURL(image);
  const link = document.createElement("a");
  link.href = url;
  link.download = "gitlab-wrap-" + report.year + (report.demo ? "-demo" : "") + ".png";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}
