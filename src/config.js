require('dotenv').config();

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`The environment variable ${name} is not set. Check the .env file.`);
  }
  return value;
}

const config = {
  bale: {
    botToken: requireEnv('BALE_BOT_TOKEN'),
    chatId: requireEnv('BALE_CHAT_ID'),
    apiBaseUrl: requireEnv('API_BASE_URL'),
  },

  divar: {
    searchUrl: 'https://api.divar.ir/v8/postlist/w/search',
    cityIds: (process.env.DIVAR_CITY_IDS || '2').split(',').map((s) => s.trim()),
    priceMax: process.env.DIVAR_PRICE_MAX || '250000000',
    productionYearMin: process.env.DIVAR_PRODUCTION_YEAR_MIN || '1402',
    category: process.env.DIVAR_CATEGORY || 'motorcycles',
    query: process.env.DIVAR_QUERY || 'کلیک',
  },

  cron: {
    schedule: process.env.CRON_SCHEDULE || '*/5 * * * *',
  },

  db: {
    path: process.env.DB_PATH || './data/ads.db',
  },

  log: {
    dir: process.env.LOG_DIR || './logs',
    level: process.env.LOG_LEVEL || 'info',
  },
};

function buildDivarRequestBody() {
  return {
    city_ids: config.divar.cityIds,
    source_view: 'FILTER',
    disable_recommendation: false,
    map_state: { camera_info: { bbox: {} } },
    search_data: {
      form_data: {
        data: {
          price: { number_range: { maximum: config.divar.priceMax } },
          'production-year': { number_range: { minimum: config.divar.productionYearMin } },
          category: { str: { value: config.divar.category } },
        },
      },
      query : config.divar.query,
      server_payload: {
        '@type': 'type.googleapis.com/widgets.SearchData.ServerPayload',
        additional_form_data: {
          data: { sort: { str: { value: 'sort_date' } } },
        },
      },
    },
    previous_place_ids: [],
  };
}

module.exports = { config, buildDivarRequestBody };
