(function(root) {
  const RECORD = "REFI_OFFICE_FUNCTION_DATA";
  const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true });
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 3988292384 ^ n >>> 1 : n >>> 1;
    return n >>> 0;
  });
  function crc32(b) {
    let c = 4294967295;
    for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  }
  const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  function readZip(bytes) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const bad = (why) => {
      throw new Error(`The workbook can't be read (${why}).`);
    };
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (d.getUint32(i, true) === 101010256) {
      end = i;
      break;
    }
    if (end < 0) bad("it isn't a saved Excel workbook");
    const count = d.getUint16(end + 10, true);
    let p = d.getUint32(end + 16, true);
    if (count === 65535 || p === 4294967295) bad("it uses a zip format this page doesn't support");
    const out = [];
    for (let i = 0; i < count; i++) {
      if (p + 46 > bytes.length || d.getUint32(p, true) !== 33639248) bad("its list of contents is damaged");
      const flags = d.getUint16(p + 8, true), method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true);
      const size = d.getUint32(p + 24, true), nameLen = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true);
      if (flags & 1) bad("it is password protected");
      if (method !== 0 && method !== 8) bad("it uses a compression this page doesn't support");
      if ([csize, size, at].includes(4294967295)) bad("it uses a zip format this page doesn't support");
      if (at + 30 > bytes.length || d.getUint32(at, true) !== 67324752) bad("one of its parts is damaged");
      const start = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true);
      if (start + csize > bytes.length) bad("it is incomplete");
      out.push({
        name: dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)),
        flags,
        method,
        size,
        csize,
        crc: d.getUint32(p + 16, true),
        time: d.getUint32(p + 12, true),
        attrs: d.getUint32(p + 38, true),
        data: bytes.subarray(start, start + csize)
      });
      p += 46 + nameLen + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    if (new Set(out.map((e) => e.name)).size !== out.length) bad("it lists the same part twice");
    return out;
  }
  async function unpack(e) {
    const b = e.method === 8 ? await through(e.data, new DecompressionStream("deflate-raw")) : e.data;
    if (b.length !== e.size || crc32(b) !== e.crc) throw new Error(`The workbook is damaged (${e.name}).`);
    return b;
  }
  async function repack(e, bytes) {
    const data = await through(bytes, new CompressionStream("deflate-raw"));
    return { ...e, method: 8, flags: e.flags & 2048, size: bytes.length, csize: data.length, crc: crc32(bytes), data };
  }
  function writeZip(entries) {
    const names = entries.map((e) => enc.encode(e.name));
    const total = entries.reduce((n, e, i) => n + 76 + 2 * names[i].length + e.data.length, 22);
    const out = new Uint8Array(total), d = new DataView(out.buffer), at = [];
    let p = 0;
    const common = (q, e, i) => {
      d.setUint16(q, 20, true);
      d.setUint16(q + 2, e.flags & ~8, true);
      d.setUint16(q + 4, e.method, true);
      d.setUint32(q + 6, e.time, true);
      d.setUint32(q + 10, e.crc, true);
      d.setUint32(q + 14, e.data.length, true);
      d.setUint32(q + 18, e.size, true);
      d.setUint16(q + 22, names[i].length, true);
      d.setUint16(q + 24, 0, true);
    };
    entries.forEach((e, i) => {
      at.push(p);
      d.setUint32(p, 67324752, true);
      common(p + 4, e, i);
      out.set(names[i], p + 30);
      out.set(e.data, p + 30 + names[i].length);
      p += 30 + names[i].length + e.data.length;
    });
    const start = p;
    entries.forEach((e, i) => {
      d.setUint32(p, 33639248, true);
      d.setUint16(p + 4, 20, true);
      common(p + 6, e, i);
      d.setUint32(p + 38, e.attrs, true);
      d.setUint32(p + 42, at[i], true);
      out.set(names[i], p + 46);
      p += 46 + names[i].length;
    });
    d.setUint32(p, 101010256, true);
    d.setUint16(p + 8, entries.length, true);
    d.setUint16(p + 10, entries.length, true);
    d.setUint32(p + 12, p - start, true);
    d.setUint32(p + 16, start, true);
    return out;
  }
  const colNum = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const colName = (n) => {
    let s = "";
    for (; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
    return s;
  };
  function parse(ref) {
    const m = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(ref);
    if (!m) throw new Error(`The workbook has a range this page can't read (${ref}).`);
    return [+m[2], colNum(m[1]), +(m[4] || m[2]), colNum(m[3] || m[1])];
  }
  const text = ([r, c, r2, c2]) => colName(c) + r + (r === r2 && c === c2 ? "" : ":" + colName(c2) + r2);
  const isOne = (b) => b[0] === b[2] && b[1] === b[3];
  const within = (r, c, b) => r >= b[0] && r <= b[2] && c >= b[1] && c <= b[3];
  const overlap = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const CELL = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const ANCHOR = /(<c r="([A-Z]+)(\d+)"[^>]*\bcm="\d+"[^>]*><f (?=[^>]*\bt="array")[^>]*\bref=")([^"]+)("[^>]*>)([^<]*)/g;
  const hasValue = (body) => !!body && /<v[ >]|<is>/.test(body);
  const EMPTY_FORMULA = /<f ca="1"\s*(?:\/>|><\/f>)/;
  function formulas(xml, sheet) {
    const anchors = [...xml.matchAll(ANCHOR)].filter((m) => m[6].includes("RDP.Data(")).map((m) => ({ row: +m[3], col: colNum(m[2]), saved: parse(m[4]) }));
    if (!anchors.length) return [];
    const rows = /* @__PURE__ */ new Map();
    for (const m of xml.matchAll(CELL)) if (hasValue(m[4])) {
      if (!rows.has(+m[2])) rows.set(+m[2], /* @__PURE__ */ new Set());
      rows.get(+m[2]).add(colNum(m[1]));
    }
    const has = (r, c) => rows.get(r)?.has(c) || false;
    for (const a of anchors) {
      a.sheet = sheet;
      if (a.saved[0] !== a.row || a.saved[1] !== a.col) throw new Error(`${sheet}!${colName(a.col)}${a.row}: its saved range (${text(a.saved)}) starts in another cell.`);
      const run = (r) => {
        let w2 = 0;
        while (has(r, a.col + w2)) w2++;
        return w2;
      };
      let w = Math.max(1, run(a.row)), h = 1;
      if (w > 1 || has(a.row + 1, a.col)) {
        w = Math.max(w, run(a.row - 1));
        const any = (r) => {
          for (let c = a.col; c < a.col + w; c++) if (has(r, c)) return true;
          return false;
        };
        while (any(a.row + h)) h++;
      }
      a.block = [a.row, a.col, a.row + h - 1, a.col + w - 1];
      a.form = !isOne(a.saved) ? "lite" : !isOne(a.block) ? "full" : "either";
    }
    return anchors;
  }
  function checkRanges(xml, anchors, boxOf) {
    const boxes = anchors.map(boxOf);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      if (overlap(a, b)) throw new Error(`Two Refinitiv formulas on ${anchors[0].sheet} would fill the same cells (${text(a)} and ${text(b)}).`);
    }));
    for (const m of xml.matchAll(CELL)) {
      if (!m[4] || !/<f[ >/]/.test(m[4])) continue;
      const r = +m[2], c = colNum(m[1]);
      boxes.forEach((b, i) => {
        if (within(r, c, b) && !(r === anchors[i].row && c === anchors[i].col) && /<f[ >/]/.test(m[4].replace(EMPTY_FORMULA, "")))
          throw new Error(`${anchors[0].sheet}!${m[1]}${r} is a formula among a Refinitiv formula's results.`);
      });
    }
  }
  function readRecord(bytes, sheet) {
    let doc;
    try {
      doc = JSON.parse(new TextDecoder("utf-16le").decode(bytes).replace(/\0+$/, ""));
    } catch (e) {
      throw new Error(`The Refinitiv record for ${sheet} can't be read.`);
    }
    const out = /* @__PURE__ */ new Map();
    for (const [key, ranges] of Object.entries(doc)) {
      const m = /^\[(\d+):(\d+)\]=/.exec(key);
      if (!m || typeof ranges !== "string") throw new Error(`The Refinitiv record for ${sheet} isn't in the expected form.`);
      const box = [+m[1] + 1, +m[2] + 1, +m[1] + 1, +m[2] + 1];
      for (const part of ranges.split(",").filter(Boolean)) {
        const b = parse(part.trim());
        box[0] = Math.min(box[0], b[0]);
        box[1] = Math.min(box[1], b[1]);
        box[2] = Math.max(box[2], b[2]);
        box[3] = Math.max(box[3], b[3]);
      }
      out.set(`${box[0]}:${box[1]}`, box);
    }
    return out;
  }
  const setRanges = (xml, anchors, boxOf) => {
    const at = new Map(anchors.map((a) => [`${a.row}:${a.col}`, a]));
    return xml.replace(ANCHOR, (all, before, col, row, ref, after, f) => {
      const a = f.includes("RDP.Data(") && at.get(`${row}:${colNum(col)}`);
      return a ? before + text(boxOf(a)) + after + f : all;
    });
  };
  const eachResult = (xml, anchors, boxOf, change) => {
    const list = anchors.map((a) => [a, boxOf(a)]);
    return xml.replace(CELL, (all, col, row, attrs, body) => {
      const r = +row, c = colNum(col);
      return list.some(([a, b]) => within(r, c, b) && !(r === a.row && c === a.col)) ? change(all, col, row, attrs, body) : all;
    });
  };
  const withoutType = (attrs) => attrs.replace(/ t="[^"]*"/, "");
  function sheetToLite(xml, anchors, strings) {
    const todo = anchors.filter((a) => a.form === "full"), box = (a) => a.form === "full" ? a.block : a.saved;
    checkRanges(xml, anchors, box);
    xml = eachResult(xml, todo, box, (all, col, row, attrs, body) => {
      if (!/ t="s"/.test(attrs)) return all;
      const s = strings[+/<v>(\d+)<\/v>/.exec(body || "")?.[1]];
      if (s === void 0) throw new Error(`${anchors[0].sheet}!${col}${row}: its text is missing from the workbook.`);
      return `<c r="${col}${row}"${withoutType(attrs)} t="str"><v>${s}</v></c>`;
    });
    return setRanges(xml, todo, box);
  }
  const attr = (tag, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const resolve = (base, target) => {
    const out = target.startsWith("/") ? [] : base.split("/").slice(0, -1);
    for (const part of target.split("/")) if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
    return out.join("/");
  };
  const relsOf = (path) => path.replace(/([^/]+)$/, "_rels/$1.rels");
  const relations = (xml, base) => new Map([...xml.matchAll(/<Relationship\s([^>]*?)\/?>/g)].map((m) => [attr(m[1], "Id"), resolve(base, attr(m[1], "Target") || "")]));
  async function read(bytes) {
    const entries = readZip(bytes), byName = new Map(entries.map((e) => [e.name, e]));
    const xmlOf = async (name) => {
      if (!byName.has(name)) throw new Error(`The workbook has no ${name}.`);
      return dec.decode(await unpack(byName.get(name)));
    };
    const book = await xmlOf("xl/workbook.xml"), rels = relations(await xmlOf("xl/_rels/workbook.xml.rels"), "xl/workbook.xml");
    const sheets = [];
    for (const m of book.matchAll(/<(?:\w+:)?sheet\s([^>]*?)\/?>/g)) {
      const path = rels.get(attr(m[1], "r:id")), name = unescape(attr(m[1], "name") || "");
      if (!path?.startsWith("xl/worksheets/")) continue;
      const xml = await xmlOf(path), anchors = xml.includes("RDP.Data(") ? formulas(xml, name) : [];
      if (anchors.length) sheets.push({ name, path, xml, anchors });
    }
    return { entries, byName, xmlOf, sheets };
  }
  const formOf = (sheets) => {
    const forms = new Set(sheets.flatMap((s) => s.anchors.map((a) => a.form)).filter((f) => f !== "either"));
    return forms.size > 1 ? "mixed" : [...forms][0] || "either";
  };
  async function convert(bytes) {
    if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined")
      throw new Error("This browser is too old to make the copy. Update it, or use a recent Chrome, Edge, Safari or Firefox.");
    const { entries, byName, xmlOf, sheets } = await read(bytes);
    if (!sheets.length) throw new Error("This workbook has no Refinitiv formulas.");
    const from = formOf(sheets);
    if (from === "lite" || from === "either") return { bytes, from, changed: 0 };
    const fresh = /* @__PURE__ */ new Map(), gone = /* @__PURE__ */ new Set();
    let changed = 0, strings = null;
    for (const s of sheets) {
      const todo = s.anchors.filter((a) => a.form === "full");
      let xml = s.xml;
      const tag = [...xml.matchAll(/<customPr\s([^>]*?)\/>/g)].find((m) => attr(m[1], "name") === RECORD);
      if (tag) {
        const relsName = relsOf(s.path), relsXml = await xmlOf(relsName), id = attr(tag[1], "r:id");
        const part = relations(relsXml, s.path).get(id);
        if (!part || !byName.has(part)) throw new Error(`The Refinitiv record for ${s.name} is missing.`);
        const record = readRecord(await unpack(byName.get(part)), s.name);
        for (const a of todo) {
          const box = record.get(`${a.row}:${a.col}`), where = `${s.name}!${colName(a.col)}${a.row}`;
          if (!box) throw new Error(`Refinitiv has no record of what ${where} filled, so its range can't be checked.`);
          if (text(box) !== text(a.block)) throw new Error(`${where} fills ${text(a.block)}, but Refinitiv's record says ${text(box)}.`);
        }
        xml = xml.replace(tag[0], "").replace("<customProperties></customProperties>", "");
        fresh.set(relsName, relsXml.replace(/<Relationship\s[^>]*?\/?>/g, (t) => attr(t.replace(/^<Relationship/, ""), "Id") === id ? "" : t));
        gone.add(part);
      }
      if (todo.length && !strings) strings = sharedStrings(byName.has("xl/sharedStrings.xml") ? await xmlOf("xl/sharedStrings.xml") : "");
      xml = sheetToLite(xml, s.anchors, strings || []);
      changed += todo.length;
      fresh.set(s.path, xml);
    }
    const out = [];
    for (const e of entries) {
      if (gone.has(e.name)) continue;
      out.push(fresh.has(e.name) ? await repack(e, enc.encode(fresh.get(e.name))) : e);
    }
    const made = writeZip(out);
    if (formOf((await read(made)).sheets) !== "lite") throw new Error("The new copy didn't pass its final check, so it wasn't downloaded.");
    return { bytes: made, from, changed };
  }
  const sharedStrings = (xml) => [...xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => [...(m[1] || "").replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""));
  root.SMIF_XLSX = { convert, read, formOf, readZip, writeZip, unpack, repack, crc32, sharedStrings };
})(typeof globalThis !== "undefined" ? globalThis : window);
