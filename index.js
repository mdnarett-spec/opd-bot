const TelegramBot = require('node-telegram-bot-api');
const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

// Bot Configuration
const TOKEN = '8612197466:AAHWbOa84PDdTDzLDu6_FSwN2g0zU9Rm6u8'; // @NTmac_opd_bot

// Google Sheets Configuration
const SPREADSHEET_ID = '19Zxgq8INVJb_aLOwOvkqIaLUTVH_n2DNkTCE94Z-LCs';

// Initialize Google Sheets
const credentials = require('./credentials.json');

const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});

const sheets = google.sheets({ version: 'v4', auth });

// Get first sheet name
async function getSheetName() {
  try {
    const res = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_ID,
    });
    return res.data.sheets[0].properties.title;
  } catch (err) {
    console.error('Error getting sheet name:', err);
    return 'Responses';
  }
}

// Initialize Bot
const bot = new TelegramBot(TOKEN, { polling: true });

// Conversation states
const STATES = {
  NONE: 'none',
  ADD_PHONE: 'add_phone',
  ADD_NAME: 'add_name',
  ADD_LASTNAME: 'add_lastname',
  ADD_MEDICINE: 'add_medicine',
  ADD_PRICE: 'add_price',
};

const conversations = {};

// Helper: Get all patients from Google Sheets
async function getPatients() {
  const sheetName = await getSheetName();
  try {
    // Column A: โทรศัพท์, B: ชื่อ, D: นามสกุล, E: ยา, F: ราคา, L: วันที่มาตรวจ
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${sheetName}!A:L`,
    });
    
    const rows = res.data.values || [];
    // Skip header row
    return rows.slice(1).reverse(); // Most recent first
  } catch (err) {
    console.error('Error getting patients:', err);
    return [];
  }
}

// Helper: Add patient to Google Sheets
async function addPatient(phone, name, lastname, medicine, price) {
  const sheetName = await getSheetName();
  try {
    // Column A: โทรศัพท์, B: ชื่อ, D: นามสกุล, E: ยา, F: ราคา, L: วันที่
    const timestamp = new Date().toLocaleString('th-TH');
    const res = await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${sheetName}!A:L`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[phone, name, '', lastname, medicine, price, '', '', '', '', '', timestamp]],
      },
    });
    return true;
  } catch (err) {
    console.error('Error adding patient:', err);
    return false;
  }
}

// Helper: Search patients
async function searchPatients(query) {
  const patients = await getPatients();
  const lowerQuery = query.toLowerCase();
  
  return patients.filter(p => 
    (p[1] && p[1].toLowerCase().includes(lowerQuery)) || // name
    (p[0] && p[0].includes(query)) // phone
  );
}

// Keyboard: Main menu
function getMainKeyboard() {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: '📋 บันทึกผู้ป่วยใหม่', callback_data: 'menu_add' }],
        [{ text: '📜 รายชื่อล่าสุด', callback_data: 'menu_list' }],
        [{ text: '🔍 ค้นหา', callback_data: 'menu_search' }],
      ],
    },
  };
}

// Keyboard: Cancel
function getCancelKeyboard() {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: '❌ ยกเลิก', callback_data: 'cancel' }],
      ],
    },
  };
}

// Show main menu
function showMainMenu(chatId, text = null) {
  clearConversation(chatId);
  const message = text || `🏥 *คลินิก Naret ENT*\n\nเลือกเมนู:`;
  
  bot.sendMessage(chatId, message, {
    parse_mode: 'Markdown',
    ...getMainKeyboard(),
  });
}

// Clear conversation
function clearConversation(chatId) {
  delete conversations[chatId];
}

// Start add patient flow
function startAddPatient(chatId) {
  conversations[chatId] = {
    state: STATES.ADD_PHONE,
    data: {},
  };
  
  bot.sendMessage(
    chatId,
    `📋 *บันทึกผู้ป่วยใหม่*\n\n` + `📱 *ขั้นตอนที่ 1/4*\n` + `กรุณากรอกเบอร์โทร:`,
    { parse_mode: 'Markdown', ...getCancelKeyboard() }
  );
}

