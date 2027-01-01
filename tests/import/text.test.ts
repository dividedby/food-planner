import { describe, expect, it } from "vitest";
import { minutes, plain, readYield, unnumbered } from "@/lib/import/text";

describe("plain", () => {
  it.each([
    ["Fish &amp; chips", "Fish & chips"],
    ["half &amp;amp; half", "half & half"],
    ["<b>2</b> cups  <a href='#'>moon flour</a>", "2 cups moon flour"],
    ["&amp;frac12; cup", "½ cup"],
    ["1 cup &lt;almond&gt; milk", "1 cup <almond> milk"],
    ["1 cup <almond> milk", "1 cup <almond> milk"],
    ["&lt;b&gt;Stir&lt;/b&gt;", "<b>Stir</b>"],
    ["milk, <2% fat", "milk, <2% fat"],
    ["a <!-- <b>hidden</b> --> b", "a b"],
    ['<a\nhref="x">Stir</a>.', "Stir."],
    ["<span>1</span><span>cup</span>", "1 cup"],
    ["(<i>about</i>) <b>2</b>; <b>ok</b>.", "(about) 2; ok."],
    ["1&nbsp;cup\u00a0milk", "1 cup milk"],
    ["bake to &lt; 5 cm <!-- note -->", "bake to < 5 cm"],
    ["so\u202eup\u0007 \u200bpot", "soup pot"],
    ["butter &divided, salt &amp pepper", "butter &divided, salt &amp pepper"],
    ["<sup>1</sup>/<sub>2</sub> cup", "1/2 cup"],
    ["<b>salt</b>&frasl;<b>pepper</b>", "salt⁄pepper"],
  ])("reads %j as %j", (from, to) => {
    expect(plain(from)).toBe(to);
  });
});

describe("unnumbered", () => {
  it.each([
    ["1. Heat the pan.", "Heat the pan."],
    ["12) Serve.", "Serve."],
    ["Step 2: Stir.", "Stir."],
    ["1.5 cups go in.", "1.5 cups go in."],
    ["2 eggs go in.", "2 eggs go in."],
    ["350. Bake.", "350. Bake."],
  ])("reads %j as %j", (from, to) => {
    expect(unnumbered(from)).toBe(to);
  });
});

describe("minutes", () => {
  it.each([
    ["PT20M", 20],
    ["PT1H30M", 90],
    ["pt1.5h", 90],
    ["P1DT2H", 1560],
    ["P0Y0M0DT0H45M0S", 45],
    ["P1W", 10_080],
    [["PT5M"], 5],
    ["PT0M", undefined],
    ["P8D", undefined],
    ["P1M", undefined],
    ["20 minutes", undefined],
    [`PT${"9".repeat(100)}M`, undefined],
    [20, undefined],
  ])("reads %j as %j", (from, to) => {
    expect(minutes(from)).toBe(to);
  });
});

describe("readYield", () => {
  it.each([
    ["4", 4],
    [4, 4],
    ["4 servings", 4],
    ["4-6 servings", 4],
    ["4 to 6 people", 4],
    ["Serves 4", 4],
    ["Yield: about 8 portions", 8],
    ["6 servings (1 cup each)", 6],
    ["Makes 4 servings", 4],
    [["4", "4 servings"], 4],
    ["24 cookies", undefined],
    [["24", "24 cookies"], undefined],
    ["Makes 24", undefined],
    ["1 loaf", undefined],
    ["0", undefined],
    ["500 servings", undefined],
  ])("reads %j as %j servings", (from, servings) => {
    expect(readYield(from).servings).toBe(servings);
  });

  it("keeps what the page said, cut short", () => {
    expect(readYield(["24", "24 cookies"]).yieldText).toBe("24 cookies");
    expect(readYield("x".repeat(5000)).yieldText).toHaveLength(100);
    expect(readYield(undefined).yieldText).toBeUndefined();
  });
});
