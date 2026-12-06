/* lunar.js — 农历 / 节气 / 节日（零依赖，覆盖 1900–2100） */
import { holidayInfo } from './holidays.js';

/* 每年一个 20 位整数：低 4 位 = 闰月月份（0 无闰月），
 * 中间 12 位 = 1–12 月大小（1 大月 30 天 / 0 小月 29 天），
 * 第 17 位 = 闰月大小（1 大月 30 天 / 0 小月 29 天）。 */
const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900-1909
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910-1919
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920-1929
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930-1939
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940-1949
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950-1959
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960-1969
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970-1979
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980-1989
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0, // 1990-1999
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000-2009
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010-2019
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020-2029
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030-2039
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040-2049
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, // 2050-2059
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060-2069
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070-2079
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080-2089
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252, // 2090-2099
  0x0d520 // 2100
];

const MONTH_NAMES = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
const DAY_NAMES = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
];

const leapMonth = y => LUNAR_INFO[y - 1900] & 0xf;
const leapDays = y => (leapMonth(y) ? ((LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29) : 0);
const monthDays = (y, m) => ((LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29);
const yearDays = y => {
  let sum = 348;
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += (LUNAR_INFO[y - 1900] & i) ? 1 : 0;
  return sum + leapDays(y);
};

/** 公历 Date → 农历 { year, month, day, isLeap, monthName, dayName } */
export function solarToLunar(date) {
  let offset = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1900, 0, 31)) / 86400000);
  let y = 1900;
  for (; y < 2101 && offset > 0; y++) offset -= yearDays(y);
  if (offset < 0) { y--; offset += yearDays(y); }

  const leap = leapMonth(y);
  let isLeap = false;
  let m = 1;
  let temp = 0;
  for (; m < 13 && offset > 0; m++) {
    if (leap > 0 && m === leap + 1 && !isLeap) { m--; isLeap = true; temp = leapDays(y); }
    else temp = monthDays(y, m);
    if (isLeap && m === leap + 1) isLeap = false;
    offset -= temp;
  }
  if (offset === 0 && leap > 0 && m === leap + 1) {
    if (isLeap) isLeap = false;
    else { isLeap = true; m--; }
  }
  if (offset < 0) { offset += temp; m--; }

  return {
    year: y,
    month: m,
    day: offset + 1,
    isLeap,
    monthName: `${isLeap ? '闰' : ''}${MONTH_NAMES[m - 1]}月`,
    dayName: DAY_NAMES[offset]
  };
}

/* ---------- 二十四节气 ---------- */
const TERM_INFO = [
  0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551, 218072, 240693,
  263343, 285989, 308563, 331033, 353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758
];
const TERMS = [
  '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'
];
const termDay = (y, n) => new Date(
  31556925974.7 * (y - 1900) + TERM_INFO[n] * 60000 + Date.UTC(1900, 0, 6, 2, 5)
).getUTCDate();

/** 公历某天是不是节气，是则返回节气名 */
export function solarTermName(date) {
  const y = date.getFullYear(), m = date.getMonth(), d = date.getDate();
  const n = m * 2;
  if (termDay(y, n) === d) return TERMS[n];
  if (termDay(y, n + 1) === d) return TERMS[n + 1];
  return '';
}

/* ---------- 节日 ---------- */
const SOLAR_HOLIDAYS = {
  '1-1': '元旦',
  '2-14': '情人节',
  '3-8': '妇女节',
  '3-12': '植树节',
  '5-1': '劳动节',
  '5-4': '青年节',
  '6-1': '儿童节',
  '7-1': '建党节',
  '8-1': '建军节',
  '9-10': '教师节',
  '10-1': '国庆节',
  '12-25': '圣诞节'
};
const LUNAR_HOLIDAYS = {
  '1-1': '春节',
  '1-15': '元宵',
  '2-2': '龙抬头',
  '5-5': '端午',
  '7-7': '七夕',
  '7-15': '中元',
  '8-15': '中秋',
  '9-9': '重阳',
  '12-8': '腊八',
  '12-23': '小年'
};

const badgeCache = new Map();
const keyOf = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** 某天的节日名（公历节日 + 农历节日 + 除夕），没有则空串 */
export function holidayName(date, lunar = solarToLunar(date)) {
  const solar = SOLAR_HOLIDAYS[`${date.getMonth() + 1}-${date.getDate()}`];
  if (!lunar.isLeap) {
    const lk = `${lunar.month}-${lunar.day}`;
    if (LUNAR_HOLIDAYS[lk]) return LUNAR_HOLIDAYS[lk];
    // 腊月最后一天 = 除夕（看明天是不是正月初一）
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const nl = solarToLunar(next);
    if (nl.month === 1 && nl.day === 1 && !nl.isLeap) return '除夕';
  }
  return solar || '';
}

/**
 * 日历格子下方的一行小字：
 * 节日 / 节气优先，其次是农历日；农历初一显示月份。
 * rest 为法定节假日状态：off 放假 / work 调休上班 / '' 普通日子。
 * @returns {{ text: string, fest: boolean, rest: string, restName: string, lunar: object }}
 */
export function dayBadge(date) {
  const key = keyOf(date);
  const hit = badgeCache.get(key);
  if (hit) return hit;

  const lunar = solarToLunar(date);
  const holiday = holidayName(date, lunar);
  const term = solarTermName(date);
  let text, fest = true;
  if (holiday) text = holiday;
  else if (term) text = term;
  else if (lunar.day === 1) text = lunar.monthName;
  else { text = lunar.dayName; fest = false; }

  const rest = holidayInfo(date);
  const out = { text, fest, rest: rest ? rest.type : '', restName: rest ? rest.name : '', lunar };
  if (badgeCache.size > 800) badgeCache.clear();
  badgeCache.set(key, out);
  return out;
}
