// Mock mínimo do runtime Google Apps Script para os testes Node/Jest
global.Logger       = { log: () => {} };
global.Utilities    = { getUuid: () => 'test-uuid-1234', formatDate: (d) => d.toISOString() };
global.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null }) };
global.SpreadsheetApp    = {};
global.HtmlService       = {};
global.MailApp           = { sendEmail: () => {} };
