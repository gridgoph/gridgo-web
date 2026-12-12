import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/promo-card-colors";

const ROOT = process.cwd();
const rawCss = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");

type FontFace = {
  family: string;
  srcUrl: string;
  format: string;
  weight: string;
  display: string;
  unicodeRange: string;
};

function parseFontFaces(source: string): FontFace[] {
  const faces: FontFace[] = [];
  const blockRe = /@font-face\s*\{([^}]+)\}/g;
  for (const match of source.matchAll(blockRe)) {
    const body = match[1]!;
    const family = /font-family:\s*["']([^"']+)["']/.exec(body)?.[1] ?? "";
    const srcMatch = /src:\s*url\(\s*["']?([^"')]+)["']?\s*\)\s*format\(\s*["']([^"']+)["']\s*\)/.exec(
      body,
    );
    const weight = /font-weight:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "";
    const display = /font-display:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "";
    const unicodeRange = /unicode-range:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "";
    faces.push({
      family,
      srcUrl: srcMatch?.[1] ?? "",
      format: srcMatch?.[2] ?? "",
      weight,
      display,
      unicodeRange,
    });
  }
  return faces;
}

function codePointInUnicodeRange(codePoint: number, rangeList: string): boolean {
  for (const raw of rangeList.split(",")) {
    const token = raw.trim().toUpperCase();
    if (!token.startsWith("U+")) continue;
    const spec = token.slice(2);
    if (spec.includes("-")) {
      const [startHex, endHex] = spec.split("-");
      const start = Number.parseInt(startHex!, 16);
      const end = Number.parseInt(endHex!, 16);
      if (codePoint >= start && codePoint <= end) return true;
    } else if (spec.includes("?")) {
      const start = Number.parseInt(spec.replaceAll("?", "0"), 16);
      const end = Number.parseInt(spec.replaceAll("?", "F"), 16);
      if (codePoint >= start && codePoint <= end) return true;
    } else {
      if (codePoint === Number.parseInt(spec, 16)) return true;
    }
  }
  return false;
}

