const axios = require('axios');
const { config, buildDivarRequestBody } = require('./config');
const logger = require('./logger');


async function fetchDivarListings() {
  const body = buildDivarRequestBody();

  logger.info(`ارسال درخواست جستجو به دیوار با فیلترها: ${JSON.stringify(body.search_data.form_data.data)}`);

  const response = await axios.post(config.divar.searchUrl, body, {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      // یک user-agent شبیه مرورگر، برای کاهش احتمال بلاک شدن
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
    },
    timeout: 15000,
  });

  const widgets = response.data && response.data.list_widgets ? response.data.list_widgets : [];
  logger.info(`تعداد ${widgets.length} آیتم در پاسخ دیوار دریافت شد.`);

  return widgets.filter((w) => w.widget_type === 'POST_ROW');
}


function parseListing(widget) {
  const data = widget.data || {};
  const payload = (((data.action || {}).payload) || {});
  const webInfo = payload.web_info || {};

  const token = payload.token || data.token;
  if (!token) return null;

  return {
    token,
    title: webInfo.title || data.title || 'بدون عنوان',
    price: data.middle_description_text || 'قیمت نامشخص',
    address: data.bottom_description_text || '',
    imageUrl: data.image_url || null,
    link: `https://divar.ir/v/${token}`,
    cityPersian: webInfo.city_persian || '',
    districtPersian: webInfo.district_persian || '',
  };
}

module.exports = { fetchDivarListings, parseListing };
