import { div } from '../../scripts/dom-helpers.js';
import { fetchFragment } from '../../scripts/scripts.min.js';
import decoratePost, { getPostList } from '../featured-posts/featured-posts.js';
import { createCarousel } from '../carousel/carousel.js';
import { decorateButtons } from '../../scripts/lib-franklin.min.js';

const POST_TYPES = ['publications', 'blog'];

const styleConfig = {
  cssFiles: ['/blocks/featured-posts/featured-posts.css'],
  defaultStyling: true,
  navButtons: true,
  dotButtons: true,
  infiniteScroll: true,
  autoScroll: false,
  visibleItems: [
    { items: 1 },
  ],
};

export default async function decorateArticles(block) {
  const fragmentPaths = [...block.querySelectorAll('a')].map((a) => new URL(a.href).pathname);
  if (fragmentPaths.length === 0) return;

  block.innerHTML = '';
  const fragments = await Promise.all(
    fragmentPaths.map(async (path) => {
      const fragmentHtml = await fetchFragment(path);
      if (!fragmentHtml) return null;

      const fragmentElement = div();
      fragmentElement.innerHTML = fragmentHtml;

      const fragmentWrapper = div({ class: 'post-wrapper' });
      fragmentWrapper.append(...fragmentElement.children);
      decorateButtons(fragmentWrapper);
      return fragmentWrapper;
    }),
  );

  const validFragments = fragments.filter(Boolean);
  block.append(...validFragments);

  const allUrls = validFragments.flatMap(
    (wrapper) => [...wrapper.querySelectorAll('a:not(.button)')].map((link) => link.href),
  );
  const postList = await getPostList(POST_TYPES, allUrls);

  await Promise.all(
    validFragments.map((wrapper) => decoratePost(wrapper, POST_TYPES, postList)),
  );

  createCarousel(block, [...block.children], styleConfig);
}
