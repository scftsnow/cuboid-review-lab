export const AVATARS = [
  { id: "hero", label: "탐험가", model: "hero" },
  { id: "princess", label: "공주", model: "princess" },
  { id: "astronaut", label: "우주비행사", model: "astronaut" },
  { id: "robot", label: "로봇", model: "robot" },
  { id: "zombie", label: "좀비", model: "zombie" },
  { id: "cow", label: "소", model: "cow", targetHeight: 1.25 },
  { id: "pig", label: "돼지", model: "pig", targetHeight: 1.06 },
  { id: "chicken", label: "닭", model: "chicken", targetHeight: 0.96 },
] as const;

export type AvatarId = (typeof AVATARS)[number]["id"];

export function getAvatar(id: unknown) {
  return AVATARS.find((avatar) => avatar.id === id);
}
