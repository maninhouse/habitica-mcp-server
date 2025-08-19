// Enhanced i18n helper for Habitica MCP Server
const DEFAULT_LANG = 'en';
let currentLang = DEFAULT_LANG;

export function setLanguage(lang) {
  currentLang = (lang || '').toLowerCase();
}

export function getLanguage() {
  return currentLang;
}

export function t(en, zh_cn, zh_tw) {
  // Handle backward compatibility - if only 2 parameters, treat second as zh_cn
  if (zh_tw === undefined) {
    return currentLang.startsWith('zh') ? zh_cn : en;
  }
  
  // Full three-language support with fallback
  if (currentLang === 'zh-tw' || currentLang.startsWith('zh_tw') || currentLang.startsWith('zh-hant')) {
    return zh_tw || zh_cn || en;
  } else if (currentLang === 'zh-cn' || currentLang.startsWith('zh_cn') || currentLang.startsWith('zh-hans') || currentLang.startsWith('zh')) {
    return zh_cn || en;
  }
  
  return en;
} 