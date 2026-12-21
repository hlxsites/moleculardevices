/* eslint-disable no-console, no-unused-expressions, no-nested-ternary, quote-props */

const https = require('https');
const fs = require('fs');

// const BASE_URL = window.location.origin;
const BASE_URL = 'https://www.moleculardevices.com';

const ALL_LOCALES = ['de', 'es', 'fr', 'it', 'ko', 'zh'];

const INDENTIFIER_MAPPING = new Map();

const RESOURCES = [
  'News',
  'Publications',
  'Videos & Webinars',
  'Application Note',
  'Technical Note',
  'Customer Breakthrough',
  'Data Sheet',
  'Brochure',
  'Scientific Poster',
  'Flyer',
  'Infographic',
  'Presentations',
  'Cell Counter',
  'eBook',
  'User Guide',
  'Newsletter',
  'Interactive Demo',
  'Product Insert',
  'Assay Data',
  'Legal',
  'Blog',
  'COA',
  'SDS',
  'Training Material',
  'Technical Guide',
  'White Paper',
  'Declaration of Conformity',
];

const PRIORITYMAPPING = {
  '/': 0.1,
  '/contact': 0.1,
  '/customer-breakthroughs': 0.1,
  '/events': 0.1,
  '/newsroom/in-the-news': 0.1,
  '/newsroom/news': 0.1,
  '/newsroom': 0.1,
  '/product-finder': 0.1,
  '/quote-request': 0.1,
  '/search-results': 0.1,
  'video-gallery': 0.1,
  '/applications': 0.1,
  '/citations': 0.1,
  '/service-support': 0.1,
  '/lab-notes': 0.1,
  '/applications/cell-counting/counting-cells-without-cell-staining': 0.1,
  '/products/cellular-imaging-systems/high-content-imaging/pico/cell-counting-using-automated-cell-imaging': 0.5,
  '/products/cellular-imaging-systems/high-content-imaging/pico/apoptosis-analysis-using-automated-cell-imaging': 0.5,
  Product: 0.2,
  Category: 0.2,
};

async function getData() {
  const limit = 1000;
  let offset = 0;
  const allData = [];
  let total = Infinity;

  while (offset < total) {
    const url = `https://www.moleculardevices.com/query-index.json?sheet=coveo-sitemap-source&limit=${limit}&offset=${offset}`;

    console.log(`Fetching records: offset=${offset}, limit=${limit}`);

    const page = await new Promise((resolve, reject) => {
      https.get(url, (res) => {
        const chunks = [];

        res.on('data', (chunk) => {
          chunks.push(chunk);
        });

        res.on('end', () => {
          const body = Buffer.concat(chunks).toString();

          if (res.statusCode !== 200) {
            return reject(new Error(
              `HTTP ${res.statusCode}: ${body || 'Empty response'}`,
            ));
          }

          if (!body.trim()) {
            return reject(new Error('Empty API response'));
          }

          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(new Error(`Invalid JSON: ${err.message}`));
          }
        });
      }).on('error', reject);
    });

    if (!Array.isArray(page.data)) {
      throw new Error('API response does not contain a valid data array');
    }

    if (offset === 0) {
      total = page.total;
    }

    allData.push(...page.data);

    console.log(`Retrieved ${allData.length} of ${total} records`);

    if (page.data.length === 0) {
      break;
    }

    offset += page.data.length;
  }

  console.log(`Successfully retrieved ${allData.length} items from index`);

  return {
    data: allData,
    total: allData.length,
  };
}

async function getCoveoIcons() {
  return new Promise((resolve) => {
    https.get('https://www.moleculardevices.com/query-index.json?sheet=coveo-icon-mapping&limit=50', (res) => {
      const data = [];

      res.on('data', (chunk) => {
        data.push(chunk);
      });

      res.on('end', () => {
        try {
          const entries = JSON.parse(Buffer.concat(data).toString());
          const iconMap = {};
          entries.data.forEach((entry) => {
            if (entry['Asset Type'] && entry['Resource Icon']) {
              iconMap[entry['Asset Type']] = entry['Resource Icon'];
            }
          });

          console.log(`Successfully mapped ${Object.keys(iconMap).length} icons.`);
          resolve(iconMap);
        } catch (err) {
          console.error('Failed to parse or transform icon mapping:', err);
          resolve({});
        }
      });
    }).on('error', (err) => {
      console.log('Error: ', err.message);
    });
  });
}

function isNotEmpty(field) {
  return field && field !== '0' && field !== '#N/A';
}

function itemSearchTitle(item) {
  if (isNotEmpty(item.searchTitle)) {
    return item.searchTitle;
  }

  if (isNotEmpty(item.h1) && item.type !== 'Newsletter') {
    return item.h1;
  }

  if (isNotEmpty(item.title)) {
    return item.title;
  }

  return '';
}

