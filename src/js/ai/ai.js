// AI features, one file each, gathered on app.ai for the tools and commands that use them.
//   runtime.js   shared model loading helpers (Transformers.js, ONNX Runtime Web, cache)
//   select.js    Select Subject, Select Sky (Remove Background uses Select Subject)
//   remove.js    Remove tool (LaMa, Content-Aware fallback)
//   generate.js  Generative Fill/Expand and the backend calls: edit, image to image, upscale, text
//   neural.js    Neural Filters (loaded by the Neural Filters workspace)
import { app } from '../state.js';
import { selectSubject, selectSky } from './select.js';
import { removeObject } from './remove.js';
import { generativeFill, editImage, imageToImage, upscaleImage, textRequest, backendInfo, backendsThatCan, checkCapability, forgetBackendInfo } from './generate.js';

app.ai = { selectSubject, selectSky, removeObject, generativeFill, editImage, imageToImage, upscaleImage, textRequest, backendInfo, backendsThatCan, checkCapability, forgetBackendInfo };
