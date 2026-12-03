import { useState } from "react";
import type { ClassroomSession } from "../classroom/classroomContract";
import type {
  ClassroomWorkDetail,
  ClassroomWorkSummary,
} from "../classroom/classroomWorkContract";
import { readWorkshopRewardLedger } from "../progress/workshopRewardInventory";
import { FountainAssembly } from "./FountainAssembly";
import { FountainHall } from "./FountainHall";
import { FountainPartEditor } from "./FountainPartEditor";
import "./fountainEditor.css";

type View = "hall" | "assembly" | "registered" | "part-editor";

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
  const [work, setWork] = useState<ClassroomWorkDetail>();
  const [registeredWork, setRegisteredWork] =
    useState<ClassroomWorkSummary | null>(null);
  const parts =
    session.role === "student"
      ? readWorkshopRewardLedger(session.id).parts
      : [];
  const openHall = () => setView("hall");
  if (view === "part-editor" && parts.length > 0)
    return <FountainPartEditor parts={parts} onClose={openHall} />;
  if (view === "assembly" && canAssemble)
    return (
      <FountainAssembly
        key={work?.workId ?? session.id}
        parts={parts}
        session={session}
        work={work}
        onClose={!work && initialView === "assembly" ? onClose : openHall}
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
          <h2>{work ? "작품을 수정했어요!" : "작품을 등록했어요!"}</h2>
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
      onEditPart={parts.length > 0 ? () => setView("part-editor") : undefined}
      onEdit={
        canAssemble
          ? (detail) => {
              setWork(detail);
              setView("assembly");
            }
          : undefined
      }
      onAssemble={
        canAssemble
          ? () => {
              setRegisteredWork(null);
              setWork(undefined);
              setView("assembly");
            }
          : undefined
      }
    />
  );
}
