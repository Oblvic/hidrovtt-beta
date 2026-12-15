// Gera frontend/shared/sheethelp.js a partir de docs/FICHAS-CUSTOM.md (guia simples, a aba Ajuda do editor da
// ficha custom) e de docs/FICHAS-CUSTOM-REFERENCIA.md (referência completa, o botão "Referência completa").
// Rodar depois de mudar a documentação:  npm run docs
const fs = require('fs');
const path = require('path');
const md = fs.readFileSync(path.join(__dirname, '..', 'docs', 'FICHAS-CUSTOM.md'), 'utf8');
const ref = fs.readFileSync(path.join(__dirname, '..', 'docs', 'FICHAS-CUSTOM-REFERENCIA.md'), 'utf8');
const out = `// GERADO por scripts/build-help.js a partir de docs/FICHAS-CUSTOM.md e docs/FICHAS-CUSTOM-REFERENCIA.md — não edite à mão.
(function (root) {
  const MD = ${JSON.stringify(md)};
  const REF = ${JSON.stringify(ref)};
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inline = (s) => esc(s).replace(/\`([^\`]+)\`/g, '<code>$1</code>').replace(/\\*\\*([^*]+)\\*\\*/g, '<b>$1</b>').replace(/(^|[^*])\\*([^*]+)\\*/g, '$1<i>$2</i>');
  // Markdown simples: títulos, parágrafos, listas, tabelas e blocos de código
  function html(src) {
    const lines = (src || MD).split('\\n'), out = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.startsWith('\`\`\`')) { const buf = []; while (++i < lines.length && !lines[i].startsWith('\`\`\`')) buf.push(lines[i]); out.push('<pre>' + esc(buf.join('\\n')) + '</pre>'); continue; }
      const h = /^(#{1,3}) (.*)$/.exec(l);
      if (h) { out.push(\`<h\${h[1].length + 1}>\${inline(h[2])}</h\${h[1].length + 1}>\`); continue; }
      if (l.startsWith('|')) {
        const rows = [];
        while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
        i--;
        const cells = (r) => r.slice(1, -1).split(/(?<!\\\\)\\|/).map((c) => c.trim());
        out.push('<table><tr>' + cells(rows[0]).map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr>' + rows.slice(2).map((r) => '<tr>' + cells(r).map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</table>');
        continue;
      }
      if (/^- /.test(l)) { const items = []; while (i < lines.length && /^- /.test(lines[i])) items.push(lines[i++].slice(2)); i--; out.push('<ul>' + items.map((t) => '<li>' + inline(t) + '</li>').join('') + '</ul>'); continue; }
      if (l.trim()) out.push('<p>' + inline(l) + '</p>');
    }
    return out.join('\\n');
  }
  const api = { md: MD, ref: REF, html: () => html(MD), htmlRef: () => html(REF) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroSheetHelp = api;
})(typeof window !== 'undefined' ? window : globalThis);
`;
fs.writeFileSync(path.join(__dirname, '..', 'frontend', 'shared', 'sheethelp.js'), out);
console.log('sheethelp.js gerado');
