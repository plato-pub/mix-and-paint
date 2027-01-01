# How we estimate K and S for oil paints

Two blues can look identical straight from the tube. Mix each with the same amount of white and one may turn pale while the other stays deep blue. A recipe needs to account for both the color of the paint and its tinting strength.

## A worked example

In the Kubelka–Munk model, K describes absorption and S describes scattering. For thick, opaque paint, the fraction of light reflected in one color band is

```text
q = K / S
R = 1 + q − √(q² + 2q)
```

Take an ideal white with K = 0 and S = 1. For each mixture, average K and S separately using the proportions of the two paints.

| One color band | Paint A | Paint B |
| --- | ---: | ---: |
| K, S | 1, 1 | 10, 10 |
| Pure paint reflectance | 0.27 | 0.27 |
| Reflectance with 45% paint and 55% white | 0.40 | 0.29 |

Both paints have K/S = 1. Paint B has ten times the strength of A in this example, so white lightens it less.

Suppose the tint reflects 0.34. Starting from paint A, we can multiply both K and S by a factor *f* to match that tint while preserving the pure color.

```text
0.45f / (0.45f + 0.55) = (1 − 0.34)² / (2 × 0.34)
f ≈ 2.2
```

## From examples to a catalog

1. **Fit a reference brand.** Each Williamsburg recipe gives three equations, one for each predicted RGB channel. We fit the paints together so the same K and S values work across recipes. The model learns a shared conversion from 12 color bands to RGB.
2. **Estimate other paints.** A pure color and one tint give six observations for 24 unknowns. We start with a Williamsburg paint of similar color, preferably with the same main pigment. We adjust its values to match the available colors, giving more weight to reliable observations and favoring smaller changes when evidence is sparse.
3. **Check the predictions.** We compare predicted colors with measured Old Holland mixes, weighed Winton mixes and two-color chips from mixing cards. These examples test how well the estimates carry over to other recipes.

The fitted values describe how the model behaves. Several choices of K and S can produce similar RGB colors, so we compare predictions on new mixes. With only a pure swatch, tinting strength remains a guess.
