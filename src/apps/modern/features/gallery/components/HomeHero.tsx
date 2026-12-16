import { ImageType } from '@jellyfin/sdk/lib/generated-client/models/image-type';
import { getImageApi } from '@jellyfin/sdk/lib/utils/api/image-api';
import React, { type FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { playbackManager } from 'components/playback/playbackmanager';
import { appRouter } from 'components/router/appRouter';
import { useApi } from 'hooks/useApi';
import globalize from 'lib/globalize';
import type { ItemDto } from 'types/base/models/item-dto';

import { useFeaturedItems } from '../hooks/useFeaturedItems';
import './homeHero.scss';

const ROTATE_MS = 9000;

/** Fully download and decode an image off-screen, so it never paints partially. */
const decodeImage = (src: string) => new Promise<void>(resolve => {
    const img = new Image();
    img.src = src;
    const onDecodeFailed = () => {
        // decode() can reject for reasons unrelated to the data; fall back to the load event.
        if (img.complete) {
            resolve();
            return;
        }
        img.onload = () => resolve();
        img.onerror = () => resolve();
    };
    img.decode().then(resolve, onDecodeFailed);
});
const TICKS_PER_MINUTE = 600_000_000;

const formatRuntime = (ticks?: number | null) => {
    if (!ticks) return null;
    const minutes = Math.round(ticks / TICKS_PER_MINUTE);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
};

const getMeta = (item: ItemDto) => {
    const parts: string[] = [];
    if (item.ProductionYear) parts.push(String(item.ProductionYear));
    if (item.Type === 'Series') {
        parts.push(globalize.translate('Series'));
    } else {
        const runtime = formatRuntime(item.RunTimeTicks);
        if (runtime) parts.push(runtime);
    }
    if (item.OfficialRating) parts.push(item.OfficialRating);
    if (item.Genres?.length) parts.push(item.Genres.slice(0, 2).join(' · '));
    return parts;
};

interface HeroDotProps {
    index: number;
    label: string;
    isActive: boolean;
    showProgress: boolean;
    onSelect: (index: number) => void;
}

const HeroDot: FC<HeroDotProps> = ({ index, label, isActive, showProgress, onSelect }) => {
    const onClick = useCallback(() => onSelect(index), [ index, onSelect ]);
    return (
        <button
            type='button'
            role='tab'
            aria-selected={isActive}
            aria-label={label}
            className={`galleryHero-dot${isActive ? ' is-active' : ''}`}
            onClick={onClick}
        >
            {showProgress && (
                <span className='galleryHero-dotProgress' style={{ animationDuration: `${ROTATE_MS}ms` }} />
            )}
        </button>
    );
};

const HomeHero: FC = () => {
    const { api } = useApi();
    const { data: items, isPending } = useFeaturedItems();
    const [ index, setIndex ] = useState(0);
    const [ paused, setPaused ] = useState(false);
    const heroRef = useRef<HTMLElement>(null);

    // Run the art up under the fixed app bar, whatever its height on this device.
    useLayoutEffect(() => {
        const appBar = document.querySelector<HTMLElement>('header.MuiAppBar-root');
        const hero = heroRef.current;
        if (!appBar || !hero) return;
        const update = () => hero.style.setProperty('--gallery-header-offset', `${appBar.offsetHeight}px`);
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    });

    const count = items?.length ?? 0;

    const urls = useMemo(() => {
        if (!api || !items) return [];
        const width = Math.min(Math.round(window.innerWidth * (window.devicePixelRatio || 1)), 3840);
        return items.map(item => ({
            backdrop: getImageApi(api).getItemImageUrlById(item.Id!, ImageType.Backdrop, {
                tag: item.BackdropImageTags?.[0],
                maxWidth: width,
                quality: 90
            }),
            logo: item.ImageTags?.Logo ?
                getImageApi(api).getItemImageUrlById(item.Id!, ImageType.Logo, {
                    tag: item.ImageTags.Logo,
                    maxWidth: 900
                }) :
                null
        }));
    }, [ api, items ]);

    // Slides whose backdrop and logo are fully decoded. Only these are ever shown.
    const [ ready, setReady ] = useState<ReadonlySet<number>>(new Set());
    const [ shown, setShown ] = useState<number | null>(null);

    useEffect(() => {
        let cancelled = false;
        setReady(new Set());
        setShown(null);
        if (!urls.length) return;

        const prepare = (i: number) => Promise.all([
            decodeImage(urls[i].backdrop),
            urls[i].logo ? decodeImage(urls[i].logo) : Promise.resolve()
        ]).then(() => {
            if (!cancelled) setReady(prev => new Set(prev).add(i));
        });

        // The first slide first, then the rest in the background.
        const prepareRest = () => {
            for (let i = 1; i < urls.length; i++) void prepare(i);
        };
        void prepare(0).then(prepareRest);
        return () => {
            cancelled = true;
        };
    }, [ urls ]);

    // Show the requested slide as soon as it is ready.
    useEffect(() => {
        if (ready.has(index)) setShown(index);
    }, [ index, ready ]);

    // Rotate to the next slide that is ready.
    useEffect(() => {
        if (shown === null || count < 2 || paused) return;
        const timer = window.setTimeout(() => {
            for (let step = 1; step < count; step++) {
                const next = (shown + step) % count;
                if (ready.has(next)) {
                    setIndex(next);
                    return;
                }
            }
        }, ROTATE_MS);
        return () => window.clearTimeout(timer);
    }, [ count, shown, paused, ready ]);

    const current = shown === null ? undefined : items?.[shown];
    const currentUrls = shown === null ? undefined : urls[shown];

    const onPlay = useCallback(() => {
        if (!current) return;
        playbackManager.play({ items: [ current ] }).catch(err => {
            console.error('[HomeHero] failed to play', err);
        });
    }, [ current ]);

    const onDetails = useCallback(() => {
        if (!current) return;
        Promise.resolve(appRouter.showItem(current)).catch(err => {
            console.error('[HomeHero] failed to open item', err);
        });
    }, [ current ]);

    const onPause = useCallback(() => setPaused(true), []);
    const onUnpause = useCallback(() => setPaused(false), []);

    if (!items?.length || !current || shown === null) {
        const isLoading = isPending || !!items?.length;
        return (
            <section
                ref={heroRef}
                className={`galleryHero ${isLoading ? 'galleryHero-loading' : 'galleryHero-empty'}`}
            />
        );
    }

    const isResumable = !!current.UserData?.PlaybackPositionTicks;

    return (
        <section
            ref={heroRef}
            className='galleryHero'
            onMouseEnter={onPause}
            onMouseLeave={onUnpause}
            aria-roledescription='carousel'
        >
            <div className='galleryHero-art' aria-hidden='true'>
                {urls.map((u, i) => (
                    <div
                        key={items[i].Id}
                        className={`galleryHero-backdrop${i === shown ? ' is-active' : ''}`}
                        style={ready.has(i) ? { backgroundImage: `url("${u.backdrop}")` } : undefined}
                    />
                ))}
                <div className='galleryHero-scrim' />
            </div>

            <div className='galleryHero-content' key={current.Id}>
                {currentUrls?.logo ? (
                    <img
                        className='galleryHero-logo'
                        src={currentUrls.logo}
                        alt={current.Name ?? ''}
                    />
                ) : (
                    <h1 className='galleryHero-title'>{current.Name}</h1>
                )}

                <div className='galleryHero-meta'>
                    {getMeta(current).map(part => (
                        <span key={part}>{part}</span>
                    ))}
                </div>

                {current.Overview && (
                    <p className='galleryHero-overview'>{current.Overview}</p>
                )}

                <div className='galleryHero-actions'>
                    <button
                        type='button'
                        className='galleryButton galleryButton-primary'
                        onClick={onPlay}
                    >
                        <span className='material-icons' aria-hidden='true'>play_arrow</span>
                        {globalize.translate(isResumable ? 'ButtonResume' : 'Play')}
                    </button>
                    <button
                        type='button'
                        className='galleryButton galleryButton-glass'
                        onClick={onDetails}
                    >
                        {globalize.translate('ButtonInfo')}
                    </button>
                </div>
            </div>

            {count > 1 && (
                <div className='galleryHero-dots' role='tablist'>
                    {items.map((item, i) => (
                        <HeroDot
                            key={item.Id}
                            index={i}
                            label={item.Name ?? ''}
                            isActive={i === shown}
                            showProgress={i === shown && !paused}
                            onSelect={setIndex}
                        />
                    ))}
                </div>
            )}
        </section>
    );
};

export default HomeHero;
