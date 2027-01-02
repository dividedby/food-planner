"use server";

import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getDb } from "@/lib/db/client";
import {
  addChange,
  addSteps,
  clarifyLine,
  correctOriginal,
  deleteRecipe,
  editSimpleMeal,
  findRecipeByUrl,
  getChanges,
  getOurVersion,
  getRecipe,
  listSources,
  makeOriginal,
  saveRecipe,
  saveSimpleMeal,
  setLookedAt,
  setVerdict,
  updateRecipeDetails,
  type RecipeDraft,
} from "@/lib/db/recipes";
import { isHeading } from "@/lib/allergy/check";
import { claudeStatus, pausedNote } from "@/lib/claude";
import {
  householdRules,
  lookOver,
  mayBeSent,
  readAsked,
  writeFor,
  type Asked,
  type Looked,
  type ToLookAt,
} from "@/lib/recipes/look";
import { listCategories } from "@/lib/db/categories";
import { keepDroppedTicks } from "@/lib/db/list";
import { cookedOn } from "@/lib/db/nights";
import type { RecipeBody } from "@/lib/db/schema";
import {
  categoryIds,
  categoryNames,
  CHANGE_VALUES,
  isNightChange,
  isVerdict,
  NO_SOURCE,
  OURS,
  pickerValues,
  shownCategories,
} from "@/lib/recipes/categories";
import {
  findLink,
  importLink,
  NO_ANSWER,
  TOO_LONG,
  websiteValues,
} from "@/lib/import";
import {
  fixDraft,
  formValues,
  linesOf,
  parseChangeForm,
  parseDetailsForm,
  parseFixForm,
  parseRecipeForm,
  pickedCategories,
  readList,
  type AddState,
  type FixDraft,
  type FormState,
} from "@/lib/recipes/form";
import { readSize, sizeQuery } from "@/lib/recipes/size";
import {
  parseSimpleForm,
  SIMPLE_FIELDS,
  type SimpleState,
  isEating,
} from "@/lib/recipes/simple";
import { suggestSticker } from "@/lib/recipes/sticker";
import { questionFor } from "@/lib/recipes/unclear";
import { sendOnce } from "@/lib/send-once";
import { today } from "@/lib/today";
import { isPlanDay } from "@/lib/week";

// A saved recipe's title, lines and warning show on the List too.
function revalidateRecipe() {
  revalidatePath("/recipes");
  revalidatePath("/list");
}

// The recipe each form already saved to. Only a look is ever waited for, and
// never between checking here and saving.
const once = sendOnce<number>();
// The look each form already asked for, so two taps make one call.
const looks = sendOnce<Promise<Looked>>();

/** One that failed is forgotten, so a later send can try again. */
function lookFor(data: FormData, says: unknown, what: ToLookAt) {
  const key = looks.key(data, [says, what]);
  const asked = looks.get(key);
  if (asked) return asked;
  const look: Promise<Looked> = lookOver(getDb(), what)
    // Nothing waits on Claude to be saved, whatever goes wrong.
    .catch((): Looked => ({ ok: false, why: "failed" }))
    .then((result) => {
      if (!result.ok) looks.forget(look);
      return result;
    });
  looks.remember(key, look);
  return look;
}

/** Each line once, without the headings. */
const toCheck = (lines: string[]) => [
  ...new Set(lines.filter((line) => !isHeading(line))),
];

const newQuestions = (look: Looked): Asked[] =>
  look.ok
    ? [...look.questions].map(([line, question]) => ({
        line,
        question,
        picked: "",
      }))
    : [];

const noteAfter = (look?: Looked) =>
  look && !look.ok && look.why === "paused"
    ? pausedNote()
    : claudeStatus(getDb()).note;

/**
 * The recipe a form was made for, unless it's been deleted. The next recipe
 * saved can get a deleted one's id, so the id alone isn't enough.
 */
function formRecipe(recipeId: number, data: FormData) {
  if (!Number.isSafeInteger(recipeId)) return undefined;
  const recipe = getRecipe(getDb(), recipeId);
  return recipe && String(recipe.createdAt.getTime()) === data.get("made")
    ? recipe
    : undefined;
}

