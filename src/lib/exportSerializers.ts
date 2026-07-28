/**
 * src/lib/exportSerializers.ts
 *
 * Pure serialization utilities for timetable export.
 * Receives already-flattened entry arrays and produces file bytes.
 *
 * No Prisma. No HTTP. No business logic. No database access.
 * All relational resolution happens before these functions are called.
 *
 * The FlatEntry type mirrors the versioned flat contract produced by the
 * timetable entry routes. The violations field is optional: admin session
 * exports include it; consumer (published timetable) exports omit it.
 */

import ExcelJS     from 'exceljs';
import PDFDocument from 'pdfkit';
import path        from 'path';

// ── Flat entry type — mirrors the timetable entries flat contract ─────────────

export interface Violation {
  violationId:   number;
  severity:      string;
  violationType: string;
  description:   string | null;
}

export interface FlatEntry {
  entryId:    number;
  sessionId:  number;
  entryType:  string;
  isOverride: boolean;

  sectionId:              number;
  sectionLabel:           string;
  semesterNumber:         number;
  shift:                  string;
  programCode:            string;
  programName:            string;
  curriculumVersionLabel: string;

  courseId:   number;
  courseCode: string;
  courseName: string;
  courseType: string;

  facultyId:           number;
  facultyFullName:     string;
  facultyEmployeeCode: string;

  roomId:       number;
  roomNumber:   string;
  roomType:     string;
  buildingCode: string;
  buildingName: string;

  slotId:       number;
  dayOfWeek:    string;
  startTime:    string;   // HH:MM
  endTime:      string;   // HH:MM
  durationMins: number;

  violations?: Violation[];   // present in admin exports only
}

// ── DejaVu Sans font path ─────────────────────────────────────────────────────
// DejaVuSans.ttf must be placed at src/lib/fonts/DejaVuSans.ttf.
// Provides Unicode coverage for non-Latin characters (Urdu, Arabic, etc.).
// PDFKit's built-in fonts support Latin only.
const FONT_PATH = path.join(process.cwd(), 'src', 'lib', 'fonts', 'DejaVuSans.ttf');

// ── Day ordering shared across Excel and PDF sorts ───────────────────────────
// Exported so the route file can use the same map for the primary entry sort.
export const DAY_ORDER: Record<string, number> = {
  Monday:    0,
  Tuesday:   1,
  Wednesday: 2,
  Thursday:  3,
  Friday:    4,
  Saturday:  5,
};

// ── CSV serializer ────────────────────────────────────────────────────────────

/**
 * Escapes a single CSV field value per RFC 4180.
 * - Wraps in double-quotes if the field contains a comma, double-quote, or newline.
 * - Escapes embedded double-quotes as "".
 * - Prepends a space to values starting with = + - @ to prevent formula injection
 *   when opened in Excel or Google Sheets.
 */
