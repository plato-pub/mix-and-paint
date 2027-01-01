# Mix and Paint

An iPhone app, in the research stage, that helps beginner painters set up for a successful oil painting session. Given a reference photo and the supplies on hand, it recommends which paints to put out and how to mix them, before any paint reaches the palette.

## Motivation

Beginners often run into trouble before the first brushstroke. They have a photo they want to paint and a box of tubes, but don't know which colors to put out or how to mix the colors they see. Mix and Paint aims to answer those questions for the photo and supplies in front of them.

## The experience

1. **Photograph the supplies.** The app finds the paint tubes and suggests what each one is. The painter confirms or corrects the suggestions.
2. **Choose a reference photo.** Pick the photo to paint from the photo library or take a new one.
3. **Get a session setup.** The app compares the photo with the confirmed supplies and recommends:
   - a small set of paints to put on the palette;
   - starting mixes for the main colors in the photo;
   - gaps where the supplies can't get close to a color, with a substitute or a suggested addition.
4. The app must work using only what an iPhone provides: its camera, photo library, processor, storage and built-in frameworks such as Apple Vision and Core ML. Recognition, the paint catalog, mixing estimates and recommendations all run on the device, with no server, cloud model or special measuring equipment.
    - This limits models to sizes that fit a phone's memory and speed. It also means that colors read from a photo are approximate, because lighting and camera processing affect them. Workstations and GPU servers are used only to prepare data and train models during development.
    - The oldest target under consideration is my old iPhone X on iOS 16; minimum device support is not final. The app is a Tauri 3 project with native Swift for Vision and Core ML.

## Limitations

This is a **hobbyist-level projection**, not a lab-grade paint-mixing system. We do not physically mix paints or measure them with a spectrometer. We use the public data, published recipes, swatches and measurements available to us, and accept that the results are approximate.

The outlines, masks and paint identities in our image datasets have not been independently verified. Many tube images are clean product shots, so worn tubes and real, cluttered workspaces are underrepresented. Mixer colors are software predictions, not measurements of real paint. Cross-brand estimates have additional uncertainty because a matching paint name or pigment code does not guarantee matching tinting strength or optical behavior.

## A painting is much more than an image

It's tempting to treat this as an image-processing project: take 
the pixels, match the colors, done. But a painter is not a printer:

- **Not all pixels are equal.** A painting has one subject, maybe a few, and the eye goes there first. A face that takes up 4% of the canvas matters more than the wallpaper behind it. 
- **Value beats hue.** The eye forgives a wrong color much sooner than a wrong light-dark relationship. A painter can be free, even wild, with color as long as the values make sense.
- **Hands are not robot arms.** Nobody squeezes out 37% cadmium red. Painting is not supposed to be a precise exercise in chemistry; when possible, give amounts that are easy to count and double by hand, like 1, 2, 4, or 8 parts.

## Learnings / Confessions

- The most challenging part of this project is the scarcity of available data for use with the  
   pigment mixing framework (Kubelka–Munk). We spent the most time figuring out how the data related to one another and how to deal with missing pieces.
- Different brands can behave differently even when their colors share a name or pigment code, so cross-brand predictions need uncertainty attached.
- We fine-tuned models to outline paint tubes and used reinforcement learning to choose paints for a picture. Admittedly, it's *way over-engineered*, but it's fun.
   - Can one just use one’s eyes with a $5 mixing guide from Amazon? Maybe—but what’s the fun in that?!
   - Do we really need a model to tell us *precisely* how to mix the paint? Some rules of thumb might be useful enough and probably more "painterly".

## Datasets

The data comes from public product pages, image searches and published research. 

