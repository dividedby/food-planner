import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { getDb } from "@/lib/db/client";
import { detailsOf, getOurVersion, listSources } from "@/lib/db/recipes";
import { SAME_STICKER } from "@/lib/recipes/categories";
import { saveDetails } from "../../actions";
import styles from "../../recipes.module.css";
import { findVersioned } from "../find";
import { EditForm } from "./EditForm";

export const metadata: Metadata = { title: "Edit source and sticker" };

export default async function Edit({
  params,
}: PageProps<"/recipes/[id]/edit">) {
  const recipe = await findVersioned(params);
  const sources = listSources(getDb()).map((source) => source.name);
  const { source, sourceDetail, url } = recipe;
  const href = `/recipes/${recipe.id}`;

  return (
    <>
      <FarmHeader scene="hills" title="Edit source and sticker" animal="hen" />
      <main className={styles.page}>
        <p>
          <b>{getOurVersion(getDb(), recipe.id).title}</b>
        </p>
        <EditForm
          save={saveDetails.bind(null, recipe.id)}
          recipeId={recipe.id}
          made={recipe.createdAt.getTime()}
          sticker={recipe.sticker ?? "something-else"}
          sources={[...new Set(sources)]}
          saved={{
            was: JSON.stringify(detailsOf(recipe)),
            values: {
              sourceKind: source?.kind ?? "",
              sourceName: source?.name ?? "",
              sourceDetail: sourceDetail ?? "",
              url: url ?? "",
              sticker: SAME_STICKER,
            },
          }}
        />
        <Link href={href} className={styles.link}>
          Back to the recipe
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
