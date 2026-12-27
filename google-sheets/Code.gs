const SPREADSHEET_ID = "1GmxMQvb2STsKMnAILrX5ZVLXZKQ0TMjo5A0p5gOL7Z8";
const SHEET_NAME = "Inquiries";
const SHARED_TOKEN = "WPPOEizm5spHKQI4FY5Lddxl7Mc5LWrNIPylJvsldWA=";

const VALID_SERVICES = new Set([
  "Website or web app",
  "iOS or mobile app",
  "AI video Generation",
  "Video editing",
  "UI/UX design for a product",
]);

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeCell(value) {
  const text = String(value == null ? "" : value).trim();
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function doPost(event) {
  try {
    const data = JSON.parse(event.postData.contents);
    if (data.token !== SHARED_TOKEN || SHARED_TOKEN === "REPLACE_WITH_A_RANDOM_SECRET") {
      return jsonResponse({ success: false, message: "Unauthorized submission." });
    }

    if (typeof data.website === "string" && data.website.trim()) {
      return jsonResponse({ success: false, message: "Inquiry could not be accepted." });
    }

    const name = typeof data.name === "string" ? data.name.trim() : "";
    const email = typeof data.email === "string" ? data.email.trim() : "";
    const message = typeof data.message === "string" ? data.message.trim() : "";
    const services = data.services;

    if (
      !name || name.length > 120 ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !message || message.length > 5000 ||
      !Array.isArray(services) || services.length < 1 || services.length > VALID_SERVICES.size ||
      services.some(function (service) { return !VALID_SERVICES.has(service); })
    ) {
      return jsonResponse({ success: false, message: "Please check the inquiry fields and try again." });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
      let sheet = spreadsheet.getSheetByName(SHEET_NAME);
      if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);

      if (sheet.getLastRow() === 0) {
        sheet.appendRow(["Timestamp", "Name", "Email", "Services", "Project", "Site"]);
      }

      sheet.appendRow([
        new Date(),
        safeCell(name),
        safeCell(email),
        safeCell(services.join(", ")),
        safeCell(message),
        safeCell(data.source || ""),
      ]);
    } finally {
      lock.releaseLock();
    }

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("Could not save portfolio inquiry", error);
    return jsonResponse({ success: false, message: "The inquiry could not be saved to the sheet." });
  }
}
