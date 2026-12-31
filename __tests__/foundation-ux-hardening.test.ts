import * as fs from "fs";
import * as path from "path";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(relPath), "utf8");
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Foundation, Design Tokens, Accessibility & Home UX Hardening", () => {
  it("app/_layout.tsx handles fontError so splash screen cannot hang forever", () => {
    const src = readRepoFile("app/_layout.tsx");
    expect(src).toContain("const [fontsLoaded, fontError] = useFonts(");
    expect(src).toContain("console.warn(");
    expect(src).toContain("fontsLoaded || Boolean(fontError)");
  });

  it("PrimaryButton uses high-contrast dark ink (#09141E) on clinical mint (#4EDEA3)", () => {
    const ratio = contrastRatio("#09141E", "#4EDEA3");
    expect(ratio).toBeGreaterThanOrEqual(4.5);

    const src = readRepoFile("components/ui/PrimaryButton.tsx");
    expect(src).toContain('text-[#09141E]');
    expect(src).toContain('return "#09141E";');
    expect(src).toContain("getSpinnerColor()");
  });

  it("app.json enforces dark theme, disables Android backup, and wires monochrome icon", () => {
    const appJson = JSON.parse(readRepoFile("app.json"));
    expect(appJson.expo.userInterfaceStyle).toBe("dark");
    expect(appJson.expo.android.allowBackup).toBe(false);
    expect(appJson.expo.android.adaptiveIcon.monochromeImage).toBe(
      "./assets/images/android-icon-monochrome.png"
    );
    expect(fs.existsSync(path.resolve("assets/images/android-icon-monochrome.png"))).toBe(true);
  });

  it("tailwind.config.js defines all previously missing semantic tokens", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const config = require(path.resolve("tailwind.config.js"));
    const colors = config.theme.extend.colors;
    const requiredTokens = [
      "surface-cream",
      "surface-charcoal",
      "clinical-teal-light",
      "clinical-teal-border",
      "clinical-pine-light",
      "clinical-pine-border",
    ];
    for (const token of requiredTokens) {
      expect(typeof colors[token]).toBe("string");
      expect(colors[token]).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("UI primitives align to dark obsidian/mint theme and forward a11y/className props", () => {
    const appScreen = readRepoFile("components/ui/AppScreen.tsx");
    expect(appScreen).toContain("bg-warm-bg");
    expect(appScreen).toContain("${className}");

    const secondaryButton = readRepoFile("components/ui/SecondaryButton.tsx");
    expect(secondaryButton).toContain("accessibilityLabel={label}");

    const loadingState = readRepoFile("components/ui/LoadingState.tsx");
    expect(loadingState).toContain('color="#4EDEA3"');
    expect(loadingState).not.toContain("#2563EB");

    const progressBar = readRepoFile("components/ui/ProgressBar.tsx");
    expect(progressBar).toContain('color = "#4EDEA3"');
    expect(progressBar).not.toContain("#2563EB");

    const tabLayout = readRepoFile("app/(tabs)/_layout.tsx");
    expect(tabLayout).not.toContain("Light-First Design Foundation");
  });

  it("QuizView provides non-trapping error state, safe haptics, and WCAG accessibility", () => {
    const src = readRepoFile("components/Shared/QuizView.tsx");
    expect(src).toContain("onRetry?: () => void");
    expect(src).toContain("Unable to load quiz");
    expect(src).toContain("accessibilityState={{ selected: isSelected, disabled: confirmed }}");
    expect(src).toContain('accessibilityRole="button"');
    expect(src).toContain("minHeight: 44");
    expect(src).toContain(".catch(() => {})");
    expect(src).not.toContain("optionButtonSelectedCorrect");
  });

  it("HomeScreen surfaces errors honestly, fixes misleading copy, and meets touch target sizes", () => {
    const src = readRepoFile("components/Home/HomeScreen.tsx");
    expect(src).toContain("error: realIntelligenceError");
    expect(src).toContain("Could not refresh analytics right now");
    expect(src).toContain("streakError");
    expect(src).toContain("Streak unavailable");
    expect(src).toContain("Could not verify mistakes");
    expect(src).toContain("Resume Practice Quiz");
    expect(src).not.toContain("Resume Practice (6 min read)");
    expect(src).toContain("minWidth: 44");
    expect(src).toMatch(/mistakeReviewButton:\s*\{[^}]*minHeight:\s*44/);
    expect(src).toMatch(/focusTestButton:\s*\{[^}]*minHeight:\s*44/);
  });

  it("login.tsx removes redundant router.replace after auth and gives Forgot password >= 44dp height", () => {
    const src = readRepoFile("app/login.tsx");
    expect(src).not.toContain('router.replace("/(tabs)"');
    expect(src).toContain("min-h-[44px]");
  });

  it("AuthContext, profile, and settings align loading/error surfaces to dark obsidian theme", () => {
    const authCtx = readRepoFile("context/AuthContext.tsx");
    expect(authCtx).toContain("bg-[#09141E]");
    expect(authCtx).toContain('color="#4EDEA3"');
    expect(authCtx).not.toContain("bg-slate-50");

    for (const file of ["app/profile.tsx", "app/settings.tsx"]) {
      const src = readRepoFile(file);
      expect(src).toContain("bg-[#2C1215]");
      expect(src).toContain("text-[#FECACA]");
      expect(src).not.toContain("bg-rose-50");
    }
  });

  it("IntelligenceContext counts actual quiz documents instead of fabricating Math.ceil(total / 10)", () => {
    const src = readRepoFile("context/IntelligenceContext.tsx");
    expect(src).toContain("quizCount: number");
    expect(src).toContain("stats[topic].quizCount += 1");
    expect(src).toContain("const attempts = stat.quizCount");
    expect(src).not.toContain("Math.ceil(stat.total / 10)");
  });
});
