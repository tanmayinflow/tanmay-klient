import { weekdayOfDateISO } from "../../booking/time.js";

// Keep a weekday's pane consistent when the visible date strip moves.
const weekdayTones = ["clay", "ochre", "slate", "sage", "ochre", "slate", "clay"];
export const calendarGlassTone = date => weekdayTones[weekdayOfDateISO(date)];
