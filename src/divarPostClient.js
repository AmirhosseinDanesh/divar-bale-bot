const axios = require('axios');
const cheerio = require('cheerio');
const logger = require('./logger');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
};

/**
 * پارس کردن HTML صفحه آگهی و استخراج جدول مشخصات، ردیف‌های ویژگی و توضیحات
 */
function parsePostHtml(html) {
  const $ = cheerio.load(html);

  // جدول بالای صفحه (مثلا کارکرد / مدل / رنگ)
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

  // ردیف‌های ویژگی (برند و مدل، حجم موتور، قیمت و ...)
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

  // توجه: عمداً توضیحات آزاد آگهی (kt-description-row__text) رو پارس نمی‌کنیم.
  // این کلاس هم برای توضیحات واقعی و هم برای بعضی ویژگی‌های تکی (مثل «نوع ترمز») استفاده می‌شه
  // و تشخیص درستش از هم مطمئن نیست؛ طبق درخواست فقط اطلاعات جدول + ردیف‌های ویژگی کافیه.

  // عنوان صفحه (fallback برای مواردی که عنوان اولیه نداشتیم)
  const pageTitle = $('h1').first().text().trim() || null;

  return { specs, attributes, pageTitle };
}

/**
 * درخواست به صفحه‌ی آگهی در دیوار و برگرداندن اطلاعات پارس‌شده
 * @param {string} token توکن آگهی (همون که در لینک https://divar.ir/v/{token} استفاده می‌شه)
 */
async function fetchPostDetails(token) {
  const url = `https://divar.ir/v/${token}`;
  logger.info(`دریافت جزئیات کامل آگهی از: ${url}`);

  const response = await axios.get(url, {
    headers: BROWSER_HEADERS,
    timeout: 20000,
    // اجازه بده حتی status code های غیر ۲۰۰ (مثل ۴۰۴ آگهی حذف‌شده) هم به‌جای throw کردن
    // به ما برسه تا بتونیم دقیق‌تر توی لاگ ثبتش کنیم
    validateStatus: () => true,
  });

  if (response.status !== 200) {
    logger.warn(
      `درخواست صفحه آگهی token=${token} استتوس ${response.status} برگردوند (نه ۲۰۰). احتمالاً آگهی حذف/منقضی شده یا دسترسی محدود شده.`
    );
  }

  const details = parsePostHtml(response.data);
  logger.info(
    `جزئیات آگهی token=${token} استخراج شد: ${details.specs.length} مورد جدول، ${details.attributes.length} ویژگی`
  );

  const isEmpty = details.specs.length === 0 && details.attributes.length === 0;
  if (isEmpty) {
    // برای دیباگ: یه خلاصه از متن صفحه رو لاگ می‌کنیم تا مشخص بشه دیوار واقعا چی برگردونده
    // (مثلا پیام «آگهی حذف شده»، صفحه‌ی تایید ربات نبودن، یا ساختار HTML عوض شده)
    const $ = cheerio.load(response.data);
    const bodySnippet = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 300);
    logger.warn(
      `پارس آگهی token=${token} چیزی پیدا نکرد. status=${response.status}, content-length=${(response.data || '').length}, خلاصه متن صفحه: "${bodySnippet}"`
    );
  }

  return details;
}

module.exports = { fetchPostDetails, parsePostHtml };