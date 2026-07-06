const cron = require('node-cron');
const { config } = require('./config');
const logger = require('./logger');
const { fetchDivarListings, parseListing } = require('./divarClient');
const { sendListingToBale } = require('./baleClient');
const { hasBeenSent, markAsSent } = require('./db');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runOnce() {
  logger.info('=== شروع چک کردن آگهی‌های جدید ===');

  let widgets;
  try {
    widgets = await fetchDivarListings();
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`دریافت لیست آگهی‌ها از دیوار با خطا مواجه شد: ${details}`);
    return;
  }

  let newCount = 0;

  for (const widget of widgets) {
    let listing;
    try {
      listing = parseListing(widget);
    } catch (err) {
      logger.error(`خطا در پارس کردن یک آگهی: ${err.message}`);
      continue;
    }

    if (!listing) {
      logger.warn('یک آیتم بدون token نادیده گرفته شد.');
      continue;
    }

    if (hasBeenSent(listing.token)) {
      continue; // قبلا ارسال شده
    }

    const success = await sendListingToBale(listing);
    if (success) {
      markAsSent(listing.token, listing.title);
      newCount += 1;
    }

    // یک تاخیر کوچک بین پیام‌ها برای جلوگیری از rate-limit شدن توسط بله
    await sleep(700);
  }

  logger.info(`=== پایان چک. تعداد آگهی جدید ارسال‌شده: ${newCount} ===`);
}

async function main() {
  logger.info('ربات دیوار -> بله راه‌اندازی شد.');
  logger.info(`زمان‌بندی: ${config.cron.schedule}`);

  // یک بار همون لحظه‌ی استارت هم اجرا کن
  await runOnce().catch((err) => logger.error(`خطای غیرمنتظره در اجرای اولیه: ${err.stack || err.message}`));

  cron.schedule(config.cron.schedule, () => {
    runOnce().catch((err) => {
      logger.error(`خطای غیرمنتظره در اجرای زمان‌بندی‌شده: ${err.stack || err.message}`);
    });
  });
}

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled Rejection: ${reason && reason.stack ? reason.stack : reason}`);
});

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.stack || err.message}`);
});

main();
