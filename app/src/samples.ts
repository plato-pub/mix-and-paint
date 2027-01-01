// Pictures that come with the app, so it can be tried without choosing a photo: public-domain paintings and generated pictures.
export const SAMPLES = [
  { file: "knitter", title: "The Little Knitter", by: "Bouguereau" },
  { file: "agnew", title: "Lady Agnew", by: "Sargent" },
  { file: "pearl", title: "Girl with a Pearl Earring", by: "Vermeer" },
  { file: "hat", title: "Lady with a hat", by: "" },
  { file: "vase", title: "Flowers in a vase", by: "" },
  { file: "bouquet", title: "Bouquet", by: "" },
];
/** The sample as a file, as if it had been chosen from the photo library. */
export const sampleFile = async (file: string) => { const r = await fetch(`/samples/${file}.jpg`); if (!r.ok) throw new Error("The sample picture is missing."); return new File([await r.blob()], file + ".jpg", { type: "image/jpeg" }); };
