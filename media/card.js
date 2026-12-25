/* Draws the screenshot. The preview canvas is the exported image. */
(function (root) {
  const THEMES = {
    midnight: ['#111a33', '#070b18'], ocean: ['#10283a', '#07131f'],
    graphite: ['#24262c', '#121317'], plum: ['#271c3a', '#100c1c'], transparent: null,
  };
  const UI = "-apple-system, 'Segoe UI', system-ui, sans-serif";
  const MONO = "'Cascadia Code', 'JetBrains Mono', Menlo, Consolas, monospace";
  const INSET = 28;
  const NAMES = { csharp: 'C#', cpp: 'C++', javascript: 'JavaScript', typescript: 'TypeScript', tsx: 'TSX', jsx: 'JSX',
    html: 'HTML', css: 'CSS', json: 'JSON', sql: 'SQL', php: 'PHP', xml: 'XML', yaml: 'YAML' };
  const pretty = id => NAMES[id] || id.charAt(0).toUpperCase() + id.slice(1);

  function wrap(ctx, tokens, maxWidth) {
    const rows = [[]];
    let x = 0;
    for (const token of tokens) {
      for (const ch of token.text.replace(/\t/g, '    ')) {
        const w = ctx.measureText(ch).width;
        if (x + w > maxWidth && x > 0) { rows.push([]); x = 0; }
        const row = rows[rows.length - 1], last = row[row.length - 1];
        if (last && last.color === token.color) last.text += ch;
        else row.push({ text: ch, color: token.color });
        x += w;
      }
    }
    return rows;
  }

  function box(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function text(ctx, value, x, y, color, font, align = 'left') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
    ctx.textAlign = 'left';
    return ctx.measureText(value).width;
  }

  /** model: {title, language, code, startLine, output, status, exitCode}; o: options. */
  function renderCard(canvas, model, o) {
    const ctx = canvas.getContext('2d');
    const codeFont = `${o.codeSize}px ${o.codeFont ? o.codeFont + ', ' : ''}${MONO}`;
    const outFont = `${o.outSize}px ${o.outFont ? o.outFont + ', ' : ''}${MONO}`;
    const widest = (lines, font) => {
      ctx.font = font;
      return lines.reduce((m, l) => Math.max(m, ctx.measureText(l.map(t => t.text).join('').replace(/\t/g, '    ')).width), 0);
    };

    const showCode = o.mode !== 'terminal', showOutput = o.mode !== 'code';
    ctx.font = codeFont;
    const digits = ctx.measureText(String(model.startLine + model.code.length - 1)).width;
    const gutter = o.numbers ? digits + 24 : 0;
    const max = o.preset === '1080x1350' ? 840 : 1200;
    const width = Math.ceil(Math.min(max, Math.max(600,
      showCode ? widest(model.code, codeFont) + gutter + INSET * 2 + 8 : 0,
      showOutput ? widest(model.output, outFont) + INSET * 2 + 40 : 0)));

    ctx.font = codeFont;
    const codeRows = [];
    (showCode ? model.code : []).forEach((line, i) => wrap(ctx, line, width - INSET * 2 - gutter)
      .forEach((row, j) => codeRows.push({ row, number: j ? '' : String(model.startLine + i) })));
    ctx.font = outFont;
    const outRows = (showOutput ? model.output : []).flatMap(line => wrap(ctx, line, width - INSET * 2 - 36));

    const codeLine = Math.round(o.codeSize * 1.65), outLine = Math.round(o.outSize * 1.65);
    const header = o.lights || o.filename ? 52 : 12;
    const label = o.bars ? 44 : 14;
    const panelHeight = outRows.length * outLine + 32;
    const status = showOutput && o.status && (model.exitCode !== undefined || model.cancelled) ? 46 : 0;
    const codeBlock = showCode ? label + codeRows.length * codeLine + (showOutput ? 24 : 16) : 0;
    const outputBlock = showOutput ? label + panelHeight + status : 0;
    const height = header + codeBlock + outputBlock + (showOutput ? 20 : 8);

    // Transparent images are cropped to the card plus whatever its shadow needs.
    const transparent = o.theme === 'transparent';
    const crop = transparent && (o.preset === 'auto' || o.tight);
    const shadow = !o.shadow ? null : transparent ? { blur: 24, y: 8 } : { blur: 36, y: 16 };
    const margin = o.margin ?? 2; // room for anti-aliasing
    const edge = side => (shadow ? shadow.blur + (side === 'top' ? -shadow.y : side === 'bottom' ? shadow.y : 0) : 0) + margin;
    const inset = { left: crop ? edge('left') : o.padding, right: crop ? edge('right') : o.padding,
      top: crop ? edge('top') : o.padding, bottom: crop ? edge('bottom') : o.padding };
    const natW = width + inset.left + inset.right, natH = height + inset.top + inset.bottom;
    let W, H, scale;
    if (o.preset === 'auto') {
      // Stay within browser canvas limits so large images are never blank.
      scale = Math.min(2, 16000 / natH, Math.sqrt(64e6 / (natW * natH)));
      W = Math.ceil(natW * scale); H = Math.ceil(natH * scale);
    } else {
      // A tight crop keeps the preset's scale and only removes the empty space.
      scale = Math.min(o.width / (width + o.padding * 2), o.height / (height + o.padding * 2));
      if (crop) scale = Math.min(scale, o.width / natW, o.height / natH);
      W = crop ? Math.min(o.width, Math.ceil(natW * scale)) : o.width;
      H = crop ? Math.min(o.height, Math.ceil(natH * scale)) : o.height;
      if (!crop) scale = Math.min(W / natW, H / natH);
    }
    canvas.width = W; canvas.height = H;

    const theme = THEMES[o.theme];
    if (theme) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, theme[0]); g.addColorStop(1, theme[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (crop) ctx.translate(inset.left * scale, inset.top * scale);
    else ctx.translate((W - width * scale) / 2, (H - height * scale) / 2);
    ctx.scale(scale, scale);

    const r = o.radius;
    ctx.save();
    if (shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = shadow.blur * scale; ctx.shadowOffsetY = shadow.y * scale; // shadows ignore transforms
    }
    box(ctx, 0, 0, width, height, r, '#0b1224');
    ctx.restore();
    box(ctx, 0.5, 0.5, width - 1, height - 1, r, null, 'rgba(148,170,220,0.22)');

    if (o.lights) ['#ff5f57', '#febc2e', '#28c840'].forEach((color, i) => {
      ctx.beginPath(); ctx.arc(INSET + i * 20, 27, 6, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
    });
    if (o.filename) text(ctx, model.title, INSET + (o.lights ? 66 : 0), 27, '#9aa8c7', `500 13px ${UI}`);
    let y = header;
    if (header > 12) { ctx.fillStyle = 'rgba(148,170,220,0.12)'; ctx.fillRect(0, y - 1, width, 1); }

    const chip = value => {
      ctx.font = `500 12px ${UI}`;
      const w = ctx.measureText(value).width + 20;
      box(ctx, width - INSET - w, y + 11, w, 22, 6, '#18233f');
      text(ctx, value, width - INSET - w / 2, y + 22, '#a9b8da', `500 12px ${UI}`, 'center');
    };
    const drawRow = (row, x, mid, font) => {
      for (const t of row) x += text(ctx, t.text, x, mid, t.color, font);
    };
    if (showCode) {
      if (o.bars) { text(ctx, 'SOURCE CODE', INSET, y + 22, '#82aaff', `700 12px ${UI}`); chip(pretty(model.language)); }
      y += label;

      codeRows.forEach(({ row, number }, i) => {
        const mid = y + i * codeLine + codeLine / 2;
        if (o.numbers && number) text(ctx, number, INSET + digits, mid, '#46587f', codeFont, 'right');
        drawRow(row, INSET + gutter, mid, codeFont);
      });
      y += codeRows.length * codeLine + (showOutput ? 24 : 16);

    }
    if (showOutput) {
      if (showCode) { ctx.fillStyle = 'rgba(148,170,220,0.12)'; ctx.fillRect(INSET, y - 8, width - INSET * 2, 1); }
      if (o.bars) { text(ctx, 'OUTPUT', INSET, y + 22, '#7fd6a4', `700 12px ${UI}`); chip(model.sourceLabel || 'Terminal'); }
      y += label;

      box(ctx, INSET - 8, y, width - (INSET - 8) * 2, panelHeight, Math.min(10, r), '#03060d', 'rgba(127,214,164,0.2)');
      outRows.forEach((row, i) => drawRow(row, INSET + 10, y + 16 + i * outLine + outLine / 2, outFont));
      y += panelHeight;

      if (status) {
        const ok = model.exitCode === 0;
        const value = model.cancelled ? 'CANCELLED' : `${ok ? 'SUCCESS' : 'FAILED'}   EXIT CODE: ${model.exitCode}`;
        ctx.font = `600 11px ${UI}`;
        const w = ctx.measureText(value).width + 38;
        box(ctx, INSET - 8, y + 14, w, 26, 13, ok ? 'rgba(52,199,120,0.13)' : 'rgba(255,95,87,0.14)');
        ctx.beginPath(); ctx.arc(INSET + 6, y + 27, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = ok ? '#4ade80' : '#ff7b72'; ctx.fill();
        text(ctx, value, INSET + 18, y + 27.5, ok ? '#86efac' : '#ffa39e', `600 11px ${UI}`);
      }
    }
    return { scale, width: W, height: H, card: { width: width * scale, height: height * scale }, crop };
  }

  if (typeof module !== 'undefined') module.exports = { renderCard };
  else root.renderCard = renderCard;
})(this);
