/**
 * Apple TV-style episode browser for a series page: a row of season pills over a
 * horizontal row of wide episode cards (still, number, title, synopsis, progress).
 *
 * Cards carry the usual data-* attributes inside an emby-itemscontainer, so play
 * buttons, links and the context menu go through the app's normal item shortcuts.
 */
import escapeHtml from 'escape-html';

import imageLoader from 'components/images/imageLoader';
import globalize from 'lib/globalize';
import { revealWhenImagesReady } from 'utils/revealWhenImagesReady';

import 'elements/emby-itemscontainer/emby-itemscontainer';
import 'elements/emby-scroller/emby-scroller';
import './seasonEpisodes.scss';

const TICKS_PER_MINUTE = 600000000;

function getImageUrl(apiClient, episode, series) {
    if (episode.ImageTags?.Primary) {
        return apiClient.getScaledImageUrl(episode.Id, { type: 'Primary', maxWidth: 720, tag: episode.ImageTags.Primary });
    }
    // No still yet (common for upcoming episodes): fall back to the show's art.
    if (series.BackdropImageTags?.length) {
        return apiClient.getScaledImageUrl(series.Id, { type: 'Backdrop', maxWidth: 720, tag: series.BackdropImageTags[0] });
    }
    return null;
}

function getEpisodeLabel(episode) {
    if (episode.IndexNumber == null) return '';
    let label = `${globalize.translate('Episode')} ${episode.IndexNumber}`;
    if (episode.IndexNumberEnd) label += `–${episode.IndexNumberEnd}`;
    return label;
}

function getMeta(episode) {
    const parts = [];
    if (episode.RunTimeTicks) {
        parts.push(globalize.translate('ValueMinutes', Math.max(1, Math.round(episode.RunTimeTicks / TICKS_PER_MINUTE))));
    }
    if (episode.PremiereDate) {
        parts.push(new Date(episode.PremiereDate).getFullYear());
    }
    return parts.join(' · ');
}

function getEpisodeCardHtml(episode, series, apiClient) {
    const href = `#/details?id=${episode.Id}&serverId=${episode.ServerId}`;
    const imageUrl = getImageUrl(apiClient, episode, series);
    const userData = episode.UserData || {};
    const position = userData.PlaybackPositionTicks || 0;
    const progress = position && episode.RunTimeTicks ? Math.min(100, (position / episode.RunTimeTicks) * 100) : 0;
    const playLabel = globalize.translate(position ? 'ButtonResume' : 'Play');

    return `
<div class="card episodeCard${userData.Played ? ' episodeCard-played' : ''}"
    data-id="${episode.Id}" data-serverid="${episode.ServerId}" data-type="Episode"
    data-mediatype="Video" data-isfolder="false" data-seriesid="${series.Id}"
    data-positionticks="${position}">
    <div class="episodeCard-art">
        <a href="${href}" class="itemAction episodeCard-image${imageUrl ? ' lazy' : ''}" data-action="link"
            ${imageUrl ? `data-src="${imageUrl}"` : ''} aria-label="${escapeHtml(episode.Name || '')}"></a>
        <button type="button" class="itemAction episodeCard-play" data-action="resume" title="${playLabel}" aria-label="${playLabel}">
            <span class="material-icons play_arrow" aria-hidden="true"></span>
        </button>
        ${userData.Played ? '<span class="episodeCard-playedMark material-icons check" aria-hidden="true"></span>' : ''}
        ${progress ? `<div class="episodeCard-progress"><div style="width:${progress.toFixed(1)}%"></div></div>` : ''}
    </div>
    <div class="episodeCard-label">${escapeHtml(getEpisodeLabel(episode))}</div>
    <a href="${href}" class="itemAction episodeCard-title" data-action="link">${escapeHtml(episode.Name || '')}</a>
    ${episode.Overview ? `<p class="episodeCard-overview">${escapeHtml(episode.Overview)}</p>` : ''}
    <div class="episodeCard-meta">${escapeHtml(getMeta(episode))}</div>
</div>`;
}

/** The season to open on: the first one with something left to watch (skipping specials). */
function getInitialSeason(seasons) {
    const regular = seasons.filter(s => s.IndexNumber !== 0);
    return regular.find(s => s.UserData?.UnplayedItemCount > 0) || regular[0] || seasons[0];
}

/**
 * @param {HTMLElement} section Element to render into (shown once filled).
 * @param {object} series The series item.
 * @param {object[]} seasons Its seasons, as returned by getSeasons.
 * @param {object} apiClient
 */
export function renderSeasonEpisodes(section, series, seasons, apiClient) {
    if (!seasons.length) {
        section.classList.add('hide');
        return;
    }

    const tabsHtml = seasons.map(s => (
        '<button type="button" class="seasonEpisodes-tab" role="tab" data-season-id="' + s.Id + '">' + escapeHtml(s.Name || '') + '</button>'
    )).join('');
    section.innerHTML = `
<h2 class="sectionTitle sectionTitle-cards">${globalize.translate('Episodes')}</h2>
${seasons.length > 1 ? '<div class="seasonEpisodes-tabs focuscontainer-x" role="tablist">' + tabsHtml + '</div>' : ''}
<div is="emby-scroller" class="padded-top-focusscale padded-bottom-focusscale no-padding seasonEpisodes-scroller" data-centerfocus="true">
    <div is="emby-itemscontainer" class="itemsContainer scrollSlider focuscontainer-x seasonEpisodes-row" data-monitor="markplayed"></div>
</div>`;
    section.classList.remove('hide');

    const scroller = section.querySelector('.seasonEpisodes-scroller');
    const row = section.querySelector('.seasonEpisodes-row');
    let requestId = 0;

    const selectSeason = season => {
        const thisRequest = ++requestId;
        for (const tab of section.querySelectorAll('.seasonEpisodes-tab')) {
            const selected = tab.getAttribute('data-season-id') === season.Id;
            tab.classList.toggle('is-selected', selected);
            tab.setAttribute('aria-selected', String(selected));
        }

        apiClient.getEpisodes(series.Id, {
            seasonId: season.Id,
            userId: apiClient.getCurrentUserId(),
            Fields: 'Overview,PrimaryImageAspectRatio'
        }).then(result => {
            if (thisRequest !== requestId) return;
            const episodes = result.Items || [];
            row.innerHTML = episodes.map(e => getEpisodeCardHtml(e, series, apiClient)).join('');
            imageLoader.lazyChildren(row);

            // Start the row at the first episode still to watch. The scroller only
            // measures its content on resize, so have it re-measure the new row first.
            const nextIndex = episodes.findIndex(e => !e.UserData?.Played);
            const nextCard = nextIndex > 0 ? row.children[nextIndex] : null;
            scroller.scroller?.reload();
            if (nextCard) scroller.toStart?.(nextCard, true);
            else scroller.scrollToBeginning?.();

            revealWhenImagesReady(row);
        }).catch(err => {
            console.error('[seasonEpisodes] failed to load episodes', err);
        });
    };

    section.querySelector('.seasonEpisodes-tabs')?.addEventListener('click', e => {
        const tab = e.target.closest('.seasonEpisodes-tab');
        const season = tab && seasons.find(s => s.Id === tab.getAttribute('data-season-id'));
        if (season && !tab.classList.contains('is-selected')) selectSeason(season);
    });

    selectSeason(getInitialSeason(seasons));
}
