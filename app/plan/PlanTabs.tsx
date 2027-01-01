import { FolderTabs } from "@/components/FolderTabs";

/** The Week and Month tabs. `week` and `month` are where each one goes. */
export function PlanTabs({
  current,
  week,
  month,
}: {
  current: "week" | "month";
  week: string;
  month: string;
}) {
  return (
    <FolderTabs
      tabs={[
        { label: "Week", href: week },
        { label: "Month", href: month },
      ]}
      current={current === "week" ? week : month}
      label="Plan views"
    />
  );
}
