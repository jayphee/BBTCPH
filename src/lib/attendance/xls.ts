/**
 * Minimal reader for old Excel 97-2003 (.xls, BIFF8) files, enough for the fingerprint device's export:
 * returns each worksheet as a grid of cell text. No external dependency.
 */
export type Grid = string[][];

const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;

function readCfbStream(buf: Uint8Array, names: string[]): Uint8Array {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (!sig.every((b, i) => buf[i] === b)) throw new Error("This is not an Excel 97-2003 (.xls) file.");
  const sectorSize = 1 << dv.getUint16(30, true);
  const miniSectorSize = 1 << dv.getUint16(32, true);
  const numFatSectors = dv.getUint32(44, true);
  const firstDirSector = dv.getUint32(48, true);
  const miniCutoff = dv.getUint32(56, true);
  const firstMiniFat = dv.getUint32(60, true);
  let difatSector = dv.getUint32(68, true);
  const offset = (s: number) => (s + 1) * sectorSize;

  // FAT sector list from the header DIFAT plus any DIFAT sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109 && fatSectors.length < numFatSectors; i++) fatSectors.push(dv.getUint32(76 + i * 4, true));
  let guard = 0;
  while (difatSector !== ENDOFCHAIN && difatSector !== FREESECT && fatSectors.length < numFatSectors && guard++ < 10000) {
    const o = offset(difatSector);
    for (let i = 0; i < sectorSize / 4 - 1 && fatSectors.length < numFatSectors; i++) fatSectors.push(dv.getUint32(o + i * 4, true));
    difatSector = dv.getUint32(o + sectorSize - 4, true);
  }
  const fat: number[] = [];
  for (const s of fatSectors) {
    const o = offset(s);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(dv.getUint32(o + i * 4, true));
  }
  const chain = (start: number, table: number[]) => {
    const out: number[] = [];
    for (let s = start; s !== ENDOFCHAIN && s !== FREESECT && s < table.length && out.length <= table.length; s = table[s]) out.push(s);
    return out;
  };
  const readChain = (start: number) => {
    const sectors = chain(start, fat);
    const out = new Uint8Array(sectors.length * sectorSize);
    sectors.forEach((s, i) => out.set(buf.subarray(offset(s), offset(s) + sectorSize), i * sectorSize));
    return out;
  };

  const dir = readChain(firstDirSector);
  const ddv = new DataView(dir.buffer);
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = ddv.getUint16(o + 64, true);
    let name = "";
    for (let i = 0; i < Math.max(0, len / 2 - 1); i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    entries.push({ name, type: dir[o + 66], start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true) });
  }
  const entry = entries.find((e) => e.type === 2 && names.includes(e.name));
  if (!entry) throw new Error("No worksheet data found in this file.");
  if (entry.size >= miniCutoff) return readChain(entry.start).subarray(0, entry.size);

  // Small stream: stored in the mini stream.
  const root = entries[0];
  const miniStream = readChain(root.start);
  const miniFatBytes = readChain(firstMiniFat);
  const mdv = new DataView(miniFatBytes.buffer);
  const miniFat: number[] = [];
  for (let i = 0; i < miniFatBytes.length / 4; i++) miniFat.push(mdv.getUint32(i * 4, true));
  const sectors = chain(entry.start, miniFat);
  const out = new Uint8Array(sectors.length * miniSectorSize);
  sectors.forEach((s, i) => out.set(miniStream.subarray(s * miniSectorSize, (s + 1) * miniSectorSize), i * miniSectorSize));
  return out.subarray(0, entry.size);
}

function rkValue(rk: number) {
  let v: number;
  if (rk & 2) v = rk >> 2;
  else {
    const b = new DataView(new ArrayBuffer(8));
    b.setUint32(4, rk & 0xfffffffc, true);
    v = b.getFloat64(0, true);
  }
  return rk & 1 ? v / 100 : v;
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(6)));

