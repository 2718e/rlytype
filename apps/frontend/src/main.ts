/// <reference types="vite/client" />
import { initBackup } from "./backup";
import { inject } from "@vercel/analytics";
import { TypingEngine } from "@rlytype/engine";
import { BatchRenderer, HeatmapRenderer, progressColor } from "@rlytype/ui";
import { storage } from "@rlytype/storage";
import { Stage, LearningMode } from "@rlytype/types";
import { OnboardingTour, TourStep } from "./onboarding";
import { initializeInput } from "./input";

// Initialize Vercel Web Analytics
const backupEnabled = import.meta.env.MODE === "backup";
if (!backupEnabled) inject();
else document.querySelector<HTMLFormElement>("#backup")!.hidden = false;

// --- Mobile Check ---
const isMobile = () => {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
};

if (isMobile()) {
  document.body.innerHTML = `
    <div style="
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100vh;
      text-align: center;
      font-family: sans-serif;
      padding: 20px;
      background-color: #1a1a1a;
      color: #fff;
    ">
      <h1>Desktop Only</h1>
      <p>This application is designed for desktop use only. Please visit us on a computer for the best experience.</p>
    </div>
  `;
  throw new Error("Mobile device detected. App stopped.");
}

// --- DOM References ---
const sidebar = document.getElementById("sidebar")!;
const sidebarToggle = document.getElementById("sidebar-toggle")!;
const targetSlider = document.getElementById("target-slider") as HTMLInputElement;
const targetInput = document.querySelector<HTMLInputElement>("#target-value")!;
const patternCount = document.querySelector<HTMLSelectElement>("#pattern-count")!;

const wordStreamEl = document.getElementById("word-stream")!;
const statsWpmEl = document.getElementById("stat-wpm")!;
const statsPatternEl = document.getElementById("stat-pattern")!;
const statsAccEl = document.getElementById("stat-acc")!;

const visualizerContainer = document.getElementById("visualizer-container")!;
const priorityListEl = document.getElementById("priority-list")!;

const hiddenInput = document.getElementById("hidden-input") as HTMLInputElement;

// Footer Toggle
const footerToggleBtn = document.getElementById("footer-toggle")!;
const footerEl = document.getElementById("adaptive-footer")!;

const modeItems = document.querySelectorAll(".mode-item");
const strategyOptions = document.querySelectorAll(".segmented-option");
const descReinforced = document.getElementById("desc-reinforced")!;
const descSequential = document.getElementById("desc-sequential")!;

const masteryPercentEl = document.getElementById("mastery-percent")!;
const masteryBarEl = document.getElementById("mastery-bar")!;

// --- Initialization ---

// 1. Instantiate Engine
const engine = new TypingEngine();

// 2. Renderers
const renderer = new BatchRenderer(wordStreamEl);
// Re-use HeatmapRenderer for the Visualizer box
visualizerContainer.innerHTML = "";
const heatmapRenderer = new HeatmapRenderer(visualizerContainer);

// 3. UI State
let lastTargetWpm = -1;
let lastStage: Stage | null = null;
let lastWords: string[] = [];
let lastLanguage = "";
const autoTarget = document.querySelector<HTMLInputElement>("#target-auto")!;
const targetHint = document.getElementById("target-hint")!;
let isLanguageLoading = false;

// Focus hidden input
const focusInput = (e?: MouseEvent) => {
  if (e?.target instanceof HTMLElement) {
    if (e.target.closest("select, #target-value, #backup")) {
      return;
    }
  }
  hiddenInput.focus();
};
window.addEventListener("click", focusInput);
focusInput();

// --- Interaction Handlers ---

// Mode Selector (Unigram/Bigram/Trigram)
modeItems.forEach((item) => {
  item.addEventListener("click", () => {
    const label = item.querySelector(".mode-label")?.textContent?.toLowerCase();
    if (label) {
      engine.setStage(label as Stage);
    }
  });
});

// Sidebar Toggle
sidebarToggle.addEventListener("click", () => {
  sidebar.classList.toggle("collapsed");
});

// Footer Toggle
footerToggleBtn.addEventListener("click", () => {
  footerEl.classList.toggle("collapsed");
  const svg = footerToggleBtn.querySelector("svg");
  if (svg) {
    if (footerEl.classList.contains("collapsed")) {
      svg.style.transform = "rotate(180deg)";
    } else {
      svg.style.transform = "rotate(0deg)";
    }
  }
});

// Strategy Selector (Reinforced/Sequential)
strategyOptions.forEach((option) => {
  option.addEventListener("click", () => {
    const strategy = (option as HTMLElement).dataset.value as LearningMode;
    engine.setLearningMode(strategy);
  });
});

patternCount.addEventListener("change", () => {
  engine.setPatternsPerBatch(Number(patternCount.value));
  focusInput();
});

targetInput.addEventListener("change", () => {
  const value = targetInput.valueAsNumber;
  if (Number.isFinite(value)) {
    targetSlider.value = String(Math.round(value));
    engine.setTargetWpm(targetSlider.valueAsNumber);
  }
  targetInput.value = targetSlider.value;
});
targetInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") focusInput();
});

