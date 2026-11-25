import { createRoot } from "react-dom/client";
import { ClassroomEntry } from "./classroom/ClassroomEntry";

const root = document.getElementById("root");
if (root) {
  const role = root.dataset.role === "teacher" ? "teacher" : "student";
  createRoot(root).render(<ClassroomEntry role={role} />);
}
