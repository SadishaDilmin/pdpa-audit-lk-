import { PDFDocument, PDFHexString, PDFName, PDFNumber, rgb, setCharacterSpacing } from '../vendor/pdf-lib.min.mjs';
import { embedFonts } from './fonts.mjs';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 76, bottom: 64, side: 56 };
const HEADER_Y = PAGE.height - 42;
const FOOTER_Y = 34;
const LINE_HEIGHT = 1.45;
const HEADING_LINE_HEIGHT = 1.2;
const CELL_PADDING = 7;
const COLUMN_GAP = 14;
const PANEL_GAP = 5;
const COVER = { top: 44, bottom: 34, titleSize: 44, titleLines: 3, summaryLines: 6, scoreWidth: 148, gap: 40 };
const MAP = { labelWidth: 146, tile: 22, gap: 3.6, rowGap: 9 };
// Large type looks loose unless the letters are set closer together.
const TIGHTEN_FROM = 13;
const TRACKING = -0.022;
const HEADINGS = {
  1: { size: 31, before: 44, after: 12 },
  2: { size: 17, before: 22, after: 7 },
  3: { size: 14.5, before: 12, after: 5 },
};
const CONTENTS_STYLES = {
  1: { size: 11.5, bold: true, indent: 0, before: 9 },
  2: { size: 9.5, bold: false, indent: 0, before: 1 },
};
const CONTENTS_TIGHTEST = 0.8;

export const CONTENT_WIDTH = PAGE.width - MARGIN.side * 2;

export const hex = (value) => rgb(...[16, 8, 0].map((shift) => ((value >> shift) & 255) / 255));

// The same colours as the web page, in assets/report.css.
export const COLOURS = {
  text: hex(0x14231f),
  soft: hex(0x42544e),
  muted: hex(0x5d6e68),
  rule: hex(0xd6e0da),
  accent: hex(0x0d6b58),
  surface: hex(0xeff4f1),
  attention: hex(0x875700),
  cover: hex(0x0f3d35),
  coverText: hex(0xf2f6f1),
  coverSoft: hex(0xb4cfc5),
  coverLine: hex(0x2f6157),
};

// A full tile is a result, a part-filled one is partly met and a dashed outline was not verified.
const TILES = {
  gap: { fill: hex(0xea6a41) },
  partly_met: { edge: hex(0xf2b33d), level: 0.28 },
  cant_verify: { edge: COLOURS.muted, dashed: true },
  met: { fill: hex(0x7cc9a4) },
  not_applicable: { fill: hex(0xdfe7e3), text: COLOURS.muted },
};
const COVER_TILES = {
  ...TILES,
  partly_met: { ...TILES.partly_met, text: COLOURS.coverText },
  cant_verify: { edge: hex(0x7fa79a), dashed: true, text: COLOURS.coverText },
  not_applicable: { fill: COLOURS.coverLine, text: COLOURS.coverText },
};

const REPLACEMENTS = new Map([['\t', '    '], ['\u00a0', ' '], ['\u2011', '-'], ['\u2192', '->'], ['\u2212', '-']]);

function findFittingLength(word, width, measure) {
  let fits = 1;
  let tooLong = Math.min(word.length, 256);
  while (tooLong - fits > 1) {
    const middle = Math.floor((fits + tooLong) / 2);
    if (measure(word.slice(0, middle)) <= width) fits = middle;
    else tooLong = middle;
  }
  return fits;
}

export class PdfWriter {
  static async create({ title, date, header, footer }) {
    const writer = new PdfWriter();
    writer.document = await PDFDocument.create();
    writer.fonts = await embedFonts(writer.document);
    writer.supported = new Set(writer.fonts.regular.getCharacterSet());
    writer.header = header;
    writer.footer = footer;
    writer.bookmarks = [];
    writer.contents = [];
    writer.links = [];
    writer.anchors = new Map();
    writer.coverPages = 0;
    writer.insertAt = null;
    writer.replacedCharacters = false;
    writer.document.setTitle(title, { showInWindowTitleBar: true });
    writer.document.setLanguage('en');
    writer.document.setProducer('pdpa-audit-lk');
    writer.document.setCreator('pdpa-audit-lk');
    writer.document.setCreationDate(date);
    writer.document.setModificationDate(date);
    writer.addPage();
    return writer;
  }