function preprocess(index) {
  index.data.forEach((item) => {
    // There are some technology pages that should also be indexed as applications
    if (item.type === 'Technology' && isNotEmpty(item.category)) {
      const deepClone = JSON.parse(JSON.stringify(item));
      deepClone.type = 'Application';
      deepClone.internal_path = deepClone.internal_path.replace('/technology/', '/applications/');
      index.data.push(deepClone);
    }
  });
}

function createCoveoFields(index, icons) {
  console.log('Procesing data...');
  index.data.forEach((item) => {
    if (isNotEmpty(item.identifier)) {
      INDENTIFIER_MAPPING.set(item.identifier, item);
    }

    const lastModified = new Date(0);
    lastModified.setUTCSeconds(isNotEmpty(item.date) ? item.date : item.lastModified);
    item.lastmod = lastModified.toISOString();

    item.path = isNotEmpty(item.gatedURL) ? item.gatedURL : item.internal_path;
    if (!item.path.startsWith('http')) {
      const url = new URL(BASE_URL);
      url.pathname = item.path;
      item.path = url.toString();
    }

    item.description = isNotEmpty(item.internal_description)
      ? item.internal_description
      : item.title;

    item.filetype = item.internal_path.endsWith('.pdf') ? 'pdf' : 'html';

    item.md_rfq = item.familyid && item.familyid !== '0'
      ? `${BASE_URL}/quote-request?pid=${item.familyid}`
      : '';

    // image computation must happen before type remapping
    const coveoImage = item.type === 'Product'
      ? isNotEmpty(item.thumbnail) ? item.thumbnail : item.image
      : icons[item.type] || '/images/resource-icons/document.png';

    const TYPE_REMAP_PREFIXES = {
      '/en/assets/app-note/': 'Application Note',
      '/en/assets/tech-note/': 'Technical Note',
      '/en/assets/ebook/': 'eBook',
      '/en/assets/scientific-posters/': 'Scientific Poster',
      '/en/assets/tutorials-videos/': 'Videos & Webinars',
      '/en/assets/customer-breakthrough/': 'Customer Breakthrough',
      '/en/assets/brochures/': 'Brochure',
      '/en/assets/presentations': 'Presentations',
    };

    const TYPE_REMAP = {
      'Videos and Webinars': 'Videos & Webinars',
      'Publication': 'Publications',
      'homepage': 'home',
      'Video Gallery': 'video-gallery',
      'Integrity and Compliance': 'page',
      'About Us': 'multi_pages',
      '/applications': 'Application',
      '/citations': 'Citation',
      '/leadership': 'multi_pages',
      '/customer-breakthroughs': 'customer-breakthroughs',
      '/events': 'Event',
      '/product-finder': 'product-finder',
      '/quote-request': 'quote-request',
      '/search-results': 'resources-search',
      '/service-support': 'Services and Support',
      '/products/microplate-readers/softmax-pro-insider': 'page',
    };

    Object.keys(TYPE_REMAP_PREFIXES).forEach((prefix) => {
      if (item.internal_path.startsWith(prefix)) {
        item.type = TYPE_REMAP_PREFIXES[prefix];
      }
    });
    item.type = TYPE_REMAP[item.internal_path] || TYPE_REMAP[item.type] || item.type;
    item.type = isNotEmpty(item.type) ? item.type : 'page';

    const isResource = RESOURCES.includes(item.type);
    item.md_pagetype = isResource ? 'Resource' : (item.type.includes('Category') ? 'Category' : item.type);
    item.md_contenttype = isResource ? item.type : '';

    const coveoImageURL = new URL(coveoImage, BASE_URL);
    coveoImageURL.search = '';

    item.md_img = coveoImageURL.toString();

    // if (item.path.includes('/service-support/professional-services')) {
    item.md_geo_assets = ALL_LOCALES
      .filter((locale) => {
        const url = item[`md_${locale}_url`];
        return url && url.trim() !== '' && url.trim() !== '0' && url.trim() !== '#N/A';
      })
      .map((locale) => locale.toUpperCase())
      .join(';');
    //   console.log(item);
    // }

    if (item.type === 'Product' && isNotEmpty(item.category)) {
      const result = [item.category];
      if (isNotEmpty(item.subcategory)) {
        isNotEmpty(item.subcategory) && result.push(`${item.category}|${item.subcategory}`);
        isNotEmpty(item.subcategory) && result.push(`${item.category}|${item.subcategory}|${itemSearchTitle(item)}`);
      } else {
        result.push(`${item.category}|${itemSearchTitle(item)}`);
      }

      item.mdproductsdatacategory = result.join(';');
    }

    if (item.type === 'Application' && isNotEmpty(item.category)) {
      const result = [item.category];
      if (isNotEmpty(item.subcategory)) {
        isNotEmpty(item.subcategory) && result.push(`${item.category}|${item.subcategory}`);
        isNotEmpty(item.subcategory) && result.push(`${item.category}|${item.subcategory}|${itemSearchTitle(item)}`);
      } else {
        result.push(`${item.category}|${itemSearchTitle(item)}`);
      }

      item.mdapplicationsdatacategory = result.join(';');
    }

    if (item.md_pagetype === 'Resource' || item.path.endsWith('.pdf')) {
      item.md_title = itemSearchTitle(item);
    }

    item.priority = PRIORITYMAPPING[item.internal_path] || PRIORITYMAPPING[item.md_pagetype] || 0.5;
  });
}