// Continue add patient flow
async function continueAddPatient(chatId, text) {
  const conv = conversations[chatId];
  if (!conv) return;

  switch (conv.state) {
    case STATES.ADD_PHONE:
      conv.data.phone = text.trim();
      conv.state = STATES.ADD_NAME;
      
      bot.sendMessage(
        chatId,
        `📋 *บันทึกผู้ป่วยใหม่*\n\n` + 
        `📱 เบอร์: ${conv.data.phone}\n\n` +
        `👤 *ขั้นตอนที่ 2/5*\n` + 
        `กรุณากรอกชื่อ:`,
        { parse_mode: 'Markdown', ...getCancelKeyboard() }
      );
      break;

    case STATES.ADD_NAME:
      conv.data.name = text.trim();
      conv.state = STATES.ADD_LASTNAME;
      
      bot.sendMessage(
        chatId,
        `📋 *บันทึกผู้ป่วยใหม่*\n\n` + 
        `📱 เบอร์: ${conv.data.phone}\n` +
        `👤 ชื่อ: ${conv.data.name}\n\n` +
        `📛 *ขั้นตอนที่ 3/5*\n` + 
        `กรุณากรอกนามสกุล:`,
        { parse_mode: 'Markdown', ...getCancelKeyboard() }
      );
      break;

    case STATES.ADD_LASTNAME:
      conv.data.lastname = text.trim();
      conv.state = STATES.ADD_MEDICINE;
      
      bot.sendMessage(
        chatId,
        `📋 *บันทึกผู้ป่วยใหม่*\n\n` + 
        `📱 เบอร์: ${conv.data.phone}\n` +
        `👤 ชื่อ: ${conv.data.name} ${conv.data.lastname}\n\n` +
        `💊 *ขั้นตอนที่ 4/5*\n` + 
        `กรุณากรอกยาที่จ่าย:`,
        { parse_mode: 'Markdown', ...getCancelKeyboard() }
      );
      break;

    case STATES.ADD_MEDICINE:
      conv.data.medicine = text.trim();
      conv.state = STATES.ADD_PRICE;
      
      bot.sendMessage(
        chatId,
        `📋 *บันทึกผู้ป่วยใหม่*\n\n` + 
        `📱 เบอร์: ${conv.data.phone}\n` +
        `👤 ชื่อ: ${conv.data.name} ${conv.data.lastname}\n` +
        `💊 ยา: ${conv.data.medicine}\n\n` +
        `💰 *ขั้นตอนที่ 5/5*\n` + 
        `กรุณากรอกราคา:`,
        { parse_mode: 'Markdown', ...getCancelKeyboard() }
      );
      break;

    case STATES.ADD_PRICE:
      conv.data.price = text.trim();
      
      // Save to Google Sheets
      const success = await addPatient(
        conv.data.phone,
        conv.data.name,
        conv.data.lastname,
        conv.data.medicine,
        conv.data.price
      );

      if (success) {
        bot.sendMessage(
          chatId,
          `✅ *บันทึกสำเร็จ!*\n\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📱 เบอร์: ${conv.data.phone}\n` +
          `👤 ชื่อ: ${conv.data.name} ${conv.data.lastname}\n` +
          `💊 ยา: ${conv.data.medicine}\n` +
          `💰 ราคา: ${conv.data.price}\n` +
          `━━━━━━━━━━━━━━━━━━━━`,
          { parse_mode: 'Markdown', ...getMainKeyboard() }
        );
      } else {
        bot.sendMessage(
          chatId,
          `❌ เกิดข้อผิดพลาด กรุณาลองใหม่`,
          getMainKeyboard()
        );
      }
      
      clearConversation(chatId);
      break;
  }
}