targetSlider.addEventListener("input", () => engine.setTargetWpm(targetSlider.valueAsNumber));
autoTarget.addEventListener("change", () => engine.setAutoWpm(autoTarget.checked));

// --- Engine Subscription ---

// Loading indicator
const loadingMsg = document.createElement("div");
loadingMsg.style.opacity = "0.5";
loadingMsg.textContent = "Loading Dictionary...";

engine.subscribe((state) => {
  if (!state.isLoaded) {
    if (wordStreamEl.innerHTML === "") wordStreamEl.appendChild(loadingMsg);
    return;
  }

  // 1. Render Word Stream
  renderer.render(state);

  // 2. Update Stats Pill
  const wpm = state.stats.wpm;
  statsWpmEl.textContent = wpm.toString();
  statsPatternEl.textContent = state.stats.currentPatterns.join(" · ") || "--";
  statsAccEl.textContent = state.stats.accuracy + "%";

  const { autoWpm, targetWpm, recommendedWpm } = state.meta;
  const difficulty = engine.getTargetDifficulty();
  autoTarget.checked = autoWpm;
  targetSlider.disabled = autoWpm;
  targetSlider.value = String(targetWpm);
  targetSlider.dataset.difficulty = difficulty;
  patternCount.value = String(state.meta.patternsPerBatch);
  targetInput.disabled = autoWpm;
  if (document.activeElement !== targetInput) targetInput.value = String(targetWpm);
  const descriptions = {
    hard: "Too hard",
    easy: "Too easy",
    balanced: "In range",
    learning: "Calibrating",
  };
  targetHint.textContent =
    recommendedWpm === null
      ? "Type more to estimate your pace"
      : autoWpm
        ? "Adjusts after each batch"
        : descriptions[difficulty] + " · Auto " + recommendedWpm + " WPM";

  // 3. Update Mastery Widget
  const currentStage = state.meta.currentStage;
  const mastery = state.stats.stageMastery[currentStage];
  masteryPercentEl.textContent = `${mastery}%`;
  masteryBarEl.style.width = `${mastery}%`;

  // 5. Update Strategy UI
  strategyOptions.forEach((opt) => {
    const val = (opt as HTMLElement).dataset.value;
    if (val === state.meta.learningMode) {
      opt.classList.add("active");
      if (val === "reinforced") {
        descReinforced.style.display = "block";
        descSequential.style.display = "none";
      } else {
        descReinforced.style.display = "none";
        descSequential.style.display = "block";
      }
    } else {
      opt.classList.remove("active");
    }
  });

  // Highlight active stage in sidebar
  modeItems.forEach((item) => {
    const label = item.querySelector(".mode-label")?.textContent?.toLowerCase();
    if (label === currentStage) {
      item.classList.add("active");
    } else {
      item.classList.remove("active");
    }
  });

  // 6. Update Heatmap (When a new batch starts OR when target wpm, stage, or language changes)
  if (
    (state.nextBatch && state.words !== lastWords) ||
    state.meta.targetWpm !== lastTargetWpm ||
    state.meta.currentStage !== lastStage ||
    state.meta.language !== lastLanguage
  ) {
    heatmapRenderer.render(
      engine.getPatternHeatmapData("unigram"),
      engine.getPatternHeatmapData("bigram"),
      engine.getPatternHeatmapData("trigram")
    );

    lastWords = state.words;
    lastTargetWpm = state.meta.targetWpm;
    lastStage = state.meta.currentStage;
    lastLanguage = state.meta.language;

    // Update Mastery Queue
    updateMasteryQueue();
  }
});

// Mastery Queue Update
function updateMasteryQueue() {
  if (!priorityListEl) return;

  priorityListEl.innerHTML = "";

  const queue = engine.getPracticeQueue();
  let offset = 0;
  function appendPage() {
    const page = queue.slice(offset, offset + 50);
    offset += page.length;
    page.forEach((p) => {
      const li = document.createElement("li");
      li.classList.add("priority-item");

      const masteryDisplay = p.stat.attempts === 0 ? "--" : `${p.mastery}%`;

      li.innerHTML = `
        <span class="p-pattern">${p.id}</span>
        <div class="p-stats">
          <div class="p-bar-bg"><div class="p-bar-fill" style="width: ${p.mastery}%; background: ${progressColor(p)}"></div></div>
          <div style="display: flex; align-items: center;">
            <span style="font-family: var(--font-mono); font-size: 0.75rem; color: var(--text-muted); min-width: 4ch; text-align: right;">${masteryDisplay}</span>
          </div>
        </div>
    `;

      priorityListEl.appendChild(li);
    });
  }
  appendPage();
  priorityListEl.onscroll = () => {
    const { scrollHeight, scrollTop, clientHeight } = priorityListEl;
    if (offset < queue.length && scrollHeight - scrollTop - clientHeight < 150) appendPage();
  };
}

// --- Language Selector ---
const langSelect = document.getElementById("language-selector") as HTMLSelectElement;

