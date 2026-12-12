// PSD mapping for Strata's Camera Raw based adjustment layers (Light, Color and Vibrance,
// Clarity and Dehaze, Grain). ag-psd has no way to write these layer types, so a layer is
// saved as a standard adjustment that other apps understand (the fallback) and Strata's own
// settings go in the document's XMP metadata, keyed by layer ID and name.
//
// Fallbacks:
//   Light (Latest), Color and Vibrance -> Curves sampled from the adjustment on a grey ramp
//                                         (exact for global tone and white balance; local
//                                         Highlights/Shadows and Vibrance/Saturation are lost)
//   Light (Legacy versions)            -> Brightness/Contrast with the same values
//   Clarity and Dehaze, Grain          -> Brightness/Contrast at 0/0 (no change)
// The saved composite image always shows Strata's real result.
//
// No DOM: runs in Node for tests.
import { applyAdjustment, defaultParams } from '../engine/adjust.js';

export const STRATA_ADJ_TYPES = ['light', 'colorVibrance', 'clarityDehaze', 'grain'];
const NS = 'http://ns.strata.app/psd/1.0/';
const ID_BASE = 7000;

export function isStrataAdjustment(type) {
  return STRATA_ADJ_TYPES.includes(type);
}

// Per-channel curve points (16 points, as Photoshop's Curves allows) of an adjustment
// applied to a grey ramp.
function rampCurves(type, params) {
  const data = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    data[i * 4] = i;
    data[i * 4 + 1] = i;
    data[i * 4 + 2] = i;
    data[i * 4 + 3] = 255;
  }
  applyAdjustment(data, type, params, 256, 1);
  const xs = [];
  for (let k = 0; k < 16; k++) xs.push(Math.round((k * 255) / 15));
  const ch = (c) => xs.map((x) => ({ input: x, output: data[x * 4 + c] }));
  return { red: ch(0), green: ch(1), blue: ch(2) };
}

// The ag-psd adjustment written in place of a Strata adjustment layer.
export function fallbackAdjustment(type, params) {
  const p = { ...defaultParams(type), ...(params || {}) };
  if (type === 'light' && p.version !== 'latest') {
    return { type: 'brightness/contrast', brightness: p.brightness, contrast: p.legacyContrast, useLegacy: p.version === 'legacy2007' };
  }
  if (type === 'light' || type === 'colorVibrance') {
    const c = rampCurves(type, p);
    const id = [{ input: 0, output: 0 }, { input: 255, output: 255 }];
    return { type: 'curves', rgb: id, red: c.red, green: c.green, blue: c.blue };
  }
  return { type: 'brightness/contrast', brightness: 0, contrast: 0, useLegacy: false };
}

// Write side. Collects entries while layers are written, then builds the XMP packet.
export function strataAdjWriter() {
  const entries = [];
  return {
    // Returns { id, adjustment } for writeLayer to put on the ag-psd layer.
    add(name, data) {
      const id = ID_BASE + entries.length;
      const adjustment = fallbackAdjustment(data.type, data.params);
      entries.push({ id, name, fallback: adjustment.type, type: data.type, params: data.params });
      return { id, adjustment };
    },
    xmp() {
      return entries.length ? buildXmp(entries) : null;
    },
  };
}

const escXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescXml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function buildXmp(entries) {
  const json = escXml(JSON.stringify({ version: 1, layers: entries }));
  return '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>'
    + '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description rdf:about="" xmlns:strata="' + NS + '">'
    + '<strata:adjustmentLayers>' + json + '</strata:adjustmentLayers>'
    + '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
}

// Read side. Returns lookup(psdLayer) -> { type, params } or null.
export function strataAdjReader(xmp) {
  const byId = new Map();
  if (typeof xmp === 'string') {
    const m = xmp.match(/<strata:adjustmentLayers>([\s\S]*?)<\/strata:adjustmentLayers>/);
    if (m) {
      try {
        const o = JSON.parse(unescXml(m[1]));
        for (const e of (o && Array.isArray(o.layers) ? o.layers : [])) {
          if (e && isStrataAdjustment(e.type)) byId.set(e.id, e);
        }
      } catch (err) {
        console.warn('Strata adjustment metadata could not be read', err);
      }
    }
  }
  // An entry is used only if the layer still has the same ID, name and fallback type,
  // so a file re-saved by another app that changed the layer keeps what that app saved.
  return (pl) => {
    if (!pl || pl.id == null || !pl.adjustment) return null;
    const e = byId.get(pl.id);
    if (!e || e.name !== (pl.name || '') || e.fallback !== pl.adjustment.type) return null;
    return { type: e.type, params: { ...defaultParams(e.type), ...(e.params || {}) } };
  };
}
