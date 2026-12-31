import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";

export default function Home() {
  return (
    <>
      <FarmHeader scene="full" title="Picnic" />
      <BottomNav current="plan" />
    </>
  );
}
