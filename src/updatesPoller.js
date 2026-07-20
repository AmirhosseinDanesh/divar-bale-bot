const logger = require('./logger');
const { config } = require('./config');
const {
  getUpdates,
  deleteWebhook,
  sendMessage,
  tryEditCaption,
  tryEditText,
  answerCallbackQuery,
  buildCaption,
} = require('./baleClient');
const { getOffset, setOffset, getSeenAd, saveAdDetails, getAdDetails } = require('./db');
const { fetchPostDetails } = require('./divarPostClient');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


function buildDetailsText(seenAd, details) {
  const lines = [];

  if (seenAd && seenAd.title) {
    lines.push(`🏍 ${seenAd.title}`);
    lines.push('');
  }

  if (details.specs && details.specs.length) {
    details.specs.forEach((item) => lines.push(`${item.label}: ${item.value}`));
    lines.push('');
  }

  if (details.attributes && details.attributes.length) {
    details.attributes.forEach((item) => lines.push(`${item.label}: ${item.value}`));
    lines.push('');
  }

  if (details.description) {
    lines.push('📝 post description:');
    lines.push(details.description);
    lines.push('');
  }

  if (seenAd && seenAd.token) {
    lines.push(`🔗 https://divar.ir/v/${seenAd.token}`);
  }

  const text = lines.join('\n').trim();
  return text.length > 3900 ? `${text.slice(0, 3900)}…` : text;
}

async function handleCallbackQuery(callbackQuery) {
  const token = callbackQuery.data;
  const callbackId = callbackQuery.id || callbackQuery.callback_query_id;
  const messageFromCallback = callbackQuery.message || {};
  const chatId = messageFromCallback.chat ? messageFromCallback.chat.id : config.bale.chatId;
  const messageId = messageFromCallback.message_id;

  if (!token) {
    logger.warn('callback_query received without data (token); ignored.');
    return;
  }

  logger.info(`The full information button for the token=${token} post was clicked.`);

  if (callbackId) {
    answerCallbackQuery(callbackId).catch(() => {});
  }

  try {
    let details = getAdDetails(token);
    if (!details) {
      details = await fetchPostDetails(token);
      saveAdDetails(token, details);
    } else {
      logger.info(`post details token=${token} read from database cache.`);
    }

    const seenAd = getSeenAd(token);
    const text = buildDetailsText(seenAd, details);

    const targetChatId = seenAd ? seenAd.chat_id : chatId;
    const targetMessageId = seenAd ? seenAd.message_id : messageId;
    const messageType = seenAd ? seenAd.message_type : 'text';

    let edited = false;
    if (targetChatId && targetMessageId) {
      if (messageType === 'photo') {
        edited = await tryEditCaption(targetChatId, targetMessageId, text);
      } else {
        edited = await tryEditText(targetChatId, targetMessageId, text);
      }
    }

    if (!edited) {
      await sendMessage(targetChatId || chatId, text, targetMessageId || messageId);
    }
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`Error processing callback for token=${token}: ${details}`);
    await sendMessage(chatId, '⚠️ There was a problem retrieving the full details of this ad. Please try again later..');
  }
}

async function handleUpdate(update) {
  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
  }
}


async function startPolling() {
  await deleteWebhook();
  logger.info('The polling loop for glass buttons has started..');

  while (true) {
    try {
      const offset = getOffset();
      const updates = await getUpdates(offset, 30);

      for (const update of updates) {
        try {
          await handleUpdate(update);
        } catch (err) {
          logger.error(`Error processing an update: ${err.stack || err.message}`);
        } finally {
          setOffset(update.update_id + 1);
        }
      }
    } catch (err) {
      const details = err.response ? JSON.stringify(err.response.data) : err.message;
      logger.error(`Error in fetching post: ${details}`);
      await sleep(5000); 
    }
  }
}

module.exports = { startPolling };