- **Paint-tube photos and masks** train and evaluate the tube detector. Cropped tube images and draft swatch labels support a separate swatch segmentation model. Product photos with readable labels are used to explore OCR and paint identification.
- **Paint catalog and manufacturer swatches** provide paint names, brands, pigment codes and approximate colors. The catalog supports matching OCR results to products and estimating model inputs for paints outside Williamsburg.
- **Williamsburg mixer samples** record paint combinations, proportions and displayed RGB results. They are used to fit the paint-mixing model and test recipe search.
- **Retailer and maker swatches, mixing cards, and published tint data** provide extra color and known-ratio examples to estimate or check paint strength across brands.
- **Published paint measurements** provide external checks. In particular, Asadi et al. (2020)'s measured Old Holland mixes are held out to score mixing predictions; they are not used to fit the model. TU Delft spectra and other published measurements support separate comparisons.

## Coloring theory tutorial

**Kubelka–Munk (KM)** describes how opaque paint absorbs light (K) and scatters it (S). For each of 12 color bands, we average the paints' K and S separately using the recipe proportions. The ratio K/S determines how much light the mix reflects. A learned formula converts the 12 reflectance values to RGB.

**Fitting the model.** Each Williamsburg mixer sample gives us a recipe and its predicted color. That's three equations, one per RGB channel. We fit the same 24 parameters per paint across a large number of recipes, adjusting them to reduce color errors. Several sets of values can give nearly identical colors, so we judge the fit by its predictions.

**Other brands.** A pure swatch and a tint mixed with white give only six observations for 24 unknowns. We start with a similar Williamsburg paint and favor small adjustments. The tint tells us about strength. Doubling both K and S leaves the pure color unchanged, but the paint will have more influence in a mix with white.

**Checksums.** We reserve measured Old Holland mixes, two-color chips from mixing cards and weighed Winton mixes to check predictions. We compare the predicted and observed colors for the same recipe. [How we estimate K and S for oil paints](docs/km-model.md)

## Models

### Paint tube identification

![The model outlines each tube in a photo, then combines label text and swatch color to rank catalog matches.](docs/assets/paint-id/overview.png)

- **Find the tubes.** The app uses MobileNetV3-Small at 640 pixels. In the training evaluation it found 122 of 165 reference tubes at 50% mask overlap. Core ML inference took 48.6 ms per photo on the iPhone X CPU. YOLO found 139, but we chose MobileNetV3 for [licensing reasons](docs/paint-tube-id.md).
- **Find the swatch.** A second MobileNetV3-Small model at 384 pixels locates the printed color patch. It matched a labeled patch on 14 of 20 realistic crops at 50% overlap or better. Core ML took about 17 ms per crop on the iPhone X CPU.
- **Identify the paint.** Apple Vision reads the label at four orientations. A text search retrieves 30 catalog candidates, then ranks them using label matches and a small bonus for swatch color agreement. On 30 inspected tubes from four photos, the expected paint ranked first 25 times and among the top three 29 times. OCR alone took a median of 2.19 seconds per tube on iPhone X. [Paint tube identification](docs/paint-tube-id.md)

### Focus and color picking

Apple Vision locates people in portraits. For other subjects, we tested object saliency to estimate where the eye might go. On iPhone X, person segmentation took about 160 ms and color picking took 40–100 ms.

In William-Adolphe Bouguereau’s *The Little Knitter* (1882), the girl occupies about 30% of the image. We group neighboring pixels into blocks of similar color and lightness. A block entirely inside the focus area gets three times the weight of an equally sized background block when we select the 15 main colors.

| Original painting                                             | Focus area                                                                           | 15-color reconstruction                                                |
|---------------------------------------------------------------|--------------------------------------------------------------------------------------|------------------------------------------------------------------------|
| ![The Little Knitter](docs/assets/focus/knitter-original.png) | ![Girl highlighted against a dimmed background](docs/assets/focus/knitter-focus.png) | ![Painting reduced to 15 colors](docs/assets/focus/knitter-colors.png) |

The 15 colors used in the reconstruction, from dark to light.

![Fifteen swatches from The Little Knitter, ordered from dark to light](docs/assets/focus/knitter-palette.png)

### Paint mixing and recipes

