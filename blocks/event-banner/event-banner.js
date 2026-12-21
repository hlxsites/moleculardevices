import {
  a, div, h2, p,
} from '../../scripts/dom-helpers.js';
import {
  decorateLinks, formatDate, getData, unixDateToString,
} from '../../scripts/scripts.min.js';
import { createOptimizedPicture, getMetadata, toClassName } from '../../scripts/lib-franklin.min.js';
import { decorateSocialIcons, socialShareBlock } from '../social-share/social-share.js';
import { formatEventDateRange, normalizeDate } from '../../scripts/list.js';
import { compareEvents } from '../events/events.js';

/* get all events, including past ones */
async function fetchAllEvents() {
  try {
    const response = await fetch('/query-index.json?sheet=events');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    return json.data || [];
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('event-banner: could not load events', error);
    return [];
  }
}

/* html of event banner */
export function createEventBanner(eventObj, isFeaturedBanner = false) {
  const socials = ['facebook-f', 'linkedin-in', 'x-twitter', 'youtube'];
  const imageThumbPosition = getMetadata('image-thumb-position') || 'center';
  const bannerClasses = `event-banner event-thumb-${toClassName(imageThumbPosition)} ${isFeaturedBanner ? 'featured-event-banner' : ''}`;
  const ctaTItle = getMetadata('cta-title');
  const ctaText = ctaTItle || 'See us at the show';

  const leftCol = div({ class: 'left-col' },
    isFeaturedBanner ? a({ href: eventObj?.path }, createOptimizedPicture(eventObj?.image))
      : createOptimizedPicture(eventObj?.image));

  const rightCol = div({ class: 'right-col' },
    div({ class: 'event-details' },
      p({ class: 'cite' }, eventObj?.eventType),
      isFeaturedBanner ? h2({ class: 'event-title' }, a({ href: eventObj?.path }, eventObj?.title)) : eventObj?.title,
      eventObj?.eventStart ? p({ class: 'event-date' }, formatEventDateRange(normalizeDate(eventObj?.eventStart), normalizeDate(eventObj?.eventEnd))) : '',
      p(eventObj?.eventAddress),
      p(eventObj?.eventRegion),
    ),
    div(
      eventObj?.booth ? h2({ class: 'event-sub-title' }, eventObj?.booth) : '',
      !isFeaturedBanner && eventObj?.eventURL ? p(a({ class: 'button primary', href: eventObj?.eventURL }, ctaText)) : '',
      socialShareBlock('Share this event', socials),
    ),
  );

  const eventBanner = div({ class: bannerClasses });
  eventBanner.appendChild(leftCol);
  eventBanner.appendChild(rightCol);

  decorateSocialIcons(eventBanner);
  decorateLinks(eventBanner);
  return eventBanner;
}

export default async function decorate(block) {
  block.parentElement.parentElement.classList.add('no-padding-top', 'no-padding-bottom');
  if (!block.classList.contains('featured')) return;

  const link = block.querySelector('a');
  const featuredPath = link ? new URL(link.href).pathname : null;

  const data = await getData(); // shared, cached request
  const upcoming = [...(data?.events || [])].sort(compareEvents);

  let match = upcoming.find((event) => event.path === featuredPath);

  // extra request only if the authored event isn't upcoming
  if (!match && featuredPath) {
    const allEvents = await fetchAllEvents();
    match = allEvents.find((event) => event.path === featuredPath);
  }

  match = match || upcoming[0];

    if (!match) {
    // eslint-disable-next-line no-console
    console.warn('event-banner: no events found for', featuredPath);
    block.remove();
    return;
  }

  // copy, so the cached event keeps its original timestamps
  const eventObj = {
    ...match,
    eventStart: match.eventStart ? formatDate(unixDateToString(match.eventStart)) : '',
    eventEnd: match.eventEnd ? formatDate(unixDateToString(match.eventEnd)) : '',
  };

  const eventBanner = createEventBanner(eventObj, true);
  eventBanner.classList.add(...block.classList);
  block.replaceWith(eventBanner);
}
