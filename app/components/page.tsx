import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Basket } from "@/components/Basket";
import { BasketCount } from "@/components/BasketCount";
import { BottomNav } from "@/components/BottomNav";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import { ChoiceTile } from "@/components/ChoiceTile";
import { DayTile } from "@/components/DayTile";
import { DinnerPlate } from "@/components/DinnerPlate";
import { DropSlot } from "@/components/DropSlot";
import { EatingPicker } from "@/components/EatingPicker";
import { FarmHeader } from "@/components/FarmHeader";
import { FolderCard } from "@/components/FolderCard";
import { FolderTabs } from "@/components/FolderTabs";
import { GearLink } from "@/components/GearLink";
import { Hearts } from "@/components/Hearts";
import { HowDidItGo } from "@/components/HowDidItGo";
import { IceCube } from "@/components/IceCube";
import { KitchenInside } from "@/components/KitchenInside";
import { KitchenShelf } from "@/components/KitchenShelf";
import { LeftRow } from "@/components/LeftRow";
import { MealSticker } from "@/components/MealSticker";
import { NightCard } from "@/components/NightCard";
import { PicnicBlanket } from "@/components/PicnicBlanket";
import { Podium } from "@/components/Podium";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RuledRow } from "@/components/RuledRow";
import { SettingsTile } from "@/components/SettingsTile";
import { StickerBlock } from "@/components/StickerBlock";
import { StickerPicker } from "@/components/StickerPicker";
import { ShelfFood } from "@/components/ShelfFood";
import { StateChip } from "@/components/StateChip";
import { StickyNote } from "@/components/StickyNote";
import { TapeLabel } from "@/components/TapeLabel";
import { TickRow } from "@/components/TickRow";
import { Tub } from "@/components/Tub";
import { WhichOne } from "@/components/WhichOne";
import { WordsToCheck } from "@/components/WordsToCheck";
import { RATINGS } from "@/lib/rating";
import { KitchenDemo } from "./KitchenDemo";
import { Shelves } from "./kitchenSample";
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

      <Example name="FarmHeader on holidays" id="holidays" flush>
        <div className={styles.stack} inert>
          {(
            [
              ["easter", "April"],
              ["fourth-of-july", "July"],
              ["halloween", "October"],
              ["thanksgiving", "November"],
              ["holidays", "December"],
            ] as const
          ).map(([holiday, title]) => (
            <FarmHeader
              key={holiday}
              scene="full"
              title={title}
              holiday={holiday}
              settingsHref="/settings"
            />
          ))}
          <FarmHeader
            scene="hills"
            title="Kitchen"
            animal="pig"
            holiday="halloween"
            settingsHref="/settings"
          />
          <FarmHeader
            scene="hills"
            holiday="holidays"
            settingsHref="/settings"
          />
        </div>
      </Example>

      <Example name="GearLink">
        <div className={styles.gearSpot}>
          <GearLink href="/settings" />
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
            <DayTile
              href="#DayTile"
              day={6}
              stickerId="soup"
              rating="loved"
              label="Jan 6"
            />
          </Captioned>
          <Captioned caption={RATINGS.good.word}>
            <DayTile
              href="#DayTile"
              day={5}
              stickerId="pasta"
              rating="good"
              label="Jan 5"
            />
          </Captioned>
          <Captioned caption={RATINGS.okay.word}>
            <DayTile
              href="#DayTile"
              day={10}
              stickerId="fish"
              rating="okay"
              label="Jan 10"
            />
          </Captioned>
          <Captioned caption={RATINGS["not-again"].word}>
            <DayTile
              href="#DayTile"
              day={12}
              stickerId="greens"
              rating="not-again"
              label="Jan 12"
            />
          </Captioned>
        </div>
        <div className={styles.week}>
          <DayTile
            href="#DayTile"
            day={11}
            stickerId="pork"
            rating="loved"
            label="Jan 11, pork chops"
          />
          <DayTile
            href="#DayTile"
            day={12}
            stickerId="greens"
            rating="not-again"
            label="Jan 12, broccoli"
          />
          <DayTile
            href="#DayTile"
            day={13}
            stickerId="burgers"
            rating="good"
            label="Jan 13, burgers"
          />
          <DayTile
            day={14}
            stickerId="soup"
            today
            href="#DayTile"
            label="Jan 14, soup"
          />
          <DayTile
            href="#DayTile"
            day={15}
            stickerId="ate-out"
            badge="date-night"
            label="Jan 15, eating out, date night"
          />
          <DayTile
            href="#DayTile"
            day={16}
            stickerId="pancakes"
            label="Jan 16, pancakes"
          />
          <DayTile href="#DayTile" day={17} label="Jan 17, open" />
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

      <Example name="ChoiceRadio">
        {/* A form each, so the two themes don't share one radio group */}
        <form className={styles.four}>
          <ChoiceRadio
            name="from"
            value="book"
            label="A book"
            stickerId="from-a-book"
            defaultChecked
          />
          <ChoiceRadio
            name="from"
            value="person"
            label="A person"
            stickerId="from-a-person"
          />
        </form>
      </Example>

      <Example name="StickerPicker">
        <form>
          <StickerPicker name="sticker" />
        </form>
      </Example>

      <Example name="StickerBlock">
        {/* A form each, so the two themes' radios stay apart. */}
        <form>
          <StickerBlock name="sticker" suggested="tacos" />
        </form>
      </Example>

      <Example name="TapeLabel">
        <div className={styles.row}>
          <TapeLabel tone="pink">Wed, Jan 13</TapeLabel>
          <TapeLabel tone="blue">Keep it</TapeLabel>
          <TapeLabel tone="lavender">Our favorite</TapeLabel>
        </div>
      </Example>

      <Example name="Hearts">
        <div className={styles.row}>
          {Object.values(RATINGS).map(({ word, hearts }) => (
            <Captioned key={word} caption={word}>
              <Hearts count={hearts} />
            </Captioned>
          ))}
        </div>
      </Example>

      <Example name="HowDidItGo">
        <HowDidItGo
          heading="How did tonight go?"
          action="#HowDidItGo"
          was="open"
          made="1 0"
          elseHref="#HowDidItGo"
        />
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
          label="Recipe versions"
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
          label="Plan views"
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

      <Example name="WhichOne">
        <RuledRow>
          <span>2 peppers</span>
        </RuledRow>
        <WhichOne
          ask="Which pepper?"
          choices={[
            { id: "bell-pepper", label: "Bell pepper" },
            { id: "chili-pepper", label: "Chili pepper" },
            { id: "jalapeno", label: "Jalapeño" },
          ]}
        />
      </Example>

      <Example name="EatingPicker">
        {/* A form each, so the two themes' buttons stay apart. */}
        <form>
          <EatingPicker ask="How many are eating?" picked={4} />
        </form>
      </Example>

      <Example name="TickRow">
        <form>
          <ul>
            <TickRow sticker="bread" state="have">
              8 slices moon bread
            </TickRow>
            <TickRow
              sticker="bread"
              state="buy"
              tick={{ name: "extra", value: "i1", checked: true }}
            >
              2 moon buns
            </TickRow>
            <TickRow state="low" tick={{ name: "extra", value: "i2" }}>
              <span>moonroot paste</span>
              <small>Check the label</small>
            </TickRow>
          </ul>
        </form>
      </Example>

      <Example name="WordsToCheck">
        {/* A form each, so the two themes' radios stay apart. */}
        <form>
          <WordsToCheck
            asked={[
              {
                line: "2 cups moon milk",
                picked: "",
                question: {
                  ask: "Which moon milk?",
                  word: "moon milk",
                  at: 7,
                  choices: ["whole milk", "buttermilk"].map((words) => ({
                    id: words,
                    label: words,
                    words,
                  })),
                },
              },
              {
                line: "2 tbsp oil",
                picked: "",
                question: {
                  ask: "Which oil?",
                  word: "oil",
                  at: 7,
                  choices: [
                    {
                      id: "olive oil",
                      label: "Olive oil",
                      words: "olive oil",
                      clears: "Clears “may have peanuts or soy”",
                    },
                    {
                      id: "peanut oil",
                      label: "Peanut oil",
                      words: "peanut oil",
                      clears: "Clears “may have soy”",
                      warns: [
                        {
                          text: "Has peanuts. That’s on your allergy list.",
                          allergy: true,
                        },
                      ],
                    },
                  ],
                },
              },
            ]}
          />
        </form>
      </Example>

      <Example name="NightCard">
        <div className={styles.two}>
          <NightCard
            day="Sat"
            stickerId="one-pan"
            name="Breakfast for dinner"
          />
          <NightCard day="Sun" stickerId="chicken" name="Roast chicken" />
          <NightCard
            day="Mon 4"
            stickerId="tacos"
            name="Fajitas"
            href="#NightCard"
            tonight
          />
          <NightCard day="Tue 5" name="Pick a dinner" href="#NightCard" />
          <NightCard
            day="Wed 6"
            stickerId="pasta"
            name="Noodle bake"
            warning={{ text: "Has wheat", allergy: true }}
            href="#NightCard"
          />
          <NightCard day="Thu 7" name="Nothing planned" />
          <NightCard
            day="Fri 8"
            stickerId="soup"
            name="Chicken tortilla soup"
            badge="date-night"
            startBy="Start by 3:00"
            href="#NightCard"
            grip
          />
          <NightCard
            day="Sat 9"
            name="Nothing planned"
            href="#NightCard"
            locked
          />
          <NightCard
            day="Wed 13"
            stickerId="burgers"
            name="Skillet burgers"
            badge="from-the-freezer"
            locked
            tonight
          />
          <NightCard
            day="Thu 14"
            stickerId="pasta"
            name="Noodle bake"
            grip
            lifted
          />
        </div>
      </Example>

      <Example name="DropSlot">
        <div className={styles.two}>
          <NightCard day="Thu" stickerId="soup" name="Chicken tortilla soup" />
          <DropSlot day="Friday" />
          <DropSlot day="Saturday" swap />
        </div>
      </Example>

      <Example name="Basket">
        <div className={styles.kinds}>
          <div>
            <Basket stickerId="onions" />
            Pantry, loose
          </div>
          <div>
            <MealSticker id="flour-sack" size={56} />
            Packaging
          </div>
          <div>
            <Tub stickerId="peppers" />
            Fridge, loose
          </div>
          <div>
            <IceCube stickerId="chicken" frost={1} />
            Freezer
          </div>
        </div>
      </Example>

      <Example name="Tub">
        <div className={styles.row}>
          <Tub stickerId="peppers" />
          <Tub stickerId="lettuce" />
          <Tub stickerId="lemon-lime" />
        </div>
      </Example>

      <Example name="IceCube">
        <div className={styles.kinds}>
          <div>
            <IceCube stickerId="bread" frost={0} />
            No frost
          </div>
          <div>
            <IceCube stickerId="peas" frost={1} />
            Light
          </div>
          <div>
            <IceCube stickerId="strawberries" frost={2} />
            Heavy
          </div>
        </div>
      </Example>

      <Example name="KitchenDoor">
        <KitchenDemo />
      </Example>

      <Example name="KitchenInside">
        <KitchenInside place="freezer">
          <Shelves place="freezer" />
        </KitchenInside>
      </Example>

      <Example name="KitchenShelf">
        <KitchenInside place="pantry">
          <KitchenShelf>
            <ShelfFood
              name="Bananas"
              day="by Sat"
              picture={<Basket stickerId="bananas" size={49} />}
            />
            <ShelfFood
              name="Flour"
              picture={<MealSticker id="flour-sack" size={46} />}
            />
            <ShelfFood
              name="Broth"
              low
              picture={<MealSticker id="broth" size={46} />}
            />
          </KitchenShelf>
        </KitchenInside>
      </Example>

      <Example name="ShelfFood">
        <KitchenInside place="fridge">
          <KitchenShelf>
            <ShelfFood
              name="Chicken"
              day="by Wed"
              picture={<MealSticker id="chicken-tray" size={46} />}
            />
            <ShelfFood
              name="Ham"
              picture={<MealSticker id="deli-pack" size={46} />}
            />
            <ShelfFood
              name="Cheese"
              low
              picture={<MealSticker id="shredded-cheese" size={46} />}
            />
            <ShelfFood
              name="Butter"
              picture={<MealSticker id="butter-box" size={46} />}
            />
          </KitchenShelf>
        </KitchenInside>
      </Example>

      <Example name="LeftRow">
        {/* A form each, so light and dark don't share a radio group */}
        <form>
          <LeftRow
            picture={<Tub stickerId="peppers" size={37} />}
            name="Peppers"
            place="Fridge"
            field="left-sample-shelf"
            choices={[
              { value: "have", label: "Have it" },
              { value: "low", label: "Low" },
              { value: "out", label: "Out" },
            ]}
            picked="low"
          />
          <LeftRow
            picture={<IceCube stickerId="chicken" frost={1} size={40} />}
            name="Chicken thighs"
            place="Freezer, 4, frozen Jan 2"
            field="left-sample-frozen"
            choices={[
              { value: "used", label: "Used it all" },
              { value: "2", label: "2 left" },
              { value: "leave", label: "Leave it" },
            ]}
            picked="2"
          />
        </form>
      </Example>

      <Example name="DinnerPlate">
        <div className={styles.stack}>
          <DinnerPlate
            stickerId="soup"
            day="Thursday"
            name="Tortilla soup"
            href="#DinnerPlate"
            drop={{ action: "#DinnerPlate", was: "dinner 1 0" }}
            checkOff="#DinnerPlate"
            addAll
            foods={(
              [
                ["broth", "broth", "Broth", "2 cups"],
                ["avocado", "avocado", "Avocado", "1"],
                ["lemon-lime", "lime", "Limes", "2"],
                ["corn", "corn", "Corn", "1 can + some"],
              ] as const
            ).map(([stickerId, food, name, amount]) => ({
              stickerId,
              name,
              amount,
              tap: {
                label: `Check off ${name.toLowerCase()}, ${amount}`,
                fields: { food },
              },
            }))}
            totals={["Limes: 4 in all, for Tortilla soup and Extras."]}
            freezer={["In the freezer: 1 lb chicken thighs. This needs 4."]}
            optional={["cilantro"]}
            have={["onions", "cumin"]}
            warning={{ text: "Has dairy", allergy: true }}
          />
          <DinnerPlate
            stickerId="tacos"
            day="Friday"
            name="Fish tacos"
            locked
            foods={[{ stickerId: "fish", name: "Fish", amount: "1 lb" }]}
          />
          <DinnerPlate
            stickerId="bread"
            day="Saturday"
            name="Toast"
            drop={{ action: "#DinnerPlate", was: "dinner 2 0" }}
            note="No ingredients are listed for this one."
            foods={[]}
          />
          <DinnerPlate
            name="Extras"
            foods={[{ stickerId: "lemon-lime", name: "Limes", amount: "2" }]}
          />
        </div>
      </Example>

      <Example name="BasketCount">
        <div className={styles.row}>
          <BasketCount count={3} href="#BasketCount" />
          <div className={styles.grow}>
            <PrimaryButton>Add something</PrimaryButton>
          </div>
        </div>
      </Example>

      <Example name="SettingsTile">
        <div className={styles.two}>
          <SettingsTile
            stickerId="mushrooms"
            name="Foods to avoid"
            value="Mushrooms"
            href="#SettingsTile"
          />
          <SettingsTile
            stickerId="guests-coming"
            name="Who’s eating"
            value="2, at 6:30"
            href="#SettingsTile"
          />
        </div>
      </Example>

      <Example name="Podium" flush>
        <div inert>
          <Podium
            title="Our kitchen"
            settingsHref="/settings"
            places={[
              { stickerId: "tacos", name: "Fajitas", count: 9 },
              { stickerId: "soup", name: "Soup", count: 7 },
              { stickerId: "burgers", name: "Burgers", count: 6 },
            ]}
          />
        </div>
      </Example>

      <Example name="PrimaryButton">
        <div className={styles.stack}>
          <PrimaryButton>Cooked it</PrimaryButton>
          <PrimaryButton href="#PrimaryButton">Add a recipe</PrimaryButton>
          <PrimaryButton disabled>Saving…</PrimaryButton>
        </div>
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
  id = name,
  flush,
  children,
}: {
  name: string;
  id?: string;
  /** Runs to the panel's edges, like page furniture does */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.example} id={id}>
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