// Given back to the form, so sending it again can't reach a recipe that took
// the deleted one's id.
const madeOf = (data: FormData) => String(data.get("made"));

const GONE = "Someone deleted this recipe, so nothing was saved.";
const ONE_VERSION =
  "This is a simple meal, so change it with “Edit this meal”. Nothing was saved.";
const NOT_THAT_NIGHT =
  "That night isn’t recorded with this recipe any more, so nothing was saved.";
const STALE =
  "Someone else saved this recipe while you were typing, so nothing was saved. Your text is still here.";

/** What a form's hidden `was` field says the person was looking at. */
function seen(was: string) {
  try {
    return JSON.parse(was) || {};
  } catch {
    return {};
  }
}

/** The sticker of the main category, or of the next when that one's removed. */
const categorySticker = (body: Pick<RecipeBody, "category" | "categories">) =>
  shownCategories(categoryIds(body), listCategories(getDb()))[0]?.sticker;

/** What "Pick for me" would draw for the check screen's fields. */
const suggested = (values: Record<string, string>) =>
  suggestSticker(
    values.title ?? "",
    linesOf(values.ingredients ?? ""),
    categorySticker({ category: pickedCategories(values, "category")[0] }),
  ).sticker;

const LISTS = ["ingredients", "steps"] as const;

/** The lists named in `names` with nothing in them yet, and their note. */
function stillTooLong(names: unknown[], values: Record<string, string>) {
  const tooLong = LISTS.filter(
    (list) => names.includes(list) && !linesOf(values[list] ?? "").length,
  );
  const hints = Object.fromEntries(tooLong.map((list) => [list, TOO_LONG]));
  return { tooLong, hints };
}

/** Keeps "Try again" up: the page at `tried` still hasn't been read. */
const unread = (tried: string) =>
  tried ? { tried, notice: NO_ANSWER } : undefined;

const triedOf = (data: FormData) => {
  const tried = data.get("tried");
  return typeof tried === "string" ? tried : "";
};

/** "Type or paste it in", keeping any link that was in the box. */
function typeInstead(data: FormData): AddState {
  const link = findLink(String(data.get("link") ?? ""));
  if (!link) redirect("/recipes/new?from=type");
  return {
    view: "typed",
    asked: true,
    errors: {},
    values: websiteValues(link),
  };
}

/**
 * The typed form's answer, moved into the check screen's one set of source
 * fields. A website, or no answer, is credited to the page just read.
 */
function checkSource(typed: Record<string, string>): Record<string, string> {
  const { sourceKind, bookName, personName, sourceDetail } = typed;
  if (sourceKind === "book") {
    return { sourceKind, sourceName: bookName, sourceDetail };
  }
  // Only a book has a page.
  const none = { sourceDetail: "" };
  if (sourceKind === "person") {
    return { ...none, sourceKind, sourceName: personName };
  }
  return sourceKind === OURS ? { ...none, sourceKind: NO_SOURCE } : none;
}