  addPage() {
    const size = [PAGE.width, PAGE.height];
    this.page = this.insertAt === null ? this.document.addPage(size) : this.document.insertPage(this.insertAt++, size);
    this.y = PAGE.height - MARGIN.top;
  }

  get isPageStart() {
    return this.y === PAGE.height - MARGIN.top;
  }

  get remaining() {
    return this.y - MARGIN.bottom;
  }

  ensureSpace(height) {
    if (this.y - height < MARGIN.bottom && !this.isPageStart) this.addPage();
  }

  space(height) {
    if (!this.isPageStart) this.y -= height;
  }

  // The bundled fonts cover Latin text only.
  clean(value) {
    return [...String(value).normalize('NFC')].map((character) => {
      if (character === '\n') return character;
      const replacement = REPLACEMENTS.get(character);
      if (replacement) return replacement;
      if (this.supported.has(character.codePointAt(0))) return character;
      if (/\p{C}/u.test(character)) return '';
      this.replacedCharacters = true;
      return '?';
    }).join('');
  }

  getFont({ bold, heading, mono }) {
    if (mono) return this.fonts.mono;
    if (heading) return this.fonts.heading;
    return bold ? this.fonts.bold : this.fonts.regular;
  }

  measure(text, font, size) {
    return font.widthOfTextAtSize(text, size) + (size >= TIGHTEN_FROM ? text.length * size * TRACKING : 0);
  }

  wrap(value, font, size, width) {
    const measure = (text) => this.measure(text, font, size);
    return this.clean(value).split('\n').flatMap((paragraph) => {
      const lines = [];
      let line = '';
      for (let word of paragraph.split(/ +/)) {
        const joined = line ? `${line} ${word}` : word;
        if (measure(joined) <= width) {
          line = joined;
          continue;
        }
        if (line) lines.push(line);
        while (measure(word) > width) {
          const length = findFittingLength(word, width, measure);
          lines.push(word.slice(0, length));
          word = word.slice(length);
        }
        line = word;
      }
      return [...lines, line];
    });
  }

  drawLine(text, x, { font, size, colour }) {
    const isTight = size >= TIGHTEN_FROM;
    if (isTight) this.page.pushOperators(setCharacterSpacing(size * TRACKING));
    this.page.drawText(text, { x, y: this.y - size, size, font, color: colour });
    if (isTight) this.page.pushOperators(setCharacterSpacing(0));
  }

  // Shortens text that must fit a fixed space. The full text is always elsewhere in the document.
  clamp(value, font, size, width, count) {
    const lines = this.wrap(value, font, size, width);
    if (lines.length <= count) return lines;
    const last = lines[count - 1];
    let length = last.length;
    while (length > 0 && this.measure(`${last.slice(0, length)}...`, font, size) > width) length -= 1;
    return [...lines.slice(0, count - 1), `${last.slice(0, length).trimEnd()}...`];
  }

