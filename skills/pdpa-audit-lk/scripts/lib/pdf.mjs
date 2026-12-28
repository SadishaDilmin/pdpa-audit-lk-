import { PDFDocument, PDFHexString, PDFName, PDFNumber, rgb, setCharacterSpacing } from '../vendor/pdf-lib.min.mjs';
import { embedFonts } from './fonts.mjs';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 76, bottom: 64, side: 56 };
const HEADER_Y = PAGE.height - 42;
const FOOTER_Y = 34;
const LINE_HEIGHT = 1.45;
const CELL_PADDING = 7;
const COLUMN_GAP = 14;
const HERO = { top: 58, bottom: 40, titleSize: 34, titleLines: 3, gap: 28 };
const RING = { size: 128, width: 12 };
// Large type looks loose unless the letters are set closer together.
const TIGHTEN_FROM = 13;
const TRACKING = -0.022;
const HEADINGS = {
  1: { size: 26, before: 44, after: 12 },
  2: { size: 14, before: 22, after: 7 },
  3: { size: 11, before: 12, after: 5 },
};
const CONTENTS_STYLES = {
  1: { size: 11.5, bold: true, indent: 0, before: 9 },
  2: { size: 9.5, bold: false, indent: 0, before: 1 },
};

export const CONTENT_WIDTH = PAGE.width - MARGIN.side * 2;

export const COLOURS = {
  text: rgb(0.07, 0.08, 0.11),
  muted: rgb(0.4, 0.42, 0.48),
  rule: rgb(0.89, 0.9, 0.92),
  accent: rgb(0.15, 0.33, 0.87),
  surface: rgb(0.96, 0.965, 0.975),
  white: rgb(1, 1, 1),
  ink: rgb(0.055, 0.07, 0.13),
  inkMuted: rgb(0.68, 0.72, 0.82),
  inkTrack: rgb(0.17, 0.2, 0.3),
  inkPotential: rgb(0.27, 0.35, 0.62),
  inkAccent: rgb(0.5, 0.66, 1),
  notice: rgb(1, 0.955, 0.87),
  noticeEdge: rgb(0.7, 0.4, 0),
};

const REPLACEMENTS = new Map([['\t', '    '], ['\u00a0', ' '], ['\u2011', '-'], ['\u2192', '->'], ['\u2212', '-']]);

const tint = ({ red, green, blue }, strength) => rgb(...[red, green, blue].map((part) => 1 - (1 - part) * strength));

