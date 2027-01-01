# Mix and Paint for iPhone

Mix and Paint is an iPhone app that helps a beginner set up an oil painting from a reference photo. The painter records the tubes they own, picks a photo and confirms its focus, and the app chooses a few tubes and writes a recipe in parts for each main color, which can then be adjusted on a slide scale. Everything runs on the phone, with no server. This page lists what the app must do, then walks through it step by step with screenshots.

## Requirements 

* Taking paint inventory
  - an interative process: the user pick a photo or take a photo, the app identify the paints and ask the user to confirm to add to inventory
  - the user can manage existing inventory: e.g., delete, or go back to id to add paints
  - the UX should be as efficient as possible, e.g., id as many paints in a sitting as possible
* Acquiring the target photo to mix colors for:
  - Allow the user to pick a photo, take a photo with camera
  - Suggest focus areas automatically and confirm with user
    - the user may influence focus area by tapping a location in the photo (focus must include the location), or drag open/move a bounding box
* Mixing color for a photo
  - Allow the user to use all of inventory or pick from a popular palette 
  - Remember the last palette used to speed up prep
  - Allow the user to change the defaults: # of colors to mix (default to 15), max # of tubes (default to 6)
  - The process CAN be iterative - the user look at the mixed photo preview, accept or go back to make changes
  - the color recipes can be saved along with the photo
  - nothing is saved unless the user taps Save; a saved painting can be deleted from the Paintings list or from its own screen, with Undo
  - the user should be able to zoom/tap an area of the photo to get the color recipe
    - w/ suggestion on how to change it, e.g., values, hue, etc
* Managing palettes
  - "My palette": select tubes, give it a name, reuse it like a popular palette
  - A Palettes tab in the tab bar to manage them: make, rename, add and take out tubes, delete
  - Any palette can be deleted from the offering, the popular ones too (they can be brought back)
  - The same can be done in place on the mixing page: keep the tubes of the current mix as a named palette, remove a palette
  - Snappy: changes happen where they are and are kept at once; no flipping screens or popping dialogs; a removal is undone from its message
* Adjusting the mix after mixing
  - ONE adjustment for the whole painting comes first
  - The same adjustment can also be made to one tapped color, on top of the whole-painting one
  - On the result: a slide scale, centered on the matched mix, with a choice of what it moves: darker / lighter, cooler / warmer, softer / stronger
  - Stick with the chosen tubes: the tubes do not change, only the recipes
  - Every color of the painting shifts together and its recipe is worked out again; the mixed photo preview follows the scale
  - The scale moves one quality and holds the other two as well as the tubes allow, following common oil practice:
    - lighter without chalk: white together with a warm light tube, not white alone
    - darker without mud: two dark tubes that make a deep neutral, in preference to black
    - softer: a touch of the tube nearest the color's opposite, not gray or black
    - warmer / cooler: a touch of a warm or cool tube
  - The scale ends where the tubes can go no further
  - If the tubes cannot hold a quality (e.g. no warm light tube, so lighter turns chalky), say so and name a paint from the inventory that would help; the palette changes only if the user asks
  - Reset returns to the matched mix (for the painting, or for the one color); adjustments are saved with the photo


## Tutorial

Mix and Paint helps you set up an oil painting from a photo. You tell it which tubes you own and show it the photo. It picks a few of your tubes and writes a recipe, in parts, for each main color. Then you can push the whole mix lighter, warmer or softer before you squeeze out any paint.

This walk-through starts with an empty app and ends with an adjusted mix.

### 1. Add your paints

Open the **Paints** tab. Tap **Scan tubes** to photograph your tubes, or **From a photo** to use a picture you already have. The app outlines each tube, reads its label and proposes a paint. A proposal it is sure of is ticked; the others say "please check", as all three do in this crowded photo. Tap a row to change it, then tap **Add**. You can also type a name into the search box.

No tubes at hand? Skip this step and mix from a well-known palette in step 4.

| Empty at first | Tubes found and read | Your paints |
|---|---|---|
| <img src="assets/tutorial/paints-empty.png" width="165" alt="The Paints tab with no paints yet"> | <img src="assets/tutorial/scan.png" width="165" alt="A photo of tubes with three proposals, each marked please check"> | <img src="assets/tutorial/paints.png" width="165" alt="The list of paints owned"> |

### 2. Pick a photo

Open the **Paintings** tab. **Take a photo** opens the camera and **Choose a photo** opens your library. To try the app first, tap one of the samples. This walk-through uses *The Little Knitter*.

### 3. Confirm the focus

The app lights the part of the photo it thinks matters most. Colors there count more when the tubes are chosen. **Tap** the photo to add a spot, or **drag** a box around your subject to keep only what is inside it. **No focus** treats the whole photo equally and **Suggested** returns to the app's choice. Tap **Continue** when it looks right.

### 4. Choose what to mix from

**My paints** lets the app pick the best few of your own tubes for this photo. **A palette** uses a well-known set, such as Zorn, or one you have saved. **Colors to mix** is how many main colors get a recipe, and **Most tubes on the palette** limits how many tubes you will squeeze out. The app remembers these choices. Tap **Mix colors**.

| 2. Pick a photo | 3. Confirm the focus | 4. Choose what to mix from |
|---|---|---|
| <img src="assets/tutorial/start.png" width="165" alt="The Paintings tab with photo buttons and sample pictures"> | <img src="assets/tutorial/focus.png" width="165" alt="The photo with the girl lit and the rest dimmed"> | <img src="assets/tutorial/choose.png" width="165" alt="A sheet offering my paints or a palette, the number of colors and the most tubes"> |

### 5. Read the mix

The picture is now painted with the mixes. Under it are the tubes the app chose and every mixed color, dark to light. Tap the picture, or a color in the strip, for its recipe: parts by volume, with the photo's color next to your mix. Pinch or double-tap to zoom, and press **Hold to see the photo** to compare.

| The mix | One color's recipe |
|---|---|
| <img src="assets/tutorial/result.png" width="165" alt="The mixed preview with the chosen tubes and the strip of colors"> | <img src="assets/tutorial/recipe.png" width="165" alt="A recipe in parts for one color"> |

### 6. Adjust

Under the colors is one scale. Choose what it moves: **Light**, **Warmth** or **Strength**. Slide it and the whole painting shifts; the tubes stay the same and every recipe is rewritten. The colored part of the track shows how far these tubes can go. **Reset** returns to the match.

To change a single color, tap it and use the same scale in its recipe panel.

| The whole painting, lighter | One color adjusted |
|---|---|
| <img src="assets/tutorial/adjust.png" width="165" alt="The scale moved two stops toward lighter"> | <img src="assets/tutorial/adjust-one.png" width="165" alt="The scale in one color's recipe panel"> |

### 7. Save

Type a name at the top and tap **Save**. The painting, its tubes and its recipes are kept under **Paintings**; tap it to open it again, or tap the trash button on its card to delete it. Nothing is saved unless you tap **Save**. The **Palettes** tab keeps sets of tubes you want to reuse: tap **New**, name it and add tubes.

| Saved | Palettes |
|---|---|
| <img src="assets/tutorial/saved.png" width="165" alt="The saved painting in the Paintings tab"> | <img src="assets/tutorial/palettes.png" width="165" alt="The Palettes tab"> |
