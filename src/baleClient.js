const axios = require('axios');
const { config } = require('./config');
const logger = require('./logger');

const apiUrl = `${config.bale.apiBaseUrl}/${config.bale.botToken}`;

const DETAILS_BUTTON_TEXT = '📋 Full Details';

function buildCaption(listing) {
  const locationLine = [listing.cityPersian, listing.districtPersian, listing.address]
    .filter(Boolean)
    .join(' - ');

  return [
    `🏍 ${listing.title}`,
    `💰 ${listing.price}`,
    locationLine ? `📍 ${locationLine}` : null,
    `🔗 ${listing.link}`,
  ]
    .filter(Boolean)
    .join('\n');
}


function buildDetailsKeyboard(token) {
  return {
    inline_keyboard: [[{ text: DETAILS_BUTTON_TEXT, callback_data: token }]],
  };
}

async function sendListingToBale(listing) {
  const caption = buildCaption(listing);
  const replyMarkup = buildDetailsKeyboard(listing.token);

  if (listing.imageUrl) {
    try {
      const res = await axios.post(
        `${apiUrl}/sendPhoto`,
        {
          chat_id: config.bale.chatId,
          photo: listing.imageUrl,
          caption,
          reply_markup: replyMarkup,
        },
        { timeout: 15000 }
      );
      logger.info(`post successfully sent to bale. token=${listing.token}`);
      const msg = res.data && res.data.result;
      return {
        success: true,
        chatId: msg ? msg.chat.id : config.bale.chatId,
        messageId: msg ? msg.message_id : null,
        messageType: 'photo',
      };
    } catch (err) {
      const details = err.response ? JSON.stringify(err.response.data) : err.message;
      logger.error(`Error sending post photo to bale (token=${listing.token}): ${details}`);
      // اگر ارسال با عکس شکست خورد، به‌عنوان متن ساده امتحان کن
    }
  }

  try {
    const res = await axios.post(
      `${apiUrl}/sendMessage`,
      {
        chat_id: config.bale.chatId,
        text: caption,
        reply_markup: replyMarkup,
      },
      { timeout: 15000 }
    );
    logger.info(`posts (text version) successfully sent to bale. token=${listing.token}`);
    const msg = res.data && res.data.result;
    return {
      success: true,
      chatId: msg ? msg.chat.id : config.bale.chatId,
      messageId: msg ? msg.message_id : null,
      messageType: 'text',
    };
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`Sending the text version also failed. (token=${listing.token}): ${details}`);
    return { success: false };
  }
}

async function sendMessage(chatId, text, replyToMessageId) {
  try {
    await axios.post(
      `${apiUrl}/sendMessage`,
      {
        chat_id: chatId,
        text,
        ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
      },
      { timeout: 15000 }
    );
    return true;
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`Error sending message to chat_id=${chatId}: ${details}`);
    return false;
  }
}

/**
 * تلاش برای ویرایش کپشن یک پیام عکس. این متد در مستندات رسمی بله تایید نشده،
 * پس با احتیاط صدا زده می‌شه و در صورت شکست false برمی‌گردونه تا فراخوان fallback بزنه.
 */
async function tryEditCaption(chatId, messageId, caption, replyMarkup) {
  try {
    await axios.post(
      `${apiUrl}/editMessageCaption`,
      {
        chat_id: chatId,
        message_id: messageId,
        caption,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
      { timeout: 15000 }
    );
    logger.info(`Message caption message_id=${messageId} successfully edited.`);
    return true;
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.warn(`Could not edit message caption message_id=${messageId} (may not be supported): ${details}`);
    return false;
  }
}

async function tryEditText(chatId, messageId, text, replyMarkup) {
  try {
    await axios.post(
      `${apiUrl}/editMessageText`,
      {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
      { timeout: 15000 }
    );
    logger.info(`متن پیام message_id=${messageId} با موفقیت ویرایش شد.`);
    return true;
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.warn(`ویرایش متن پیام message_id=${messageId} ممکن نشد: ${details}`);
    return false;
  }
}

/**
 * بستن حالت لودینگ دکمه (مثل نمایش چک‌مارک کوتاه در تلگرام). غیرحیاتیه؛
 * اگر بله این متد رو نداشته باشه فقط لاگ debug می‌زنیم و ادامه می‌دیم.
 */
async function answerCallbackQuery(callbackQueryId) {
  try {
    await axios.post(
      `${apiUrl}/answerCallbackQuery`,
      { callback_query_id: callbackQueryId },
      { timeout: 10000 }
    );
  } catch (err) {
    logger.debug(`answerCallbackQuery پشتیبانی نشد یا خطا داد (بی‌اهمیت): ${err.message}`);
  }
}

/**
 * حذف webhook قبل از شروع polling (طبق توصیه مستندات، جلوی تداخل رو می‌گیره)
 */
async function deleteWebhook() {
  try {
    await axios.get(`${apiUrl}/deleteWebhook`, { timeout: 10000 });
    logger.info('وب‌هوک (در صورت وجود) حذف شد؛ حالت polling فعاله.');
  } catch (err) {
    logger.warn(`حذف وب‌هوک با خطا مواجه شد (قابل چشم‌پوشی): ${err.message}`);
  }
}

/**
 * دریافت آپدیت‌های جدید (long polling). offset باید یکی بیشتر از آخرین update_id پردازش‌شده باشه.
 */
async function getUpdates(offset, timeoutSeconds = 30) {
  const res = await axios.get(`${apiUrl}/getUpdates`, {
    params: { offset, timeout: timeoutSeconds },
    timeout: (timeoutSeconds + 10) * 1000,
  });
  return (res.data && res.data.result) || [];
}

module.exports = {
  sendListingToBale,
  sendMessage,
  tryEditCaption,
  tryEditText,
  answerCallbackQuery,
  deleteWebhook,
  getUpdates,
  buildCaption,
};