const loadLanguage = async (filename: string) => {
  const isDifferentLanguage = filename !== lastLanguage;

  if (isDifferentLanguage) {
    isLanguageLoading = true;
    langSelect.disabled = true;
    const languageLabel = filename.replace(".json", "").replace(/_/g, " ");
    loadingMsg.textContent = `Loading ${languageLabel}...`;
    wordStreamEl.innerHTML = "";
    wordStreamEl.appendChild(loadingMsg);
  }

  try {
    // 1. Check local DB cache
    const cachedWords = await storage.getLanguage(filename);
    if (cachedWords && cachedWords.length > 0) {
      console.log(`[Language] Loaded ${filename} from cache.`);
      await engine.init(cachedWords);
      engine.setLanguage(filename); // Sync engine state & persist config
      langSelect.blur();
      focusInput();
      return;
    }

    // 2. Fetch from network
    console.log(`[Language] Fetching ${filename}...`);
    const res = await fetch(`/languages/${filename}`);
    const data = await res.json();

    // Support both { words: [] } and raw [] formats
    const words = Array.isArray(data) ? data : data.words;

    // 3. Save to cache
    await storage.saveLanguage(filename, words);

    // 4. Init engine
    await engine.init(words);
    engine.setLanguage(filename); // Sync engine state & persist config
    langSelect.blur();
    focusInput();
  } catch (err) {
    console.error("Failed to load language:", err);
  } finally {
    if (isDifferentLanguage) {
      isLanguageLoading = false;
      langSelect.disabled = false;
    }
  }
};

// Fetch available languages and init
(async () => {
  // Ensure storage is ready before loading config
  await storage.init();

  const [languages, config] = await Promise.all([
    fetch("/languages.json").then((res) => res.json() as Promise<string[]>),
    storage.loadConfig(),
  ]);

  if (backupEnabled) initBackup(config !== null);
  const initialLanguage = config?.language || "english_10k.json";

  // Populate select
  languages.forEach((lang) => {
    const option = document.createElement("option");
    option.value = lang;
    // Format: "english_10k.json" -> "english 10k"
    option.textContent = lang.replace(".json", "").replace(/_/g, " ");
    if (lang === initialLanguage) option.selected = true;
    langSelect.appendChild(option);
  });

  // Initial Load
  loadLanguage(initialLanguage);
})();

langSelect.addEventListener("change", (e) => {
  if (isLanguageLoading) return;
  const target = e.target as HTMLSelectElement;
  loadLanguage(target.value);
});

// If the selector keeps focus (e.g. selecting the same option), typing should continue the test,
// not cycle language options.
langSelect.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const isTypingKey = e.key.length === 1 || e.key === "Backspace" || e.key === " ";
  if (!isTypingKey) return;

  e.preventDefault();
  langSelect.blur();
  focusInput();

  if (e.key === "Backspace") {
    engine.handleKey("Backspace");
    return;
  }

  engine.handleKey(e.key);
});

// --- Input Handling ---
initializeInput({
  inputEl: hiddenInput,
  handleKey: (value) => {
    engine.handleKey(value);
  },
});

// --- Onboarding Tour ---
const tourSteps: TourStep[] = [
  {
    title: "Welcome to RlyType",
    content:
      "An adaptive typing tutor designed to find and fix your weak points using pattern recognition. Let's show you around.",
    position: "center",
  },
  {
    elementId: "mode-selector",
    title: "Learning Stage",
    content:
      "Choose letters, pairs or triples to focus practice. All lets any of them become the target for the next batch.",
    position: "bottom",
  },
  {
    elementId: "mastery-widget",
    title: "Overall Mastery",
    content:
      "What percentage of patterns in the selected ngram type meet the accuracy, practice and speed thresholds. Master every pattern to hit 100%!",
    position: "bottom",
  },
  {
    elementId: "sidebar",
    title: "Command Center",
    content:
      "Choose how many patterns to practise together. Reinforced mixes weaker and new patterns. Sequential drills the highest priorities. Enter a target WPM or enable Auto.",
    position: "right",
  },
  {
    elementId: "language-selector",
    title: "Language Selector",
    content: "Choose from a variety of languages/wordsets to practice with.",
    position: "bottom",
  },
  {
    elementId: "hero-stage",
    title: "The Stage",
    content:
      "Type the brighter words. The dimmed words below are your next batch. Keep typing as they move up.",
    position: "left",
  },
  {
    elementId: "stats-pill",
    title: "Live Stats",
    content: "See your last batch’s WPM and accuracy alongside the patterns you’re practising now.",
    position: "top",
  },
  {
    elementId: "adaptive-footer",
    title: "Adaptive Insights",
    content:
      "See all three stages together. Red means practise accuracy, yellow means build speed and green means both are on target.",
    position: "top",
  },
];

window.addEventListener("load", () => {
  // Small delay to ensure everything is rendered
  setTimeout(() => {
    const tour = new OnboardingTour(tourSteps);
    tour.start();

    // Optional: Expose reset for testing/manual triggering
    (window as unknown as { resetTour: () => void }).resetTour = () => tour.reset();
  }, 1000);
});
