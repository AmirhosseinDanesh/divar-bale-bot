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
  logger.info('=== Start checking for new posts ===');

  let widgets;
  try {
    widgets = await fetchDivarListings();
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`An error occurred while retrieving the list of posts from Divar: ${details}`);
    return;
  }

  let newCount = 0;

  for (const widget of widgets) {
    let listing;
    try {
      listing = parseListing(widget);
    } catch (err) {
      logger.error(`Error parsing an post: ${err.message}`);
      continue;
    }

    if (!listing) {
      logger.warn('An item without a token was ignored..');
      continue;
    }

    if (hasBeenSent(listing.token)) {
      continue;
    }

    const success = await sendListingToBale(listing);
    if (success) {
      markAsSent(listing.token, listing.title);
      newCount += 1;
    }

    await sleep(700);
  }

  logger.info(`=== End of check. Number of new ads submitted: ${newCount} ===`);
}

async function main() {
  logger.info('Divar Robot -> Bale, it was launched..');
  logger.info(`Scheduling: ${config.cron.schedule}`);

  // یک بار همون لحظه‌ی استارت هم اجرا کن
  await runOnce().catch((err) => logger.error(`Unexpected error in initial execution: ${err.stack || err.message}`));

  cron.schedule(config.cron.schedule, () => {
    runOnce().catch((err) => {
      logger.error(`Unexpected error in scheduled execution: ${err.stack || err.message}`);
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
