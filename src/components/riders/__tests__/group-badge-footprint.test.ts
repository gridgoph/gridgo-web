import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { GROUP_SIZE, PIN_SIZE } from "@/components/maps/pinGroups";

// Review of gridgo-web#410 (confirmation): the group badge's whole drawn
// footprint, both discs and the focus ring, fits inside the 40px disc of one
// rider pin at the same anchor, so a group never covers more of a stop than
// the rider standing there did. jsdom draws no layout, so this reads the
// numbers the badge is drawn with from globals.css.

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("}", start));
}

function px(block: string, property: string): number[] {
  const match = new RegExp(`\\n\\s*${property}:\\s*([^;]+);`).exec(block);
  expect(match, property).not.toBeNull();
  // Lengths in order, a bare 0 included.
  return [...match![1]!.matchAll(/(-?[\d.]+)(?:px)?(?![\d.%a-z])/g)].map((m) =>
    Number(m[1]),
  );
}

type Disc = { x: number; y: number; r: number };

function badgeDiscs(): Disc[] {
  const front = rule(".gg-rider-group");
  const [width] = px(front, "width");
  const [top, , , left] = px(front, "margin");
  const r = width! / 2;
  const centre = { x: left! + r, y: top! + r, r };
  const back = rule(".gg-rider-group::before");
  // `inset: -3px` over a 3px border: the disc behind is the front disc's size, moved by its translate.
  expect(px(back, "inset")).toEqual([-3]);
  const [dx, dy] = px(back, "transform");
  return [centre, { x: centre.x + dx!, y: centre.y + dy!, r }];
}

describe("group badge footprint", () => {
  it("is a rider pin's size, both discs inside the rider pin's 40px disc", () => {
    expect(GROUP_SIZE).toEqual(PIN_SIZE);
    const half = PIN_SIZE.width / 2;
    for (const disc of badgeDiscs()) {
      expect(Math.hypot(disc.x - half, disc.y - half) + disc.r).toBeLessThanOrEqual(half);
    }
  });

  it("leaves an 18px stop at (+21, -21) from the anchor uncovered, as the rider pin there did", () => {
    const half = PIN_SIZE.width / 2;
    const stop = { x: half + 21, y: half - 21, r: 9 };
    // The rider pin's own disc clears it ...
    expect(Math.hypot(stop.x - half, stop.y - half)).toBeGreaterThanOrEqual(
      half + stop.r,
    );
    // ... and so does every disc of the badge.
    for (const disc of badgeDiscs()) {
      expect(Math.hypot(stop.x - disc.x, stop.y - disc.y)).toBeGreaterThanOrEqual(
        disc.r + stop.r,
      );
    }
  });

  it("draws the focus ring inside the disc, never outside it", () => {
    const focused = rule(".gg-rider-group--focused");
    const shadow = /box-shadow:([^;]+);/.exec(focused)![1]!;
    for (const layer of shadow.split(/,(?![^(]*\))/)) {
      if (layer.includes("inset")) continue;
      // An outer layer may only be the soft drop shadow a rider pin has: no spread ring.
      const lengths = [...layer.matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1]));
      expect(lengths[3] ?? 0).toBe(0);
    }
  });
});
