export interface HeatmapItem {
  id: string;
  accuracy?: number;
  speed?: number;
}

const labels = ["Accuracy", "Speed", "On target"];
const colors = ["#fb657a", "#facc45", "#34d399"];

export function progressBand(item: HeatmapItem) {
  if (item.accuracy === undefined) return -1;
  if (item.accuracy < 0.98) return 0;
  return (item.speed ?? 0) < 0.98 ? 1 : 2;
}

export function progressColor(item: HeatmapItem) {
  const band = progressBand(item);
  if (band < 0) return "var(--border-subtle)";
  if (band === 2) return colors[2];
  const fraction =
    band === 0 ? ((item.accuracy ?? 0) - 0.85) / 0.13 : ((item.speed ?? 0) - 0.5) / 0.48;
  return `color-mix(in srgb, ${colors[band + 1]} ${Math.max(0, fraction) * 100}%, ${colors[band]})`;
}

export class HeatmapRenderer {
  constructor(private container: HTMLElement) {}

  render(letters: HeatmapItem[], pairs: HeatmapItem[], triples: HeatmapItem[]) {
    const grid = document.createElement("div");
    grid.className = "unigram-grid";
    for (const item of letters.sort((a, b) => a.id.localeCompare(b.id))) {
      const node = document.createElement("div");
      node.className = "unigram-node";
      node.textContent = item.id.toUpperCase();
      if (item.accuracy !== undefined) {
        node.style.backgroundColor = progressColor(item);
        node.style.color = "#151921";
        const speed =
          item.speed === undefined
            ? "No timing yet"
            : `${Math.floor(item.speed * 100)}% of target speed`;
        node.title = `${(item.accuracy * 100).toFixed(1)}% accuracy · ${speed}`;
      }
      grid.append(node);
    }
    this.container.replaceChildren(grid);
    const chart = document.createElement("div");
    chart.className = "progress-chart";
    chart.append(document.createElement("span"));
    labels.forEach((label, i) => {
      const heading = document.createElement("span");
      heading.style.color = colors[i];
      heading.textContent = label;
      chart.append(heading);
    });
    for (const [label, items] of [
      ["Bigrams", pairs],
      ["Trigrams", triples],
    ] as const) {
      const counts = [0, 0, 0];
      for (const item of items) {
        const band = progressBand(item);
        if (band >= 0) counts[band]++;
      }
      const total = counts.reduce((sum, n) => sum + n, 0);
      const name = document.createElement("span");
      name.textContent = label;
      chart.append(name);
      counts.forEach((count, i) => {
        const cell = document.createElement("div");
        const track = document.createElement("div");
        const bar = document.createElement("div");
        bar.style.background = colors[i];
        bar.style.width = `${(100 * count) / (total || 1)}%`;
        track.append(bar);
        cell.append(track, String(count));
        chart.append(cell);
      });
    }
    this.container.append(chart);
  }
}
