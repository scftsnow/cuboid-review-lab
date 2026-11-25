import { useEffect, useRef } from "react";
import { Mesh, type Object3D } from "three";
import { buildWorkshopSolid, type WorkshopFigureId } from "./workshopSolids";
import type { VillageWorld } from "./villageScene";

export type WorkshopModel = VillageWorld["model"];

type Selection = {
  selected: readonly string[];
  canPick: (id: string) => boolean;
  onPick: (id: string) => void;
};

export function useWorkshopSolid(
  model: WorkshopModel,
  id: WorkshopFigureId,
  selection?: Selection,
) {
  const current = useRef(selection);
  const pickablesRef = useRef<readonly Object3D[]>([]);

  useEffect(() => {
    current.current = selection;
  }, [selection]);

  useEffect(() => {
    const { scene, pickables } = buildWorkshopSolid(id);
    pickablesRef.current = pickables;
    const clear = model.show({
      source: scene,
      pickables,
      canPick: (partId) => current.current?.canPick(partId) ?? false,
      onPick: (partId) => {
        if (partId) current.current?.onPick(partId);
      },
    });

    return () => {
      clear();
      for (const part of pickables) {
        if (part instanceof Mesh) {
          part.geometry.dispose();
          part.material.dispose();
        }
      }
    };
  }, [model, id]);

  const selected = selection?.selected;
  useEffect(() => {
    if (selected) model.highlight(pickablesRef.current, selected);
  }, [model, id, selected]);
}
