// The club a sailor calls home, kept on this device for each profile.
import { storageKey } from "../clubhouse/profiles";
import { clubById, HOME, type Club } from "./clubs";

const KEY = "tom-tom-home-club";

export function savedClub(): Club {
  try { return clubById(localStorage.getItem(storageKey(KEY))); } catch { return HOME; }
}

/** False where the browser keeps nothing, and the choice lasts only until the page is left. */
export function saveClub(club: Club) {
  try {
    localStorage.setItem(storageKey(KEY), club.id);
    return true;
  } catch { return false; }
}
