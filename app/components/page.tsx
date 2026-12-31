import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BottomNav } from "@/components/BottomNav";
import { ChoiceTile } from "@/components/ChoiceTile";
import { DayTile } from "@/components/DayTile";
import { FarmHeader } from "@/components/FarmHeader";
import { FolderCard } from "@/components/FolderCard";
import { FolderTabs } from "@/components/FolderTabs";
import { MealSticker } from "@/components/MealSticker";
import { PicnicBlanket } from "@/components/PicnicBlanket";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RuledRow } from "@/components/RuledRow";
import { StateChip } from "@/components/StateChip";
import { StickyNote } from "@/components/StickyNote";
import { TapeLabel } from "@/components/TapeLabel";
import { RATINGS } from "@/lib/rating";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Components",
  robots: { index: false },
};

export default function Components() {
  return (
    <main>
      <h1 className={styles.title}>Components</h1>

      <Example name="FarmHeader" flush>
        {/* inert keeps the sample titles from reading as more page headings */}
        <div className={styles.stack} inert>
          <FarmHeader scene="full" title="January" settingsHref="/settings" />
          <FarmHeader
            scene="hills"
            title="Kitchen"
            animal="pig"
            settingsHref="/settings"
          />
          <FarmHeader scene="hills" title="Our gear" settingsHref="/settings" />
          <FarmHeader scene="hills" settingsHref="/settings" />
        </div>
      </Example>

      <Example name="PicnicBlanket" flush>
        <PicnicBlanket />
      </Example>

      <Example name="MealSticker">
        <div className={styles.row}>
          <MealSticker id="chicken" size={52} label="Chicken" />
          <MealSticker id="tacos" size={52} label="Tacos" />
          <MealSticker id="slow-cooker" size={52} label="Slow cooker" />
          <MealSticker id="ate-out" size={52} label="Ate out" />
        </div>
        <div className={styles.row}>
          <MealSticker id="soup" size="large" />
          <MealSticker id="soup" size="medium" />
          <MealSticker id="soup" size="small" />
        </div>
      </Example>

      <Example name="DayTile">
        <div className={styles.four}>
          <Captioned caption={RATINGS.loved.word}>
            <DayTile day={6} stickerId="soup" rating="loved" label="Jan 6" />
          </Captioned>
          <Captioned caption={RATINGS.good.word}>
            <DayTile day={5} stickerId="pasta" rating="good" label="Jan 5" />
          </Captioned>
          <Captioned caption={RATINGS.okay.word}>
            <DayTile day={10} stickerId="fish" rating="okay" label="Jan 10" />
          </Captioned>
          <Captioned caption={RATINGS["not-again"].word}>
            <DayTile
              day={12}
              stickerId="greens"
              rating="not-again"
              label="Jan 12"
            />
          </Captioned>
        </div>
        <div className={styles.week}>
          <DayTile
            day={11}
            stickerId="pork"
            rating="loved"
            label="Jan 11, pork chops"
          />
          <DayTile
            day={12}
            stickerId="greens"
            rating="not-again"
            label="Jan 12, broccoli"
          />
          <DayTile
            day={13}
            stickerId="burgers"
            rating="good"
            label="Jan 13, burgers"
          />
          <DayTile day={14} stickerId="soup" today label="Jan 14, soup" />
          <DayTile
            day={15}
            stickerId="ate-out"
            badge="date-night"
            label="Jan 15, eating out, date night"
          />
          <DayTile day={16} stickerId="pancakes" label="Jan 16, pancakes" />
          <DayTile day={17} label="Jan 17, open" />
        </div>
      </Example>

      <Example name="ChoiceTile">
        <div className={styles.four}>
          <ChoiceTile stickerId="soup" label="A book" selected />
          <ChoiceTile stickerId="chicken" label="A person" selected={false} />
          <ChoiceTile stickerId="ate-out" label="Ate out" selected={false} />
          <ChoiceTile
            stickerId="leftovers"
            label="Had leftovers"
            selected={false}
          />
        </div>
      </Example>

      <Example name="TapeLabel">
        <div className={styles.row}>
          <TapeLabel tone="pink">Wed, Jan 13</TapeLabel>
          <TapeLabel tone="blue">Keep it</TapeLabel>
          <TapeLabel tone="lavender">Our favorite</TapeLabel>
        </div>
      </Example>

      <Example name="StickyNote">
        <div className={styles.tilted}>
          <StickyNote>Great with the leftover slaw.</StickyNote>
        </div>
      </Example>

      <Example name="FolderCard">
        <FolderCard
          tabs={[
            { label: "Our version", href: "#our-version" },
            { label: "Original", href: "#original" },
          ]}
          current="#our-version"
        >
          <h3>Chicken fajitas</h3>
          <small>One pan, 35 min, serves 4</small>
        </FolderCard>
      </Example>

      <Example name="FolderTabs">
        <FolderTabs
          tabs={[
            { label: "Week", href: "#week" },
            { label: "Month", href: "#month" },
          ]}
          current="#week"
        />
      </Example>

      <Example name="RuledRow">
        <RuledRow>
          <span>Added grated onion</span>
          <TapeLabel tone="blue">Keep it</TapeLabel>
        </RuledRow>
        <RuledRow>
          <span>Took us</span>
          <b>30 min</b>
        </RuledRow>
      </Example>

      <Example name="StateChip">
        <RuledRow>
          <span>Limes</span>
          <StateChip state="buy" />
        </RuledRow>
        <RuledRow>
          <span>Tortillas</span>
          <StateChip state="low" />
        </RuledRow>
        <RuledRow>
          <span>Cilantro</span>
          <StateChip state="have" />
        </RuledRow>
      </Example>

      <Example name="PrimaryButton">
        <PrimaryButton>Cooked it</PrimaryButton>
      </Example>

      <Example name="BottomNav" flush>
        <div className={styles.navFrame}>
          <BottomNav current="plan" />
        </div>
      </Example>
    </main>
  );
}

function Example({
  name,
  flush,
  children,
}: {
  name: string;
  /** Runs to the panel's edges, like page furniture does */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.example} id={name}>
      <h2 className={styles.name}>{name}</h2>
      {(["light", "dark"] as const).map((theme) => (
        <div
          key={theme}
          data-theme={theme}
          className={flush ? styles.flush : styles.panel}
        >
          {children}
        </div>
      ))}
    </section>
  );
}

function Captioned({
  caption,
  children,
}: {
  caption: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.captioned}>
      {children}
      {caption}
    </div>
  );
}
