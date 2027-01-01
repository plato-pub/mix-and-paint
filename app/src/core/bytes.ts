// Bytes as text, for handing photos and numbers to the phone's native side.
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export const base64 = async (b: Blob) => b64(new Uint8Array(await b.arrayBuffer()));
export const f32base64 = (a: Float32Array) => b64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
