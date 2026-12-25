import { EventModel } from "./types";

// Other instances of the API can't tell this one about their changes, and events end
// over time, so the list is never kept for longer than this.
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

let cache: { events: EventModel[], expires: number } | null = null;
let version = 0;

export const getCachedEvents = async (load: () => Promise<EventModel[]>) => {
    if (cache && Date.now() < cache.expires) {
        return cache.events;
    }
    const versionBeforeLoad = version;
    const events = await load();
    // If something was changed while loading, the loaded list may already be out of date.
    if (version === versionBeforeLoad) {
        cache = { events, expires: Date.now() + MAX_AGE_MS };
    }
    return events;
}

// Call this after a change has been saved, not before.
export const clearEventCache = () => {
    version++;
    cache = null;
}
