/* eslint-disable no-console */
import ffetch from '../../scripts/ffetch.js';
import { createOptimizedPicture } from '../../scripts/lib-franklin.min.js';
import { a, div, span } from '../../scripts/dom-helpers.js';

/* async function getPostList(type, postUrls) {
  return ffetch('/query-index.json')
    .sheet(type)
    .filter(({ path }) => postUrls.find((postUrl) => postUrl.indexOf(path) >= 0))
    .limit(4)
    .all();
} */

const normalize = (p) => p.replace(/\.html$/, '').replace(/\/$/, '') || '/';

async function scanSheet(type, remaining, found) {
  // eslint-disable-next-line no-restricted-syntax
  for await (const entry of ffetch('/query-index.json').sheet(type)) {
    if (!remaining.size) break; // everything found, stop fetching more chunks
    const key = normalize(entry.path);
    if (remaining.has(key)) {
      found.push(entry);
      remaining.delete(key);
    }
  }
}

export async function getPostList(types, postUrls) {
  const remaining = new Set(
    postUrls.map((url) => normalize(new URL(url, window.location.origin).pathname)),
  );
  const found = [];

  await Promise.all(
    [].concat(types).filter(Boolean).map((type) => scanSheet(type, remaining, found)),
  );
  return found;
}

function isParamExist(property) {
  if (property && property !== '0') return property;
  return false;
}

export function createFeaturedArticlePost(wrapper, index, querySheet) {
  const link = wrapper?.querySelector('a');
  if (!link) return;

  const postWrapper = wrapper.parentElement;
  const linkPath = normalize(new URL(link.href).pathname);
  const postItem = querySheet.find((post) => normalize(post.path) === linkPath);

  if (!postItem) {
    console.warn('No matching post found for link:', link.href);
    return;
  }

  const {
    h1, title, publisher, path, image, thumbnail,
  } = postItem;

  link.textContent = h1 || title;
  postWrapper.classList.add('post', `post-${index + 1}`);

  const existingPicture = postWrapper.querySelector('picture');
  const imgSrc = existingPicture?.querySelector('img')?.src || thumbnail || image;
  if (existingPicture) existingPicture.parentElement.remove();

  if (imgSrc) {
    const imgAnchor = a({ href: path }, createOptimizedPicture(imgSrc, title));
    const zoomWrapper = div({ class: 'zoom-effect-wrapper' }, imgAnchor);
    postWrapper.prepend(zoomWrapper);
  }

  if (isParamExist(publisher)) link.setAttribute('data-publisher', publisher);

  const dataPublisher = link.getAttribute('data-publisher');
  if (dataPublisher) wrapper.appendChild(span(` | ${dataPublisher}`));
}

export default async function decoratePost(block, postType = '', postList = null) {
  const anchorList = block.querySelectorAll('a');
  const list = postList
    || await getPostList(postType, [...anchorList].map((link) => link.href));

  anchorList.forEach((link, idx) => {
    const wrapper = link.closest('div') || link.parentElement;
    createFeaturedArticlePost(wrapper, idx, list);
  });
}