/** Reads the pasted link, or tries it again from the form that couldn't. */
async function readLink(data: FormData): Promise<AddState> {
  // "Try again" sends the whole form, and what's typed in it stays.
  const retyped = data.has("link") ? undefined : formValues(data);
  const tried = triedOf(data);
  let text = String(data.get(retyped ? "url" : "link") ?? "");
  // Under another answer the address is hidden, so a bad one can't be fixed
  // there: the page tried before is tried again.
  if (retyped && retyped.sourceKind !== "website" && !findLink(text)) {
    text = tried;
  }
  const db = getDb();
  const found = await importLink(text, (url) => findRecipeByUrl(db, url));

  if (!found.ok) {
    const existingId = found.problem === "saved" ? found.existingId : undefined;
    const wrong =
      existingId === undefined
        ? "That doesn’t look like a web link."
        : retyped
          ? "You already saved a recipe with this address."
          : "You already saved this one.";
    return retyped
      ? {
          view: "typed",
          // The error is on the address, so its answer has to be showing.
          values: { ...retyped, sourceKind: "website" },
          errors: { url: wrong },
          existingId,
          ...unread(tried),
        }
      : {
          view: "start",
          values: { link: text },
          errors: { link: wrong },
          existingId,
        };
  }

  const values = { ...found.values };
  const hints = { ...found.hints };
  for (const [name, typed] of Object.entries(retyped ?? {})) {
    // The address is the one thing reading it may improve.
    if (name !== "url" && typed.trim()) {
      values[name] = typed;
      delete hints[name];
    }
  }
  if (retyped && found.view === "check") {
    Object.assign(values, checkSource(retyped));
  }
  const errors: Record<string, string> = {};
  const lines = toCheck(
    readList(errors, "ingredients", values.ingredients ?? ""),
  );
  const steps = readList(errors, "steps", values.steps ?? "");
  const { view, notice } = found;

  // Looked over as it's read, so the words are there on the check screen.
  const sendable = mayBeSent(data, values);
  const look =
    view === "check" && !Object.keys(errors).length && lines.length && sendable
      ? await lookFor(data, "read", {
          title: values.title ?? "",
          lines,
          steps,
        })
      : undefined;
  return {
    words: look && newQuestions(look),
    looked: look?.ok ? lines : [],
    note: noteAfter(look),
    view,
    read: true,
    values,
    errors,
    notice,
    hints,
    tooLong: LISTS.filter((list) => hints[list] === TOO_LONG),
    ...(notice?.retry && { tried: values.url }),
    ...(view === "check" && { suggested: suggested(values) }),
  };
}

/**
 * Saves the form, once its new lines have been looked over. It waits for the
 * look and for nothing after it: see `once`.
 */
async function createRecipe(
  view: AddState["view"],
  data: FormData,
): Promise<AddState> {
  const values = formValues(data);
  let asked = readAsked(data, householdRules(getDb()));
  let looked = data.getAll("looked").map(String);
  let note: string | undefined;
  const titleAnswer = data.get("titleAnswer");
  const refuse = (
    errors: Record<string, string>,
    existingId?: number,
  ): AddState => ({
    view,
    errors,
    values,
    existingId,
    words: asked,
    looked,
    note: note ?? noteAfter(),
    // The title's answer still counts when it's saved after all.
    ...(typeof titleAnswer === "string" && {
      titleAnswered: {
        line: String(data.get("titleLine")),
        answer: titleAnswer,
      },
    }),
    ...stillTooLong(data.getAll("tooLong"), values),
    ...(view === "check"
      ? { suggested: suggested(values) }
      : unread(triedOf(data))),
  });
  // Leaving the title's line out is part of what the form says, and so is
  // what's picked for each word.
  const key = once.key(data, [
    values,
    titleAnswer === "drop",
    asked.map(({ line, picked }) => [line, picked]),
  ]);

  /** The form read and checked, as things stand right now. */
  const read = () => {
    const db = getDb();
    const parsed = parseRecipeForm(
      data,
      listCategories(db),
      listSources(db),
      view === "typed",
    );
    if (!parsed.ok) return { refused: refuse(parsed.errors) };

    const { url } = parsed.recipe;
    const existingId = url ? findRecipeByUrl(db, url) : undefined;
    if (existingId !== undefined) {
      const message = "You already saved a recipe with this address.";
      return { refused: refuse({ url: message }, existingId) };
    }
    return parsed;
  };

  let stop = false;
  if (once.get(key) === undefined) {
    const first = read();
    if ("refused" in first) return first.refused;

    const { recipe, titleLine } = first;
    const lines = recipe.original.ingredients.map((line) => line.text);
    const unseen = toCheck(lines).filter(
      (line) => line !== titleLine && !looked.includes(line),
    );
    // What was posted counts too, under an answer that doesn't save it.
    if (unseen.length && mayBeSent(data, recipe)) {
      // The one wait.
      const look = await lookFor(data, "save", {
        title: recipe.title,
        lines: unseen,
        steps: recipe.original.steps.map((step) => step.text),
      });
      note = noteAfter(look);
      if (look.ok) {
        looked = [...looked, ...unseen];
        const found = newQuestions(look);
        asked = [
          // A question about a line that's been edited away goes with it.
          ...asked.filter((one) => lines.includes(one.line)),
          ...found.filter((one) => asked.every((was) => was.line !== one.line)),
        ];
        stop = found.length > 0;
      }
    }
  }

  // Nothing below waits, so no other request runs in between.
  let id = once.get(key);
  if (id === undefined) {
    const parsed = read();
    if ("refused" in parsed) return parsed.refused;

    const { recipe, titleLine } = parsed;
    if (stop || titleLine !== undefined) {
      return { ...refuse({}), titleLine, unsaved: stop };
    }
    const written = recipe.original.ingredients;
    const checked = toCheck(written.map((line) => line.text));
    const ingredients = written.map((line) => {
      const answer = asked.find((one) => one.line === line.text && one.picked);
      const text = answer && writeFor(answer)(line.text);
      return text ? { ...line, text } : line;
    });
    const seen =
      checked.length > 0 && checked.every((line) => looked.includes(line));
    id = saveRecipe(
      getDb(),
      {
        ...recipe,
        original: { ...recipe.original, ingredients },
        ...(seen && { lookedAt: new Date() }),
      },
      new Date(),
    );
    once.remember(key, id);
  }

  revalidatePath("/recipes");
  redirect(`/recipes/${id}`);
}

