// Brand kits per client (idea from open-design's design systems, Apache 2.0): name, colours, font
// and logo. Shared by every project in userData/brand-kits.json; a project keeps a copy of its kit
// (project.brand) so it renders the same on another PC. Validated on every load and save.
const fs = require('node:fs');
const path = require('node:path');

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** A clean kit, or null. */
function cleanKit(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 60);
  if (!name) return null;
  const col = (v, d) => (HEX.test(String(v || '')) ? String(v).toUpperCase() : d);
  const font = String(raw.font || 'Montserrat').replace(/[^\p{L}\p{N} \-]/gu, '').trim().slice(0, 60) || 'Montserrat';
  const logo = typeof raw.logo === 'string' && raw.logo.length < 2000 && /\.(png|jpe?g|webp|svg)$/i.test(raw.logo) ? raw.logo : '';
  return { name, primary: col(raw.primary, '#D4AF37'), secondary: col(raw.secondary, '#0B0B0D'), text: col(raw.text, '#FFFFFF'), font, logo };
}

const slug = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'marca';

function createBrandStore(file) {
  const read = () => {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      const kits = {};
      for (const [id, k] of Object.entries(j?.kits || {})) {
        const c = cleanKit(k);
        if (c && /^[a-z0-9-]{1,40}$/.test(id)) kits[id] = c;
      }
      return { version: 1, kits };
    } catch {
      return { version: 1, kits: {} };
    }
  };
  const write = (data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 1), 'utf8');
    fs.renameSync(`${file}.tmp`, file);
  };
  return {
    list: () => read().kits,
    save(id, raw) {
      const kit = cleanKit(raw);
      if (!kit) throw new Error('Kit inválido: precisa de nome');
      const data = read();
      let key = id && /^[a-z0-9-]{1,40}$/.test(id) ? id : slug(kit.name);
      if (!id) for (let n = 2; data.kits[key]; n++) key = `${slug(kit.name)}-${n}`;
      data.kits[key] = kit;
      write(data);
      return { id: key, kit };
    },
    delete(id) {
      const data = read();
      delete data.kits[String(id)];
      write(data);
    },
  };
}

module.exports = { cleanKit, createBrandStore };
