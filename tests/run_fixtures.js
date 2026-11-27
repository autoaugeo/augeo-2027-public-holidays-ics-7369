'use strict';
const assert = require('node:assert');
const HOLIDAYS = require('../src/holidays-data.js');
const ics = require('../src/ics.js');

const EXPECTED = ['US', 'GB', 'MX', 'AR', 'CO', 'CL', 'PE', 'ES', 'BR', 'PT'];
const CONFIRMED = { US: 11, GB: 8, MX: 7, AR: 16, CO: 18, CL: 16, PE: 15, ES: 4, BR: 10, PT: 13 };
let checks = 0;

function check(name, fn) {
  try {
    fn();
    checks += 1;
  } catch (err) {
    console.error('FAIL ' + name + ': ' + err.message);
    process.exitCode = 1;
  }
}

function unfold(text) {
  return text.replace(/\r\n /g, '');
}

function prop(lines, key) {
  return lines.filter((l) => l.startsWith(key + ':') || l.startsWith(key + ';'));
}

check('dataset has the 10 countries', () => {
  assert.deepStrictEqual(Object.keys(HOLIDAYS).sort(), EXPECTED.slice().sort());
});

check('confirmed counts per country match the README', () => {
  for (const code of EXPECTED) {
    const n = HOLIDAYS[code].holidays.filter((h) => h.status === 'confirmed').length;
    assert.strictEqual(n, CONFIRMED[code], code);
  }
});

for (const code of EXPECTED) {
  const country = HOLIDAYS[code];
  const confirmed = country.holidays.filter((h) => h.status === 'confirmed');
  const langs = country.language === 'en' ? ['en'] : [country.language, 'en'];

  for (const lang of langs) {
    const tag = code + '/' + lang;
    const text = ics.buildIcs(code, lang);

    check(tag + ' begins and ends as a VCALENDAR', () => {
      assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
      assert.ok(text.endsWith('END:VCALENDAR'));
      assert.ok(text.includes('\r\nVERSION:2.0\r\n'));
      assert.ok(text.includes('\r\nPRODID:'));
    });

    check(tag + ' uses CRLF only', () => {
      const stripped = text.replace(/\r\n/g, '');
      assert.ok(!stripped.includes('\r') && !stripped.includes('\n'));
    });

    check(tag + ' has no line over 75 octets', () => {
      for (const line of text.split('\r\n')) {
        assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'long line: ' + line);
      }
    });

    const lines = unfold(text).split('\r\n');

    check(tag + ' has one VEVENT per confirmed holiday', () => {
      assert.strictEqual(lines.filter((l) => l === 'BEGIN:VEVENT').length, confirmed.length);
      assert.strictEqual(lines.filter((l) => l === 'END:VEVENT').length, confirmed.length);
    });

    check(tag + ' excludes pending dates', () => {
      for (const h of country.holidays.filter((x) => x.status !== 'confirmed')) {
        assert.ok(!text.includes('DTSTART;VALUE=DATE:' + h.date.replace(/-/g, '')));
      }
    });

    check(tag + ' has unique stable UIDs', () => {
      const uids = prop(lines, 'UID').map((l) => l.slice(4));
      assert.strictEqual(new Set(uids).size, confirmed.length);
      for (const h of confirmed) {
        assert.ok(uids.includes(h.date + '-' + code.toLowerCase() + '@augeo-holidays'));
      }
    });

    check(tag + ' DTEND is DTSTART plus one day, all-day, transparent', () => {
      const starts = prop(lines, 'DTSTART');
      const ends = prop(lines, 'DTEND');
      assert.strictEqual(starts.length, confirmed.length);
      assert.strictEqual(ends.length, confirmed.length);
      starts.forEach((s, i) => {
        assert.ok(s.startsWith('DTSTART;VALUE=DATE:'));
        assert.ok(ends[i].startsWith('DTEND;VALUE=DATE:'));
        const a = s.split(':')[1];
        const b = ends[i].split(':')[1];
        const start = Date.UTC(+a.slice(0, 4), +a.slice(4, 6) - 1, +a.slice(6, 8));
        const end = Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8));
        assert.strictEqual(end - start, 86400000);
      });
      assert.strictEqual(prop(lines, 'TRANSP').length, confirmed.length);
      assert.strictEqual(prop(lines, 'DTSTAMP').length, confirmed.length);
      assert.strictEqual(prop(lines, 'SUMMARY').length, confirmed.length);
    });
  }
}

