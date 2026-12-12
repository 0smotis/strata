// Adjustments panel and the adjustment icon table shared with Layers and Properties.
import { cmd } from '../../state.js';
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';
import { ADJUSTMENT_TYPES } from '../../engine/adjust.js';

export const ADJ_ICON = {
  brightnessContrast: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="4.5"/><path d="M12 7.5v9" /><path d="M12 7.5a4.5 4.5 0 0 1 0 9z" fill="currentColor"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
  levels: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 20V14l2-3 2 2 2-6 2 4 2-8 2 7 2-2 2 4 2 1v7z" opacity=".85"/></svg>',
  curves: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 21C9 21 9 3 21 3" /></svg>',
  exposure: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 21L21 3" /><path d="M6 7h4M8 5v4M14 17h4"/></svg>',
  vibrance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 5l8 15 8-15z"/><path d="M8 9h8"/></svg>',
  hueSaturation: '<svg viewBox="0 0 24 24"><path d="M3 16h18v4H3z" fill="url(#hs)"/><defs><linearGradient id="hs"><stop offset="0" stop-color="#f00"/><stop offset=".33" stop-color="#0f0"/><stop offset=".66" stop-color="#00f"/><stop offset="1" stop-color="#f00"/></linearGradient></defs><path d="M5 13V5M12 13V8M19 13V4" stroke="currentColor" stroke-width="1.6"/></svg>',
  colorBalance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 4v16M5 20h14M4 9l3-5 3 5a3 3 0 0 1-6 0zM14 9l3-5 3 5a3 3 0 0 1-6 0zM4 4h16"/></svg>',
  blackWhite: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 21L21 3v18z" fill="currentColor"/></svg>',
  photoFilter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="7" width="18" height="13" rx="1.5"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8.5 7l1.5-3h4l1.5 3"/></svg>',
  channelMixer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="9" cy="10" r="5"/><circle cx="15" cy="10" r="5"/><circle cx="12" cy="15" r="5"/></svg>',
  invert: ICONS.invert,
  posterize: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="6" height="18" opacity=".3"/><rect x="9" y="3" width="6" height="18" opacity=".6"/><rect x="15" y="3" width="6" height="18"/></svg>',
  threshold: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 19c3-2 3-12 7-12s3 6 7 4V19z" fill="currentColor"/></svg>',
  gradientMap: '<svg viewBox="0 0 24 24"><defs><linearGradient id="gm"><stop offset="0" stop-color="#222"/><stop offset="1" stop-color="#ddd"/></linearGradient></defs><rect x="3" y="7" width="18" height="10" fill="url(#gm)" stroke="currentColor"/></svg>',
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>',
  colorVibrance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3c3.5 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.5 6-11z"/><path d="M8.5 15a3.5 3.5 0 0 0 3.5 3.5" /></svg>',
  clarityDehaze: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 8c3-2 6 2 9 0s6-2 9 0" opacity=".5"/><path d="M3 12c3-2 6 2 9 0s6-2 9 0" opacity=".75"/><path d="M5 19l4-4 3 3 4-5 3 3"/></svg>',
  grain: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="18" height="18" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="7" cy="7" r="1"/><circle cx="12" cy="8" r=".8"/><circle cx="17" cy="6.5" r="1.1"/><circle cx="8.5" cy="12" r=".9"/><circle cx="14" cy="12.5" r="1.2"/><circle cx="6.5" cy="17" r="1.1"/><circle cx="11.5" cy="16.5" r=".8"/><circle cx="17" cy="17" r="1"/></svg>',
  selectiveColor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="8" height="8" fill="#e33" stroke="none"/><rect x="13" y="3" width="8" height="8" fill="#3c3" stroke="none"/><rect x="3" y="13" width="8" height="8" fill="#36e" stroke="none"/><rect x="13" y="13" width="8" height="8"/></svg>',
};
// ---------- Adjustments panel ----------
export function adjustmentsPanel(body) {
  body.append(el('div', { style: { padding: '8px 10px 0', color: 'var(--text2)' } }, 'Add an adjustment'));
  const g = el('div', { class: 'adjgrid' });
  // As in Photoshop, the panel offers Light in place of Brightness/Contrast (its legacy versions).
  for (const a of ADJUSTMENT_TYPES) if (a.type !== 'brightnessContrast') g.append(el('button', { class: 'ibtn', title: a.name, html: ADJ_ICON[a.type] || ICONS.adjust, onclick: () => cmd('newAdjustmentLayer', a.type) }));
  body.append(g);
  body.append(el('div', { style: { padding: '4px 10px', color: 'var(--text2)' } }, 'Fill layers'));
  const g2 = el('div', { class: 'adjgrid' });
  g2.append(el('button', { class: 'ibtn', title: 'Solid Color', html: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor"/></svg>', onclick: () => cmd('newFillLayer', 'solid') }));
  g2.append(el('button', { class: 'ibtn', title: 'Gradient', html: ICONS.gradient, onclick: () => cmd('newFillLayer', 'gradient') }));
  body.append(g2);
}
