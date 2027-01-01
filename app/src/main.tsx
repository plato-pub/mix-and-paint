import { createRoot } from "react-dom/client";
import App from "./App";
import { useNet } from "./core/mixer";
import { native } from "./native";
import "./styles.css";

await native.start();
useNet(native.available ? native.net : null);   // the palette model: Core ML on the phone, JavaScript elsewhere
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.VITE_SELFTEST && !location.search.includes("noselftest")) import("./selftest").then(m => m.run());