/** Extracts top-level blocks matching `header { ... }`, supporting nested braces. */
function extractBlocks(source: string, headerPattern: RegExp): string[] {
  const results: string[] = [];
  for (const match of source.matchAll(headerPattern)) {
    const openBrace = source.indexOf("{", match.index!);
    if (openBrace === -1) continue;
    let depth = 0;
    let i = openBrace;
    for (; i < source.length; i++) {
      if (source[i] === "{") depth++;
      else if (source[i] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    results.push(source.slice(openBrace + 1, i));
  }
  return results;
}

function parseCustomProps(block: string): Record<string, string> {
  const props: Record<string, string> = {};
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    props[match[1]!] = match[2]!.trim().replace(/\s+/g, " ");
  }
  return props;
}

function splitTopLevelCommas(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === "(") depth++;
    else if (expr[i] === ")") depth--;
    else if (expr[i] === "," && depth === 0) {
      parts.push(expr.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(expr.slice(start).trim());
  return parts;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

/** Resolves a hex colour, `var(--token)`, or `color-mix(in srgb, ...)` expression. */
function resolveColor(
  value: string,
  tokens: Record<string, string>,
  depth = 0,
): string {
  expect(depth, `circular CSS token reference for ${value}`).toBeLessThan(16);
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const varMatch = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(trimmed);
  if (varMatch) {
    const target = tokens[varMatch[1]!];
    expect(target, `missing token ${varMatch[1]}`).toBeDefined();
    return resolveColor(target!, tokens, depth + 1);
  }
  const mixMatch = /^color-mix\(\s*in srgb\s*,(.+)\)$/i.exec(trimmed);
  if (mixMatch) {
    const args = splitTopLevelCommas(mixMatch[1]!);
    expect(args).toHaveLength(2);
    const parseArg = (part: string): { hex: string; pct: number | null } => {
      const pctMatch = /^(.*?)\s+(\d+(?:\.\d+)?)%$/.exec(part);
      if (pctMatch) {
        return {
          hex: resolveColor(pctMatch[1]!, tokens, depth + 1),
          pct: Number(pctMatch[2]),
        };
      }
      return { hex: resolveColor(part, tokens, depth + 1), pct: null };
    };
    const a = parseArg(args[0]!);
    const b = parseArg(args[1]!);
    const weightA = a.pct !== null ? a.pct / 100 : b.pct !== null ? 1 - b.pct / 100 : 0.5;
    const weightB = b.pct !== null ? b.pct / 100 : 1 - weightA;
    const sum = weightA + weightB;
    const [r1, g1, b1] = hexToRgb(a.hex);
    const [r2, g2, b2] = hexToRgb(b.hex);
    return rgbToHex(
      (r1 * weightA + r2 * weightB) / sum,
      (g1 * weightA + g2 * weightB) / sum,
      (b1 * weightA + b2 * weightB) / sum,
    );
  }
  throw new Error(`Unsupported colour expression in globals.css: ${value}`);
}

function collectThemeTokens(): {
  light: Record<string, string>;
  darkMedia: Record<string, string>;
  darkClass: Record<string, string>;
  shopLight: Record<string, string>;
  shopDarkMedia: Record<string, string>;
  shopDarkClass: Record<string, string>;
} {
  const themeBlocks = extractBlocks(css, /@theme\s*\{/g);
  const themeInlineBlocks = extractBlocks(css, /@theme\s+inline\s*\{/g);
  const rootBlocks = extractBlocks(css, /(?:^|\n):root\s*\{/g);
  const darkMediaWrappers = extractBlocks(css, /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/g);
  const darkMediaBlocks = darkMediaWrappers.flatMap((inner) =>
    extractBlocks(inner, /:root:not\(\.light\)\s*\{/g),
  );
  const darkClassBlocks = extractBlocks(css, /(?:^|\n)\.dark\s*\{/g);

  const baseLight: Record<string, string> = {};
  for (const block of [...themeBlocks, ...themeInlineBlocks, ...rootBlocks]) {
    Object.assign(baseLight, parseCustomProps(block));
  }

  const darkMediaOverrides: Record<string, string> = {};
  for (const block of darkMediaBlocks) {
    Object.assign(darkMediaOverrides, parseCustomProps(block));
  }

  const darkClassOverrides: Record<string, string> = {};
  for (const block of darkClassBlocks) {
    Object.assign(darkClassOverrides, parseCustomProps(block));
  }

  const pickShop = (map: Record<string, string>) =>
    Object.fromEntries(Object.entries(map).filter(([k]) => k.startsWith("--shop-")));

  return {
    light: baseLight,
    darkMedia: { ...baseLight, ...darkMediaOverrides },
    darkClass: { ...baseLight, ...darkClassOverrides },
    shopLight: pickShop(baseLight),
    shopDarkMedia: pickShop(darkMediaOverrides),
    shopDarkClass: pickShop(darkClassOverrides),
  };
}

describe("Archivo self-hosted font faces and peso resolution", () => {
  const faces = parseFontFaces(css);
  const archivoFaces = faces.filter((f) => f.family === "Archivo");

  it("ships variable latin and latin-ext woff2 files with the OFL licence beside them", () => {
    expect(archivoFaces).toHaveLength(2);
    const urls = archivoFaces.map((f) => f.srcUrl).sort();
    expect(urls).toEqual(["/fonts/Archivo-latin-ext.woff2", "/fonts/Archivo-latin.woff2"]);

    for (const face of archivoFaces) {
      expect(face.format).toBe("woff2");
      expect(face.weight).toBe("100 900");
      expect(face.display).toBe("swap");

      const filePath = path.join(ROOT, "public", face.srcUrl.replace(/^\//, ""));
      expect(existsSync(filePath), filePath).toBe(true);
      const bytes = readFileSync(filePath);
      expect(bytes.length).toBeGreaterThan(10_000);
      // WOFF2 file signature: ASCII "wOF2"
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
    }

    const licencePath = path.join(ROOT, "public/fonts/Archivo-OFL.txt");
    expect(existsSync(licencePath)).toBe(true);
    const licence = readFileSync(licencePath, "utf8");
    expect(licence).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(licence).toContain("Archivo");
  });

  it("resolves the peso sign (₱ U+20B1) via latin-ext and digits/codes via latin", () => {
    const latin = archivoFaces.find((f) => f.srcUrl.endsWith("Archivo-latin.woff2"))!;
    const latinExt = archivoFaces.find((f) => f.srcUrl.endsWith("Archivo-latin-ext.woff2"))!;

    const pesoCodePoint = "₱".codePointAt(0)!;
    expect(pesoCodePoint).toBe(0x20b1);
    expect(codePointInUnicodeRange(pesoCodePoint, latinExt.unicodeRange)).toBe(true);
    expect(codePointInUnicodeRange(pesoCodePoint, latin.unicodeRange)).toBe(false);

    for (const ch of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "G", "-", ":", ",", "."]) {
      expect(
        codePointInUnicodeRange(ch.codePointAt(0)!, latin.unicodeRange),
        `expected latin subset to cover ${ch}`,
      ).toBe(true);
    }

    // Preserve Instrument Sans peso resolution too.
    const instrumentExt = faces.filter(
      (f) =>
        f.family.startsWith("InstrumentSans-") && f.srcUrl.endsWith("InstrumentSans-latin-ext.woff2"),
    );
    expect(instrumentExt.length).toBe(4);
    for (const face of instrumentExt) {
      expect(codePointInUnicodeRange(pesoCodePoint, face.unicodeRange)).toBe(true);
    }
  });

  it("keeps Instrument Sans on all UI font tokens and scopes Archivo strictly to gg-shop-num", () => {
    const { light } = collectThemeTokens();
    for (const uiToken of [
      "--font-sans",
      "--font-normal",
      "--font-medium",
      "--font-bold",
      "--font-black",
      "--font-brand",
      "--font-heading",
    ]) {
      expect(light[uiToken], uiToken).toContain("InstrumentSans-");
      expect(light[uiToken], uiToken).not.toContain("Archivo");
      expect(light[uiToken], uiToken).not.toContain("Satoshi");
      expect(light[uiToken], uiToken).not.toContain("Geist");
    }

    expect(light["--font-shop-num"]).toContain('"Archivo"');

    const utilityBlocks = extractBlocks(css, /@utility\s+gg-shop-num\s*\{/g);
    expect(utilityBlocks).toHaveLength(1);
    expect(utilityBlocks[0]).toContain("font-family: var(--font-shop-num)");
    expect(utilityBlocks[0]).toContain("font-variant-numeric: tabular-nums");

    // Archivo must not leak into body, html, or any non-numeric utility.
    const bodyBlocks = extractBlocks(css, /(?:^|\n)body\s*\{/g);
    for (const block of bodyBlocks) {
      expect(block).not.toContain("Archivo");
      expect(block).not.toContain("--font-shop-num");
    }
    const labelBlocks = extractBlocks(css, /@utility\s+gg-shop-label\s*\{/g);
    expect(labelBlocks).toHaveLength(1);
    expect(labelBlocks[0]).toContain("font-family: var(--font-bold)");
  });

  it("preserves ascending breakpoint declaration order in @theme", () => {
    const [themeBlock] = extractBlocks(css, /@theme\s*\{/g);
    expect(themeBlock).toBeDefined();
    const bpMatches = [...themeBlock!.matchAll(/--breakpoint-(sm|md|lg|xl|2xl):\s*(\d+)px;/g)];
    expect(bpMatches.map((m) => [m[1], Number(m[2])])).toEqual([
      ["sm", 640],
      ["md", 768],
      ["lg", 1024],
      ["xl", 1440],
      ["2xl", 1536],
    ]);
  });
});

describe("shop label and surface tokens", () => {
  const themes = collectThemeTokens();

  it("derives every --shop-* token from existing tokens with zero raw hex values", () => {
    const allShopEntries = [
      ...Object.entries(themes.shopLight),
      ...Object.entries(themes.shopDarkMedia),
      ...Object.entries(themes.shopDarkClass),
    ];
    expect(allShopEntries.length).toBeGreaterThan(0);

    for (const [name, value] of allShopEntries) {
      expect(value, `${name} must not introduce a raw hex literal`).not.toMatch(/#[0-9a-f]{3,8}/i);
    }
  });

  it("keeps @media prefers-color-scheme: dark and .dark shop overrides identical", () => {
    expect(themes.shopDarkMedia).toEqual(themes.shopDarkClass);
  });

  const LABEL_NAMES = ["express", "regular", "big", "qr", "cash"] as const;

  for (const [mode, tokenMap] of [
    ["light", themes.light],
    ["dark (.dark)", themes.darkClass],
    ["dark (prefers-color-scheme)", themes.darkMedia],
  ] as const) {
    it(`meets WCAG AA (>= 4.5:1) for all five label pairs in ${mode}`, () => {
      for (const label of LABEL_NAMES) {
        const fgExpr = tokenMap[`--shop-label-${label}-fg`];
        const bgExpr = tokenMap[`--shop-label-${label}-bg`];
        expect(fgExpr, `missing --shop-label-${label}-fg`).toBeDefined();
        expect(bgExpr, `missing --shop-label-${label}-bg`).toBeDefined();

        const fg = resolveColor(fgExpr!, tokenMap);
        const bg = resolveColor(bgExpr!, tokenMap);
        const ratio = contrastRatio(fg, bg);
        expect(
          ratio,
          `${mode} ${label} (${fg} on ${bg}) contrast ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`keeps muted text at WCAG AA on every page surface in ${mode}`, () => {
      const muted = resolveColor(tokenMap["--color-text-muted"]!, tokenMap);
      expect(resolveColor(tokenMap["--muted-foreground"]!, tokenMap)).toBe(muted);
      for (const surface of [
        "--color-canvas",
        "--color-surface",
        "--color-surface-variant",
        "--color-surface-high",
      ]) {
        const bg = resolveColor(tokenMap[surface]!, tokenMap);
        const ratio = contrastRatio(muted, bg);
        expect(ratio, `${mode} muted ${muted} on ${surface} ${bg}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`keeps lane counts and text readable on ticket and lane surfaces in ${mode}`, () => {
      const countFg = resolveColor(tokenMap["--shop-lane-count-fg"]!, tokenMap);
      const countBg = resolveColor(tokenMap["--shop-lane-count-bg"]!, tokenMap);
      expect(contrastRatio(countFg, countBg)).toBeGreaterThanOrEqual(4.5);

      const ticketBg = resolveColor(tokenMap["--shop-ticket-bg"]!, tokenMap);
      const laneBg = resolveColor(tokenMap["--shop-lane-bg"]!, tokenMap);
      const textPrimary = resolveColor(tokenMap["--color-text-primary"]!, tokenMap);
      const textSecondary = resolveColor(tokenMap["--color-text-secondary"]!, tokenMap);

      expect(contrastRatio(textPrimary, ticketBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textSecondary, ticketBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textPrimary, laneBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textSecondary, laneBg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