/** What "Pick for me" would draw for a simple meal's fields. */
const suggestedMeal = (values: Record<string, string>) =>
  suggestSticker(values.title ?? "", linesOf(values.need ?? "")).sticker;

/**
 * Saves a new simple meal, once its lines have been looked over, as
 * `createRecipe` does a recipe. Only the title and the lines are sent.
 */
export async function addSimpleMeal(
  _prev: SimpleState,
  data: FormData,
): Promise<SimpleState> {
  const values = formValues(data, SIMPLE_FIELDS);
  let asked = readAsked(data, householdRules(getDb()));
  let looked = data.getAll("looked").map(String);
  let note: string | undefined;
  const refuse = (errors: Record<string, string>): SimpleState => ({
    errors,
    values,
    words: asked,
    looked,
    note: note ?? noteAfter(),
    suggested: suggestedMeal(values),
  });
  const picks = asked.map(({ line, picked }) => [line, picked]);
  const key = once.key(data, ["simple", values, picks]);

  let stop = false;
  if (once.get(key) === undefined) {
    const first = parseSimpleForm(data);
    if (!first.ok) return refuse(first.errors);

    const { title, need, extras } = first.meal;
    const lines = [...need, ...extras];
    const unseen = toCheck(lines).filter((line) => !looked.includes(line));
    if (unseen.length && mayBeSent(data)) {
      // The one wait.
      const what = { title, lines: unseen, steps: [] };
      const look = await lookFor(data, "simple", what);
      note = noteAfter(look);
      if (look.ok) {
        looked = [...looked, ...unseen];
        const found = newQuestions(look);
        asked = [
          // A question about a line that's been edited away goes with it.
          ...asked.filter((one) => lines.includes(one.line)),
          ...found.filter((one) => asked.every((was) => was.line !== one.line)),
        ];
        stop = found.length > 0;
      }
    }
  }

  // Nothing below waits, so no other request runs in between.
  let id = once.get(key);
  if (id === undefined) {
    const parsed = parseSimpleForm(data);
    if (!parsed.ok) return refuse(parsed.errors);
    if (stop) return { ...refuse({}), unsaved: true };

    const { need, extras } = parsed.meal;
    const answered = (line: string) => {
      const answer = asked.find((one) => one.line === line && one.picked);
      return (answer && writeFor(answer)(line)) || line;
    };
    const checked = toCheck([...need, ...extras]);
    const seen = checked.every((line) => looked.includes(line));
    id = saveSimpleMeal(
      getDb(),
      {
        ...parsed.meal,
        need: need.map(answered),
        extras: extras.map(answered),
        ...(seen && { lookedAt: new Date() }),
      },
      new Date(),
    );
    once.remember(key, id);
  }

  revalidatePath("/recipes");
  // Made from a night, it goes on to planning that night.
  const night = data.get("night");
  if (typeof night === "string" && isPlanDay(night)) {
    redirect(`/plan/${night}/simple/${id}`);
  }
  redirect(`/recipes/${id}`);
}