For *The Little Knitter*, we wanted to mix the 15 colors above with just six tubes. A paint that comes close to one color straight from the tube might be less useful than one that works in several mixes. Indanthrone Blue, for instance, helps make both the deepest blue-black and a warm brown.

We used the Kubelka–Munk model to predict how the paints would mix. That let us compare palettes, but trying every possible swap meant asking the iPhone to work out recipes for the entire painting over and over.

We trained a small Transformer in two stages. First, it learned to imitate the search’s decisions through supervised training, much like supervised fine-tuning (SFT). We then used Group Relative Policy Optimization (GRPO), a reinforcement learning method that compares the scores of several palettes for the same painting. We tried six variants and selected the one that can add a tube, replace one or stop. On the iPhone, the model suggests promising tube combinations and a recipe solver calculates proportions a painter can measure by eye.

**What makes a good palette?** The scoring function starts with the perceptual difference between each target color and its predicted mix. A small error on the girl’s face counts more than the same error over an equal area of sky. Each extra tube also carries a small penalty, so it has to earn its place. When choosing recipes, the solver will accept a slightly less accurate hue to keep a shadow darker than a highlight. A closer color match can make a worse painting if it flattens the light on her face.

| Target colors                                                                    | First palette                                                                  | Refined palette                                                                  |
|----------------------------------------------------------------------------------|--------------------------------------------------------------------------------|----------------------------------------------------------------------------------|
| ![The Little Knitter in the target colors](docs/assets/focus/knitter-colors.png) | ![Predicted mixes from the first palette](docs/assets/focus/knitter-model.png) | ![Predicted mixes after replacing two paints](docs/assets/focus/knitter-mix.png) |

The refined palette swaps in Cadmium Yellow Extra Deep for the skin and the browns and Indanthrone Blue for the shadows. Across our experiments, checking a few alternatives got as close as the slower search while evaluating far fewer palettes. On iPhone X, choosing six tubes took 0.7 to 0.9 seconds with the model running in Core ML.

[How we trained the palette model, tested the recipes and compared performance on iPhone](docs/paint-mixing-models.md)

## The App

The app puts the pieces above together. It is built on Tauri 3, so the same code runs both as an iOS app and as a web app in a browser.

| Home | Identifying paints | Mix result |
|---|---|---|
| <img src="docs/assets/tutorial/start.png" width="230" alt="The Paintings tab with photo buttons and sample pictures"> | <img src="docs/assets/tutorial/scan.png" width="230" alt="A photo of paint tubes with each tube outlined and a paint proposed for it"> | <img src="docs/assets/tutorial/result.png" width="230" alt="The painting redrawn with the chosen tubes, with the tubes and mixed colors listed below"> |

- **Paints:** photograph your tubes, and the app outlines each one, reads its label and proposes the paint for you to confirm.
- **Focus:** the app suggests the part of the photo that matters most, and a tap or a dragged box changes it.
- **Mix:** from your paints or a palette, the app picks a few tubes and writes a recipe in parts for each main color.
- **Adjust:** one slide scale makes the whole painting, or a single color, lighter, warmer or stronger with the same tubes.
- **Palettes:** name a set of tubes and reuse it like a well-known palette.

[App requirements and a step-by-step tutorial](docs/ios-app.md)

## Project guide

- The app is under `app/`; [how it is built and how to run it](app/README.md).
- The mixing algorithms are under `app/engine/` and the Core ML models under `app/models/`.
- Training code, working notes, experiment records and datasets are kept outside this repository.

## Development tools

This project is developed with [Claude Code](https://claude.com/claude-code), Anthropic's coding agent, using the Claude Fable 5.2 model (`claude-fable-5-2`), and with [Codex](https://openai.com/codex/), OpenAI's coding agent.

## License

The source code is under the [BSD 3-Clause license](LICENSE). The tube and swatch models are built on Apache-2.0 weights. The license does not cover the paint makers' names or the sample pictures; see the [licensing notes](docs/licensing.md) and the [third-party list](THIRD-PARTY.md).
