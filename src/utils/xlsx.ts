/**
 * Minimal .xlsx writer (no native code, works in React Native).
 * An .xlsx file is a zip of XML parts; this writes just what reports need: several sheets, styled
 * cells (header, ₹ amounts, dates, %), column widths, a frozen header row, filters and formulas.
 */
import { strToU8, zipSync } from 'fflate';

export type XlsxStyle =
  | 'header'
  | 'title'
  | 'bold'
  | 'muted'
  | 'rupee'
  | 'rupeeBold'
  | 'rupeeSigned'
  | 'credit'
  | 'date'
  | 'percent'
  | 'number'
  | 'kpiLabel'
  | 'kpiValue';

export interface XlsxCell {
  /** Text, number, Date (stored as an Excel date), or empty */
  v?: string | number | Date | null;
  s?: XlsxStyle;
  /** Formula without the leading "=" (v is kept as the cached result) */
  f?: string;
}

export type XlsxRow = (XlsxCell | string | number | Date | null | undefined)[];

export interface XlsxSheet {
  name: string;
  /** Column widths in characters */
  widths?: number[];
  rows: XlsxRow[];
  /** Freeze the first N rows (e.g. the header row) */
  freezeRows?: number;
  /** Add filter buttons to this row (1-based) over the used columns */
  filterRow?: number;
  /** Merge ranges like "A1:D1" */
  merges?: string[];
}

// Order matters: the index is the cell style id (s="n") used in the sheet XML.
const STYLE_ORDER: XlsxStyle[] = [
  'header', 'title', 'bold', 'muted', 'rupee', 'rupeeBold', 'rupeeSigned', 'credit', 'date', 'percent', 'number', 'kpiLabel', 'kpiValue',
];
const styleId = (s?: XlsxStyle) => (s ? STYLE_ORDER.indexOf(s) + 1 : 0);

const NUMFMT = {
  rupee: 164,
  date: 165,
  percent: 166,
  rupeeSigned: 167,
  number: 168,
};

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="5">
<numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0"/>
<numFmt numFmtId="165" formatCode="dd\\-mmm\\-yyyy"/>
<numFmt numFmtId="166" formatCode="0.0%"/>
<numFmt numFmtId="167" formatCode="&quot;₹&quot;#,##0;[Red]\\-&quot;₹&quot;#,##0"/>
<numFmt numFmtId="168" formatCode="#,##0.###"/>
</numFmts>
<fonts count="8">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF4F46E5"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><i/><sz val="9"/><color rgb="FF6B7280"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF16A34A"/><name val="Calibri"/></font>
<font><sz val="11"/><color rgb="FF374151"/><name val="Calibri"/></font>
<font><b/><sz val="13"/><color rgb="FF4F46E5"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${STYLE_ORDER.length + 1}">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="${NUMFMT.rupee}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="${NUMFMT.rupee}" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="${NUMFMT.rupeeSigned}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="${NUMFMT.rupeeSigned}" fontId="5" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="${NUMFMT.date}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="left"/></xf>
<xf numFmtId="${NUMFMT.percent}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="${NUMFMT.number}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="6" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="${NUMFMT.rupee}" fontId="7" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** A1-style column letters for a 0-based index */
const colName = (i: number) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/** Excel date serial for a local calendar day */
const excelDate = (d: Date) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86_400_000);

/** Sheet names: max 31 chars, none of  \ / ? * [ ]  :  and unique */
function sheetNames(names: string[]) {
  const used = new Set<string>();
  return names.map(n => {
    let base = n.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = base.slice(0, 31 - String(i).length - 1) + ' ' + i;
    used.add(name.toLowerCase());
    return name;
  });
}

function sheetXml(sheet: XlsxSheet): string {
  const cols = sheet.widths?.length
    ? '<cols>' + sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>'
    : '';
  let maxCol = 0;
  const rowsXml = sheet.rows
    .map((row, ri) => {
      const cells = row
        .map((raw, ci) => {
          const c: XlsxCell = raw !== null && typeof raw === 'object' && !(raw instanceof Date) ? raw : { v: raw as any };
          if (c.v === undefined || c.v === null || c.v === '') {
            if (!c.s && !c.f) return '';
          }
          maxCol = Math.max(maxCol, ci + 1);
          const ref = colName(ci) + (ri + 1);
          let style = c.s;
          let v = c.v;
          if (v instanceof Date) {
            v = excelDate(v);
            style = style ?? 'date';
          }
          const sAttr = styleId(style) ? ` s="${styleId(style)}"` : '';
          if (c.f) {
            const cached = typeof v === 'number' && Number.isFinite(v) ? `<v>${v}</v>` : '';
            return `<c r="${ref}"${sAttr}><f>${esc(c.f)}</f>${cached}</c>`;
          }
          if (typeof v === 'number') return Number.isFinite(v) ? `<c r="${ref}"${sAttr}><v>${v}</v></c>` : `<c r="${ref}"${sAttr}/>`;
          if (v === undefined || v === null || v === '') return `<c r="${ref}"${sAttr}/>`;
          return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');

  const freeze = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>';
  const filter =
    sheet.filterRow && maxCol
      ? `<autoFilter ref="A${sheet.filterRow}:${colName(maxCol - 1)}${sheet.rows.length}"/>`
      : '';
  const merges = sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rowsXml}</sheetData>${filter}${merges}</worksheet>`;
}

/** Build the .xlsx file bytes. */
export function buildXlsx(sheets: XlsxSheet[]): Uint8Array {
  if (!sheets.length) sheets = [{ name: 'Report', rows: [['Nothing to show']] }];
  const names = sheetNames(sheets.map(s => s.name));
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join('')}</Types>`
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
        .map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('')}</sheets></workbook>`
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
    ),
    'xl/styles.xml': strToU8(STYLES_XML),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s));
  });
  return zipSync(files, { level: 6 });
}
