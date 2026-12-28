import { readFileSync } from 'node:fs';
import { StandardFonts } from '../vendor/pdf-lib.min.mjs';

const FOLDER = new URL('../vendor/fonts/', import.meta.url);
const FILES = { regular: 'Inter-Regular', bold: 'Inter-SemiBold', heading: 'SourceSerif4-Regular', mono: 'JetBrainsMono-Regular' };
const FIRST_CODE = 32;
const LAST_CODE = 255;
const NONSYMBOLIC = 32;
const FIXED_PITCH = 1;
const SERIF = 2;

// pdf-lib needs a further library to embed font files. These fonts hold only the characters of the
// Windows-1252 set, so the encoder of a built-in font can be kept and its measurements replaced.
async function embedFont(document, name, metrics) {
  const { ascent, box, capHeight, descent, widths } = metrics;
  const font = await document.embedFont(StandardFonts.Helvetica);
  const { embedder } = font;
  const getWidth = (code) => widths[code - FIRST_CODE] ?? 0;
  embedder.widthOfTextAtSize = (text, size) => (
    embedder.encodeTextAsGlyphs(text).reduce((sum, { code }) => sum + getWidth(code), 0) * size) / 1000;
  embedder.embedIntoContext = (context, reference) => {
    const data = readFileSync(new URL(`${name}.ttf`, FOLDER));
    // The six letters mark a font that holds only some of its characters.
    const fontName = `PDPAAA+${name}`;
    const descriptor = context.register(context.obj({
      Type: 'FontDescriptor',
      FontName: fontName,
      Flags: NONSYMBOLIC + (name.includes('Mono') ? FIXED_PITCH : 0) + (name.includes('Serif') ? SERIF : 0),
      FontBBox: box,
      ItalicAngle: 0,
      Ascent: ascent,
      Descent: descent,
      CapHeight: capHeight,
      StemV: name.includes('SemiBold') ? 120 : 80,
      FontFile2: context.register(context.flateStream(data, { Length1: data.length })),
    }));
    context.assign(reference, context.obj({
      Type: 'Font',
      Subtype: 'TrueType',
      BaseFont: fontName,
      Encoding: 'WinAnsiEncoding',
      FirstChar: FIRST_CODE,
      LastChar: LAST_CODE,
      Widths: widths,
      FontDescriptor: descriptor,
    }));
    return reference;
  };
  return font;
}

export async function embedFonts(document) {
  const metrics = JSON.parse(readFileSync(new URL('metrics.json', FOLDER), 'utf8'));
  const fonts = {};
  for (const [style, name] of Object.entries(FILES)) fonts[style] = await embedFont(document, name, metrics[name]);
  return fonts;
}
