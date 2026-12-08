export const literata = {
  unitsPerEm: 1000,
  ascent: 1177,
  descent: 308,
  pairKerning: -30,
  o: { advance: 760, left: 50, right: 710, bottom: -14, top: 715 },
  v: { advance: 737 },
  c: { advance: 699, left: 50, bottom: -14, top: 717 },
} as const;

export const headingLineHeightInEm = 26 / 18;

export const vOrigin = literata.o.advance + literata.pairKerning;
export const cOrigin = vOrigin + literata.v.advance + literata.pairKerning;
export const markWidth = cOrigin + literata.c.advance;

export const emblemBox = {
  width: `${String(markWidth / literata.unitsPerEm)}em`,
  height: `${String(headingLineHeightInEm)}em`,
} as const;
