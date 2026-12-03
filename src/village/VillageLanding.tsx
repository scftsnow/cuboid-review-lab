import { BoxcraftWordmark } from "./BoxcraftWordmark";

export function VillageLanding({
  ready,
  loading,
  error,
  onStart,
}: {
  ready: boolean;
  loading: boolean;
  error?: string;
  onStart: () => void;
}) {
  return (
    <div className="village-hero">
      <div className="village-title">
        <BoxcraftWordmark />
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <button type="button" disabled={!ready} onClick={onStart}>
            {loading ? "마을 불러오는 중…" : "시작하기"}
            <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
    </div>
  );
}
