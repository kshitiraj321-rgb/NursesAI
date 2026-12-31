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
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

describe("QA audit UI/UX, contrast & accessibility fixes", () => {
  it("PrimaryButton variants and disabled/spinner states meet WCAG AA contrast", () => {
    const src = readRepoFile("components/ui/PrimaryButton.tsx");

    expect(contrastRatio("#09141E", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#09141E", "#10B981")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#BE123C")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#E8F0F8", "#09141E")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#CBD5E1", "#334155")).toBeGreaterThanOrEqual(4.5);

    expect(src).toContain('bg-[#BE123C]');
    expect(src).toContain('if (disabled) return "text-[#CBD5E1]";');
    expect(src).toContain('if (variant === "white") return "text-[#09141E]";');
    expect(src).toContain('variant === "emerald"');
    expect(src).toContain('if (variant === "outline") return "#E8F0F8";');
    expect(src).not.toContain('return "#1e293b";');
  });

  it("AskAIHeader uses accessible 44pt+ controls and high-contrast dark-theme icon/text", () => {
    const src = readRepoFile("components/AskAI/AskAIHeader.tsx");

    expect(contrastRatio("#E8F0F8", "#09141E")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#CBD5E1", "#09141E")).toBeGreaterThanOrEqual(4.5);
    expect(src).toContain("min-w-[44px] min-h-[44px]");
    expect(src).toContain('accessibilityLabel="Go back"');
    expect(src).toContain('color="#E8F0F8"');
    expect(src).toContain("accessibilityState={{ selected: selectedMode === mode.id }}");
    expect(src).not.toContain('color="#0F172A"');
  });

  it("ChatBubbleV2 Safety Refusal label meets WCAG AA contrast on elevated surface", () => {
    const src = readRepoFile("components/AskAI/ChatBubbleV2.tsx");

    expect(contrastRatio("#FCA5A5", "#233044")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FECACA", "#233044")).toBeGreaterThanOrEqual(4.5);
    expect(src).toContain("text-[#FCA5A5]");
    expect(src).toContain("text-[#FECACA]");
  });

  it("app/profile.tsx UID snippet meets WCAG AA contrast on #16212B", () => {
    const src = readRepoFile("app/profile.tsx");

    expect(contrastRatio("#94A3B8", "#16212B")).toBeGreaterThanOrEqual(4.5);
    expect(src).toContain('text-[#94A3B8] text-[11px] mt-0.5');
    expect(src).not.toContain("text-[#64748B]");
  });
});