function escapeCsvField(raw: string | number | boolean | null | undefined): string {
  const value = raw === null || raw === undefined ? '' : String(raw);
  const safe  = /^[=+\-@]/.test(value) ? ` ${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Builds a UTF-8 CSV string from a flat entry array.
 * Prepends the UTF-8 BOM (\uFEFF) so Excel on Windows reads the file with
 * correct Unicode encoding rather than the system locale (CP1252 etc.).
 *
 * Column order matches EXCEL_COLUMNS exactly. Both CSV and Excel export the
 * same columns in the same order.
 */
export function buildCsv(entries: FlatEntry[], includeViolations: boolean): string {
  const headers = [
    'Day', 'Start', 'End', 'Duration (min)',
    'Section', 'Semester', 'Shift',
    'Program Code', 'Program', 'Curriculum Version',
    'Course Code', 'Course Name', 'Course Type',
    'Faculty', 'Employee Code',
    'Room', 'Room Type', 'Building Code', 'Building Name',
    'Entry Type', 'Override',
    ...(includeViolations ? ['Violations'] : []),
  ];

  const rows = entries.map((e) => {
    const fields = [
      escapeCsvField(e.dayOfWeek),
      escapeCsvField(e.startTime),
      escapeCsvField(e.endTime),
      escapeCsvField(e.durationMins),
      escapeCsvField(e.sectionLabel),
      escapeCsvField(e.semesterNumber),
      escapeCsvField(e.shift),
      escapeCsvField(e.programCode),
      escapeCsvField(e.programName),
      escapeCsvField(e.curriculumVersionLabel),
      escapeCsvField(e.courseCode),
      escapeCsvField(e.courseName),
      escapeCsvField(e.courseType),
      escapeCsvField(e.facultyFullName),
      escapeCsvField(e.facultyEmployeeCode),
      escapeCsvField(e.roomNumber),
      escapeCsvField(e.roomType),
      escapeCsvField(e.buildingCode),
      escapeCsvField(e.buildingName),
      escapeCsvField(e.entryType),
      escapeCsvField(e.isOverride ? 'Yes' : 'No'),
      ...(includeViolations
        ? [escapeCsvField((e.violations ?? []).map((v) => `${v.severity}:${v.violationType}`).join('; '))]
        : []),
    ];
    return fields.join(',');
  });

  return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
}

// ── Excel serializer ──────────────────────────────────────────────────────────

export interface ExcelSheet {
  name:    string;
  entries: FlatEntry[];
}

const HEADER_FILL: ExcelJS.Fill = {
  type:    'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFD9E1F2' },
};

const STRIPE_FILL: ExcelJS.Fill = {
  type:    'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF0F4FC' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true };

// Max column width in Excel character units — prevents unusably wide columns.
const MAX_COL_WIDTH = 45;

const EXCEL_COLUMNS: Array<{
  header:   string;
  key:      keyof FlatEntry;
  minWidth: number;
  wrap?:    boolean;   // whether to enable text wrapping for this column
}> = [
  { header: 'Day',              key: 'dayOfWeek',              minWidth: 11  },
  { header: 'Start',            key: 'startTime',              minWidth: 7   },
  { header: 'End',              key: 'endTime',                minWidth: 7   },
  { header: 'Duration (min)',   key: 'durationMins',           minWidth: 13  },
  { header: 'Section',          key: 'sectionLabel',           minWidth: 10  },
  { header: 'Semester',         key: 'semesterNumber',         minWidth: 9   },
  { header: 'Shift',            key: 'shift',                  minWidth: 9   },
  { header: 'Program Code',     key: 'programCode',            minWidth: 13  },
  { header: 'Program',          key: 'programName',            minWidth: 24, wrap: true },
  { header: 'Curriculum',       key: 'curriculumVersionLabel', minWidth: 13  },
  { header: 'Course Code',      key: 'courseCode',             minWidth: 12  },
  { header: 'Course Name',      key: 'courseName',             minWidth: 28, wrap: true },
  { header: 'Course Type',      key: 'courseType',             minWidth: 11  },
  { header: 'Faculty',          key: 'facultyFullName',        minWidth: 24  },
  { header: 'Employee Code',    key: 'facultyEmployeeCode',    minWidth: 13  },
  { header: 'Room',             key: 'roomNumber',             minWidth: 8   },
  { header: 'Room Type',        key: 'roomType',               minWidth: 11  },
  { header: 'Building Code',    key: 'buildingCode',           minWidth: 13  },
  { header: 'Building',         key: 'buildingName',           minWidth: 18  },
  { header: 'Entry Type',       key: 'entryType',              minWidth: 11  },
  { header: 'Override',         key: 'isOverride',             minWidth: 9   },
];

// Column indices (0-based) that should wrap long text.
const WRAP_COL_INDICES = new Set(
  EXCEL_COLUMNS.map((col, idx) => col.wrap ? idx : -1).filter((idx) => idx >= 0),
);

/**
 * Returns an approximate visual character-width for a single Unicode character.
 * Used to improve Excel column auto-width for non-Latin scripts (Urdu, Arabic, CJK).
 *   Arabic/Hebrew/Urdu (U+0590–U+08FF): ~1.5× wider than ASCII in Excel's default font.
 *   CJK unified ideographs (U+1100–U+9FFF): ~2× wider.
 *   Everything else (Latin, numerals, punctuation): 1×.
 */
function unicodeCharWidth(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp >= 0x0590 && cp <= 0x08FF) return 1.5;   // Arabic, Hebrew, Urdu
  if (cp >= 0x1100 && cp <= 0x9FFF) return 2;      // CJK
  return 1;
}

/** Approximate visual display-width of a string, accounting for Unicode script widths. */
function unicodeLen(s: string): number {
  return [...s].reduce((sum, ch) => sum + unicodeCharWidth(ch), 0);
}

/**
 * Writes a single sheet into an ExcelJS workbook.
 *
 * Features:
 *   - Bold, filled header row; frozen first row.
 *   - Alternating row stripe (even data rows).
 *   - Vertical centering on all data cells.
 *   - Text wrap on Program and Course Name columns.
 *   - Auto-width: max(minWidth, min(MAX_COL_WIDTH, longestContent + 2)).
 *     Header label lengths seed the measurement; data values update it.
 */
function writeSheet(workbook: ExcelJS.Workbook, sheetName: string, entries: FlatEntry[]): void {
  const sheet = workbook.addWorksheet(sheetName);

  sheet.columns = EXCEL_COLUMNS.map((col) => ({
    header: col.header,
    key:    col.key as string,
    width:  col.minWidth,
  }));

  // Style header row.
  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
  });
  headerRow.alignment = { vertical: 'middle' };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  // Seed content-width tracker with header label lengths.
  const colWidths: number[] = EXCEL_COLUMNS.map((col) => col.header.length);

  entries.forEach((e, i) => {
    const rowData: Record<string, string | number> = {
      dayOfWeek:              e.dayOfWeek,
      startTime:              e.startTime,
      endTime:                e.endTime,
      durationMins:           e.durationMins,
      sectionLabel:           e.sectionLabel,
      semesterNumber:         e.semesterNumber,
      shift:                  e.shift,
      programCode:            e.programCode,
      programName:            e.programName,
      curriculumVersionLabel: e.curriculumVersionLabel,
      courseCode:             e.courseCode,
      courseName:             e.courseName,
      courseType:             e.courseType,
      facultyFullName:        e.facultyFullName,
      facultyEmployeeCode:    e.facultyEmployeeCode,
      roomNumber:             e.roomNumber,
      roomType:               e.roomType,
      buildingCode:           e.buildingCode,
      buildingName:           e.buildingName,
      entryType:              e.entryType,
      isOverride:             e.isOverride ? 'Yes' : 'No',
    };

    const row = sheet.addRow(rowData);

    // Alternating stripe on even data rows (0-indexed).
    if (i % 2 === 0) {
      row.eachCell((cell) => { cell.fill = STRIPE_FILL; });
    }

    // Vertical centering + selective text wrap.
    row.eachCell((cell, colNumber) => {
      const colIdx = colNumber - 1;
      cell.alignment = {
        vertical: 'middle',
        wrapText: WRAP_COL_INDICES.has(colIdx),
      };
    });

    // Track maximum content length for auto-width.
    EXCEL_COLUMNS.forEach((col, colIdx) => {
      const val = rowData[col.key as string];
      const len = val !== null && val !== undefined ? unicodeLen(String(val)) : 0;
      if (len > colWidths[colIdx]) colWidths[colIdx] = len;
    });
  });

  // Apply auto-width: capped at MAX_COL_WIDTH, floored at minWidth.
  EXCEL_COLUMNS.forEach((col, colIdx) => {
    sheet.getColumn(colIdx + 1).width = Math.min(
      MAX_COL_WIDTH,
      Math.max(col.minWidth, colWidths[colIdx] + 2),
    );
  });
}

/**
 * Builds a multi-sheet .xlsx workbook.
 * Returns the workbook as a Buffer for direct HTTP response.
 */
export async function buildExcel(sheets: ExcelSheet[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator  = 'AUTTSS';
  workbook.created  = new Date();
  workbook.modified = new Date();

  for (const { name, entries } of sheets) {
    writeSheet(workbook, name, entries);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// ── PDF serializer ────────────────────────────────────────────────────────────

const PAGE_WIDTH    = 841.89;
const PAGE_HEIGHT   = 595.28;
const MARGIN        = 36;
const USABLE_WIDTH  = PAGE_WIDTH - MARGIN * 2;

// PDF table columns. 'timeRange' and 'courseCodeAndName' are virtual keys —
// timeRange renders startTime–endTime; courseCodeAndName renders
// "CODE — Name" from two separate FlatEntry fields.
type PdfCol = { label: string; width: number; key: keyof FlatEntry | 'timeRange' | 'courseCodeAndName' };

// Full column set — used for the admin/multi-faculty PDF export, where the
// Faculty column is genuinely needed (a single PDF can cover many faculty).
const PDF_COLS_FULL: PdfCol[] = [
  { label: 'Day',     width: 62,  key: 'dayOfWeek'          },
  { label: 'Time',    width: 88,  key: 'timeRange'           },
  { label: 'Section', width: 58,  key: 'sectionLabel'        },
  { label: 'Course',  width: 200, key: 'courseCodeAndName'   },
  { label: 'Faculty', width: 110, key: 'facultyFullName'     },
  { label: 'Room',    width: 58,  key: 'roomNumber'          },
  { label: 'Type',    width: 58,  key: 'entryType'           },
];

// Single-faculty column set — used when the whole PDF already covers exactly
// one faculty member (their name is in the subtitle instead). Faculty column
// dropped as redundant; the freed width goes to Course, which now needs more
// room to fit "CODE — Name" instead of just the code.
const PDF_COLS_FACULTY_ONLY: PdfCol[] = [
  { label: 'Day',     width: 62,  key: 'dayOfWeek'          },
  { label: 'Time',    width: 88,  key: 'timeRange'           },
  { label: 'Section', width: 58,  key: 'sectionLabel'        },
  { label: 'Course',  width: 320, key: 'courseCodeAndName'   },
  { label: 'Room',    width: 58,  key: 'roomNumber'          },
  { label: 'Type',    width: 58,  key: 'entryType'           },
];

const ROW_HEIGHT    = 18;
const HEADER_HEIGHT = 22;
const FONT_SIZE_TTL = 12;
const FONT_SIZE_SUB = 9;
const FONT_SIZE_HDR = 9;
const FONT_SIZE_ROW = 8;
const CELL_PAD      = 3;   // horizontal padding inside each cell
const BOTTOM_MARGIN = MARGIN + 16;

/**
 * Fits text into available pixel width using PDFKit measurement.
 * Uses binary search to find the longest prefix that fits with '…' appended.
 * O(N log N) in string length — significantly faster than linear trimming
 * when many cells overflow.
 *
 * Must be called with the correct font and font-size already set on doc.
 */
function fitText(
  doc:      InstanceType<typeof PDFDocument>,
  text:     string,
  maxWidth: number,
): string {
  if (doc.widthOfString(text) <= maxWidth) return text;
  const ellipsis = '\u2026';
  const ellipsisW = doc.widthOfString(ellipsis);
  const avail = maxWidth - ellipsisW;
  if (avail <= 0) return ellipsis;

  // Binary search for the longest prefix whose pixel width fits in `avail`.
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (doc.widthOfString(text.slice(0, mid)) <= avail) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo === 0 ? ellipsis : text.slice(0, lo) + ellipsis;
}

/**
 * Draws the document title and subtitle.
 * Returns the y position after the subtitle block.
 */
function drawPdfTitle(
  doc:      InstanceType<typeof PDFDocument>,
  title:    string,
  subtitle: string,
  y:        number,
): number {
  doc.fontSize(FONT_SIZE_TTL).font('DejaVu').fillColor('#000000')
     .text(title, MARGIN, y, { width: USABLE_WIDTH });
  doc.fontSize(FONT_SIZE_SUB).font('DejaVu')
     .text(subtitle, MARGIN, doc.y, { width: USABLE_WIDTH });
  return doc.y + 6;
}

/**
 * Draws the table column headers.
 * Returns the y position after the header row.
 */
function drawPdfTableHeader(doc: InstanceType<typeof PDFDocument>, cols: PdfCol[], y: number): number {
  doc.fontSize(FONT_SIZE_HDR).font('DejaVu');
  let x = MARGIN;
  for (const col of cols) {
    doc.rect(x, y, col.width, HEADER_HEIGHT).fillAndStroke('#D9E1F2', '#AAAAAA');
    doc.fillColor('#000000').text(col.label, x + CELL_PAD, y + 5, { width: col.width - CELL_PAD * 2, lineBreak: false });
    x += col.width;
  }
  return y + HEADER_HEIGHT;
}

/**
 * Draws a single data row using pixel-accurate text fitting.
 * Returns the y position after the row.
 */
function drawPdfRow(
  doc:    InstanceType<typeof PDFDocument>,
  cols:   PdfCol[],
  entry:  FlatEntry,
  y:      number,
  shaded: boolean,
): number {
  const bg = shaded ? '#F2F5FB' : '#FFFFFF';
  doc.fontSize(FONT_SIZE_ROW).font('DejaVu');

  let x = MARGIN;
  for (const col of cols) {
    const rawValue =
      col.key === 'timeRange'         ? `${entry.startTime}\u2013${entry.endTime}` :
      col.key === 'courseCodeAndName' ? `${entry.courseCode} \u2014 ${entry.courseName}` :
      String(entry[col.key as keyof FlatEntry] ?? '');

    const cellWidth = col.width - CELL_PAD * 2;
    const display   = fitText(doc, rawValue, cellWidth);

    doc.rect(x, y, col.width, ROW_HEIGHT).fillAndStroke(bg, '#CCCCCC');
    doc.fillColor('#000000').text(display, x + CELL_PAD, y + 4, { width: cellWidth, lineBreak: false });
    x += col.width;
  }
  return y + ROW_HEIGHT;
}

/**
 * Builds a paginated PDF schedule table (A4 landscape).
 * Title, subtitle, and table header repeat on every page.
 * Page number appears at the bottom of every page.
 * Returns a Buffer containing the complete PDF.
 */
export function buildPdf(
  entries:              FlatEntry[],
  title:                string,
  subtitle:             string,
  includeFacultyColumn: boolean = true,
): Promise<Buffer> {
  const cols = includeFacultyColumn ? PDF_COLS_FULL : PDF_COLS_FACULTY_ONLY;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size:          [PAGE_WIDTH, PAGE_HEIGHT],
      layout:        'landscape',
      margins:       { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
      autoFirstPage: true,
      bufferPages:   true,
      // PDFKit's constructor otherwise eagerly loads a default standard font
      // (Helvetica) immediately on construction, reading its own bundled
      // node_modules/pdfkit/js/data/Helvetica.afm — a file that isn't
      // reliably resolvable in this deployment (see the ENOENT this fixes).
      // font: null disables that eager load. Safe here because every
      // drawing helper below (drawPdfTitle, drawPdfTableHeader, drawPdfRow,
      // drawFooter) already calls .font('DejaVu') explicitly before any
      // .text() call — nothing in this file ever depended on PDFKit's
      // automatic default font being set.
      // TypeScript note: pdfkit's bundled .d.ts types `font` as
      // `string | undefined`, not including `null`, even though `null` is
      // genuine, documented pdfkit runtime behavior (it's what disables the
      // eager default-font load explained above). The `as any` below is
      // scoped to only this options object — nowhere else in this file —
      // and exists solely to bridge that types-vs-runtime mismatch; it does
      // not change what's actually passed to PDFDocument at runtime.
      font: null,
    } as any);

    // Register the Unicode font when the asset is present. If it isn't
    // (e.g. the .ttf was never deployed to this environment), register the
    // same alias against PDFKit's built-in Helvetica instead — every
    // .font('DejaVu') call below then just renders in Helvetica rather than
    // throwing and taking down the whole export. Unicode coverage
    // (Urdu/Arabic) is lost only in this fallback case; the export itself
    // still succeeds.
    try {
      doc.registerFont('DejaVu', FONT_PATH);
    } catch (fontError) {
      console.warn(
        `[exportSerializers] DejaVu font not found at ${FONT_PATH} — ` +
        'falling back to Helvetica for this PDF export.',
        fontError,
      );
      doc.registerFont('DejaVu', 'Helvetica');
    }

    const chunks: Buffer[] = [];
    doc.on('data',  (chunk: Buffer) => chunks.push(chunk));
    doc.on('end',   () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    let pageNum = 1;

    function drawFooter(): void {
      doc.fontSize(7).font('DejaVu').fillColor('#888888')
         .text(`Page ${pageNum}`, MARGIN, PAGE_HEIGHT - MARGIN - 10, {
           width: USABLE_WIDTH, align: 'right',
         });
    }

    function startNewPage(): number {
      drawFooter();
      pageNum++;
      doc.addPage();
      const y = drawPdfTitle(doc, title, subtitle, MARGIN);
      return drawPdfTableHeader(doc, cols, y);
    }

    // First page.
    let y = drawPdfTitle(doc, title, subtitle, MARGIN);

    if (entries.length === 0) {
      doc.fontSize(FONT_SIZE_ROW).font('DejaVu').fillColor('#000000')
         .text('No entries found.', MARGIN, y + 10);
      drawFooter();
      doc.end();
      return;
    }

    y = drawPdfTableHeader(doc, cols, y);

    for (let i = 0; i < entries.length; i++) {
      if (y + ROW_HEIGHT > PAGE_HEIGHT - BOTTOM_MARGIN) {
        y = startNewPage();
      }
      y = drawPdfRow(doc, cols, entries[i], y, i % 2 === 0);
    }

    drawFooter();
    doc.end();
  });
}

// ── Filename sanitizer ────────────────────────────────────────────────────────

/**
 * Converts a term label to a URL-safe filename slug.
 * Example: "Fall 2024 (Sem-I)" → "fall-2024-sem-i"
 */
export function toFileSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}