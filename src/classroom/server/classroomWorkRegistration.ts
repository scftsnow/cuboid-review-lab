import { validateFountainBuild } from "../../geometry/fountainBuild";
import { ALL_REWARD_IDS } from "../../progress/workshopRewardRules";
import {
  CLASSROOM_WORK_BODY_LIMIT,
  normalizeClassroomWorkTitle,
  parseRegisterClassroomWorkRequest,
  type ClassroomWorkRegistration,
} from "../classroomWorkContract";
import { storeError } from "./classroomWorkStoreError";

export function registrationOf(
  form: Record<string, unknown>,
): ClassroomWorkRegistration {
  const body = { ...form };
  delete body.token;
  delete body.workId;
  if (Buffer.byteLength(JSON.stringify(body)) > CLASSROOM_WORK_BODY_LIMIT)
    throw storeError("PAYLOAD_TOO_LARGE", "작품 내용이 너무 커요.");
  if (normalizeClassroomWorkTitle(form.title) === null)
    throw storeError("INVALID_TITLE", "작품 이름을 확인해 주세요.");
  const registration = parseRegisterClassroomWorkRequest(body);
  if (
    registration === null ||
    registration.placements.length > ALL_REWARD_IDS.length
  )
    throw storeError(
      "INVALID_PARTS",
      "작품에 사용한 박스와 배치를 확인해 주세요.",
    );
  const sizes = new Map(
    registration.parts.map(({ id, dimensions }) => [id, dimensions]),
  );
  const build = registration.placements.map((item) => ({
    placementId: item.id,
    partId: item.partId,
    origin: item.position,
    rotation: item.rotation,
    size: item.size ?? sizes.get(item.partId)!,
  }));
  if (validateFountainBuild(build))
    throw storeError(
      "INVALID_PLACEMENTS",
      "박스가 범위를 벗어나거나 서로 겹쳐요.",
    );
  return registration;
}
