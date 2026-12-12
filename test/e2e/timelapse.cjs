// Timelapse (P1.17): record edits from the Timelapse panel, check that idle and invisible edits add no
// frames, open the Export Timelapse dialog, encode an MP4 and check the file.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { checker, shotsDir } = require('./lib.cjs');

module.exports = async (win, OUT, errs) => {
  const check = checker(errs, 'timelapse');
  const SHOTS = shotsDir('timelapse');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  const count = () => ev(() => app.doc?.timelapse?.frames.length || 0);

  await win.click('text=Web Large');
  await win.waitForTimeout(400);
  await ev(() => app.commands.showPanel.run('timelapse'));
  await win.waitForTimeout(300);
  check(await win.isVisible('.timelapse >> text=Not recording'), 'Timelapse panel opens from Window › Timelapse and shows Not recording');
  check(await ev(() => !app.commands.timelapseExport.enabled()), 'Export Timelapse is disabled before anything is recorded');

  // Settings: 1080p, Medium. Saved for later sessions.
  await win.selectOption('.timelapse select >> nth=0', '1920');
  await win.selectOption('.timelapse select >> nth=1', 'medium');
  const s = await ev(() => ({ ...app.timelapse, stored: JSON.parse(localStorage.getItem('strata.timelapse') || '{}') }));
  check(s.res === 1920 && s.quality === 'medium' && s.stored.res === 1920, 'resolution and quality are set and remembered');

  await win.click('.timelapse >> text=Start Recording');
  await win.waitForTimeout(400);
  check(await ev(() => app.doc.timelapse.recording), 'Start Recording starts recording the document');
  check((await count()) === 1, 'recording starts with a frame of the current canvas');
  await win.screenshot({ path: path.join(SHOTS, '01-recording.png') });

  // Five visible edits, each its own history state.
  const colors = ['#d33', '#3a3', '#36c', '#fc0', '#a3c'];
  for (let i = 0; i < colors.length; i++) {
    await ev(({ c, i }) => {
      const L = app.doc.layers[0];
      const g = L.canvas.getContext('2d');
      g.fillStyle = c;
      g.fillRect(100 + i * 250, 200, 220, 500);
      L.touch(true);
      app.doc.commit('Brush Tool', 'brush');
    }, { c: colors[i], i });
    await win.waitForTimeout(120);
  }
  await win.waitForTimeout(300);
  check((await count()) === 6, 'each visible edit adds one frame (got ' + (await count()) + ')');

  // An edit that changes nothing visible, then idle time: no new frames.
  await ev(() => app.commands.selectAll.run());
  await ev(() => app.commands.deselect.run());
  await win.waitForTimeout(1200);
  check((await count()) === 6, 'selections and idle time add no frames');

  const frame = await ev(() => { const f = app.doc.timelapse.frames.at(-1); return { w: f.w, h: f.h, type: f.blob.type }; });
  check(frame.w === 1920 && frame.h === 1080 && frame.type === 'image/jpeg', 'frames are stored at the 1080p size (' + frame.w + '×' + frame.h + ')');

  // Undo is an edit too: undo Deselect and Select All (nothing visible), then the last brush edit.
  await ev(() => { app.doc.undo(); app.doc.undo(); app.doc.undo(); });
  await win.waitForTimeout(300);
  check((await count()) === 7, 'undo adds a frame');

  await win.click('.timelapse >> text=Stop Recording');
  await win.waitForTimeout(200);
  await ev(() => {
    const L = app.doc.layers[0];
    const g = L.canvas.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 200, 200);
    L.touch(true);
    app.doc.commit('Brush Tool', 'brush');
  });
  await win.waitForTimeout(300);
  check((await count()) === 7 && !(await ev(() => app.doc.timelapse.recording)), 'Stop Recording stops adding frames');
  check(await win.isVisible('.timelapse >> text=Resume Recording'), 'panel offers Resume Recording');
  check(await ev(() => app.commands.timelapseExport.enabled()), 'Export Timelapse is enabled once something is recorded');
  const menu = await ev(async () => {
    const { MENUS } = await import('./js/commands/menus.js');
    const file = MENUS.find((m) => m[0] === 'File')[1]();
    const exp = file.find((i) => i && i.label === 'Export');
    const win = MENUS.find((m) => m[0] === 'Window')[1]();
    return { file: exp.sub.some((i) => i.cmd === 'timelapseExport' && i.label === 'Export Timelapse…'), win: win.some((i) => i.label === 'Timelapse') };
  });
  check(menu.file && menu.win, 'File › Export › Export Timelapse… and Window › Timelapse are in the menus');

  // Export dialog: speed changes the length; Cancel closes it.
  ev(() => app.commands.timelapseExport.run());
  await win.waitForSelector('.modal >> text=Export Timelapse');
  const len1 = await win.textContent('.modal .row:has-text("Length") span');
  await win.fill('.modal input[type=number]', '1');
  await win.dispatchEvent('.modal input[type=number]', 'change');
  const len2 = await win.textContent('.modal .row:has-text("Length") span');
  await win.screenshot({ path: path.join(SHOTS, '02-export-dialog.png') });
  check(len1 !== len2 && len2 === '0:09', 'Speed changes the video length (' + len1 + ' → ' + len2 + ')');
  await win.click('.modal >> text=Cancel');
  await win.waitForTimeout(200);
  check(!(await win.isVisible('.modal')), 'Cancel closes the dialog');

  // Encode (the native save dialog cannot be driven here, so render and write through the same calls).
  const file = path.join(OUT, 'timelapse-test.mp4');
  try { fs.unlinkSync(file); } catch { /* not there */ }
  const r = await ev(async (p) => {
    const { renderTimelapse } = await import('./js/commands/timelapse.js');
    const out = await renderTimelapse(app.doc, 10, app.timelapse.quality);
    await window.host.writeFile(p, out.bytes);
    return { size: out.bytes.length, seconds: out.seconds, head: Array.from(out.bytes.slice(4, 8)).map((c) => String.fromCharCode(c)).join('') };
  }, file);
  check(r.head === 'ftyp' && r.size > 1000 && fs.existsSync(file), 'renders an MP4 file (' + r.size + ' bytes, ' + r.seconds.toFixed(2) + ' s)');
  check(Math.abs(r.seconds - (7 / 30 + 1.5)) < 0.01, 'length matches the speed setting');

  // When ffprobe is installed, check that a real decoder reads the file.
  const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_frames:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (probe.error) {
    console.log('[timelapse] ffprobe not installed; skipped decoding check');
  } else {
    let info = null;
    try { info = JSON.parse(probe.stdout); } catch { /* reported below */ }
    const st = info?.streams?.[0];
    console.log('[timelapse] ffprobe', JSON.stringify(info), probe.stderr.trim());
    check(st && (st.codec_name === 'h264' || st.codec_name === 'vp9') && st.width === 1920 && st.height === 1080, 'ffprobe reads a 1920×1080 ' + (st?.codec_name || '?') + ' stream');
    check(st && Number(st.nb_read_frames) === 7, 'ffprobe decodes all 7 frames');
    check(info && Math.abs(Number(info.format.duration) - r.seconds) < 0.05, 'ffprobe duration matches');
    check(!probe.stderr.trim(), 'ffprobe reports no errors');
  }

  // VP9 fallback, used when the computer has no H.264 encoder.
  const file9 = path.join(OUT, 'timelapse-test-vp9.mp4');
  const r9 = await ev(async (p) => {
    const orig = VideoEncoder.isConfigSupported;
    VideoEncoder.isConfigSupported = (c) => (c.codec.startsWith('avc1') ? Promise.resolve({ supported: false }) : orig.call(VideoEncoder, c));
    try {
      const { renderTimelapse } = await import('./js/commands/timelapse.js');
      const out = await renderTimelapse(app.doc, 10, 'low');
      await window.host.writeFile(p, out.bytes);
      return { size: out.bytes.length };
    } finally {
      VideoEncoder.isConfigSupported = orig;
    }
  }, file9);
  check(r9.size > 500, 'VP9 fallback renders an MP4 (' + r9.size + ' bytes)');
  const probe9 = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', file9], { encoding: 'utf8' });
  if (!probe9.error) {
    const st = JSON.parse(probe9.stdout || '{}').streams?.[0];
    check(st && st.codec_name === 'vp9' && Number(st.nb_read_frames) === 7 && !probe9.stderr.trim(), 'ffprobe decodes the VP9 MP4 (' + JSON.stringify(st) + ' ' + probe9.stderr.trim() + ')');
  }

  // Delete Recording clears the frames.
  await ev(() => app.commands.timelapseDelete.run({ force: true }));
  await win.waitForTimeout(100);
  check((await count()) === 0 && (await ev(() => !app.commands.timelapseExport.enabled())), 'Delete Recording clears the recording');

  // Record all open files: a new document starts recording by itself.
  await win.click('.timelapse >> text=Record all open files');
  const recAll = await ev(async () => {
    const first = app.doc;
    app.commands.duplicateDoc.run();
    await new Promise((r) => setTimeout(r, 400));
    const d = app.doc;
    return { other: d !== first, rec: !!d.timelapse?.recording, frames: d.timelapse?.frames.length || 0 };
  });
  check(recAll.other && recAll.rec && recAll.frames === 1, 'with Record all open files on, a new document records by itself');
  await win.screenshot({ path: path.join(SHOTS, '03-record-all.png') });
};
