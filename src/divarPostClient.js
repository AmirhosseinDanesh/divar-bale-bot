const axios = require('axios');
const cheerio = require('cheerio');
const logger = require('./logger');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
};

function parsePostHtml(html) {
  const $ = cheerio.load(html);

  const specs = [];
  $('table.kt-group-row').each((_, table) => {
    const headers = [];
    $(table)
      .find('thead .kt-group-row-item__title')
      .each((__, el) => headers.push($(el).text().trim()));

    $(table)
      .find('tbody tr')
      .each((__, tr) => {
        const values = [];
        $(tr)
          .find('td')
          .each((___, td) => values.push($(td).text().trim()));
        headers.forEach((label, idx) => {
          if (label && values[idx]) {
            specs.push({ label, value: values[idx] });
          }
        });
      });
  });

  const attributes = [];
  $('.kt-unexpandable-row').each((_, row) => {
    const label = $(row).find('.kt-unexpandable-row__title').first().text().trim();
    let value = $(row).find('.kt-unexpandable-row__value').first().text().trim();
    if (!value) {
      value = $(row).find('.kt-unexpandable-row__action').first().text().trim();
    }
    if (label && value) {
      attributes.push({ label, value });
    }
  });

  const descriptionParts = [];
  $('.kt-description-row__text').each((_, el) => {
    const text = $(el).text().trim();
    if (text) descriptionParts.push(text);
  });
  const description = descriptionParts.join('\n');

  // عنوان صفحه (fallback برای مواردی که عنوان اولیه نداشتیم)
  const pageTitle = $('h1').first().text().trim() || null;

  return { specs, attributes, description, pageTitle };
}


async function fetchPostDetails(token) {
  const url = `https://divar.ir/v/${token}`;
  logger.info(`دریافت جزئیات کامل آگهی از: ${url}`);

  const response = await axios.get(url, {
    headers: BROWSER_HEADERS,
    timeout: 20000,
  });

  const details = parsePostHtml(response.data);
  logger.info(
    `post details token=${token} extracted: ${details.specs.length} table item, ${details.attributes.length} attribute, ${details.description ? 'exists' : 'not'}`
  );

  return details;
}

module.exports = { fetchPostDetails, parsePostHtml };
