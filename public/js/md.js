/* LifeVault safe Markdown renderer (UMD, no dependencies).
   Node: const md = require('./md.js'); md.render(text)
   Browser: window.LVMarkdown.render(text)
   Safety: ALL input is HTML-escaped first; only a fixed set of tags is ever produced;
   link/image URLs are allow-listed (http/https/mailto/relative; images https/relative). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LVMarkdown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }

  // ---- URL allow-list (u is already escaped; validate its decoded form) ----
  function safeUrl(u, isImage) {
    var d = unesc(u).trim();
    if (!d || /[\s\x00-\x1f\x7f\\<>"'`]/.test(d)) return null;
    if (/^https:\/\//i.test(d)) return d.length > 8 ? { url: u.trim(), external: true } : null;
    if (!isImage && /^http:\/\//i.test(d)) return d.length > 7 ? { url: u.trim(), external: true } : null;
    if (!isImage && /^mailto:[^\s@]+@[^\s@]+$/i.test(d)) return { url: u.trim(), external: false };
    if (/^\/(?!\/)/.test(d) || (!isImage && /^#/.test(d)) || /^\.\.?\//.test(d)) return { url: u.trim(), external: false };
    return null;
  }

  // linear-time code span scanner (avoids regex backtracking)
  function codeSpans(s, wrap) {
    var out = '', i = 0, n = s.length;
    while (i < n) {
      var a = s.indexOf('`', i);
      if (a < 0) { out += s.slice(i); break; }
      var b = a; while (b < n && s[b] === '`') b++;
      var k = b - a, j = b, found = -1;
      while (j < n) {
        var c = s.indexOf('`', j);
        if (c < 0) break;
        var d = c; while (d < n && s[d] === '`') d++;
        if (d - c === k) { found = c; break; }
        j = d;
      }
      if (found < 0 || found === b) { out += s.slice(i, b); i = b; continue; }
      out += s.slice(i, a) + wrap(s.slice(b, found));
      i = found + k;
    }
    return out;
  }

  // ---- inline ----
  function inline(s, depth) {
    depth = depth || 0;
    var stash = [];
    function keep(html) { stash.push(html); return '\u0000' + (stash.length - 1) + '\u0000'; }
    s = s.replace(/\u0000/g, '');
    // code spans
    s = codeSpans(s, function (c) { return keep('<code>' + c.trim() + '</code>'); });
    // images
    s = s.replace(/!\[([^\]]*)\]\(\s*([^()\s]+)(?:\s+&quot;[^()]*?&quot;)?\s*\)/g, function (m, alt, url) {
      var ok = safeUrl(url, true);
      if (!ok) return alt;
      return keep('<img src="' + ok.url + '" alt="' + alt + '" loading="lazy" decoding="async">');
    });
    // links
    if (depth < 3) {
      s = s.replace(/\[([^\]]+)\]\(\s*([^()\s]+)(?:\s+&quot;[^()]*?&quot;)?\s*\)/g, function (m, text, url) {
        var ok = safeUrl(url, false);
        var inner = inline(text, depth + 1);
        if (!ok) return inner;
        return keep('<a href="' + ok.url + '"' + (ok.external ? ' target="_blank" rel="noopener"' : '') + '>' + inner + '</a>');
      });
    }
    // emphasis
    s = s.replace(/\*\*\*(?!\s)([\s\S]+?)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*(?!\s)([\s\S]+?)(?<!\s)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\w])__(?!\s)([\s\S]+?)(?<!\s)__(?!\w)/g, '$1<strong>$2</strong>');
    s = s.replace(/\*(?!\s)([^*]+?)(?<!\s)\*/g, '<em>$1</em>');
    s = s.replace(/(^|[^\w])_(?!\s)([^_]+?)(?<!\s)_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/~~(?!\s)([\s\S]+?)(?<!\s)~~/g, '<del>$1</del>');
    // restore stash (may be nested)
    for (var i = 0; i < 4 && /\u0000\d+\u0000/.test(s); i++) {
      s = s.replace(/\u0000(\d+)\u0000/g, function (m, n) { return stash[+n] != null ? stash[+n] : ''; });
    }
    return s.replace(/\u0000/g, '');
  }

  function plain(escaped) {
    var t = escaped.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]/g, '');
    return unesc(t).trim();
  }
  function slugify(t) {
    var s = t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || 'section';
  }

  // ---- block ----
  var RE = {
    fence: /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/,
    heading: /^\s{0,3}(#{1,4})\s+(.+?)\s*#*\s*$/,
    hr: /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/,
    quote: /^\s{0,3}&gt;\s?/,
    ul: /^(\s*)[-*+]\s+(.*)$/,
    ol: /^(\s*)\d{1,9}[.)]\s+(.*)$/,
    tsep: /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/
  };
  function indentOf(l) { return l.match(/^\s*/)[0].replace(/\t/g, '    ').length; }
  function isBlank(l) { return /^\s*$/.test(l); }
  function startsBlock(l) {
    return RE.fence.test(l) || RE.heading.test(l) || RE.hr.test(l) || RE.quote.test(l) || RE.ul.test(l) || RE.ol.test(l);
  }
  function splitRow(l) {
    l = l.trim().replace(/^\|/, '').replace(/\|$/, '');
    return l.split('|').map(function (c) { return c.trim(); });
  }

  function blocks(lines, ctx) {
    var out = [], i = 0, m;
    while (i < lines.length) {
      var l = lines[i];
      if (isBlank(l)) { i++; continue; }

      if ((m = l.match(RE.fence))) {
        var fch = m[1][0], flen = m[1].length, lang = m[2].replace(/[^\w+#.-]/g, '');
        var buf = []; i++;
        while (i < lines.length) {
          var cm = lines[i].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
          if (cm && cm[1][0] === fch && cm[1].length >= flen) { i++; break; }
          buf.push(lines[i]); i++;
        }
        out.push('<pre><code' + (lang ? ' class="language-' + lang + '"' : '') + '>' + buf.join('\n') + '\n</code></pre>');
        continue;
      }
      if ((m = l.match(RE.heading))) {
        var lvl = m[1].length, raw = m[2], html = inline(raw), idAttr = '';
        if (lvl === 2 || lvl === 3) {
          var text = plain(raw), id = slugify(text), n = 1, base = id;
          while (ctx.ids[id]) { n++; id = base + '-' + n; }
          ctx.ids[id] = 1;
          idAttr = ' id="' + id + '"';
          ctx.headings.push({ level: lvl, id: id, text: text, html: html.replace(/<[^>]*>/g, '') });
        }
        out.push('<h' + lvl + idAttr + '>' + html + '</h' + lvl + '>');
        i++; continue;
      }
      if (RE.hr.test(l)) { out.push('<hr>'); i++; continue; }
      if (RE.quote.test(l)) {
        var q = [];
        while (i < lines.length && !isBlank(lines[i]) && (RE.quote.test(lines[i]) || !startsBlock(lines[i]))) {
          q.push(lines[i].replace(RE.quote, '')); i++;
        }
        out.push('<blockquote>' + blocks(q, ctx).join('') + '</blockquote>');
        continue;
      }
      if (RE.ul.test(l) || RE.ol.test(l)) {
        var res = list(lines, i, ctx); out.push(res.html); i = res.next; continue;
      }
      // table
      if (l.indexOf('|') >= 0 && i + 1 < lines.length && lines[i + 1].indexOf('-') >= 0 && lines[i + 1].indexOf('|') >= 0 && RE.tsep.test(lines[i + 1])) {
        var head = splitRow(l), rows = []; i += 2;
        while (i < lines.length && !isBlank(lines[i]) && lines[i].indexOf('|') >= 0) { rows.push(splitRow(lines[i])); i++; }
        var t = '<table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead>';
        if (rows.length) t += '<tbody>' + rows.map(function (r) {
          var cells = '';
          for (var k = 0; k < head.length; k++) cells += '<td>' + inline(r[k] || '') + '</td>';
          return '<tr>' + cells + '</tr>';
        }).join('') + '</tbody>';
        out.push(t + '</table>');
        continue;
      }
      // paragraph
      var p = [l]; i++;
      while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i])) { p.push(lines[i]); i++; }
      out.push('<p>' + inline(p.map(function (x) { return x.trim(); }).join('\n')).replace(/\n/g, '<br>\n') + '</p>');
    }
    return out;
  }

  function list(lines, i, ctx) {
    var first = lines[i], ordered = RE.ol.test(first) && !RE.ul.test(first);
    var base = indentOf(first), items = [], cur = null;
    while (i < lines.length) {
      var l = lines[i];
      if (isBlank(l)) {
        // blank line: continue only if the next non-blank line is still part of this list
        var j = i + 1; while (j < lines.length && isBlank(lines[j])) j++;
        if (j < lines.length && (indentOf(lines[j]) > base || (indentOf(lines[j]) === base && (ordered ? RE.ol : RE.ul).test(lines[j]) && !RE.hr.test(lines[j])))) {
          if (cur) cur.push(''); i = j; continue;
        }
        break;
      }
      var ind = indentOf(l);
      if (ind <= base && RE.hr.test(l)) break;
      var mm = ind <= base ? (ordered ? l.match(RE.ol) : l.match(RE.ul)) : null;
      if (ind <= base && !mm) break;
      if (mm) { cur = [mm[2]]; items.push(cur); i++; continue; }
      if (!cur) break;
      cur.push(l.slice(Math.min(ind, base + 2) > 0 ? Math.min(ind, base + 2) : 0)); // de-indent continuation / nested
      i++;
    }
    var tag = ordered ? 'ol' : 'ul';
    var html = '<' + tag + '>' + items.map(function (it) {
      var body = blocks(it, ctx).join('');
      // tight list: unwrap single paragraph
      var one = body.match(/^<p>([\s\S]*?)<\/p>(?!\s*<p>)([\s\S]*)$/);
      if (one && body.indexOf('<p>', 3) < 0) body = one[1] + one[2];
      return '<li>' + body + '</li>';
    }).join('') + '</' + tag + '>';
    return { html: html, next: i };
  }

  function run(md) {
    var text = String(md == null ? '' : md).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
    var ctx = { ids: {}, headings: [] };
    var html = blocks(esc(text).split('\n'), ctx).join('\n');
    return { html: html, headings: ctx.headings };
  }

  function render(md) { return run(md).html; }
  function toc(md) { return run(md).headings.map(function (h) { return { level: h.level, id: h.id, text: h.text, html: esc(h.text) }; }); }
  function readingTime(md) {
    var t = String(md == null ? '' : md).replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`|~-]+/g, ' ');
    var words = (t.match(/\S+/g) || []).length;
    return Math.max(1, Math.ceil(words / 200));
  }
  return { render: render, toc: toc, readingTime: readingTime, escape: esc };
});