const HAS_STEPS =
  "This one has steps now, so nothing was saved. It’s changed as a recipe.";
const MEAL_STALE =
  "Someone else saved this meal while you were typing, so nothing was saved. Your text is still here.";

/** "Edit this meal", which changes the meal itself. */
export async function changeSimpleMeal(
  recipeId: number,
  _prev: SimpleState,
  data: FormData,
): Promise<SimpleState> {
  const values = formValues(data, SIMPLE_FIELDS);
  const was = String(data.get("was"));
  const refuse = (errors: Record<string, string>, message?: string) => ({
    errors,
    values,
    was,
    message,
    suggested: suggestedMeal(values),
  });
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return { ...refuse({}, GONE), gone: madeOf(data) };
  if (recipe.kind !== "simple") return refuse({}, HAS_STEPS);

  const parsed = parseSimpleForm(data);
  if (!parsed.ok) return refuse(parsed.errors);
  const did = editSimpleMeal(getDb(), recipe.id, parsed.meal, was);
  if (did !== "saved") {
    return refuse({}, did === "stale" ? MEAL_STALE : HAS_STEPS);
  }
  keepDroppedTicks(getDb(), recipe.id);

  revalidateRecipe();
  redirect(`/recipes/${recipe.id}`);
}

/** "Add steps", which turns a simple meal into a recipe. */
export async function addMealSteps(
  recipeId: number,
  _prev: SimpleState,
  data: FormData,
): Promise<SimpleState> {
  const values = formValues(data, ["steps"]);
  const was = String(data.get("was"));
  const refuse = (errors: Record<string, string>, message?: string) => ({
    errors,
    values,
    was,
    message,
  });
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return { ...refuse({}, GONE), gone: madeOf(data) };

  const errors: Record<string, string> = {};
  const steps = readList(errors, "steps", values.steps);
  if (!steps.length) errors.steps = "Write at least one step.";
  if (Object.keys(errors).length) return refuse(errors);

  // The size the page said our version would be.
  const said = data.get("size");
  const size = said === null ? undefined : Number(said);
  const did = addSteps(
    getDb(),
    recipe.id,
    steps,
    was,
    size === undefined ? undefined : isEating(size) ? size : null,
  );
  if (did === "full") {
    return refuse({}, "This one already has steps, so nothing was saved.");
  }
  if (did === "stale") return refuse({}, MEAL_STALE);

  revalidatePath(`/recipes/${recipe.id}`);
  revalidateRecipe();
  // A night planned with it buys differently now.
  revalidatePath("/plan", "layout");
  redirect(`/recipes/${recipe.id}`);
}

/** What a look is sent of a saved recipe */
const wordingOf = ({
  title,
  original,
}: {
  title: string;
  original: RecipeBody;
}) => ({
  title,
  lines: original.ingredients.map((line) => line.text),
  steps: original.steps.map((step) => step.text),
});

/** What the "Check the wording" page answers */
export type CheckState = {
  asked?: Asked[];
  /** The look ran and had nothing to ask */
  nothing?: boolean;
  message?: string;
  /** As in FormState */
  gone?: string;
};

/**
 * `step=look` has Claude look over a saved recipe's own lines. Anything else
 * writes what was picked, as corrections (ADR 0009).
 */