function createCoveoFieldsFromRelatedData(index) {
  index.data.forEach((item) => {
    if (item.md_pagetype === 'Resource') {
      // set related product info.
      if (isNotEmpty(item.relatedProducts)) {
        const relatedProducts = item.relatedProducts.split(',')
          .map((identifier) => INDENTIFIER_MAPPING.get(identifier.trim()))
          .filter((product) => !!product);

        item.md_product = relatedProducts.map(itemSearchTitle).join(';');
        item.mdproductsdatacategory = relatedProducts
          .map((product) => product.mdproductsdatacategory)
          .filter((category) => !!category)
          .join(';');
      }

      // set related application info
      if (isNotEmpty(item.relatedApplications)) {
        const relatedApplications = item.relatedApplications.split(',')
          .map((identifier) => INDENTIFIER_MAPPING.get(identifier.trim()))
          .filter((application) => !!application);

        item.md_application = relatedApplications.map(itemSearchTitle).join(';');
        item.mdapplicationsdatacategory = relatedApplications
          .map((application) => application.mdapplicationsdatacategory)
          .filter((category) => !!category)
          .join(';');
      }
    }
  });
}

async function writeCoveoSitemapXML(index) {
  index.data.sort((item1, item2) => item1.priority - item2.priority);

  const EMPTY = '<![CDATA[ ]]>';
  const xmlData = [];
  xmlData.push('<urlset xmlns="http://www.google.com/schemas/sitemap/0.84" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:coveo="http://www.coveo.com/schemas/metadata" xsi:schemaLocation="http://www.google.com/schemas/sitemap/0.84 http://www.google.com/schemas/sitemap/0.84/sitemap.xsd">');
  let count = 0;

  index.data.forEach((item) => {
    if (item.internal_path.startsWith('/products/series-products')) return;
    if (item.internal_path.startsWith('/fragments')) return;

    if (item.type === 'Landing Page') return;
    if (item.robots.includes('noindex')) return;
    const excludedPaths = [
      '/nav',
      '/nav-landing-page',
      '/footer',
      '/quote-request-success',
      '/contact-search',
      '/archived-events',
      '/video-gallery-landing/de',
      '/video-gallery-landing/fr',
      '/cp-request',
    ];

    if (excludedPaths.includes(item.internal_path)) {
      return;
    }

    xmlData.push('  <url>');
    xmlData.push(`    <loc>${item.path}</loc>`);
    xmlData.push(`    <lastmod>${item.lastmod}</lastmod>`);
    xmlData.push('    <changefreq>daily</changefreq>');
    xmlData.push(`    <priority>${item.priority}</priority>`);
    xmlData.push('    <coveo:metadata>');
    item.md_title && xmlData.push(`      <md_title><![CDATA[ ${itemSearchTitle(item)} ]]></md_title>`);
    xmlData.push(`      <md_contenttype><![CDATA[ ${item.md_contenttype || ''} ]]></md_contenttype>`);
    xmlData.push(`      <md_pagetype>${item.md_pagetype || EMPTY}</md_pagetype>`);
    xmlData.push(`      <md_img>${item.md_img}</md_img>`);
    xmlData.push(`      <md_product><![CDATA[ ${item.md_product || ''}  ]]></md_product>`);
    xmlData.push(`      <md_application><![CDATA[ ${item.md_application || ''} ]]></md_application>`);
    xmlData.push(`      <mdproductsdatacategory><![CDATA[ ${item.mdproductsdatacategory || ''} ]]></mdproductsdatacategory>`);
    xmlData.push(`      <mdapplicationsdatacategory><![CDATA[ ${item.mdapplicationsdatacategory || ''} ]]></mdapplicationsdatacategory>`);
    item.md_rfq && xmlData.push(`      <md_rfq>${item.md_rfq}</md_rfq>`);
    xmlData.push(`      <md_country><![CDATA[ ${isNotEmpty(item.md_country) ? item.md_country : ''} ]]></md_country>`);
    xmlData.push(`      <md_lang><![CDATA[ ${isNotEmpty(item.md_lang) ? item.md_lang : ''} ]]></md_lang>`);
    xmlData.push(`      <md_de_title><![CDATA[ ${isNotEmpty(item.md_de_title) ? item.md_de_title : ''} ]]></md_de_title>`);
    xmlData.push(`      <md_de_desc><![CDATA[ ${isNotEmpty(item.md_de_desc) ? item.md_de_desc : ''} ]]></md_de_desc>`);
    xmlData.push(`      <md_de_url><![CDATA[ ${isNotEmpty(item.md_de_url) ? item.md_de_url : ''} ]]></md_de_url>`);
    xmlData.push(`      <md_zh_title><![CDATA[ ${isNotEmpty(item.md_zh_title) ? item.md_zh_title : ''} ]]></md_zh_title>`);
    xmlData.push(`      <md_zh_desc><![CDATA[ ${isNotEmpty(item.md_zh_desc) ? item.md_zh_desc : ''} ]]></md_zh_desc>`);
    xmlData.push(`      <md_zh_url><![CDATA[ ${isNotEmpty(item.md_zh_url) ? item.md_zh_url : ''} ]]></md_zh_url>`);
    xmlData.push(`      <md_fr_title><![CDATA[ ${isNotEmpty(item.md_fr_title) ? item.md_fr_title : ''} ]]></md_fr_title>`);
    xmlData.push(`      <md_fr_desc><![CDATA[ ${isNotEmpty(item.md_fr_desc) ? item.md_fr_desc : ''} ]]></md_fr_desc>`);
    xmlData.push(`      <md_fr_url><![CDATA[ ${isNotEmpty(item.md_fr_url) ? item.md_fr_url : ''} ]]></md_fr_url>`);
    xmlData.push(`      <md_ko_title><![CDATA[ ${isNotEmpty(item.md_ko_title) ? item.md_ko_title : ''} ]]></md_ko_title>`);
    xmlData.push(`      <md_ko_desc><![CDATA[ ${isNotEmpty(item.md_ko_desc) ? item.md_ko_desc : ''} ]]></md_ko_desc>`);
    xmlData.push(`      <md_ko_url><![CDATA[ ${isNotEmpty(item.md_ko_url) ? item.md_ko_url : ''} ]]></md_ko_url>`);
    xmlData.push(`      <md_it_title><![CDATA[ ${isNotEmpty(item.md_it_title) ? item.md_it_title : ''} ]]></md_it_title>`);
    xmlData.push(`      <md_it_desc><![CDATA[ ${isNotEmpty(item.md_it_desc) ? item.md_it_desc : ''} ]]></md_it_desc>`);
    xmlData.push(`      <md_it_url><![CDATA[ ${isNotEmpty(item.md_it_url) ? item.md_it_url : ''} ]]></md_it_url>`);
    xmlData.push(`      <md_es_title><![CDATA[ ${isNotEmpty(item.md_es_title) ? item.md_es_title : ''} ]]></md_es_title>`);
    xmlData.push(`      <md_es_desc><![CDATA[ ${isNotEmpty(item.md_es_desc) ? item.md_es_desc : ''} ]]></md_es_desc>`);
    xmlData.push(`      <md_es_url><![CDATA[ ${isNotEmpty(item.md_es_url) ? item.md_es_url : ''} ]]></md_es_url>`);
    xmlData.push(`      <md_source><![CDATA[ ${isNotEmpty(item.md_source) ? item.md_source : ''} ]]></md_source>`);
    xmlData.push(`      <md_geo_assets><![CDATA[ ${isNotEmpty(item.md_geo_assets) ? item.md_geo_assets : ''} ]]></md_geo_assets>`);
    xmlData.push('    </coveo:metadata>');
    xmlData.push('    <md_pagesort>1</md_pagesort>');
    xmlData.push('  </url>');

    count += 1;
  });

  xmlData.push('</urlset>');
  // Add a timestamp comment so the file always changes
  xmlData.push(`<!-- build timestamp: ${new Date().toISOString()} -->`);
  try {
    fs.writeFileSync('coveo-xml.xml', xmlData.join('\n'));
    console.log(`✅ Successfully wrote ${count} items to coveo xml`);
  } catch (err) {
    console.error('❌ Error writing coveo-xml.xml:', err);
  }
}

async function main() {
  const index = await getData();
  const icons = await getCoveoIcons();

  preprocess(index);
  createCoveoFields(index, icons);
  createCoveoFieldsFromRelatedData(index);
  writeCoveoSitemapXML(index);
}

main();
