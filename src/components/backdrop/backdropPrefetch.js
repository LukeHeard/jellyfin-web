import { ServerConnections } from 'lib/jellyfin-apiclient';
import dom from '../../utils/dom';

/**
 * Smooth page changes into an item's details page.
 *
 * Warms an item's backdrop before it is opened. When the pointer rests on a movie or
 * series card (or a finger touches one), ask the server for the same backdrop the
 * details page will request. The server resizes and caches the image, so it is ready
 * almost instantly by the time the click lands.
 */

const PREFETCH_TYPES = new Set([ 'Movie', 'Series' ]);
const HOVER_DELAY_MS = 120;
/** Item id -> promise that settles once that item's art is in the browser. */
const prefetched = new Map();
/** Item id -> URL of a backdrop that has finished loading into the browser. */
const loadedUrls = new Map();
const BACKDROP_URL = /\/Items\/([0-9a-f]{32})\/Images\/Backdrop\/0\b/i;
let hoverTimer = null;

function prefetch(card) {
    const itemId = card.getAttribute('data-id');
    const serverId = card.getAttribute('data-serverid');
    if (!itemId || !PREFETCH_TYPES.has(card.getAttribute('data-type'))) {
        return Promise.resolve();
    }
    if (prefetched.has(itemId)) {
        return prefetched.get(itemId);
    }

    const apiClient = ServerConnections.getApiClient(serverId);
    if (!apiClient) {
        return Promise.resolve();
    }

    // Same size and type as backdrop.js requests; only the cache-busting tag differs,
    // which the server's resize cache does not key on.
    const url = apiClient.getScaledImageUrl(itemId, {
        type: 'Backdrop',
        maxWidth: dom.getScreenWidth(),
        index: 0
    });
    const loadImage = (src, onLoad) => new Promise(resolve => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            onLoad?.();
            resolve();
        };
        img.onerror = resolve;
        img.src = src;
    });

    const ready = Promise.all([
        loadImage(url, () => loadedUrls.set(itemId, url)),
        // The logo is shown with the backdrop; warm it too (a 404 just means no logo).
        loadImage(apiClient.getScaledImageUrl(itemId, { type: 'Logo' }))
    ]);
    prefetched.set(itemId, ready);
    return ready;
}

/**
 * If this backdrop was already warmed up and loaded, return the warmed URL so the
 * browser can show it from memory instead of queueing another request.
 * @param {string} url The backdrop URL the details page wants.
 * @returns {string|undefined} An already-loaded URL for the same image.
 */
export function getPrefetchedBackdropUrl(url) {
    const match = BACKDROP_URL.exec(url || '');
    return match ? loadedUrls.get(match[1].toLowerCase()) ?? loadedUrls.get(match[1]) : undefined;
}

function onPointerOver(e) {
    const card = e.target.closest?.('.card[data-id]');
    if (!card) {
        return;
    }

    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => prefetch(card), HOVER_DELAY_MS);
}

function onPointerDown(e) {
    const card = e.target.closest?.('.card[data-id]');
    if (card) {
        clearTimeout(hoverTimer);
        prefetch(card);
    }
}

function onPointerOut() {
    clearTimeout(hoverTimer);
}

// Opening an item: keep the current page up until the item's art has loaded, then
// fade the current page out, then navigate. The details page reveals itself once its
// art is on screen (see holdUntilArtReady), so the swap is one clean crossfade.
const NAVIGATION_WAIT_LIMIT_MS = 1500;
const LEAVE_FADE_MS = 200;
const releasedClicks = new WeakSet();
let pendingNavigation = null;

function shouldHoldClick(e) {
    if (releasedClicks.has(e) || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return null;
    }
    const card = e.target.closest?.('.card[data-id]');
    if (!card || !PREFETCH_TYPES.has(card.getAttribute('data-type'))) {
        return null;
    }
    // Buttons on a card (play, mark played, favourite, more) act in place: leave them be.
    const button = e.target.closest('button');
    if (button && card.contains(button)) {
        return null;
    }
    return card;
}

function onClickCapture(e) {
    const card = shouldHoldClick(e);
    if (!card) {
        return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();

    const target = e.target;
    const navigation = {};
    pendingNavigation = navigation;
    card.classList.add('card-opening');

    const limit = new Promise(resolve => setTimeout(resolve, NAVIGATION_WAIT_LIMIT_MS));
    Promise.race([ prefetch(card), limit ])
        .then(() => {
            if (pendingNavigation !== navigation) return; // another click took over
            document.documentElement.classList.add('pageLeaving');
            return new Promise(resolve => setTimeout(resolve, LEAVE_FADE_MS));
        })
        .then(() => {
            card.classList.remove('card-opening');
            if (pendingNavigation !== navigation) return;
            pendingNavigation = null;
            // Replay the original click so the app's own handlers navigate as usual.
            const replay = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
            releasedClicks.add(replay);
            target.dispatchEvent(replay);
            // Safety net in case no details page takes over.
            setTimeout(endPageLeaving, 3000);
        });
}

/** Called by the details page once it is mounted (hidden) and ready to fade in. */
export function endPageLeaving() {
    document.documentElement.classList.remove('pageLeaving');
}

let initialized = false;

export function initBackdropPrefetch() {
    if (initialized) {
        return;
    }
    initialized = true;
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointerout', onPointerOut, { passive: true });
    document.addEventListener('click', onClickCapture, { capture: true });
}