export async function checkWording(
  recipeId: number,
  _prev: CheckState,
  data: FormData,
): Promise<CheckState> {
  const gone = { message: GONE, gone: madeOf(data) };
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return gone;
  const href = `/recipes/${recipe.id}`;

  if (data.get("step") === "look") {
    if (!mayBeSent(recipe)) {
      return {
        message: "This one is from Delish, so it isn’t sent to Claude.",
      };
    }
    const was = wordingOf(recipe);
    const lines = toCheck(was.lines);
    if (!lines.length) return { nothing: true };
    const look = await lookFor(data, recipe.id, { ...was, lines });
    if (!look.ok) {
      const message = {
        off: "Claude isn’t set up, so nothing was checked.",
        paused: pausedNote(),
        failed: "Claude couldn’t check it just now. Try again later.",
      }[look.why];
      return { message };
    }
    // It may have been changed or deleted while Claude looked.
    const now = formRecipe(recipeId, data);
    if (!now) return gone;
    if (!isDeepStrictEqual(wordingOf(now), was)) {
      const message =
        "This recipe changed while Claude was looking, so nothing was saved. Check it again.";
      return { message };
    }
    setLookedAt(getDb(), now.id, new Date());
    revalidatePath(href);
    const asked = now.original.ingredients.flatMap(({ id, text }) => {
      const question = look.questions.get(text);
      return question ? [{ id, line: text, question, picked: "" }] : [];
    });
    return asked.length ? { asked } : { nothing: true };
  }

  const answers = readAsked(data, householdRules(getDb())).flatMap((one) =>
    one.id && one.picked
      ? [
          {
            line: one.id,
            shown: one.line,
            write: writeFor(one),
            onOriginal: true,
          },
        ]
      : [],
  );
  if (answers.length) {
    if (!clarifyLine(getDb(), recipe.id, ...answers)) {
      const message =
        "This recipe changed since the page was opened, so nothing was saved. Check it again.";
      return { message };
    }
    revalidatePath(href);
    revalidateRecipe();
    // A planned night's page says what its dinner needs.
    revalidatePath("/plan", "layout");
  }
  redirect(href);
}

/**
 * New recipe: `step=read` tries a link, `from=type` turns to typing, and
 * anything else saves.
 */
export async function addRecipe(
  prev: AddState,
  data: FormData,
): Promise<AddState> {
  if (data.get("from") === "type") return typeInstead(data);
  if (data.get("step") === "read") return readLink(data);
  return createRecipe(prev.view === "check" ? "check" : "typed", data);
}

/** A recipe's page at the size the form came from, read like any address. */
function atSize(id: number, data: FormData) {
  const picked = new URLSearchParams(String(data.get("picked") ?? ""));
  // Sent again after someone deleted it: the page says it's gone.
  if (!getRecipe(getDb(), id)) return `/recipes/${id}`;
  const { body } = getOurVersion(getDb(), id);
  const size = sizeQuery(readSize(Object.fromEntries(picked), body));
  return `/recipes/${id}${size && `?${size}`}`;
}

