/* Pure RFC 5545 helpers for the 2027 holiday calendars. No DOM, no network. */
(function () {
  'use strict';

  var CRLF = '\r\n';
  var SEP = '/';
  var PENDING_LABEL = { en: 'pending', es: 'pendiente', pt: 'pendente' };

  function getData() {
    if (typeof HOLIDAYS !== 'undefined') {
      return HOLIDAYS;
    }
    if (typeof module !== 'undefined' && typeof require === 'function') {
      return require('./holidays-data.js');
    }
    return {};
  }

  function escapeText(text) {
    return String(text)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  /* UTF-8 length of one code point: 1, 2, 3 or 4 octets. */
  function octets(code) {
    if (code < 0x80) { return 1; }
    if (code < 0x800) { return 2; }
    if (code < 0x10000) { return 3; }
    return 4;
  }

  /* Fold a content line so no physical line exceeds 75 octets (UTF-8),
     never splitting a code point. Continuation lines start with one space,
     which counts as one octet. Lengths are computed by arithmetic on
     codePointAt; the pieces are cut with slice. */
  function foldLine(line) {
    var parts = [];
    var start = 0;
    var i = 0;
    var len = 0;
    while (i < line.length) {
      var code = line.codePointAt(i);
      var n = octets(code);
      if (len + n > 75) {
        parts.push((parts.length ? ' ' : '') + line.slice(start, i));
        start = i;
        len = 1;
      }
      len += n;
      i += code > 0xFFFF ? 2 : 1;
    }
    parts.push((parts.length ? ' ' : '') + line.slice(start));
    return parts.join(CRLF);
  }

  function compactDate(iso) {
    return iso.replace(/-/g, '');
  }

  function nextDay(iso) {
    var p = iso.split('-');
    var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + 1));
    var m = String(d.getUTCMonth() + 1);
    var day = String(d.getUTCDate());
    return d.getUTCFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }

  function holidayName(h, lang) {
    return lang === 'en' ? h.english_name : h.local_name;
  }

  function buildIcs(code, lang, data) {
    var all = data || getData();
    var c = all[code];
    if (!c) {
      throw new Error('Unknown country code: ' + code);
    }
    var stamp = compactDate(c.last_updated) + 'T000000Z';
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-' + SEP + SEP + 'Augeo' + SEP + SEP + 'Public holidays 2027' + SEP + SEP + 'EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + escapeText(c.name + ' 2027')
    ];
    c.holidays.forEach(function (h) {
      if (h.status !== 'confirmed') {
        return;
      }
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + h.date + '-' + code.toLowerCase() + '@augeo-holidays');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;VALUE=DATE:' + compactDate(h.date));
      lines.push('DTEND;VALUE=DATE:' + compactDate(nextDay(h.date)));
      lines.push('SUMMARY:' + escapeText(holidayName(h, lang)));
      lines.push('TRANSP:TRANSPARENT');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join(CRLF);
  }

  function textList(code, lang, data) {
    var all = data || getData();
    var c = all[code];
    if (!c) {
      throw new Error('Unknown country code: ' + code);
    }
    var label = PENDING_LABEL[lang] || PENDING_LABEL.en;
    return c.holidays.map(function (h) {
      var suffix = h.status === 'confirmed' ? '' : ' (' + label + ')';
      return h.date + '\t' + holidayName(h, lang) + suffix;
    }).join('\n');
  }

  function icsFileName(code, lang) {
    return 'holidays-2027-' + code.toLowerCase() + '-' + lang + '.ics';
  }

  var api = {
    buildIcs: buildIcs,
    textList: textList,
    icsFileName: icsFileName,
    escapeText: escapeText,
    foldLine: foldLine,
    nextDay: nextDay
  };

  if (typeof module !== 'undefined') { module.exports = api; }
  if (typeof window !== 'undefined') {
    window.AugeoIcs = api;
  }
}());