function getArc(radius, share) {
  // A full circle has the same start and end, which draws nothing.
  const angle = Math.min(share, 0.9999) * Math.PI * 2;
  return `M 0 ${-radius} A ${radius} ${radius} 0 ${share > 0.5 ? 1 : 0} 1 ${radius * Math.sin(angle)} ${-radius * Math.cos(angle)}`;
}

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

  text(value, { size = 10, bold = false, mono = false, colour = COLOURS.text, indent = 0, after = 6, keepWith = 0 } = {}) {
    if (keepWith > 0) this.ensureSpace(keepWith);
    const font = this.fonts[mono ? 'mono' : bold ? 'bold' : 'regular'];
    for (const line of this.wrap(value, font, size, CONTENT_WIDTH - indent)) {
      this.ensureSpace(size * LINE_HEIGHT);
      this.drawLine(line, MARGIN.side + indent, { font, size, colour });
      this.y -= size * LINE_HEIGHT;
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
    this.text(value, { size, bold: true, after });
  }

  // The top of the first page: the kind of document, the product, one line of facts and, if given, a score.
  cover({ kicker, title, facts, score = null }) {
    const width = CONTENT_WIDTH - (score ? RING.size + HERO.gap : 0);
    const titles = this.clamp(title, this.fonts.bold, HERO.titleSize, width, HERO.titleLines);
    const titleHeight = titles.length * HERO.titleSize * 1.12;
    const details = facts.flatMap((fact) => this.clamp(fact, this.fonts.regular, 10.5, width, 1));
    const textHeight = 32 + titleHeight + 14 + details.length * 10.5 * LINE_HEIGHT;
    const height = HERO.top + Math.max(textHeight, score ? RING.size : 0) + HERO.bottom;
    this.page.drawRectangle({ x: 0, y: PAGE.height - height, width: PAGE.width, height, color: COLOURS.ink });
    this.y = PAGE.height - HERO.top;
    this.drawLine(this.clean(kicker), MARGIN.side, { font: this.fonts.bold, size: 11, colour: COLOURS.inkAccent });
    this.y -= 32;
    for (const line of titles) {
      this.drawLine(line, MARGIN.side, { font: this.fonts.bold, size: HERO.titleSize, colour: COLOURS.white });
      this.y -= HERO.titleSize * 1.12;
    }
    this.y -= 14;
    this.drawLines(details, MARGIN.side, { font: this.fonts.regular, size: 10.5, colour: COLOURS.inkMuted });
    if (score) this.drawRing(score, { x: PAGE.width - MARGIN.side - RING.size / 2, y: PAGE.height - HERO.top - (height - HERO.top - HERO.bottom) / 2 });
    this.y = PAGE.height - height - 26;
  }

  // The lighter part of the ring shows how far the score could rise.
  drawRing({ value, highest, label }, centre) {
    const radius = (RING.size - RING.width) / 2;
    for (const [share, colour] of [[1, COLOURS.inkTrack], [highest / 100, COLOURS.inkPotential], [value / 100, COLOURS.inkAccent]]) {
      if (share > 0) this.page.drawSvgPath(getArc(radius, share), { ...centre, borderColor: colour, borderWidth: RING.width });
    }
    const draw = (text, font, size, offset, colour) => {
      this.y = centre.y + offset + size;
      this.drawLine(text, centre.x - this.measure(text, font, size) / 2, { font, size, colour });
    };
    draw(String(value), this.fonts.bold, 40, -2, COLOURS.white);
    label.forEach((line, index) => draw(line, this.fonts.regular, 9, -19 - index * 13, COLOURS.inkMuted));
  }

  // One bar split by count, with a legend below. Parts are { label, count, colour }.
  breakdown(parts) {
    const total = parts.reduce((sum, { count }) => sum + count, 0);
    this.space(8);
    this.ensureSpace(80);
    const gap = 3;
    const shown = parts.filter(({ count }) => count > 0);
    const available = CONTENT_WIDTH - gap * (shown.length - 1);
    let x = MARGIN.side;
    for (const { count, colour } of shown) {
      const width = (count / total) * available;
      this.drawBox({ x, width, height: 12, radius: 4, colour });
      x += width + gap;
    }
    const top = this.y - 24;
    const column = CONTENT_WIDTH / parts.length;
    parts.forEach(({ label, count, colour }, index) => {
      const left = MARGIN.side + index * column;
      this.y = top;
      this.drawLine(String(count), left, { font: this.fonts.bold, size: 22, colour: count > 0 ? colour : COLOURS.muted });
      this.y = top - 29;
      this.drawLine(label, left, { font: this.fonts.regular, size: 9.5, colour: COLOURS.muted });
    });
    this.y = top - 44;
    this.space(22);
  }

  // Call once the cover is complete. The contents page is placed after it.
  endCover() {
    this.coverPages = this.document.getPageCount();
    this.addPage();
  }

  // Opens a finding: a tinted band with its title, its result and one line of detail.
  banner({ title, label, colour, detail }) {
    const padding = 16;
    const labelWidth = this.measure(label, this.fonts.bold, 10) + 12;
    const titles = this.wrap(title, this.fonts.bold, 15, CONTENT_WIDTH - padding * 2 - labelWidth);
    const height = padding * 2 + titles.length * 15 * 1.3 + 9.5 * LINE_HEIGHT;
    this.space(20);
    this.ensureSpace(height + 130);
    const target = { title: this.clean(title), level: 2, page: this.page, y: this.y + 6 };
    this.contents.push(target);
    const top = this.y;
    this.drawBox({ height, colour: tint(colour, 0.09) });
    this.y = top - padding - 1;
    this.drawLine(label, MARGIN.side + CONTENT_WIDTH - padding - labelWidth + 12, { font: this.fonts.bold, size: 10, colour });
    this.y = top - padding + 2;
    for (const line of titles) {
      this.drawLine(line, MARGIN.side + padding, { font: this.fonts.bold, size: 15, colour: COLOURS.text });
      this.y -= 15 * 1.3;
    }
    this.y -= 3;
    this.drawLines(this.clamp(detail, this.fonts.regular, 9.5, CONTENT_WIDTH - padding * 2, 1), MARGIN.side + padding, { font: this.fonts.regular, size: 9.5, colour: COLOURS.muted });
    this.y = top - height;
    this.space(14);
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
    this.table([['', 1]], entries.map(({ source, mono, detail }) => [[{ text: source, mono, bold: !mono, size: mono ? 8.5 : 9 }, { text: detail, colour: COLOURS.muted, size: 9.5 }]]), { rules: false, background: COLOURS.surface, padding: 9, after: 10 });
  }

  notice(title, body) {
    const size = 10;
    const width = CONTENT_WIDTH - 24;
    const lines = [
      ...this.wrap(title, this.fonts.bold, size, width).map((text) => [text, this.fonts.bold]),
      ...this.wrap(body, this.fonts.regular, size, width).map((text) => [text, this.fonts.regular]),
    ];
    const lineHeight = size * LINE_HEIGHT;
    while (lines.length > 0) {
      this.ensureSpace(Math.min(lines.length, 3) * lineHeight + 16);
      const chunk = lines.splice(0, Math.floor((this.y - MARGIN.bottom - 16) / lineHeight));
      const height = chunk.length * lineHeight + 16;
      this.drawBox({ height, radius: 8, colour: COLOURS.notice });
      this.y -= 8;
      for (const [text, font] of chunk) {
        this.drawLine(text, MARGIN.side + 14, { font, size, colour: COLOURS.text });
        this.y -= lineHeight;
      }
      this.y -= 8;
      if (lines.length > 0) this.addPage();
    }
    this.space(10);
  }

  // A cell is text, a part { text, bold, mono, colour, size, dot } or a list of parts shown one below the other.
  prepareCell(cell, width, defaults) {
    const parts = [cell ?? ''].flat().map((part) => ({ ...defaults, ...(typeof part === 'object' ? part : { text: part }) }));
    return parts.flatMap(({ text, bold = false, mono = false, colour = COLOURS.text, size, dot = null }) => {
      const font = this.fonts[mono ? 'mono' : bold ? 'bold' : 'regular'];
      const indent = dot ? size * 1.2 : 0;
      return this.wrap(text, font, size, width - indent).map((line, index) => ({ line, font, size, colour, indent, dot: index === 0 ? dot : null }));
    });
  }

  // Columns are [heading, share of width]. The header is left out if every heading is empty.
  // Rows that do not fit are continued on the next page.
  table(columns, rows, { size = 9, rules = true, background = null, padding = CELL_PADDING, after = 14 } = {}) {
    const inset = background ? COLUMN_GAP : 0;
    const total = columns.reduce((sum, [, share]) => sum + share, 0);
    const usable = CONTENT_WIDTH - inset * 2 - COLUMN_GAP * (columns.length - 1);
    const widths = columns.map(([, share]) => (share / total) * usable);
    const prepare = (cells, defaults = {}) => cells.map((cell, index) => this.prepareCell(cell, widths[index], { size, ...defaults }));
    const heightOf = (lines) => lines.reduce((sum, line) => sum + line.size * LINE_HEIGHT, 0);
    const rowHeight = (cells) => Math.max(...cells.map(heightOf)) + padding * 2;

    const draw = (cells, isHeader = false) => {
      const height = rowHeight(cells);
      const top = this.y;
      if (background) this.drawBox({ height, radius: 6, colour: background });
      let x = MARGIN.side + inset;
      cells.forEach((lines, index) => {
        this.y = top - padding;
        for (const { line, font, size: lineSize, colour, indent, dot } of lines) {
          if (dot) this.page.drawCircle({ x: x + lineSize * 0.36, y: this.y - lineSize * 0.65, size: lineSize * 0.34, color: dot });
          this.drawLines([line], x + indent, { font, size: lineSize, colour });
        }
        x += widths[index] + COLUMN_GAP;
      });
      this.y = top - height;
      if (rules) this.page.drawLine({ start: { x: MARGIN.side, y: this.y }, end: { x: MARGIN.side + CONTENT_WIDTH, y: this.y }, thickness: isHeader ? 1 : 0.6, color: isHeader ? COLOURS.text : COLOURS.rule });
      else if (background) this.y -= 5;
    };
    const splitCell = (lines, room) => {
      let used = 0;
      const count = lines.findIndex((line) => {
        used += line.size * LINE_HEIGHT;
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
    for (let row of prepared) {
      if (rowHeight(row) > available() && rowHeight(row) <= fullPage) startPage();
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
    this.text('Contents', { size: HEADINGS[1].size, bold: true, after: 8 });
    const lines = listed.map((target) => {
      const { size, before, bold, indent } = CONTENTS_STYLES[target.level];
      this.space(before);
      this.ensureSpace(size * LINE_HEIGHT);
      const line = { target, page: this.page, y: this.y - size, size, x: MARGIN.side + indent, font: bold ? this.fonts.bold : this.fonts.regular, colour: bold ? COLOURS.text : COLOURS.muted };
      this.y -= size * LINE_HEIGHT;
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
      const { context } = this.document;
      page.node.addAnnot(context.register(context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, y - 3, right, y + size],
        Border: [0, 0, 0],
        Dest: [target.page.ref, PDFName.of('XYZ'), null, PDFNumber.of(target.y), null],
      })));
    }
    this.insertAt = null;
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
