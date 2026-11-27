import { useState } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { FountainAssembly } from "./FountainAssembly";
import { FountainHall } from "./FountainHall";
import { FountainPartEditor } from "./FountainPartEditor";
import "./fountainEditor.css";

type View = "hall" | "assembly" | "edit";

export function VillageFountain({
  session,
  initialView,
  canAssemble,
  onClose,
}: {
  session: ClassroomSession;
  initialView: Exclude<View, "edit">;
  canAssemble: boolean;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>(initialView);
  const parts =
    session.role === "student"
      ? readWorkshopRewardLedger(session.id).parts
      : [];
  const openHall = () => setView("hall");
  if (view === "edit" && parts.length > 0)
    return <FountainPartEditor parts={parts} onClose={openHall} />;
  if (view === "assembly" && canAssemble)
    return (
      <FountainAssembly
        parts={parts}
        session={session}
        onClose={initialView === "assembly" ? onClose : openHall}
      />
    );
  return (
    <FountainHall
      session={session}
      onClose={onClose}
      onEdit={parts.length > 0 ? () => setView("edit") : undefined}
      onAssemble={canAssemble ? () => setView("assembly") : undefined}
    />
  );
}