check('comma in a name is escaped (US, Martin Luther King, Jr.)', () => {
  const text = unfold(ics.buildIcs('US', 'es'));
  assert.ok(text.includes('SUMMARY:Birthday of Martin Luther King\\, Jr.'));
});

check('semicolon and comma are escaped in a synthetic name', () => {
  const data = {
    XX: {
      code: 'XX', name: 'Test; Land, Inc', language: 'en', last_updated: '2026-10-12',
      holidays: [{ date: '2027-12-31', local_name: 'A; B, C', english_name: 'A; B, C', status: 'confirmed' }]
    }
  };
  const text = unfold(ics.buildIcs('XX', 'en', data));
  assert.ok(text.includes('SUMMARY:A\\; B\\, C'));
  assert.ok(text.includes('X-WR-CALNAME:Test\\; Land\\, Inc 2027'));
  assert.ok(text.includes('DTEND;VALUE=DATE:20280101'));
});

check('folding keeps multi-byte characters whole and under 75 octets', () => {
  const long = 'SUMMARY:' + 'ñ'.repeat(80);
  const folded = ics.foldLine(long);
  for (const line of folded.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
  }
  assert.strictEqual(folded.replace(/\r\n /g, ''), long);
});

check('nextDay crosses month and year ends', () => {
  assert.strictEqual(ics.nextDay('2027-12-31'), '2028-01-01');
  assert.strictEqual(ics.nextDay('2027-02-28'), '2027-03-01');
});

check('textList marks pending dates', () => {
  assert.ok(ics.textList('ES', 'es').includes('(pendiente)'));
  assert.ok(ics.textList('CL', 'en').includes('(pending)'));
});

check('icsFileName follows the documented pattern', () => {
  assert.strictEqual(ics.icsFileName('CL', 'es'), 'holidays-2027-cl-es.ics');
});

check('unknown country throws', () => {
  assert.throws(() => ics.buildIcs('ZZ', 'en'));
});

check('accented text folds under 75 octets per physical line and unfolds to the original', () => {
  const names = ['Día de la Independencia', 'Proclamação da República', 'Natalicio de Benito Juárez'];
  for (const name of names) {
    for (let pad = 0; pad < 5; pad += 1) {
      const long = 'SUMMARY:' + 'x'.repeat(pad) + (name + ', ').repeat(4) + name;
      const folded = ics.foldLine(long);
      const physical = folded.split('\r\n');
      assert.ok(physical.length > 1, 'line was not folded');
      for (const line of physical) {
        assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'long line: ' + line);
      }
      assert.strictEqual(folded.replace(/\r\n /g, ''), long);
    }
  }
});

check('folding never splits a 4-octet code point', () => {
  const long = 'SUMMARY:' + '\u{1F389}'.repeat(40);
  const folded = ics.foldLine(long);
  for (const line of folded.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
    assert.ok(!/[\uD800-\uDBFF]$/.test(line) && !/^ ?[\uDC00-\uDFFF]/.test(line));
  }
  assert.strictEqual(folded.replace(/\r\n /g, ''), long);
});

check('Chile includes the Friday 2027-09-17 holiday and its pending date stays out of the .ics', () => {
  const text = ics.buildIcs('CL', 'es');
  assert.ok(text.includes('DTSTART;VALUE=DATE:20270917'));
  assert.ok(!text.includes('DTSTART;VALUE=DATE:20270620'));
});

check('Spain and Peru keep unconfirmed dates pending', () => {
  assert.strictEqual(HOLIDAYS.ES.holidays.filter((h) => h.status !== 'confirmed').length, 6);
  assert.strictEqual(HOLIDAYS.PE.holidays.filter((h) => h.status !== 'confirmed').length, 1);
  assert.strictEqual(HOLIDAYS.CL.holidays.filter((h) => h.status !== 'confirmed').length, 1);
});

if (process.exitCode) {
  console.error('fixtures FAILED');
} else {
  console.log('fixtures OK: ' + checks + ' checks');
}