// Show recent patients
async function showRecentPatients(chatId) {
  const patients = await getPatients();
  
  let message = `📜 *รายชื่อล่าสุด*\n\n`;
  
  if (patients.length === 0) {
    message += `❌ ไม่มีข้อมูล`;
  } else {
    // Show top 10
    // Column A: โทรศัพท์, B: ชื่อ, D: นามสกุล, E: ยา, F: ราคา, L: วันที่
    patients.slice(0, 10).forEach((p, i) => {
      const phone = p[0] || '-';
      const firstName = p[1] || '-';
      const lastName = p[3] || '-';
      const medicine = p[4] || '-';
      const price = p[5] || '-';
      const date = p[11] || '';
      
      message += `━━━ ${i + 1} ━━━\n`;
      message += `📱 โทร: ${phone}\n`;
      message += `👤 ชื่อ: ${firstName} ${lastName}\n`;
      message += `💊 ยา: ${medicine}\n`;
      message += `💰 ราคา: ${price}\n`;
      if (date) message += `📅 วันที่: ${date}\n`;
      message += `\n`;
    });
  }
  
  bot.sendMessage(chatId, message, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [[{ text: '🔙 กลับ', callback_data: 'back_main' }]],
    },
  });
}

// Search patients
async function searchPatientsHandler(chatId, query) {
  const patients = await searchPatients(query);
  
  let message = `🔍 *ผลการค้นหา: "${query}"*\n\n`;
  
  if (patients.length === 0) {
    message += `❌ ไม่พบข้อมูล`;
  } else {
    // Column A: โทรศัพท์, B: ชื่อ, D: นามสกุล, E: ยา, F: ราคา, L: วันที่
    patients.slice(0, 10).forEach((p, i) => {
      const phone = p[0] || '-';
      const firstName = p[1] || '-';
      const lastName = p[3] || '-';
      const medicine = p[4] || '-';
      const price = p[5] || '-';
      
      message += `━━━ ${i + 1} ━━━\n`;
      message += `📱 โทร: ${phone}\n`;
      message += `👤 ชื่อ: ${firstName} ${lastName}\n`;
      message += `💊 ยา: ${medicine}\n`;
      message += `💰 ราคา: ${price}\n\n`;
    });
  }
  
  bot.sendMessage(chatId, message, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [[{ text: '🔙 กลับ', callback_data: 'back_main' }]],
    },
  });
}

// Handle commands
bot.onText(/\/start/, (msg) => {
  showMainMenu(msg.chat.id);
});

// Handle callbacks
bot.on('callback_query', async (callbackQuery) => {
  const chatId = callbackQuery.message.chat.id;
  const data = callbackQuery.data;
  
  bot.answerCallbackQuery(callbackQuery.id);

  switch (data) {
    case 'back_main':
    case 'menu_main':
      showMainMenu(chatId);
      break;
      
    case 'menu_add':
      startAddPatient(chatId);
      break;
      
    case 'menu_list':
      await showRecentPatients(chatId);
      break;
      
    case 'menu_search':
      conversations[chatId] = { state: 'search', data: {} };
      bot.sendMessage(
        chatId,
        `🔍 *ค้นหาผู้ป่วย*\n\n` + `กรุณากรอกชื่อหรือเบอร์โทร:`,
        { parse_mode: 'Markdown', ...getCancelKeyboard() }
      );
      break;
      
    case 'cancel':
      clearConversation(chatId);
      showMainMenu(chatId, `❌ ยกเลิกแล้ว`);
      break;
  }
});

// Handle messages
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  
  if (!text || text.startsWith('/')) return;
  
  const conv = conversations[chatId];
  
  if (conv) {
    if (conv.state === 'search') {
      await searchPatientsHandler(chatId, text);
      clearConversation(chatId);
    } else {
      await continueAddPatient(chatId, text);
    }
  }
});

console.log('🏥 OPD Bot Started!');
console.log('Bot: @NTmac_opd_bot');