  drawBox({ x = MARGIN.side, y = this.y, width = CONTENT_WIDTH, height, radius = 8, colour }) {
    const r = Math.min(radius, height / 2, width / 2);
    const path = `M ${r} 0 H ${width - r} A ${r} ${r} 0 0 1 ${width} ${r} V ${height - r} A ${r} ${r} 0 0 1 ${width - r} ${height} H ${r} A ${r} ${r} 0 0 1 0 ${height - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
    this.page.drawSvgPath(path, { x, y, color: colour });
  }

  drawLines(lines, x, { font, size, colour }) {
    for (const line of lines) {
      this.drawLine(line, x, { font, size, colour });
      this.y -= size * LINE_HEIGHT;
    }
  }

  divider() {
    if (this.isPageStart) return;
    this.page.drawLine({ start: { x: MARGIN.side, y: this.y }, end: { x: MARGIN.side + CONTENT_WIDTH, y: this.y }, thickness: 0.6, color: COLOURS.rule });
  }

  text(value, { size = 10, bold = false, heading = false, mono = false, colour = COLOURS.text, indent = 0, after = 6, keepWith = 0 } = {}) {
    if (keepWith > 0) this.ensureSpace(keepWith);
    const font = this.getFont({ bold, heading, mono });
    const lineHeight = size * (heading ? HEADING_LINE_HEIGHT : LINE_HEIGHT);
    for (const line of this.wrap(value, font, size, CONTENT_WIDTH - indent)) {
      this.ensureSpace(lineHeight);
      this.drawLine(line, MARGIN.side + indent, { font, size, colour });
      this.y -= lineHeight;
    }
    this.space(after);
  }

  // Levels 1 and 2 are listed in the contents.
  heading(value, { level = 1, keepWith = level === 1 ? 170 : 90 } = {}) {
    const { size, before, after } = HEADINGS[level];
    this.space(before);
    this.ensureSpace(size + keepWith);
    const target = { title: this.clean(value), level, page: this.page, y: this.y + 6 };
    if (level === 1) this.bookmarks.push(target);
    if (level < 3) this.contents.push(target);
    this.text(value, { size, heading: true, after });
  }

  // The first page opens with a full-width panel: the product, a summary, a score and a map of results.
  // Only the title and the facts are required.
  cover({ kicker, title, facts, summary = '', score = null, map = null }) {
    const width = CONTENT_WIDTH - (score ? COVER.scoreWidth + COVER.gap : 0);
    const titles = this.clamp(title, this.fonts.heading, COVER.titleSize, width, COVER.titleLines);
    const summaries = summary ? this.clamp(summary, this.fonts.regular, 10.5, width, COVER.summaryLines) : [];
    const notes = score ? this.wrap(score.note, this.fonts.regular, 8, COVER.scoreWidth) : [];
    const titleHeight = titles.length * COVER.titleSize * 1.08;
    const openingHeight = Math.max(titleHeight + 12 + summaries.length * 10.5 * LINE_HEIGHT, score ? 84 + notes.length * 8 * LINE_HEIGHT : 0);
    const mapHeight = map ? 50 + map.rows.length * (MAP.tile + MAP.rowGap) + 52 : 0;
    const height = COVER.top + 46 + openingHeight + mapHeight + (map ? 0 : COVER.bottom);
    const top = PAGE.height - COVER.top;
    const right = MARGIN.side + CONTENT_WIDTH;
    this.page.drawRectangle({ x: 0, y: PAGE.height - height, width: PAGE.width, height, color: COLOURS.cover });

    this.y = top;
    this.drawLine(this.clean(kicker), MARGIN.side, { font: this.fonts.bold, size: 9.5, colour: COLOURS.coverText });
    const details = this.clean(facts.join('     '));
    this.drawLine(details, right - this.measure(details, this.fonts.regular, 9.5), { font: this.fonts.regular, size: 9.5, colour: COLOURS.coverSoft });
    const openingTop = top - 46;
    this.y = openingTop;
    for (const line of titles) {
      this.drawLine(line, MARGIN.side, { font: this.fonts.heading, size: COVER.titleSize, colour: COLOURS.coverText });
      this.y -= COVER.titleSize * 1.08;
    }
    this.y -= 12;
    this.drawLines(summaries, MARGIN.side, { font: this.fonts.regular, size: 10.5, colour: COLOURS.coverSoft });
    if (score) this.drawScore(score, notes, right - COVER.scoreWidth, openingTop);
    if (map) this.drawMap(map, openingTop - openingHeight - 22);
    this.y = PAGE.height - height - 16;
  }

  // The lighter part of the scale shows how far the score could rise.
  drawScore({ label, value, highest }, notes, x, top) {
    const width = COVER.scoreWidth;
    this.y = top;
    this.drawLine(label, x, { font: this.fonts.bold, size: 9.5, colour: COLOURS.coverText });
    this.y = top - 16;
    this.drawLine(String(value), x, { font: this.fonts.heading, size: 44, colour: COLOURS.coverText });
    const valueWidth = this.measure(String(value), this.fonts.heading, 44);
    this.y = top - 48;
    this.drawLine('of 100', x + valueWidth + 8, { font: this.fonts.regular, size: 10.5, colour: COLOURS.coverSoft });
    const bar = { y: top - 74, height: 6 };
    this.page.drawRectangle({ x, width, ...bar, color: COLOURS.coverLine });
    for (let step = value; step < highest; step += 2) this.page.drawRectangle({ x: x + (step / 100) * width, width: 0.008 * width, ...bar, color: COLOURS.coverSoft });
    if (value > 0) this.page.drawRectangle({ x, width: (value / 100) * width, ...bar, color: TILES.partly_met.edge });
    this.y = top - 82;
    this.drawLines(notes, x, { font: this.fonts.regular, size: 8, colour: COLOURS.coverSoft });
  }

  // Rows are { name, detail, tiles } and tiles are { text, result, anchor }. The key is { result, label, count }.
  drawMap({ rows, key, note }, top) {
    this.page.drawLine({ start: { x: MARGIN.side, y: top }, end: { x: MARGIN.side + CONTENT_WIDTH, y: top }, thickness: 0.6, color: COLOURS.coverLine });
    let y = top - 20;
    for (const { name, detail, tiles } of rows) {
      this.y = y;
      this.drawLine(name, MARGIN.side, { font: this.fonts.bold, size: 9, colour: COLOURS.coverText });
      this.y = y - 12;
      this.drawLine(detail, MARGIN.side, { font: this.fonts.regular, size: 8, colour: COLOURS.coverSoft });
      tiles.forEach(({ text, result, anchor }, index) => {
        const x = MARGIN.side + MAP.labelWidth + index * (MAP.tile + MAP.gap);
        this.drawTile(result, { x, y, size: MAP.tile, text, styles: COVER_TILES });
        this.links.push({ page: this.page, anchor, box: [x, y - MAP.tile, x + MAP.tile, y] });
      });
      y -= MAP.tile + MAP.rowGap;
    }
    y -= 8;
    let x = MARGIN.side;
    for (const { count, label, result } of key) {
      this.drawTile(result, { x, y, size: 9, styles: COVER_TILES });
      this.y = y;
      this.drawLine(String(count), x + 15, { font: this.fonts.bold, size: 9, colour: COLOURS.coverText });
      x += 15 + this.measure(String(count), this.fonts.bold, 9) + 4;
      this.drawLine(label, x, { font: this.fonts.regular, size: 9, colour: COLOURS.coverText });
      x += this.measure(label, this.fonts.regular, 9) + 20;
    }
    this.y = y - 21;
    this.drawLine(note, MARGIN.side, { font: this.fonts.regular, size: 8, colour: COLOURS.coverSoft });
  }

  drawTile(result, { x, y, size, text = '', styles = TILES }) {
    const { fill, edge, dashed = false, level = 0, text: colour = COLOURS.text } = styles[result];
    const radius = Math.min(size * 0.12, 3);
    const line = size > 12 ? 0.9 : 0.7;
    if (fill) this.drawBox({ x, y, width: size, height: size, radius, colour: fill });
    if (level > 0) this.page.drawRectangle({ x, y: y - size, width: size, height: size * level, color: edge });
    if (edge) this.page.drawRectangle({ x: x + line / 2, y: y - size + line / 2, width: size - line, height: size - line, borderColor: edge, borderWidth: line, ...(dashed && { borderDashArray: size > 12 ? [2, 1.4] : [1.4, 1] }) });
    if (!text) return;
    const textSize = size * 0.36;
    const { y: before } = this;
    this.y = y - (size * (1 - level) - textSize) / 2 + textSize * 0.12;
    this.drawLine(text, x + (size - this.measure(text, this.fonts.bold, textSize)) / 2, { font: this.fonts.bold, size: textSize, colour });
    this.y = before;
  }

  // Call once the cover is complete. The contents page is placed after it.
  endCover() {
    this.coverPages = this.document.getPageCount();
    this.addPage();
  }

  // Opens a finding: a numbered tile, its title, its result and one line of detail.
  finding({ number, title, result, label, colour, detail, anchor, contentsTitle }) {
    const tile = 30;
    const indent = tile + 14;
    const size = 20;
    const labelWidth = this.measure(label, this.fonts.bold, 10);
    const titles = this.wrap(title, this.fonts.heading, size, CONTENT_WIDTH - indent - labelWidth - 16);
    const height = titles.length * size * HEADING_LINE_HEIGHT + 9 * LINE_HEIGHT + 8;
    this.space(22);
    this.ensureSpace(height + 150);
    this.divider();
    this.space(16);
    const top = this.y;
    this.contents.push({ title: this.clean(contentsTitle), level: 2, page: this.page, y: top + 6 });
    this.anchors.set(anchor, { page: this.page, y: top + 10 });
    this.drawTile(result, { x: MARGIN.side, y: top, size: tile, text: number });
    this.y = top - 4;
    this.drawLine(label, MARGIN.side + CONTENT_WIDTH - labelWidth, { font: this.fonts.bold, size: 10, colour });
    this.y = top + 2;
    for (const line of titles) {
      this.drawLine(line, MARGIN.side + indent, { font: this.fonts.heading, size, colour: COLOURS.text });
      this.y -= size * HEADING_LINE_HEIGHT;
    }
    this.y -= 2;
    this.drawLines(this.clamp(detail, this.fonts.regular, 9, CONTENT_WIDTH - indent, 1), MARGIN.side + indent, { font: this.fonts.regular, size: 9, colour: COLOURS.muted });
    this.space(10);
  }

  label(value) {
    this.space(4);
    this.ensureSpace(50);
    this.text(value, { size: 10, bold: true, after: 5 });
  }

  list(values, getMarker, { size = 9.5, colour = COLOURS.text, indent = 16 } = {}) {
    values.forEach((value, index) => {
      this.ensureSpace(size * LINE_HEIGHT);
      this.drawLine(getMarker(index), MARGIN.side + 4, { font: this.fonts.regular, size, colour });
      this.text(value, { size, colour, indent, after: 2 });
    });
    this.space(5);
  }

  bullets(values, options) {
    this.list(values, () => '\u2022', options);
  }

  steps(values) {
    this.list(values, (index) => `${index + 1}.`, { indent: 22 });
  }

  // Evidence and other quoted facts: a source, such as a file and line, with what it shows below.
  sources(entries) {
    this.table([['', 1]], entries.map(({ source, mono, detail }) => [[{ text: source, mono, bold: !mono, size: mono ? 8.5 : 9.5 }, { text: detail, colour: COLOURS.soft, size: 9.5 }]]), { rules: false, edge: true, padding: 3, after: 8 });
  }

  // A tinted panel for what matters most. Cells are as in a table.
  panel(rows, { columns = [['', 1]], padding = 15, after = 14 } = {}) {
    this.table(columns, rows, { rules: false, background: COLOURS.surface, padding, after });
  }

  panelHeight(rows, { columns = [['', 1]], padding = 15 } = {}) {
    return this.tableHeight(columns, rows, { rules: false, background: COLOURS.surface, padding });
  }

  notice(title, body) {
    this.table([['', 1], ['', 2.5]], [[{ text: title, bold: true, colour: COLOURS.attention, size: 10 }, { text: body, colour: COLOURS.soft, size: 10 }]], { padding: 9, after: 4 });
  }

  // A cell is text, a part { text, bold, heading, mono, colour, size, mark, gap } or a list of parts shown one below the other.
  prepareCell(cell, width, defaults) {
    const parts = [cell ?? ''].flat().map((part) => ({ ...defaults, ...(typeof part === 'object' ? part : { text: part }) }));
    const isMarked = parts.some(({ mark }) => mark);
    return parts.flatMap(({ text, bold = false, heading = false, mono = false, colour = COLOURS.text, size, mark = null, gap = 0 }) => {
      const font = this.getFont({ bold, heading, mono });
      const indent = isMarked ? defaults.size * 1.6 : 0;
      return this.wrap(text, font, size, width - indent).map((line, index) => ({ line, font, size, height: size * (heading ? HEADING_LINE_HEIGHT : LINE_HEIGHT), colour, indent, mark: index === 0 ? mark : null, gap: index === 0 ? gap : 0 }));
    });
  }

  layOutTable(columns, { size = 9, background = null, edge = false, padding = CELL_PADDING } = {}) {
    const inset = background ? COLUMN_GAP + 2 : edge ? 12 : 0;
    const total = columns.reduce((sum, [, share]) => sum + share, 0);
    const usable = CONTENT_WIDTH - inset * 2 - COLUMN_GAP * (columns.length - 1);
    const widths = columns.map(([, share]) => (share / total) * usable);
    const heightOf = (lines) => lines.reduce((sum, line) => sum + line.gap + line.height, 0);
    return {
      inset,
      widths,
      prepare: (cells, defaults = {}) => cells.map((cell, index) => this.prepareCell(cell, widths[index], { size, ...defaults })),
      rowHeight: (cells) => Math.max(...cells.map(heightOf)) + padding * 2,
    };
  }

  // The height of rows without a header, for choosing a layout before drawing it.
  tableHeight(columns, rows, options = {}) {
    const { prepare, rowHeight } = this.layOutTable(columns, options);
    const after = options.rules === false && (options.background || options.edge) ? PANEL_GAP : 0;
    return rows.reduce((sum, cells) => sum + rowHeight(prepare(cells)) + after, 0);
  }

  // Columns are [heading, share of width]. The header is left out if every heading is empty.
  // Rows that do not fit are continued on the next page. Anchors name rows that can be linked to.
  table(columns, rows, { size = 9, rules = true, background = null, edge = false, padding = CELL_PADDING, after = 14, anchors = [] } = {}) {
    const { inset, widths, prepare, rowHeight } = this.layOutTable(columns, { size, background, edge, padding });

    const draw = (cells, isHeader = false) => {
      const height = rowHeight(cells);
      const top = this.y;
      if (background) this.drawBox({ height, radius: 5, colour: background });
      if (edge) this.page.drawRectangle({ x: MARGIN.side, y: top - height + padding, width: 1.6, height: height - padding * 2, color: COLOURS.accent });
      let x = MARGIN.side + inset;
      cells.forEach((lines, index) => {
        this.y = top - padding;
        for (const { line, font, size: lineSize, height: lineHeight, colour, indent, mark, gap } of lines) {
          this.y -= gap;
          if (mark) this.drawTile(mark, { x, y: this.y - lineSize * 0.12, size: lineSize });
          this.drawLine(line, x + indent, { font, size: lineSize, colour });
          this.y -= lineHeight;
        }
        x += widths[index] + COLUMN_GAP;
      });
      this.y = top - height;
      if (rules) this.page.drawLine({ start: { x: MARGIN.side, y: this.y }, end: { x: MARGIN.side + CONTENT_WIDTH, y: this.y }, thickness: 0.6, color: COLOURS.rule });
      else if (background || edge) this.y -= PANEL_GAP;
    };
    const splitCell = (lines, room) => {
      let used = 0;
      const count = lines.findIndex((line) => {
        used += line.gap + line.height;
        return used > room;
      });
      return count === -1 ? [lines, []] : [lines.slice(0, count), lines.slice(count)];
    };

    const header = columns.some(([heading]) => heading) ? prepare(columns.map(([heading]) => heading), { bold: true, colour: COLOURS.muted }) : null;
    const headerHeight = header ? rowHeight(header) : 0;
    const fullPage = PAGE.height - MARGIN.top - MARGIN.bottom - headerHeight;
    const available = () => this.y - MARGIN.bottom;
    const startPage = () => {
      this.addPage();
      if (header) draw(header, true);
    };

    const prepared = rows.map((cells) => prepare(cells));
    if (prepared.length > 0) this.ensureSpace(headerHeight + Math.min(rowHeight(prepared[0]), fullPage / 2));
    if (header) draw(header, true);
    for (const [index, cells] of prepared.entries()) {
      let row = cells;
      if (rowHeight(row) > available() && rowHeight(row) <= fullPage) startPage();
      if (anchors[index]) this.anchors.set(anchors[index], { page: this.page, y: this.y + 6 });
      while (rowHeight(row) > available()) {
        const parts = row.map((lines) => splitCell(lines, available() - padding * 2));
        if (parts.some(([shown]) => shown.length > 0)) {
          draw(parts.map(([shown]) => shown));
          row = parts.map(([, rest]) => rest);
        }
        startPage();
      }
      draw(row);
    }
    this.space(after);
  }

  // Facts as a small label with its value below, in two columns.
  facts(entries) {
    const cells = entries.map(([label, value]) => [{ text: label, colour: COLOURS.muted, size: 8.5 }, { text: value, size: 9.5 }]);
    const rows = Array.from({ length: Math.ceil(cells.length / 2) }, (_, index) => [cells[index * 2], cells[index * 2 + 1]]);
    this.table([['', 1], ['', 1]], rows, { rules: false, padding: 5 });
  }

  writeContents() {
    const listed = this.contents;
    this.insertAt = this.coverPages;
    this.addPage();
    this.text('Contents', { size: HEADINGS[1].size, heading: true, after: 8 });
    // A list that runs slightly over the page is set closer, so that a few lines do not take a page of their own.
    const needed = listed.reduce((sum, { level }) => sum + CONTENTS_STYLES[level].before + CONTENTS_STYLES[level].size * LINE_HEIGHT, 0);
    const scale = needed * CONTENTS_TIGHTEST <= this.remaining ? Math.min(1, this.remaining / needed) : 1;
    const lines = listed.map((target) => {
      const { size, before, bold, indent } = CONTENTS_STYLES[target.level];
      const lineHeight = size * LINE_HEIGHT * scale;
      this.space(before * scale);
      // Rounding must not push the last line of a scaled list to a new page.
      this.ensureSpace(lineHeight - 0.01);
      const line = { target, page: this.page, y: this.y - size, size, x: MARGIN.side + indent, font: bold ? this.fonts.bold : this.fonts.regular, colour: bold ? COLOURS.text : COLOURS.muted };
      this.y -= lineHeight;
      return line;
    });
    // Page numbers are known only once every contents page exists.
    const numbers = new Map(this.document.getPages().map((page, index) => [page.ref, index + 1]));
    const right = MARGIN.side + CONTENT_WIDTH;
    for (const { target, page, y, size, x, font, colour } of lines) {
      const number = String(numbers.get(target.page.ref));
      const numberX = right - font.widthOfTextAtSize(number, size);
      const [title] = this.clamp(target.title, font, size, numberX - x - 20, 1);
      page.drawText(title, { x, y, size, font, color: colour });
      page.drawText(number, { x: numberX, y, size, font, color: colour });
      this.addLink(page, [x, y - 3, right, y + size], target);
    }
    this.insertAt = null;
  }

  addLink(page, box, target) {
    const { context } = this.document;
    page.node.addAnnot(context.register(context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: box,
      Border: [0, 0, 0],
      Dest: [target.page.ref, PDFName.of('XYZ'), null, PDFNumber.of(target.y), null],
    })));
  }

  addBookmarks() {
    const { context, catalog } = this.document;
    if (this.bookmarks.length === 0) return;
    const root = context.nextRef();
    const references = this.bookmarks.map(() => context.nextRef());
    this.bookmarks.forEach(({ title, page, y }, index) => {
      const entry = context.obj({
        Parent: root,
        Dest: [page.ref, PDFName.of('XYZ'), null, PDFNumber.of(y), null],
        ...(index > 0 && { Prev: references[index - 1] }),
        ...(index < references.length - 1 && { Next: references[index + 1] }),
      });
      entry.set(PDFName.of('Title'), PDFHexString.fromText(title));
      context.assign(references[index], entry);
    });
    context.assign(root, context.obj({ Type: 'Outlines', First: references[0], Last: references.at(-1), Count: references.length }));
    catalog.set(PDFName.of('Outlines'), root);
    catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }

  async finish() {
    this.writeContents();
    for (const { page, box, anchor } of this.links) this.addLink(page, box, this.anchors.get(anchor));
    const pages = this.document.getPages();
    const size = 8;
    const font = this.fonts.regular;
    const [header] = this.wrap(this.header, font, size, CONTENT_WIDTH);
    const [footer] = this.wrap(this.footer, font, size, CONTENT_WIDTH - 80);
    const right = PAGE.width - MARGIN.side;
    pages.forEach((page, index) => {
      const number = `Page ${index + 1} of ${pages.length}`;
      const style = { size, font, color: COLOURS.muted };
      if (index >= this.coverPages) {
        page.drawText(header, { x: MARGIN.side, y: HEADER_Y, ...style });
      }
      page.drawText(footer, { x: MARGIN.side, y: FOOTER_Y, ...style });
      page.drawText(number, { x: right - font.widthOfTextAtSize(number, size), y: FOOTER_Y, ...style });
    });
    this.addBookmarks();
    return this.document.save();
  }
}
