import warnings from "@/app/recipes/warnings.module.css";
import type { Asked } from "@/lib/recipes/look";
import type { Choice } from "@/lib/recipes/unclear";
import styles from "./WordsToCheck.module.css";

/**
 * Questions about words in ingredient lines, answered with the form around them.
 * "Leave it as written" is picked until someone picks otherwise. Plain radios,
 * so it works before JavaScript loads.
 */
export function WordsToCheck({ asked }: { asked: Asked[] }) {
  return (
    <div className={styles.words}>
      <h2>A few words to check</h2>
      {asked.map(({ id, line, question, picked }, i) => (
        <fieldset key={`${id ?? ""} ${line}`} className={styles.one}>
          <legend>
            <span className={styles.line}>{line}</span>
            <b>{question.ask}</b>
          </legend>
          {/* What was asked goes back with the answer, to be checked again. */}
          {id && <input type="hidden" name={`ask${i}id`} value={id} />}
          <input type="hidden" name={`ask${i}line`} value={line} />
          <input type="hidden" name={`ask${i}word`} value={question.word} />
          {question.choices.map((choice) => (
            <input
              key={choice.id}
              type="hidden"
              name={`ask${i}option`}
              value={choice.words}
            />
          ))}
          {[
            ...question.choices,
            { id: "", label: "Leave it as written", words: "" },
          ].map(({ id: key, label, words, clears, warns }: Choice) => (
            <label key={key} className={styles.choice}>
              <input
                type="radio"
                name={`ask${i}pick`}
                value={words}
                defaultChecked={picked === words}
              />
              <span>
                {label}
                {clears && <small className={warnings.note}>{clears}</small>}
                {warns?.map(({ text, allergy }) => (
                  <small
                    key={text}
                    className={`${warnings.note} ${allergy ? warnings.allergy : ""}`}
                  >
                    {text}
                  </small>
                ))}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
