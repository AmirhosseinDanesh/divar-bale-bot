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

/**
 * تبدیل جزئیات استخراج‌شده از صفحه آگهی به یک متن خوانا برای ارسال/ویرایش در بله (انگلیسی)
 */
function buildDetailsText(seenAd, details) {
  const lines = [];

  if (seenAd && seenAd.title) {
    lines.push(`🏍 ${seenAd.title}`);
    lines.push('');
  }

  const hasSpecs = details.specs && details.specs.length > 0;
  const hasAttributes = details.attributes && details.attributes.length > 0;

  if (hasSpecs) {
    details.specs.forEach((item) => lines.push(`${item.label}: ${item.value}`));
    lines.push('');
  }

  if (hasAttributes) {
    details.attributes.forEach((item) => lines.push(`${item.label}: ${item.value}`));
    lines.push('');
  }

  // اگه هیچ‌کدوم از منابع بالا چیزی نداشتن (مثلا آگهی حذف/فروخته شده یا دیوار ساختار صفحه
  // رو تغییر داده)، به‌جای پیام خالی، صریح توضیح بده که چرا اطلاعات بیشتری نیست
  if (!hasSpecs && !hasAttributes) {
    lines.push("❗️ Couldn't extract more details for this ad.");
    lines.push('It may have been removed/sold, or Divar changed its page structure.');
    lines.push('Open the link below to see the full listing:');
    lines.push('');
  }

  if (seenAd && seenAd.token) {
    lines.push(`🔗 https://divar.ir/v/${seenAd.token}`);
  }

  return lines.join('\n').trim();
}

/**
 * بریدن متن با یک سقف طول مشخص (کپشن عکس در بله/تلگرام محدودیت کوتاه‌تری نسبت
 * به پیام متنی داره؛ برای همین باید سقف‌های متفاوتی استفاده بشه)
 */
function truncate(text, maxLength) {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}…`;
}

const CAPTION_MAX_LENGTH = 1000; // محدودیت واقعی کپشن معمولاً ۱۰۲۴ کاراکتره؛ کمی محافظه‌کارانه‌تر می‌گیریم
const TEXT_MAX_LENGTH = 3900; // محدودیت واقعی پیام متنی معمولاً ۴۰۹۶ کاراکتره

/**
 * وقتی کاربر روی دکمه «اطلاعات کامل آگهی» کلیک می‌کنه صدا زده می‌شه
 */
async function handleCallbackQuery(callbackQuery) {
  const token = callbackQuery.data;
  const callbackId = callbackQuery.id || callbackQuery.callback_query_id;
  const messageFromCallback = callbackQuery.message || {};
  const chatId = messageFromCallback.chat ? messageFromCallback.chat.id : config.bale.chatId;
  const messageId = messageFromCallback.message_id;

  if (!token) {
    logger.warn('callback_query بدون data (token) دریافت شد؛ نادیده گرفته شد.');
    return;
  }

  logger.info(`دکمه اطلاعات کامل برای آگهی token=${token} کلیک شد.`);

  if (callbackId) {
    answerCallbackQuery(callbackId).catch(() => {});
  }

  try {
    let details = getAdDetails(token);
    let fromCache = !!details;
    if (!details) {
      details = await fetchPostDetails(token);

      const isEmpty = (!details.specs || details.specs.length === 0) && (!details.attributes || details.attributes.length === 0);

      if (isEmpty) {
        // احتمالاً آگهی حذف/فروخته شده یا دیوار ساختار صفحه رو تغییر داده؛ این حالت رو کش نمی‌کنیم
        // تا اگه بار بعد کاربر دوباره کلیک زد، یک بار دیگه امتحان بشه (شاید موقتی بوده)
        logger.warn(
          `فچ جزئیات آگهی token=${token} چیزی برنگردوند (specs/attributes/description همه خالی). ممکنه آگهی حذف شده یا ساختار صفحه دیوار عوض شده باشه.`
        );
      } else {
        saveAdDetails(token, details);
      }
    } else {
      logger.info(`جزئیات آگهی token=${token} از کش دیتابیس خونده شد.`);
    }

    const seenAd = getSeenAd(token);
    const fullText = buildDetailsText(seenAd, details);

    const targetChatId = (seenAd && seenAd.chat_id) || chatId;
    const targetMessageId = (seenAd && seenAd.message_id) || messageId;
    const messageType = (seenAd && seenAd.message_type) || 'text';

    let edited = false;
    if (targetChatId && targetMessageId) {
      if (messageType === 'photo') {
        edited = await tryEditCaption(targetChatId, targetMessageId, truncate(fullText, CAPTION_MAX_LENGTH));
      } else {
        edited = await tryEditText(targetChatId, targetMessageId, truncate(fullText, TEXT_MAX_LENGTH));
      }
    }

    if (!edited) {
      // اگر ویرایش پیام اصلی (مثلا به‌خاطر عدم پشتیبانی ادیت کپشن عکس، یا محدودیت طول کپشن) ممکن نبود،
      // به‌جاش یک پیام جدید حاوی جزئیات کامل ارسال می‌کنیم (این حالت سقف بلندتری داره)
      await sendMessage(targetChatId || chatId, truncate(fullText, TEXT_MAX_LENGTH), targetMessageId || messageId);
    }
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`خطا در پردازش callback برای token=${token}: ${details}`);
    await sendMessage(chatId, '⚠️ Something went wrong while fetching this ad\'s details. Please try again later.');
  }
}

async function handleUpdate(update) {
  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
  }
  // در آینده در صورت نیاز می‌شه اینجا message یا edited_message رو هم هندل کرد
}

/**
 * حلقه‌ی long-polling برای دریافت آپدیت‌ها از بله. تا وقتی برنامه در حال اجراست ادامه پیدا می‌کنه.
 */
async function startPolling() {
  await deleteWebhook();
  logger.info('حلقه دریافت آپدیت‌ها (polling) برای دکمه‌های شیشه‌ای شروع شد.');

  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const offset = getOffset();
      const updates = await getUpdates(offset, 30);

      for (const update of updates) {
        try {
          await handleUpdate(update);
        } catch (err) {
          logger.error(`خطا در پردازش یک آپدیت: ${err.stack || err.message}`);
        } finally {
          setOffset(update.update_id + 1);
        }
      }
    } catch (err) {
      const details = err.response ? JSON.stringify(err.response.data) : err.message;
      logger.error(`خطا در دریافت آپدیت‌ها از بله: ${details}`);
      await sleep(5000); // برای جلوگیری از spam کردن سرور در صورت خطای پیوسته
    }
  }
}

module.exports = { startPolling };