/** Reads every worksheet of an .xls file into grids of text. */
export function readXls(data: ArrayBuffer | Uint8Array): { name: string; grid: Grid }[] {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const wb = readCfbStream(bytes, ["Workbook", "Book"]);
  const dv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);

  // Split into records.
  const recs: { type: number; data: Uint8Array }[] = [];
  for (let o = 0; o + 4 <= wb.length; ) {
    const type = dv.getUint16(o, true);
    const len = dv.getUint16(o + 2, true);
    recs.push({ type, data: wb.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
  }

  const sst: string[] = [];
  const sheetNames: string[] = [];
  const sheets: { name: string; grid: Grid }[] = [];
  let current: Grid | null = null;
  const put = (r: number, c: number, v: string) => {
    if (!current) return;
    while (current.length <= r) current.push([]);
    const row = current[r];
    while (row.length <= c) row.push("");
    row[c] = v;
  };

  for (let i = 0; i < recs.length; i++) {
    const { type, data: d } = recs[i];
    const rdv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    switch (type) {
      case 0x0809: { // BOF
        const kind = rdv.getUint16(2, true);
        if (kind === 0x0010) current = [];
        break;
      }
      case 0x000a: // EOF
        if (current) { sheets.push({ name: sheetNames[sheets.length] ?? `Sheet${sheets.length + 1}`, grid: current }); current = null; }
        break;
      case 0x0085: { // BOUNDSHEET
        const len = d[6];
        sheetNames.push(readStr(d, 8, len, d[7] & 1 ? 2 : 1)); // flags byte at 7, characters from 8
        break;
      }
      case 0x00fc: { // SST (+ CONTINUE)
        const parts = [d];
        while (recs[i + 1]?.type === 0x003c) parts.push(recs[++i].data);
        readSst(parts, sst);
        break;
      }
      case 0x00fd: // LABELSST
        put(rdv.getUint16(0, true), rdv.getUint16(2, true), sst[rdv.getUint32(6, true)] ?? "");
        break;
      case 0x0204: { // LABEL
        const len = rdv.getUint16(6, true);
        put(rdv.getUint16(0, true), rdv.getUint16(2, true), readStr(d, 9, len, d[8] & 1 ? 2 : 1));
        break;
      }
      case 0x0203: // NUMBER
        put(rdv.getUint16(0, true), rdv.getUint16(2, true), num(rdv.getFloat64(6, true)));
        break;
      case 0x027e: // RK
        put(rdv.getUint16(0, true), rdv.getUint16(2, true), num(rkValue(rdv.getInt32(6, true))));
        break;
      case 0x00bd: { // MULRK
        const r = rdv.getUint16(0, true);
        const first = rdv.getUint16(2, true);
        const n = (d.length - 6) / 6;
        for (let k = 0; k < n; k++) put(r, first + k, num(rkValue(rdv.getInt32(4 + k * 6 + 2, true))));
        break;
      }
    }
  }
  return sheets;
}

function readStr(d: Uint8Array, at: number, len: number, width: 1 | 2) {
  let s = "";
  for (let i = 0; i < len; i++) s += String.fromCharCode(width === 2 ? d[at + i * 2] | (d[at + i * 2 + 1] << 8) : d[at + i]);
  return s;
}

/** Shared string table; strings may continue across CONTINUE records, each restarting with a flags byte. */
function readSst(parts: Uint8Array[], out: string[]) {
  let p = 0;
  let o = 8; // skip total and unique counts
  const total = new DataView(parts[0].buffer, parts[0].byteOffset).getUint32(4, true);
  const byte = () => {
    while (o >= parts[p].length) { p++; o = 0; if (p >= parts.length) throw new Error("Bad string table"); }
    return parts[p][o++];
  };
  const u16 = () => byte() | (byte() << 8);
  const u32 = () => (u16() | (u16() << 16)) >>> 0;
  for (let n = 0; n < total; n++) {
    if (p >= parts.length || (p === parts.length - 1 && o >= parts[p].length)) break;
    const len = u16();
    let flags = byte();
    const runs = flags & 0x08 ? u16() : 0;
    const ext = flags & 0x04 ? u32() : 0;
    let s = "";
    for (let i = 0; i < len; i++) {
      if (o >= parts[p].length) { p++; o = 0; flags = byte(); } // new record: new flags byte
      s += String.fromCharCode(flags & 1 ? u16() : byte());
    }
    for (let i = 0; i < runs * 4 + ext; i++) byte();
    out.push(s);
  }
}
