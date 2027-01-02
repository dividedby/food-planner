// A line that uses a word for more than one food. The recipe page asks which is
// meant, and the answer is written into the recipe as a correction (ADR 0009).
// This only finds the word: to the reader and the allergy check the line stays
// what it says.

import { isHeading } from "../allergy/check";
import type { Note } from "../allergy/words";
import { parseIngredient } from "../ingredients";
import { normalise } from "../ingredients/match";
import { isPreparation } from "../ingredients/parse";
import { readAmount, readUnit } from "../ingredients/units";

/** `words` is what takes the unclear word's place. */
export type Choice = {
  id: string;
  label: string;
  words: string;
  /** The "may have" it takes off the line, in words */
  clears?: string;
  /** What of the household's it would leave the line warning of */
  warns?: Note[];
};
/** What to ask about a line. A suggestion from elsewhere would be one too. */
export type Question = {
  ask: string;
  /** The word as the line has it */
  word: string;
  /** Where the word is in the line */
  at: number;
  choices: Choice[];
};

// A choice with no `many` isn't offered where the line says the plural.
const UNCLEAR = [
  {
    one: "pepper",
    many: "peppers",
    choices: [
      { id: "black-pepper", label: "Black pepper", one: "black pepper" },
      {
        id: "bell-pepper",
        label: "Bell pepper",
        one: "bell pepper",
        many: "bell peppers",
      },
      {
        id: "chili-pepper",
        label: "Chili pepper",
        one: "chili pepper",
        many: "chili peppers",
      },
      { id: "jalapeno", label: "Jalapeño", one: "jalapeño", many: "jalapeños" },
      {
        id: "red-pepper-flakes",
        label: "Red pepper flakes",
        one: "red pepper flakes",
      },
    ],
  },
];

// Brackets, punctuation, a spaced dash, and runs of anything else. The slash in
// "1/2" is part of a number.
const TOKEN =
  /[()[\]]|[,;:&+•*]|(?<!\d)\/|\/(?!\d)|(?:[^\s()[\],;:&+•*/]|(?<=\d)\/(?=\d))+/g;
const BETWEEN = /^(?:[,;:&+•*/\p{Pd}]|and|or|plus)$/iu;

/**
 * The words on one side of a token, as far as the next food could start. Words
 * in brackets of their own are asides, and passed over.
 */
function beside(tokens: string[], from: number, step: -1 | 1) {
  const [into, out] = step < 0 ? [/^[)\]]$/, /^[([]$/] : [/^[([]$/, /^[)\]]$/];
  const words: string[] = [];
  let depth = 0;
  for (let at = from + step; at >= 0 && at < tokens.length; at += step) {
    const token = tokens[at];
    if (into.test(token)) depth += 1;
    else if (out.test(token)) {
      if (!depth) break;
      depth -= 1;
    } else if (!depth) {
      if (BETWEEN.test(token)) break;
      words.push(token);
    }
  }
  if (step < 0) words.reverse();
  const spelled = normalise(words.join(" ")).replace(/[.!]+$/, "");
  return spelled.split(" ").filter(Boolean);
}

/** An amount, a unit and preparation, and nothing that names a food. */
function onlyLeadsIn(words: string[]) {
  let at = 0;
  while (at < words.length) {
    const read = readAmount(words, at) ?? readUnit(words, at);
    if (read) {
      at = read.next;
    } else if (["a", "of", "more"].includes(words[at])) {
      at += 1;
    } else {
      let end = words.length;
      while (end > at && !isPreparation(words.slice(at, end), "front")) {
        end -= 1;
      }
      if (end === at) return false;
      at = end;
    }
  }
  return true;
}

/** The first word on the line that could be more than one food. */
export function questionFor(line: string): Question | undefined {
  if (isHeading(line)) return;
  const tokens = [...line.matchAll(TOKEN)];
  const texts = tokens.map(([text]) => text);

  for (const [index, token] of tokens.entries()) {
    const word = token[0].replace(/[.!]+$/, "");
    const said = word.toLowerCase();
    const unclear = UNCLEAR.find((one) => [one.one, one.many].includes(said));
    if (!unclear) continue;
    const after = beside(texts, index, 1);
    if (!onlyLeadsIn(beside(texts, index, -1))) continue;
    if (after.length && !isPreparation(after, "back")) continue;
    // Not when Picnic can tell: "salt and pepper", "1 tsp pepper", "pepper,
    // ground". Only when the word is there once, as "bell pepper and pepper" has
    // one of each.
    const once =
      texts.filter((text) => text.toLowerCase() === said).length === 1;
    const named = parseIngredient(line).foods.some(
      (food) => food.foodId && ` ${food.text}`.endsWith(` ${said}`),
    );
    if (once && named) continue;

    const plural = said === unclear.many;
    return {
      ask: `Which ${unclear.one}?`,
      word,
      at: token.index,
      choices: unclear.choices.flatMap(({ id, label, one, many }) => {
        const words = plural ? many : one;
        return words ? [{ id, label, words }] : [];
      }),
    };
  }
}

/** The line with `words` written over its unclear word, capital kept. */
export function worded(
  line: string,
  { word, at }: Pick<Question, "word" | "at">,
  words: string,
) {
  const cased = /^\p{Lu}/u.test(word)
    ? words[0].toUpperCase() + words.slice(1)
    : words;
  return line.slice(0, at) + cased + line.slice(at + word.length);
}

/** The line with the choice written over its unclear word, and nothing else. */
export function clarified(line: string, choice: string): string | undefined {
  const question = questionFor(line);
  const picked = question?.choices.find(({ id }) => id === choice);
  if (!question || !picked) return;
  return worded(line, question, picked.words);
}
