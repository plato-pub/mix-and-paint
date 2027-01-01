# Identifying oil paints from a collection photo

Two brands can sell an Ultramarine Blue with very different tinting strengths. To suggest a mix, we need to identify the actual paint on the easel. The prototype takes a collection photo and returns a location and a ranked list of catalog matches for each tube it finds. The painter can then confirm the brand, product line and color.

## Why we chose MobileNetV3 for the app

**YOLO found more tubes. We chose MobileNetV3-Small because of licensing.** We want to keep the option of distributing the app through the App Store. [Ultralytics offers YOLO under AGPL-3.0 or a commercial agreement](https://www.ultralytics.com/license). For the tube detector, we chose to accept lower accuracy and use [Apache-2.0 pretrained weights](https://huggingface.co/timm/mobilenetv3_small_100.lamb_in1k) instead. The swatch detector now uses the same network, so the app bundles no YOLO model. See the [licensing notes](licensing.md).

We compared both detectors in the training evaluation against the same 165 SAM reference tubes in 31 photos. A match requires at least 50% mask intersection over union. Each reference can match only once.

| Tube detector                | Matches | Recall | Precision | iPhone X CPU |
|------------------------------|--------:|-------:|----------:|-------------:|
| YOLO26n-seg at 384 px        |     139 |  84.2% |     88.5% |      69.7 ms |
| MobileNetV3-Small at 640 px  |     122 |  73.9% |     84.1% |      48.6 ms |

These are network timings. The app also resizes the photo and separates the predicted masks. In the [MobileNet experiments](paint-id-charts.html#mobile), 640 and 768 pixels found the same number of tubes. We chose 640 because it produced three fewer false positives and saved 22 ms per photo.

We also ran the app’s Swift decoder and Core ML model on the same photos on a Mac. It matched **120 of 165 tubes** from 144 predictions (72.7% recall, 83.3% precision). That’s two fewer matches than the training evaluation. The two implementations use different image resizing and inference libraries.

## Architecture overview

The tube masks in the top-right picture come from the earlier YOLO prototype; the steps are the same in the current app.

![A fine-tuned MobileNetV3 model finds each tube. Apple Vision reads the rectangular label crop while a second MobileNetV3 model locates the swatch on the tube. A two-stage catalog search ranks paint suggestions by label text and gives a small bonus for matching color families. The example shows how partial text can outweigh a color mismatch.](assets/paint-id/overview.png)

[Original photo](assets/paint-id/collection.jpg) · [Charts and experiment settings](paint-id-charts.html)

## Finding the tubes

The app uses **MobileNet run 17**. We fine-tuned the 512-pixel tube detector for ten more epochs at 640 pixels and selected epoch nine on validation. The model predicts two 160 × 160 maps, one for tube interiors and one for boundaries. We enlarge the maps, separate the interiors along strong boundaries and assign the remaining foreground pixels to their nearest interior. Each mask gives us a rectangle in the original photo for reading the label.

### The MobileNetV3 experiments

Replacing YOLO took 21 runs. The table gives each run's score on the same validation photos: recall and precision at 50% mask overlap against the SAM reference masks, and mask AP averaged over overlaps from 50% to 95%. **Run 17 is the one we selected.**

| Run | Recall | Precision | Mask AP | What changed |
|---|---:|---:|---:|---|
| 00 | 74.1% | 73.7% | 42.7% | Initial MobileNetV3-Small at 384 px with a foreground and boundary head. |
| 01 | 72.5% | 74.5% | 39.7% | Train for 50 epochs with a cosine learning rate schedule. |
| 02 | 71.0% | 74.5% | 45.1% | Give photos with six or more tubes triple the sampling weight. |
| 03 | 66.3% | 71.5% | 33.6% | Mix in synthetic collections made from training cutouts. |
| 04 | 79.3% | 69.2% | 34.8% | Predict tube centers and pixel offsets to separate touching tubes. |
| 05 | 77.2% | 65.9% | 33.5% | Train the center model with synthetic collections. |
| 06 | 74.6% | 75.4% | 46.5% | Raise the crowded-photo model to 512 px. |
| 07 | 74.1% | 78.6% | 44.5% | Try MobileNetV3-Large at 384 px with crowded photos weighted more heavily. |
| 08 | 78.8% | 81.7% | 51.4% | Train the 512 px crowded-photo model for 50 epochs. Use epoch 23 for later experiments. |
| 09 | 79.3% | 81.4% | 50.5% | Tune foreground, boundary and area thresholds. |
| 10 | 52.3% | 59.4% | 10.5% | Split touching tubes with a distance transform and watershed. |
| 10b | 49.7% | 53.0% | 8.2% | Repeat watershed with explicit background markers. |
| 11 | 86.5% | 79.5% | 56.3% | Combine one full view with four overlapping crops. |
| 12a | 76.2% | 80.8% | 50.4% | Continue training on RGB at 512 px. This is the control. |
| 12b | 76.2% | 82.1% | 50.6% | Add horizontal and vertical Sobel edges to RGB. |
| 13 | 75.1% | 81.9% | 49.2% | Learn to locate swatches during training. |
| 14 | 76.7% | 83.6% | 49.0% | Learn distance to each tube’s edge during training. |
| 15 | 76.7% | 81.8% | 49.8% | Learn swatch locations and distance to the edge together. |
| 16 | 75.1% | 81.0% | 50.0% | Feed the predicted swatch map into the tube head. |
| **17** | **82.4%** | **80.7%** | **57.2%** | **Fine-tune and evaluate at 640 px. This is the model in the app.** |
| 18 | 85.5% | 82.1% | 60.4% | Fine-tune and evaluate at 768 px. |

Three things decided the choice:

- **Touching tubes were the hard part.** Predicting tube centers (04, 05) and splitting with a watershed (10, 10b) raised recall or lost it badly, and both cost precision. A boundary map with nearest-interior filling held up best.
- **Crowded photos and resolution helped most.** Weighting crowded photos, moving to 512 pixels and training longer gave run 08, the base for everything after it. Fine-tuning at 640 and 768 pixels (17, 18) gave the largest gains after that.
- **Run 17 over runs 18 and 11.** On the held-out test photos, 640 and 768 pixels found the same number of tubes, and 640 made fewer false detections and was 22 ms faster on iPhone X. Run 11, which combines a full view with four crops, scored highest on validation recall but on the test photos it added many more false detections than matches.

The extra training signals in runs 12b to 16 (edges, swatch locations, distance to the tube's edge) changed little. [Charts and test-photo results](paint-id-charts.html#mobile)

### Earlier YOLO prototype

![Five predicted boxes and colored instance masks on the easel photo](assets/paint-id/tube-predictions.jpg)

The original YOLO tube model found five of the six tubes in this photo. It missed the narrow blue tube behind the white one. The two boxes on the right overlap, but each tube has its own mask. This is a Core ML prediction on the Mac with a 384 × 384 input, aspect ratio preserved with padding, and a confidence threshold of 0.25. [Reference overlay with all six tubes numbered](assets/paint-id/six-tube-reference.png)

### What worked before fine-tuning?

We tried two compact versions of the YOLO26 object detector. The rotated-box model (YOLO26n-obb) draws a rectangle along the object’s long axis. The segmentation model (YOLO26n-seg) predicts which pixels belong to each object. We also tried the Segment Anything Model (SAM 2.1 Tiny), which can propose regions automatically or outline an object inside a supplied box.

We compared predictions with 96 draft tube outlines in 20 scenes. We counted a match when the intersection over union (IoU) reached 0.50. That means the shared area covers at least half the area occupied by either shape. We ignored YOLO’s class labels to see how well the pretrained models located tube shapes.

| Model and input                                         | Matches | Predictions |
|---------------------------------------------------------|--------:|------------:|
| YOLO26n-obb, rotated boxes, 384 pixels, confidence 0.25 |    3/96 |          14 |
| YOLO26n-seg, masks, 384 pixels, confidence 0.25         |   20/96 |          34 |
| YOLO26n-seg, masks, 512 pixels, confidence 0.25         |   26/96 |          32 |
| YOLO26n-seg, masks, 512 pixels, confidence 0.05         |   66/96 |         119 |
| SAM 2.1 Tiny, automatic mask proposals                  |   31/96 |         155 |
| SAM 2.1 Tiny, one box supplied per tube                 |   93/96 |          96 |

Lowering YOLO's threshold recovered more tubes but left 53 unmatched predictions.

### Why use SAM for training and a smaller model on the phone?

SAM matched 93 of 96 outlines when given the tube locations and count. Left to find objects on its own, it matched 31 and proposed 124 extra regions. Even a lightweight prompt-based model like MobileSAM would need a source of prompts, such as a separate detector or a tap on each tube.

We use SAM as the **teacher** during training. It turns boxes into masks that serve as labels. Our first **student** was the compact YOLO segmentation network, which learns to locate and outline tubes in one pass on an unmarked photo. Its starting checkpoint had about 3.1 million parameters.

### How we fine-tuned YOLO

1. **Locate the objects.** A vision agent marked each tube with a rotated box and reviewed crowded scenes for omissions. We grouped related photos before splitting the data. Only training groups supplied augmented images.
2. **Generate masks.** We rotated, cropped, resized and changed the brightness and contrast of images, transforming the outlines with them. For each variant, we gave SAM 2.1 Tiny the rectangle enclosing each transformed outline. SAM drew a fresh mask for each tube. The training images contained only the photo pixels.
3. **Prepare labels.** We converted the largest outer contour of each mask into a polygon with normalized coordinates. We excluded images with unusable masks so a visible tube would not become a background example. The result was several thousand training images, with separate original scenes held out for validation and for testing.
4. **Train the student.** We started from the compact YOLO26n-seg checkpoint pretrained on everyday objects in the COCO dataset and trained it for one class, paint tube. The network learns from the teacher's masks. The training loss penalizes errors in box coordinates, class scores and predicted mask pixels. We compared updating all weights with freezing the first ten backbone layers.

Both segmentation searches used 384-pixel inputs, batches of 16, a maximum of 20 epochs and early stopping after five epochs without improvement. We disabled additional geometric and color augmentation during training. The optimizer and learning rate varied by run. Full fine-tuning updates the entire network. Freezing the backbone keeps its initial feature extractors fixed.

At inference, YOLO combines features at three scales to locate objects. For the Core ML export, each detection has a box, a score, a class and 32 coefficients. The model also produces 32 shared 96 × 96 mask prototypes. A weighted sum of those prototypes gives each tube's mask logits. We keep positive logits inside the predicted box, remove the padding and scale the mask back to the photo.

### Which training choices mattered?

We compared nine training runs on the same validation photos. Each **TUBE** number identifies one run. We changed the maximum number of tubes allowed in a training scene, which layers could learn and how the optimizer updated their weights. In the chart, “frozen backbone” means we held the first ten layers fixed.

We scored masks using **mean average precision (mAP50–95)**. For each of ten IoU thresholds from 0.50 to 0.95, we measure precision across the recall curve, then average those scores. The reference masks came from SAM, so this measures agreement with the teacher.

![Tube validation scores by scene limit, trainable layers and optimizer. Training all layers on all scenes performed best.](assets/paint-id/tube.png)

**Keeping crowded scenes mattered most.** With all layers trainable and AdamW starting at 0.001 with cosine decay, the score fell from 76.67% on all training scenes to 65.37% with a seven-tube limit and 27.16% with a three-tube limit. These limits also reduced the amount of training data.

**The best YOLO run trained on all scenes at a lower learning rate (TUBE-07).** It updated all layers with AdamW starting at 0.0003 and used the default schedule without cosine decay. Training stopped after 17 epochs. It scored 77.51% on validation and 75.57% on the held-out test scenes.

On those test scenes, recall tells us how many reference tubes we found. Precision tells us how many of our predictions matched a reference tube.

At confidence 0.25 the model produced 157 predictions for 165 reference tubes. We matched each prediction to at most one tube.

| Required overlap | Matches | Recall | Precision |
|------------------|--------:|-------:|----------:|
| IoU ≥ 0.50       |     139 |  84.2% |     88.5% |
| IoU ≥ 0.75       |     126 |  76.4% |     80.3% |

## Two crops from one detection

A small error at the edge of a mask can erase a letter. We therefore read the label from the original pixels inside the axis-aligned rectangle around the tube. The swatch training crops have white backgrounds outside the mask. The current app passes the padded rectangular crop to the swatch detector.

![An isolated oil paint tube with a red band and a red circle](assets/paint-id/masked-tube.png)

For this example, a Python script fills six approximate polygons defined by pixel coordinates, one per visible tube. The crop above uses polygon 2. These fixed masks let us evaluate the swatch model even on tubes the detector missed. The script is kept outside this repository.

## Finding the printed swatch

Once we have a single tube, we want to isolate the printed band or patch that shows the paint color. A red logo on a green tube can fool a simple search for the largest colored region. We trained a second segmentation model to recognize the shape and placement of the swatch. The app uses a [MobileNetV3-Small model](#could-we-replace-yolo-for-swatches-too) for this step. The YOLO experiments below came first and supplied the recipe.

We tested two starting points for the same small segmentation network, YOLO26n-seg. One had learned to recognize everyday objects from the COCO dataset. The other had already learned to outline paint tubes in our best tube training run (TUBE-07). We wanted to know whether that familiarity with tubes would help the network find a much smaller feature on the label.

We marked swatches with boxes and used the Segment Anything Model (SAM 2.1 Tiny) to turn each box into a mask. We then fine-tuned YOLO to predict those masks from isolated tube crops. The first five experiments used the same several thousand training crops, with original crops held out for validation and for testing.

### Did training on whole tubes help?

The **SW** numbers identify swatch experiments. The first five runs started independently. The sixth continued training the winner with extra examples. The chart and table show each run’s original validation score.

![Validation mask scores for six swatch training runs](assets/paint-id/swatch.png)

| Run       | Starting weights              | What we trained                              | Optimizer and initial learning rate | Validation mask mAP |
|-----------|-------------------------------|----------------------------------------------|-------------------------------------|--------------------:|
| SW-01     | General objects               | All layers                                   | AdamW, 0.0003                       |              89.31% |
| SW-02     | General objects               | All layers                                   | AdamW, 0.001 with cosine decay      |              89.82% |
| SW-03     | General objects               | All except the first ten backbone layers     | AdamW, 0.0003                       |              91.90% |
| **SW-04** | **Whole tubes**               | **All layers**                               | **AdamW, 0.0003**                   |          **92.11%** |
| SW-05     | General objects               | All layers                                   | SGD, 0.01 with cosine decay         |              89.53% |
| SW-06     | Best YOLO swatch model (SW-04) | All layers, with extra training variants      | AdamW, 0.0001                       |              91.04% |

With the same optimizer and all layers trainable, starting from the tube model improved validation mask mAP by **2.80 percentage points** over starting from general objects (SW-04 versus SW-01). Freezing the early layers of the general model came within 0.21 points of the winner. We kept the tube-based model after six epochs. It scored 89.53% on the original test set.

### Could we replace YOLO for swatches too?

We fine-tuned a separate 384-pixel MobileNetV3-Small to find the printed patch. On 20 realistic crops it matched 14 at 50% overlap, compared with 13 for the YOLO swatch detector. At 75% overlap both matched five. Its Core ML model took 17.0 ms per crop on the iPhone X CPU, compared with 69.9 ms for YOLO. The one-crop difference is too small to establish an accuracy advantage, but it is enough to switch: **the app now uses the MobileNetV3 swatch model.** It predicts one 96 × 96 map. We enlarge it to 384 pixels, keep connected patches with probability of at least 0.8 and take the patch with the highest average probability. On three tubes from one photo, the app's Swift decoder picked the same patch as a Python reference.

| Swatch model | Original test, 50% | Original test, 75% | Realistic crops, 50% | Realistic crops, 75% | iPhone X CPU |
|---|---:|---:|---:|---:|---:|
| YOLO SW-04 | 30/30 | 30/30 | 13/20 | 5/20 | 69.9 ms |
| YOLO SW-06 | — | — | 13/20 | 7/20 | — |
| **MobileNetV3-Small at 384 px (in the app)** | **29/30** | **29/30** | **14/20** | **5/20** | **17.0 ms** |

[Settings for this comparison](paint-id-charts.html#swatch-mobile)

### Did more swatch training help?

We took the best YOLO swatch model (SW-04) and trained it for another 13 epochs with the expanded dataset. We labeled the resulting checkpoint **SW-06**. For a direct comparison, we evaluated both checkpoints again under the same settings. The original checkpoint scored 92.73% in this comparison and 92.11% in the initial search. Its weights were identical in both evaluations.

| Evaluation against SAM masks | Best YOLO swatch model (SW-04) | Extra training (SW-06) |
|------------------------------|------------------------------:|-----------------------:|
| Original validation crops    |                        92.73% |                 91.04% |
| Original test crops          |                        89.53% |                 86.68% |
| Four new product images      |                        77.01% |                 90.64% |

The extra training helped on the four new images but hurt on the original crops. We then checked how both models handled worn tubes.

### What the models saw on worn tubes

Both models received the same crops from the six reference polygons. The translucent red overlay marks predicted swatches. On the white tube, the original model selected part of the label. The updated model missed the swatch entirely.

| Tube                | Best YOLO swatch model (SW-04)                                                                    | Extra training (SW-06)                                                     |
|---------------------|----------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------|
| 2 · Band and circle | ![Both red marks selected](assets/paint-id/tube-02-before.jpg)                                     | ![Both marks selected again](assets/paint-id/tube-02-after.jpg)            |
| 3 · Titanium White  | ![The prediction covers the cap and much of the printed label](assets/paint-id/tube-03-before.jpg) | ![No swatch predicted](assets/paint-id/tube-03-after.jpg)                  |
| 5 · Worn red tube   | ![Mask extends across the text](assets/paint-id/tube-05-before.jpg)                                | ![Mask concentrates on the colored end](assets/paint-id/tube-05-after.jpg) |

On 20 challenging crops with visible swatches, both models matched **13 of 20** at IoU ≥ 0.50. At the stricter 0.75 threshold, extra training improved the count from five to seven. A tube passed if any predicted patch matched any visually labeled patch. This measures whether the model found at least one usable patch. It leaves extra predictions unpenalized.

Of the two YOLO models, the original (SW-04) was the better one. Both models found a usable patch equally often at our chosen 50% overlap threshold, and the original model scored higher on the larger product-image test.

### Turning a swatch mask into a color

When there are several patches, the prototype takes the highest-confidence one. It trims one pixel from the mask boundary when enough pixels remain, then takes the median of each RGB channel. The matcher ignores a swatch with confidence below 0.25.

We convert both the observed and catalog RGB values to broad color families using hue, saturation and brightness. A matching family adds a small bonus. A disagreement stays visible in the candidate evidence. In an earlier experiment, filtering by family eliminated the expected paint in 11 of 19 cases where the filter applied.

## Reading the label

Apple Vision performs optical character recognition (OCR) on each rectangular crop. Tubes can point in any direction, so we ask Vision to read the crop at 0°, 90°, 180° and 270° in accurate mode. We keep alternative readings with confidence of at least 0.15 and remove duplicates across passes.

### Does the size of the lettering matter?

We held the catalog matcher fixed and changed the image sent to Vision. Each **OCR** number identifies a crop or resize setting. A correct first choice means the top-ranked catalog entry matched the expected paint. We used the same 30 readable tubes from four photos throughout this comparison.

![Correct first choices for eight crop settings. Enlarging a rectangle threefold scored 26 of 30. Setting its long side to 768 pixels scored 25.](assets/paint-id/ocr.png)

Enlarging an unmasked rectangle by 3× raised correct first choices from 9 to 26. On masked tubes, the same enlargement raised the count from 12 to 25. Expanding the mask by two or five pixels before resizing gave no further gain. Interpolation changes the scale at which Vision sees the letters, even though it adds no new detail.

We chose **a rectangular crop with a 768-pixel long side (OCR-08)**. Bicubic resizing preserves the aspect ratio and caps the size of large inputs. We gave up one correct first choice compared with the fixed 3× enlargement. Both settings took about 2.19 seconds per tube on iPhone X.

## Ranking catalog candidates

Suppose a curved label leaves only `amblin` visible. The catalog index matches that fragment to the brand `Gamblin`. Many colors share that brand. Our **two-stage search (TS-00)** first retrieves plausible products using fragments, then compares the evidence for each field in detail.

We build an inverted index once and reuse it across tubes. Each substring maps to the catalog entries that contain it in the brand, product line or color name.

1. **Retrieve up to 30 candidates.** For each distinct OCR word, try substrings from 12 characters down to three, starting with the longest that fits. Stop at the first length with a match. If several fragments match, prefer the one found in the fewest records. Each matching record gets votes equal to the fragment length. An exact catalog color number adds eight votes. With no matching evidence, the shortlist is empty.
2. **Score the shortlist.** For each catalog word, take its best match in the OCR text. Exact matches score 1. Substrings and small Levenshtein edit distances earn partial credit. Average the word scores within each field, ignoring common terms such as “oil” and “color.” The matcher takes the best single OCR line for the color name, while brand and product line can draw on all lines.
3. **Return ranked paint IDs.** The default output includes up to five candidates with their scores and supporting evidence. The ID combines brand, line and color name. A pigment code such as PB29 identifies a pigment shared by many products.

We call the scoring rule that combines edit distance and a color family bonus **PM-04**. Name, brand and product line each score between zero and one. The last three terms are binary indicators.

```text
score = 4 × name + 2.5 × brand + 2 × product line
      + 3 × color number match + 1 × pigment match + 0.35 × family match
```

The score establishes rank. A short name can score well even when a longer name fits the same text. If OCR reads `Winsor Yellow` from a tube of `Winsor Yellow Deep`, the shorter name gets full coverage. The review screen should show both variants and allow an **Unknown** choice.

### Which matcher worked best?

We compared paint matching rules (**PM**) and two-stage searches (**TS**) using the same 30 tubes as the crop experiment. For this chart we held the input fixed at the original-size masked crops. Each bar gives the number of correct first choices.

![Catalog matching experiments on original-size masked crops. Expanding the shortlist by brand and using aliases gave 14 correct first choices out of 30.](assets/paint-id/matcher.png)

Exact words alone failed on all 30 tubes. Allowing substrings and spelling errors recovered eight. We also tried Smith–Waterman local alignment, which can match the middle of a word when its ends are cropped. It recovered eight without a color filter and nine with one.

The basic two-stage search recovered 12. Expanding the shortlist with other products from a strongly matched brand and accepting aliases such as `rouge` for `red` raised that to 14.

**Why keep the simpler search?** We repeated the comparison using rectangular crops enlarged 3×. All three two-stage searches ranked 26 of 30 paints first. The basic search placed all 30 in its top three, compared with 29 for each revision. That small advantage mattered because the painter can choose among the suggestions.

We also trained a linear scorer on text and swatch features using cross-entropy over catalog entries. On a separate validation set, it ranked 19 of 25 paints first, compared with 23 for the text baseline. A swatch-only RGB search put the correct paint in the top three for just three tubes.

## Identification results and iPhone X timing

The chosen combination of a 768-pixel crop and two-stage search put the expected paint **first on 25 of 30 tubes** and **in the top three on 29**. The one paint missing from the top three never made the shortlist. These were readable tubes from four photos, with repeated products and examples inspected during development. A field evaluation needs fresh photos, unreadable labels and products missing from the catalog.

| Component           | Median on iPhone X | Scope                                                                                        |
|---------------------|-------------------:|----------------------------------------------------------------------------------------------|
| Tube segmentation   |  48.6 ms per photo | Core ML CPU inference at 640 pixels                                                          |
| Swatch segmentation |   17.0 ms per crop | Core ML CPU inference at 384 pixels (MobileNetV3-Small)                                      |
| Apple Vision OCR    |    2.19 s per tube | Decoding and four orientations at the selected size                                          |
| Catalog scoring     |    299 ms per tube | Swift edit-distance and color family scorer over the full catalog (PM-04), five saved inputs |

The segmentation timings exclude loading, image preparation and mask decoding. The identification results came from the Python prototype on a Mac. The phone benchmark used the full-catalog Swift scorer, so it gives no end-to-end timing for the two-stage search.

## Implementation

- [Tube and swatch models](../app/models) and [how the app runs them and reads labels](../app/src-tauri/swift/MixNative/Sources/MixNative/Tubes.swift)
- [Label text to a paint: shortlist, then scoring](../app/src/core/matcher.ts)
- Model training and the Python prototype are kept outside this repository.
