import { createRoot } from "react-dom/client";
import { VillageScreen } from "./village/VillageScreen";

const root = document.getElementById("root");
if (root) createRoot(root).render(<VillageScreen />);
