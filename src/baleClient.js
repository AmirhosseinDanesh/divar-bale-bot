const axios = require('axios');
const { config } = require('./config');
const logger = require('./logger');

const apiUrl = `${config.bale.apiBaseUrl}/${config.bale.botToken}`;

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


async function sendListingToBale(listing) {
  const caption = buildCaption(listing);

  try {
    if (listing.imageUrl) {
      await axios.post(
        `${apiUrl}/sendPhoto`,
        {
          chat_id: config.bale.chatId,
          photo: listing.imageUrl,
          caption,
        },
        { timeout: 15000 }
      );
    } else {
      await axios.post(
        `${apiUrl}/sendMessage`,
        {
          chat_id: config.bale.chatId,
          text: caption,
        },
        { timeout: 15000 }
      );
    }
    logger.info(`آگهی با موفقیت به بله ارسال شد. token=${listing.token}`);
    return true;
  } catch (err) {
    const details = err.response ? JSON.stringify(err.response.data) : err.message;
    logger.error(`خطا در ارسال آگهی به بله (token=${listing.token}): ${details}`);

    if (listing.imageUrl) {
      try {
        await axios.post(
          `${apiUrl}/sendMessage`,
          { chat_id: config.bale.chatId, text: caption },
          { timeout: 15000 }
        );
        logger.warn(`ارسال با عکس شکست خورد، اما نسخه متنی برای token=${listing.token} ارسال شد.`);
        return true;
      } catch (err2) {
        logger.error(`ارسال نسخه متنی هم شکست خورد (token=${listing.token}): ${err2.message}`);
      }
    }
    return false;
  }
}

module.exports = { sendListingToBale };
