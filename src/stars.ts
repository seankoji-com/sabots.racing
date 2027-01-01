import { readProgress, writeProgress } from "./progress";
// The most skill stars earned on each course, kept in this browser so a sailor can come back for the third one.
import { storageKey } from "./clubhouse/profiles";
import { clubKey } from "./harbour/clubs";
import { courseSave, type Course } from "./sim/boat";

/** Skill stars on offer in a race (see MomentLog.stars). */
export const RACE_STARS = 3;
const key = (course: Course, club: boolean) =>
  storageKey("tom-tom-skill-stars-" + (club ? clubKey("club", course.venue) : courseSave(course, "sprint", "river", "")));

export function bestStars(course: Course, club: boolean) {
  const saved = Number(readProgress(key(course, club)));
  return Number.isInteger(saved) ? Math.max(0, Math.min(RACE_STARS, saved)) : 0;
}

/** Keeps the count when it beats the saved one. Returns the best after saving. */
export function saveStars(course: Course, club: boolean, earned: number) {
  const best = Math.max(bestStars(course, club), Math.min(RACE_STARS, earned));
  writeProgress(key(course, club), String(best));
  return best;
}

export const starLine = (earned: number) => "★".repeat(earned) + "☆".repeat(RACE_STARS - earned);