export async function addRecipeChange(
  recipeId: number,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, CHANGE_VALUES);
  // Set when the change is for one night.
  const night = data.get("night");
  const said = [recipeId, data.get("what"), data.get("at"), night, values];
  const key = once.key(data, said);

  // Checked first: sent again, a removed line is no longer there to check.
  let id = once.get(key);
  if (id === undefined) {
    const db = getDb();
    const recipe = formRecipe(recipeId, data);
    if (!recipe)
      return { errors: {}, values, message: GONE, gone: madeOf(data) };
    if (recipe.kind === "simple") {
      return { errors: {}, values, message: ONE_VERSION };
    }

    const cooked = night === null ? undefined : cookedOn(db, night, recipe.id);
    const what = String(data.get("what"));
    if (night !== null && !(cooked && isNightChange(what))) {
      return { errors: {}, values, message: NOT_THAT_NIGHT };
    }
    // The lines a change picks from: that night's, or our version's.
    const meal = () => cooked?.body ?? getOurVersion(db, recipe.id).body;
    const current = meal();
    const categories = listCategories(db);
    // Before the fields are read: a refused form comes back with the latest set
    // as the one it was made over.
    const ids = categoryIds(current);
    if (
      data.get("what") === "category" &&
      String(data.get("was-categories") ?? "") !== ids.join(",")
    ) {
      revalidatePath(`/recipes/${recipe.id}/change`);
      const now = categoryNames(ids, categories) || "None";
      return {
        errors: {
          value: `Someone changed how it’s cooked. It now says ${now}.`,
        },
        values: {
          verdict: values.verdict,
          ...pickerValues("value", ids, categories),
        },
      };
    }
    const parsed = parseChangeForm(data, categories, current);
    if (!parsed.ok) return { errors: parsed.errors, values };
    const { edit, note, verdict } = parsed;

    if (edit && ("line" in edit || "step" in edit)) {
      const body = meal();
      const [lines, lineId] =
        "line" in edit
          ? [body.ingredients, edit.line]
          : [body.steps, edit.step];
      const line = lines.find((item) => item.id === lineId);
      const problem = !line
        ? "That line is gone. Someone changed the recipe."
        : line.text !== data.get(`was-${lineId}`) &&
          `Someone changed that line. It now says “${line.text}”.`;
      if (problem) {
        // Shows the lines as they are now.
        revalidatePath(`/recipes/${recipe.id}/change`);
        return { errors: { line: problem }, values: { ...values, line: "" } };
      }
    }
    if (edit?.op === "scale" && !getOurVersion(db, recipe.id).body.servings) {
      const errors = {
        value:
          "This recipe doesn’t say how many it serves. Add “Servings the recipe makes” first.",
      };
      return { errors, values };
    }
    // A line only records its size when that isn't what the recipe makes.
    // A night's change goes into its meal and, when kept, into our version, and
    // the two can make different amounts.
    if (edit && "at" in edit) {
      const both = [current, getOurVersion(db, recipe.id).body];
      if (
        both.every((one) => !one.servings) ||
        both.every((one) => one.servings === edit.at)
      ) {
        delete edit.at;
      }
    }
    id = recipe.id;
    const nightDate = cooked?.date;
    const change = { recipeId: id, nightDate, edit, note, verdict };
    addChange(db, change, new Date());
    once.remember(key, id);
  }

  revalidateRecipe();
  // A night that saved, or was remembered, is a real day.
  if (typeof night === "string" && isPlanDay(night)) {
    revalidatePath("/plan", "layout");
    redirect(`/plan/${night}?did=noted&at=${Date.now()}`, RedirectType.replace);
  }
  redirect(atSize(id, data));
}

export async function setChangeVerdict(
  recipeId: number,
  changeId: number,
  data: FormData,
) {
  const recipe = formRecipe(recipeId, data);
  const verdict = data.get("verdict");
  if (
    recipe &&
    typeof verdict === "string" &&
    isVerdict(verdict) &&
    getChanges(getDb(), recipe.id).some((change) => change.id === changeId)
  ) {
    setVerdict(getDb(), changeId, verdict);
  }
  revalidateRecipe();
  // A night's page has these buttons too.
  revalidatePath("/plan", "layout");
}

/**
 * A button under "Which pepper?". It comes back to the line, at the size the
 * page had, saying what was done or that nothing was saved.
 */
export async function clarifyIngredient(recipeId: number, data: FormData) {
  const recipe = formRecipe(recipeId, data);
  const line = String(data.get("line"));
  const shown = String(data.get("was"));
  const choice = String(data.get("choice"));
  const onOriginal = data.get("tab") === "original";

  let did = "gone";
  const said: Record<string, string> = {};
  if (recipe) {
    const answer = { line, shown, choice, onOriginal };
    const saved = clarifyLine(getDb(), recipe.id, answer);
    did = saved ? "clarified" : "unclarified";
    said.line = line;
    if (saved) Object.assign(said, { choice, word: questionFor(shown)!.word });
    revalidatePath(`/recipes/${recipe.id}`);
    revalidateRecipe();
    // A planned night's page says what its dinner needs.
    revalidatePath("/plan", "layout");
  }

  const url = new URL(atSize(recipeId, data), "http://picnic");
  if (onOriginal) url.searchParams.set("tab", "original");
  for (const [name, value] of Object.entries({
    ...said,
    did,
    at: String(Date.now()),
  })) {
    url.searchParams.set(name, value);
  }
  const hash = said.line ? `#line-${encodeURIComponent(line)}` : "";
  redirect(`${url.pathname}${url.search}${hash}`, RedirectType.replace);
}

export type FixState = {
  errors: Record<string, string>;
  message?: string;
  /** As in FormState */
  gone?: string;
  /** What was typed, and what it was typed over */
  draft?: FixDraft & { was: string };
};

