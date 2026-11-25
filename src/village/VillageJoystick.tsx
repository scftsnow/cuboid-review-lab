import { useRef, useState, type PointerEvent } from "react";

const center = { x: 0, z: 0 };

export function VillageJoystick({
  onChange,
}: {
  onChange: (x: number, z: number) => void;
}) {
  const pointer = useRef<number | null>(null);
  const [knob, setKnob] = useState(center);

  function move(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = rect.width * 0.32;
    const x = (event.clientX - rect.left - rect.width / 2) / radius;
    const z = (event.clientY - rect.top - rect.height / 2) / radius;
    const distance = Math.hypot(x, z);
    const projected = Math.max(1, distance);
    setKnob({ x: (x / projected) * radius, z: (z / projected) * radius });
    if (distance <= 0.18) {
      onChange(0, 0);
      return;
    }
    const speed = (Math.min(1, distance) - 0.18) / 0.82;
    onChange((x / distance) * speed, (z / distance) * speed);
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    setKnob(center);
    onChange(0, 0);
  }

  return (
    <div className="village-controls">
      <div
        role="group"
        aria-label="이동 조이스틱"
        className="village-joystick"
        onPointerDown={(event) => {
          if (pointer.current !== null || event.button !== 0) return;
          pointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event);
        }}
        onPointerMove={(event) => {
          if (pointer.current === event.pointerId) move(event);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <div className="village-stick-guides" aria-hidden="true">
          <span>↑</span>
          <span>↶</span>
          <span>↷</span>
          <span>↓</span>
        </div>
        <span
          className="village-joystick-knob"
          aria-hidden="true"
          style={{ transform: `translate(${knob.x}px, ${knob.z}px)` }}
        />
      </div>
      <p>위·아래 이동 · 좌우 회전</p>
    </div>
  );
}
