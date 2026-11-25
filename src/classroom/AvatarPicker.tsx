import { villageAsset } from "../village/villageAssets";
import { AVATARS, type AvatarId } from "./avatarChoices";

export function AvatarPicker({
  selected,
  onSelect,
}: {
  selected: AvatarId;
  onSelect: (id: AvatarId) => void;
}) {
  return (
    <fieldset className="classroom-avatars">
      <legend>캐릭터</legend>
      {AVATARS.map((avatar) => (
        <button
          key={avatar.id}
          type="button"
          aria-pressed={selected === avatar.id}
          onClick={() => onSelect(avatar.id)}
        >
          <img alt="" src={villageAsset(`${avatar.id}-portrait.png`)} />
          <span>{avatar.label}</span>
        </button>
      ))}
    </fieldset>
  );
}
