# 9. Our version

Date: 2026-12-31
Status: Accepted.

## Context

We tweak recipes, and the tweak that worked is easy to forget. Overwriting the recipe loses what it said to begin with.

## Decision

Our changes don't overwrite the original on their own. Each one is stored on its own and marked Keep it or Not again. Changes marked Keep it make up our version, which is what we see next time. The original is one tap away.

Amended 2026-12-31: an import mistake is corrected in the original, so it matches the source. Anything we did differently is still a change. Allergy checks run again after a correction too.

Amended 2027-01-01: cooking for a different number is not a change. It is picked on the recipe, kept only in the address and applied as the page is shown, so stored text is never rewritten. A line added or swapped while a size is picked records that size, and is worked out from it. Allergy checks, notes and stickers read the text as written.

Amended 2027-01-01: our version can have a size of its own, such as a recipe for 6 that we make for 2. It is a change like any other, marked Keep it or Not again, and the latest kept one wins. It rewrites no line: it sets the size our version is shown at, worked out as the page is shown, and a size picked for the day still comes first. It does nothing while our version has no servings number.

Amended 2027-01-01: a recipe can hold several categories, the first being the main one. A change to how it's cooked carries the whole set, and the latest kept one wins. One that names no set, as every earlier change, sets that category alone.

Amended 2027-01-01: a clarification is a correction too. Saying what a line means, such as black pepper for "pepper", is written into the original, and into our own words for that line where our version has them, in one save. It adds no change, since we do nothing differently. Only that word is replaced, and kept changes keep their verdict, size and order. Changes marked Not again or not yet marked, and recorded nights, aren't rewritten.

Amended 2027-01-01: for a recipe typed in by hand, and only when someone presses "Make this the original" and confirms, our version's title and lines overwrite the original. The old original is not kept. A recipe with a web address, or whose source is a website or another site, stays protected. Our version reads the same before and after: no amount is rewritten, and a line typed for another size keeps that size. Each kept change written in is marked `folded`: it loses its edit, keeps its words for the night it was noted on, and is listed nowhere else. Its row stays, so its id is never given out again, and a release that doesn't know the mark can't apply it twice. Our size and our notes stay. A change not kept stays while it reads the same and would do the same, and otherwise becomes a note. Recorded nights keep their own copies; only the ids of lines we added change in them, so a change noted there later finds its line. Anything wider than this needs a new decision. Two known limits: a night undone and recorded again starts from the new original, so a change of that night that became a note is no longer in its meal. And a release from before this one drops the size a line's amount is for when it corrects an original, so after rolling back that far, don't fix recipes until the newer release is back.

Amended 2027-01-01: a simple meal, a dinner that needs no recipe, has one version. Nothing of it comes from a source, so there's no Original to protect: "Edit this meal" changes it directly, through the same code as a correction, and it takes no changes. "Add steps" turns it into a recipe, whose Original is then the meal with its extras written as optional lines. From then on the rules above apply. Our size is then the number last eating, kept as a change like any other. There's no way back. A release from before simple meals can add changes to one after a rollback. They're passed over while it's a simple meal, and would apply once it has steps.

## Consequences

- Matching, the List and allergy checks use our version when there is one.
- A kept change can add an allergen, so allergy checks run again when our version changes.
- Importing the same recipe again must not touch our version.
