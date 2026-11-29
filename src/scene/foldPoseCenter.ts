import type { Vec3 } from "../geometry/netFold";

export function foldPoseCenter(
  poses: ReadonlyMap<string, readonly Vec3[]>,
): [number, number, number] {
  const points = [...poses.values()].flat();
  if (points.length === 0) return [0, 0, 0];
  const center = (axis: keyof Vec3) => {
    const coordinates = points.map((point) => point[axis]);
    return (Math.min(...coordinates) + Math.max(...coordinates)) / 2;
  };
  return [center("x"), -center("y"), center("z")];
}
