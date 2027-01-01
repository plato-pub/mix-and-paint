# Choosing a palette and mixing oil paints

For *The Little Knitter*, we have many Williamsburg paints to choose from, room for six on the palette and [15 colors to mix](../README.md#focus-and-color-picking). Even with 100 tubes there are **more than a billion ways to choose six**. Once we have six, the iPhone X can calculate all 15 recipes in about **5 milliseconds**.

**We trained a model to narrow the choice of tubes.** That saves the phone from repeatedly solving all 15 recipes for unlikely palettes. Once the model proposes a palette, the phone can afford to calculate the amounts directly.

## What runs on the phone?

1. **Choose a palette.** A small Transformer called *Swapper* takes the available tubes, the palette limit and the 15 colors with their importance weights. It builds a first palette one move at a time, then suggests replacements.
2. **Check the palette.** For each set worth trying, the phone builds a small table of mixes, picks one recipe per color and scores the picture as a whole. It keeps a swap only if the score improves.

| 15 target colors                                                            | First six-tube palette                                                    | After two tube swaps                                             |
|-----------------------------------------------------------------------------|---------------------------------------------------------------------------|------------------------------------------------------------------|
| ![The Little Knitter reduced to 15 colors](assets/focus/knitter-colors.png) | ![Predicted mixes from the first palette](assets/focus/knitter-model.png) | ![Predicted mixes after two swaps](assets/focus/knitter-mix.png) |

[Original painting](assets/focus/knitter-original.png) · [Focus area](assets/focus/knitter-focus.png) · [Target swatches](assets/focus/knitter-palette.png)

The first palette included Transparent Brown Iron Oxide and SF Ultramarine Violet. Replacing them with Cadmium Yellow Extra Deep and Indanthrone Blue brought the weighted color difference down from **2.12 to 1.79**. The other four tubes stayed on the palette.

The deep yellow warms the skin and the browns. The blue helps reach the deepest shadows.

### What would I actually mix?

Look at the light side of the girl's face. The target is <img src="assets/gallery/swatch-efc49e.png" width="14" height="14" alt=""> `#EFC49E`. The recipe calls for **1 part Permanent Orange, 1 part Cadmium Yellow Extra Deep and 16 parts Titanium White**. The predicted result is <img src="assets/gallery/swatch-f7cb9f.png" width="14" height="14" alt=""> `#F7CB9F`, a little lighter than the target.

For the darkest blue-black, the solver uses **2 parts Ultramarine Pink and 1 part Indanthrone Blue**. Permanent Orange appears in most of the browns. One dark brown takes 8 parts Permanent Orange, 8 parts Ultramarine Pink, 2 parts Cadmium Yellow Extra Deep and 1 part Indanthrone Blue.

## Why train a model to choose tubes?

### Matching one color solved the wrong problem

We first asked how to mix a single target. Given a recipe, the [Kubelka–Munk model](km-model.md) predicts its color. That lets us work backward by trying recipes and measuring how close each prediction gets.

We tried two ways to do that on iPhone X. **Direct search** tried combinations of paints and adjusted the amounts to the nearest quarter part. **Lookup** precomputed a table of mixes in 5% steps using up to four paints from the inventory. With ten tubes, search gave a closer match on colors we knew we could mix, with mean perceptual error of 0.15 versus 0.25. Lookup took just 0.6 ms per color after a 47 ms build, compared with 127 ms per search.

We dropped both single-color methods from the picture preview. Search took almost a second per color at 100 tubes. The lookup table would need about 4.5 GB at just 50 tubes. More importantly, even 15 perfect answers could call for 15 different sets of paints. **The six-tube limit applies to the whole painting.**

### Scoring a palette worked, but we had to do it too often

We changed the question. Starting with an empty palette, try each available tube and keep the one that improves the picture most. Repeat until the palette is full or no addition helps. Then try swaps and removals. Each trial gets its own small recipe table so we can judge all 15 colors together.

This gave us a quality benchmark. It also took an estimated **6.6 seconds** to choose six tubes from a large inventory on iPhone X. Even one sweep through the possible swaps means checking each of the six positions against every unused tube. With 100 tubes that's 564 palettes to score.

### Training moves most of that work off the phone

During training we can afford to try many palettes for the same picture. We use their scores to teach the model which tubes tend to help together. On the phone, the model recommends just eight replacements per pass. The solver checks **6 × 8 = 48 swaps**, less than a tenth of a full sweep. A useful replacement can still be missed, so we compare the result with the slower search below.

The preview adapts to the size of the inventory. With eight or fewer tubes it checks every allowed palette directly. With 9 to 100 tubes it runs Swapper on the full inventory. Above 100, it first shortlists 100 tubes using the colors of individual paints and simple two-paint mixes. Few painters own more than 100 tubes, so the shortlist matters mostly when browsing a whole brand or catalog, as in this example. It is also required there. Swapper was not trained on very large inventories, and given the whole catalog it stops after one tube.

## How the model learns to choose a palette

Swapper has about 800,000 parameters. It represents each tube and each target color separately. Attention lets the network consider how a tube complements the ones already chosen. After each move, a quick check with up to three paints per mix tells it which targets are still off and whether they are too light or too dark. Swapper can add a tube, replace one or stop.

### Why use reinforcement learning?

A tube may earn its place only after another tube joins it. For instance, a blue that looks nothing like the girl's skin can still help mix a brown shadow with orange and yellow. A rule that rewards only the immediate improvement can miss that combination.

We generate practice problems with different inventories, palette limits and groups of related colors. Some targets use paints outside the inventory, so the model has to compromise. We train in two phases.

1. **Imitation gives the model a starting point.** A greedy search tries the legal moves with a simplified recipe solver. The model learns to predict which moves the search prefers.
2. **Reinforcement learning rewards the finished palette.** The model tries several sequences of moves on the same problem. We calculate the full recipes for each finished palette and make the higher-scoring sequences more likely. This lets different sequences earn credit for equally good results. The training algorithm is group relative policy optimization (GRPO).

### What makes a palette good?

For the preview we use the following reward, with the importance weights summing to one.

```text
color error = Σ (importance of target × difference between target and predicted mix)
reward      = −color error − 0.10 × number of tubes
```

The difference blends CIEDE2000 for close matches with Oklab distance for larger misses. The tube charge varies during training. At 0.10, a seventh tube would have to lower the average error by more than 0.10 to pay for itself, even if the painter raised the limit. The final six-tube palette earns **−1.79 − 0.60 = −2.39**.

This is where [painting differs from matching pixels](../README.md#a-painting-is-much-more-than-an-image). The importance weights give the girl more influence than an equal area of background. The recipe solver handles two other priorities before the reward is calculated. It protects the light-dark relationships and limits the amounts to parts a painter can count.

## Why calculate the amounts directly?

We also tried training a network to predict the proportions. It often picked useful paints but got the amounts wrong. With six tubes, we can check **6,896 distinct recipes** in milliseconds and guarantee that every suggestion uses amounts a painter can measure by eye.

For the selected tubes, we build a fresh table using **1, 2, 4, 8 or 16 parts** of up to four paints per mix. These steps let a painter double a dab by eye. We skip equivalent ratios such as 2 to 4 and 1 to 2.

The solver keeps 24 nearby recipes for each target and sorts the targets from dark to light. Picking the closest match for each independently could make a shadow lighter than its neighboring highlight. Instead, dynamic programming keeps the lowest-cost sequence ending at each candidate, with a steep penalty for reversing lightness. Tracing back from the best final candidate gives all 15 recipes.

For *The Little Knitter*, the solver accepted two swaps. On the third pass none of the suggested replacements improved the score, so it stopped. The preview allows up to four passes.

## Was the training worth it?

**The case for training is speed at similar predicted quality.** One attempt gives up some accuracy. Refining it brings the average cost to 3.41, level with the slower search at 3.40. On iPhone X, choosing six tubes took 0.7 to 0.9 seconds, against an estimated 6.6 seconds for the search. Quality and speed were measured in separate benchmarks.

### The models we trained

We trained six models. They use the same Transformer design at two sizes, and each tests one idea. All were scored on the same 240 problems: three paintings, inventories of 12 to 100 tubes and limits of three to eight tubes. The comparison uses the standard lightness setting and a charge of 0.10 per tube. Cost is the negative of reward, so lower is better.

![Average cost for six palette models. One attempt ranges from 3.68 to 3.99. After trying three palettes and refining the best, every model lands between 3.38 and 3.42, next to the slower search at 3.40.](assets/mixing/models.png)

| Model      | Parameters | Training on one GPU                  | One attempt | Best of three, refined | Tubes used when each costs 0.30 |
|------------|-----------:|--------------------------------------|------------:|-----------------------:|--------------------------------:|
| Picker     |      0.8 M | 1 h imitation, 3 h GRPO              |        3.99 |                      — |                               — |
| Editor     |      0.8 M | 1 h imitation, 2.25 h GRPO           |        3.71 |                   3.42 |                            5.12 |
| Scout      |      2.8 M | 1.5 h imitation, 3.5 h GRPO          |        3.85 |                   3.39 |                            4.77 |
| Apprentice |      2.8 M | Scout, then 0.5 h toward refined     |        3.72 |                   3.39 |                               — |
| Swapper    |      0.8 M | Editor, 1 h imitation, 2.5 h GRPO    |        3.68 |                   3.38 |                            4.96 |
| Journeyman |      0.8 M | Swapper, 0.75 h supervised, 1 h GRPO |        3.69 |                   3.38 |                            5.05 |

The slower greedy search scores 3.40 and uses 4.86 tubes at the higher charge. The last column is from one attempt.

**Picker.** *Idea:* choosing a palette is a sequence of additions, so let the model add one tube per turn until the palette is full. *Result:* 3.99 in one attempt, against 4.29 for the add-only greedy rule it first imitated. This is the clearest gain from reinforcement learning. Picker can't undo an early pick or leave a slot empty, so its picks were rescored with the final recipe solver for this comparison.

**Editor.** *Idea:* let the model fix its own mistakes. It can add a tube, remove one or stop, it pays the charge for every tube, and after each move it sees which targets are still off. It started from Picker's weights. *Result:* 3.71 in one attempt and 3.42 after trying three palettes and refining the best. It rarely stops early. At a charge of 0.30 it keeps 5.12 tubes where the search keeps 4.86.

**Scout.** *Idea:* Editor may be too small or see too little. Scout is wider and deeper (192 wide, six layers), gets a preview of what each addition would do and has an extra output that predicts which tubes each recipe will use. *Result:* worse in one attempt at 3.85, level after refinement at 3.39. It did learn to stop early, using 4.77 tubes at the higher charge. Each call takes 44 ms on iPhone X against 20 ms for Editor. Size was not what held Editor back.

**Apprentice.** *Idea:* imitation can only be as good as the hand-written rule it copies. Train Scout toward its own palette after swap refinement, so the target improves as the model does. *Result:* 3.72 in one attempt after half an hour, but no gain on held-out practice problems (4.84 against 4.81) and it lost Scout's early stopping. A second run that also let refinement remove tubes collapsed. The model learned to stop after one tube.

**Swapper.** *Idea:* Editor almost never removes a tube without adding another, about once per hundred problems. What it needs is replacement, which costs it two network calls. Swapper replaces a tube in one move and gets half as many extra turns. *Result:* 3.68 in one attempt and 3.38 refined, level with Editor on fewer calls. It also uses fewer tubes at the higher charge, 4.96 against 5.12. **We selected Swapper.** It matches Editor's quality at the same size and needs fewer network calls. In the Knitter example it took 8 turns where Editor took 14. The preview uses one Swapper attempt followed by swap refinement.

**Journeyman.** *Idea:* alternate supervised and reinforcement rounds. Retrain Swapper toward the best of four of its own attempts after refinement, then run GRPO again. *Result:* a tie at 3.69 and 3.38. The supervised round first made the model worse (3.76) and GRPO brought it back. The targets were barely better than what Swapper already did in one attempt.

### How much quality do we give up?

One attempt costs 0.28 to 0.59 more than the slower search, depending on the model. Trying three palettes and refining the best closes that gap for every model that can be refined. The spread among them, 3.38 to 3.42, is too small to claim that any one gives better color matches than another or than the search.

How much did reinforcement learning itself help? Picker improved on its teacher by 0.30. After that the gains were small. Swapper scored 3.78 after imitation, starting from Editor's trained weights, and 3.68 after reinforcement learning. The larger gain came from checking alternatives on the phone.

On the six pictures in the [gallery](#gallery) the two newest models were also close. With a large inventory and limits of four, six and eight, Swapper's average cost was 3.41 and Journeyman's 3.37 after refinement.

### Where does the phone spend its time?

We ran the whole choice on iPhone X with the Williamsburg inventory: picking the 15 colors, the shortlist of 100, Swapper's attempt, swap refinement and the final recipes. The clock started after loading the picture and finding the focus area. Each setting ran twice on the same thread, once with the network in JavaScript and once with Core ML on the CPU.

| Picture                   | Tube limit | Network in JavaScript | Network in Core ML |
|---------------------------|-----------:|----------------------:|-------------------:|
| The Little Knitter        |          4 |                 1.5 s |              0.7 s |
| The Little Knitter        |          6 |                 2.2 s |              0.9 s |
| The Little Knitter        |          8 |                 4.4 s |              2.8 s |
| Lady Agnew                |          6 |                 2.1 s |              0.7 s |
| Girl with a Pearl Earring |          6 |                 2.3 s |              0.9 s |
| Lady with a hat           |          6 |                 2.0 s |              0.7 s |
| Flowers in a vase         |          6 |                 2.1 s |              0.8 s |
| Bouquet                   |          6 |                 2.0 s |              0.8 s |

**Both paths chose the same tubes in all eight runs**, with the Core ML model in 16-bit and in 32-bit precision. The 16-bit model is under 2 MB.

**With Core ML the network is no longer the slow part.** One call for 100 tubes takes about 13 ms, against about 125 ms in JavaScript. For the six-tube Knitter palette, the 0.9 seconds split into 0.11 for the colors, 0.20 for the shortlist, 0.14 for 11 network calls and the rest for refinement, which built recipe tables for 145 candidate palettes. At eight tubes the tables are larger and refinement took 2.3 seconds of the 2.8.

The final recipe step took 3 to 5 ms for six tubes and about 9 ms for eight.

Choosing from the whole multi-brand catalog was timed with the JavaScript network only. It took 2.9 seconds for six tubes and 5.7 seconds for eight, including about one second for the shortlist.

For comparison, the 6.6 seconds for the greedy search is an estimate from an earlier benchmark that timed its table operations in a web view. We did not time trying three palettes on the phone.

## Implementation

- [Mix prediction and single-color search](../app/engine/engine.cjs)
- [Recipe tables](../app/engine/premix_table.cjs) and [lightness ordering](../app/engine/picture_palette.cjs)
- [Main colors of a picture](../app/engine/picture_blocks.cjs)
- [Palette selection and swap refinement](../app/engine/agent.cjs) and [the app's mixing pipeline](../app/src/core/mixer.worker.ts)
- [Refinement on the GPU](../app/src/core/screen.ts)
- [Core ML models](../app/models) and [the bridge that lets the page call the palette model](../app/src-tauri/swift/MixNative/Sources/MixNative/Net.swift)
- Model training and the experiment scripts are kept outside this repository.

## Gallery

Each test picture was run through the preview with the Williamsburg inventory and a limit of **six tubes**: a shortlist of 100, one Swapper attempt and swap refinement. The mixed picture repaints every area with the predicted color of its recipe. Five of the 15 colors are shown: the most important ones that are clearly different from each other, where importance is area with the subject counting three times. They are numbered from dark to light, and each number marks where that color sits in the mixed picture. The weighted color difference leaves out the tube charge.

### Bouguereau, The Little Knitter

![Bouguereau, The Little Knitter: the original beside the predicted mixes, the 6 Williamsburg paints chosen (Titanium White, Cadmium Yellow Extra Deep, Brilliant Yellow Pale, Permanent Orange, Ultramarine Pink, Indanthrone Blue) and five numbered recipes with target and predicted colors.](assets/gallery/bouguereau-little-knitter-card.png)

Refinement replaced Transparent Brown Iron Oxide, SF Ultramarine Violet with Cadmium Yellow Extra Deep, Indanthrone Blue, bringing the difference down from 2.12.

### Sargent, Lady Agnew

![Sargent, Lady Agnew: the original beside the predicted mixes, the 6 Williamsburg paints chosen (Brilliant Yellow Extra Pale, Italian Lemon Ochre, Nickel Yellow, Davy’s Gray Deep, Ultramarine Pink, Ultramarine Pink Deep) and five numbered recipes with target and predicted colors.](assets/gallery/sargent-lady-agnew-card.png)

Refinement replaced SF Ultramarine Violet with Davy’s Gray Deep, bringing the difference down from 1.71.

### Vermeer, Girl with a Pearl Earring

![Vermeer, Girl with a Pearl Earring: the original beside the predicted mixes, the 6 Williamsburg paints chosen (Ultramarine Blue, Yellow Ochre (Domestic), Transparent Brown Iron Oxide, Titan Violet Pale, Cadmium Yellow Extra Deep, Prussian Blue) and five numbered recipes with target and predicted colors.](assets/gallery/vermeer-pearl-earring-card.png)

Refinement replaced Titan Green Pale, Alizarin Crimson with Yellow Ochre (Domestic), Prussian Blue, bringing the difference down from 3.89.

### Lady with a hat

![Lady with a hat: the original beside the predicted mixes, the 6 Williamsburg paints chosen (Brilliant Yellow Extra Pale, Benzimidazolone Burnt Orange, Alizarin Crimson, Ultramarine Blue, Naples Yellow Deep, Permanent Yellow Deep) and five numbered recipes with target and predicted colors.](assets/gallery/lady-with-hat-card.png)

Refinement replaced Cadmium Yellow Extra Deep with Permanent Yellow Deep, bringing the difference down from 3.53.

### Flowers in a vase

![Flowers in a vase: the original beside the predicted mixes, the 6 Williamsburg paints chosen (Indanthrone Blue, Dianthus Pink, Quinacridone Magenta, Permanent Green Light, Permanent Yellow Medium, SF Titanium White) and five numbered recipes with target and predicted colors.](assets/gallery/flowers-card.png)

Refinement replaced Green Gold with Permanent Yellow Medium, bringing the difference down from 3.22.

### Bouquet

![Bouquet: the original beside the predicted mixes, the 6 Williamsburg paints chosen (Titanium White, Egyptian Violet, Quinacridone Red, Indian Yellow, Dianthus Pink, Sap Green) and five numbered recipes with target and predicted colors.](assets/gallery/flowers2-card.png)
