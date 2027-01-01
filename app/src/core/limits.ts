// Sizes the palette model was trained and exported for. On the phone the Core ML model reports its own sizes at start
// (native.ts sets them here), so a model exported for other sizes is followed without touching the page.
export const limits = {
  tubes: 100,    // the model sees at most this many tubes; a larger set is cut to a shortlist first
  colors: 15,    // main colors per picture
};
export const MAX_PALETTE = 8;    // most tubes it was trained to choose
export const EXACT_UP_TO = 8;    // with this many tubes or fewer, every combination is tried instead
export const PALETTE_SLOTS = 16; // colors the picture view's shader can hold
