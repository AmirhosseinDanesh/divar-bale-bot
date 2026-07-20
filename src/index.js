const cron = require('node-cron');
const { config } = require('./config');
const logger = require('./logger');
const { fetchDivarListings, parseListing } = require('./divarClient');
const { sendListingToBale } = require('./baleClient');
const { hasBeenSent, markAsSent } = require('./db');
const { startPolling } = require('./updatesPoller');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runOnce() {
  logger.info('=== Start checking new posts ===');

  let widgets;
  try {
    widgets = await fetchDivarListings();
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`Error in fetching posts: ${details}`);
    return;
  }

  let newCount = 0;

  for (const widget of widgets) {
    let listing;
    try {
      listing = parseListing(widget);
    } catch (err) {
      logger.error(`Error in parsing post: ${err.message}`);
      continue;
    }

    if (!listing) {
      logger.warn('igonre item without token');
      continue;
    }

    if (hasBeenSent(listing.token)) {
      continue; 
    }

    const result = await sendListingToBale(listing);
    if (result.success) {
      markAsSent(listing.token, listing.title, result.chatId, result.messageId, result.messageType);
      newCount += 1;
    }

    await sleep(700);
  }

  logger.info(`=== End , numbers of post sent: ${newCount} ===`);
}

async function main() {
  logger.info('Divar bot start!');
  logger.info(`Schedule checking: ${config.cron.schedule}`);

  await runOnce().catch((err) => logger.error(`Exeption Error in start: ${err.stack || err.message}`));

  cron.schedule(config.cron.schedule, () => {
    runOnce().catch((err) => {
      logger.error(`Exeption Error in Schaulding : ${err.stack || err.message}`);
    });
  });

  startPolling().catch((err) => {
    logger.error(`The polling loop stopped with an unexpected error.: ${err.stack || err.message}`);
  });
}

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled Rejection: ${reason && reason.stack ? reason.stack : reason}`);
});

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.stack || err.message}`);
});

main();
