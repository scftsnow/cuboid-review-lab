import { useState } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import type { ClassroomWorkSummary } from "../classroom/classroomWorkContract";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { FountainAssembly } from "./FountainAssembly";
import { FountainHall } from "./FountainHall";
import { FountainPartEditor } from "./FountainPartEditor";
import "./fountainEditor.css";

type View = "hall" | "assembly" | "edit" | "registered";

export function VillageFountain({
  session,
  initialView,
  canAssemble,
  onClose,
}: {
  session: ClassroomSession;
  initialView: "hall" | "assembly";
  canAssemble: boolean;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>(initialView);
  const [registeredWork, setRegisteredWork] =
    useState<ClassroomWorkSummary | null>(null);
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
        key={session.id}
        parts={parts}
        session={session}
        onClose={initialView === "assembly" ? onClose : openHall}
        onRegistered={(work) => {
          setRegisteredWork(work);
          setView("registered");
        }}
      />
    );
  if (view === "registered" && registeredWork)
    return (
      <section
        className="fountain-hall fountain-hall--registered"
        aria-label="작품 등록 완료"
      >
        <div className="fountain-hall__confirmation">
          <h2>작품을 등록했어요!</h2>
          <p>{registeredWork.title}</p>
          <div className="fountain-hall__actions">
            <button
              type="button"
              className="fountain-assembly__control"
              onClick={onClose}
            >
              닫기
            </button>
            <button
              type="button"
              className="fountain-assembly__register"
              onClick={openHall}
            >
              내 작품 보기
            </button>
          </div>
        </div>
      </section>
    );
  return (
    <FountainHall
      session={session}
      initialWork={registeredWork}
      onClose={onClose}
      onEdit={parts.length > 0 ? () => setView("edit") : undefined}
      onAssemble={
        canAssemble
          ? () => {
              setRegisteredWork(null);
              setView("assembly");
            }
          : undefined
      }
    />
  );
}
