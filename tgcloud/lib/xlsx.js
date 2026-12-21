import { zip } from './bytes.js';

const xml = (s) =>
  String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const col = (i) => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

function sheetXml({ header, rows }) {
  const all = [header, ...rows];
  // النص يُكتب كنص صريح دائماً، فلا يمكن لاسم طالب مثل "=..." أن يصبح معادلة Excel
  const cell = (v, r, c) => {
    if (v === null || v === undefined || v === '') return '';
    const ref = `r="${col(c)}${r + 1}"${r === 0 ? ' s="1"' : ''}`;
    return typeof v === 'number'
      ? `<c ${ref}><v>${v}</v></c>`
      : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const cols = header.map((_, c) => {
    const longest = all.reduce((m, r) => Math.max(m, String(r[c] ?? '').length), 8);
    return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(45, longest + 3)}" customWidth="1"/>`;
  }).join('');
  const body = all.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('');
  return `${HEAD}<worksheet xmlns="${NS}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0">` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${col(header.length - 1)}${all.length}"/></worksheet>`;
}

/** ملف Excel من اليمين لليسار، بصف عناوين ثابت وفلترة. sheets = [{ name, header, rows }] */
export function buildXlsx(sheets) {
  const each = (fn) => sheets.map((s, i) => fn(i + 1, s)).join('');
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PKG}/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${MIME}.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${MIME}.styles+xml"/>` +
      each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${MIME}.worksheet+xml"/>`) + '</Types>',
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships">` +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>` +
      each((n, s) => `<sheet name="${xml(s.name)}" sheetId="${n}" r:id="rId${n}"/>`) + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships">` +
      each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`) +
      `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="${NS}">` +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>',
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s); });
  return zip(files);
}