// A line with an id has to be one of that list's, once.
function ownsLines(draft: RecipeDraft, original: RecipeBody) {
  return (["ingredients", "steps"] as const).every((list) => {
    const left = new Set(original[list].map((line) => line.id));
    return draft[list].every(({ id }) => id === undefined || left.delete(id));
  });
}

export async function fixOriginal(
  recipeId: number,
  _prev: FixState,
  data: FormData,
): Promise<FixState> {
  const was = String(data.get("was"));
  const draft = { ...fixDraft(data), was };
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return { errors: {}, draft, message: GONE, gone: madeOf(data) };
  if (recipe.kind === "simple") {
    return { errors: {}, draft, message: ONE_VERSION };
  }

  const { title, original } = recipe;
  const expected = seen(was);
  const categories = listCategories(getDb());
  const parsed = parseFixForm(draft, categories, expected.original);
  if (!parsed.ok) return { errors: parsed.errors, draft };

  if (
    isDeepStrictEqual(expected, { title, original }) &&
    !ownsLines(parsed.correction.original, original)
  ) {
    const message =
      "Those lines aren’t part of this recipe. Nothing was saved.";
    return { errors: {}, draft, message };
  }
  if (!correctOriginal(getDb(), recipe.id, parsed.correction, expected)) {
    return { errors: {}, draft, message: STALE };
  }

  revalidateRecipe();
  redirect(`/recipes/${recipe.id}?tab=original`);
}

/**
 * "Make this the original", once confirmed. Out of date, it comes back to the
 * confirm page, which shows the latest and says so.
 */
export async function makeThisOriginal(recipeId: number, data: FormData) {
  const recipe = formRecipe(recipeId, data);
  if (!recipe) {
    redirect(`/recipes/${recipeId}?did=gone&at=${Date.now()}`);
  }
  const href = `/recipes/${recipe.id}`;
  if (recipe.kind === "simple") redirect(href);
  const was = seen(String(data.get("was")));
  const did = makeOriginal(getDb(), recipe.id, was);

  revalidatePath(href);
  revalidateRecipe();
  // A night's page lists its changes, and a planned one the title.
  revalidatePath("/plan", "layout");
  if (did !== "saved") {
    redirect(
      `${href}/make-original?did=stale&at=${Date.now()}`,
      RedirectType.replace,
    );
  }
  redirect(href);
}

export type DetailsState = FormState & { was?: string };

export async function saveDetails(
  recipeId: number,
  _prev: DetailsState,
  data: FormData,
): Promise<DetailsState> {
  const values = formValues(data);
  const was = String(data.get("was"));
  const refuse = (errors: Record<string, string>, message?: string) => ({
    errors,
    values,
    was,
    message,
  });
  const db = getDb();
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return { ...refuse({}, GONE), gone: madeOf(data) };
  if (recipe.kind === "simple") return refuse({}, ONE_VERSION);

  const { title, body } = getOurVersion(db, recipe.id);
  const parsed = parseDetailsForm(data, listSources(db), {
    title,
    categorySticker: categorySticker(body),
    ingredients: body.ingredients.map((line) => line.text),
  });
  if (!parsed.ok) return refuse(parsed.errors);

  const { url } = parsed.details;
  const existingId =
    url && url !== recipe.url ? findRecipeByUrl(db, url, recipe.id) : undefined;
  if (existingId !== undefined) {
    const errors = { url: "You already saved a recipe with this address." };
    return { ...refuse(errors), existingId };
  }
  if (!updateRecipeDetails(db, recipe.id, parsed.details, seen(was))) {
    return refuse({}, STALE);
  }

  revalidateRecipe();
  redirect(`/recipes/${recipe.id}`);
}

export async function removeRecipe(recipeId: number, data: FormData) {
  const recipe = formRecipe(recipeId, data);
  if (recipe) {
    deleteRecipe(getDb(), recipe.id, today());
    // A form that saved it mustn't lead to it, or to whatever gets its id.
    once.forget(recipe.id);
  }
  revalidateRecipe();
  redirect("/recipes");
}
