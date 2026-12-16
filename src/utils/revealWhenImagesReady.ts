/**
 * Hold a container of artwork hidden until the images visible on screen have loaded,
 * then fade it in all at once, instead of showing images popping in one by one.
 * Images further down still load lazily as the user scrolls.
 */

const PENDING_ATTR = 'data-images-pending';
const POLL_MS = 50;
const NO_IMAGES_GRACE_MS = 300;
const DEFAULT_LIMIT_MS = 1200;

/**
 * On screen, or close enough that the lazy loaders will already be loading it
 * (they start half a screen ahead).
 */
const isNearScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    const marginY = window.innerHeight / 2;
    return r.width > 0 && r.bottom > -marginY && r.top < window.innerHeight + marginY && r.right > 0 && r.left < window.innerWidth;
};

/** Images to wait for: React cards use <img>, older cards use `.lazy` backgrounds. */
const ARTWORK = 'img, .lazy';

const isSettled = (el: Element) => {
    if (el instanceof HTMLImageElement) {
        return el.complete && (el.naturalWidth > 0 || !el.currentSrc);
    }
    // imageLoader removes data-src once the image has loaded.
    return !el.hasAttribute('data-src');
};

/**
 * @param container Element whose on-screen artwork should load before showing it.
 * @param limitMs Show it anyway after this long.
 * @returns A cancel function (reveals immediately).
 */
export function revealWhenImagesReady(container: HTMLElement, limitMs = DEFAULT_LIMIT_MS): () => void {
    container.setAttribute(PENDING_ATTR, '');
    let start = performance.now();
    let timer = 0;
    let observer: IntersectionObserver | undefined;
    let approached = false;

    const reveal = () => {
        window.clearTimeout(timer);
        observer?.disconnect();
        container.removeAttribute(PENDING_ATTR);
    };

    // Images only load as the user scrolls near them, so for artwork further down the
    // page, wait until the container comes near before starting the clock.
    const waitUntilNear = () => {
        observer = new IntersectionObserver(entries => {
            if (!entries.some(e => e.isIntersecting)) return;
            observer?.disconnect();
            approached = true;
            start = performance.now();
            timer = window.setTimeout(check, POLL_MS);
        }, { rootMargin: '50% 0px' });
        observer.observe(container);
    };

    function check() {
        const elapsed = performance.now() - start;
        const artwork = Array.from(container.querySelectorAll(ARTWORK));
        const near = artwork.filter(isNearScreen);

        if (artwork.length && !near.length && !approached && 'IntersectionObserver' in window) {
            waitUntilNear();
            return;
        }

        const ready = near.length ?
            near.every(isSettled) :
            elapsed >= NO_IMAGES_GRACE_MS;

        if (ready || elapsed >= limitMs) {
            reveal();
        } else {
            timer = window.setTimeout(check, POLL_MS);
        }
    }

    // Give the cards a frame to render and start loading their images.
    timer = window.setTimeout(check, POLL_MS);
    return reveal;
}
