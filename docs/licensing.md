# Licensing and publication

The original source code in this repository is under the [BSD 3-Clause license](../LICENSE). That license covers only what its author holds: the application and engine code and the palette model trained for it. It does not cover third-party model weights, the paint makers' names, or the sample pictures, which are described below. Third-party software and weights are listed in [THIRD-PARTY.md](../THIRD-PARTY.md).

BSD 3-Clause is a permissive license with warranty and liability disclaimers. Recipients may use, modify and redistribute the software, including commercially, while retaining its notices, and may not use the author's name to endorse their own products. These disclaimers are subject to applicable law. See the [BSD 3-Clause license](https://opensource.org/license/bsd-3-clause).

The tube detector in `Tube.mlpackage` and the swatch detector in `Swatch.mlpackage` both use [MobileNetV3-Small weights](https://huggingface.co/timm/mobilenetv3_small_100.lamb_in1k) under [Apache 2.0](../app/models/LICENSE-Apache-2.0.txt). We added a segmentation head to each, fine-tuned the networks for paint tubes and their printed color patches, and exported them to Core ML. A notice file beside each model records the upstream revision.

The app no longer bundles any YOLO model. The earlier prototypes were fine-tuned from Ultralytics YOLO, which [Ultralytics offers](https://docs.ultralytics.com/help/FAQ/#is-ultralytics-yolo-free-for-commercial-use) under AGPL-3.0 or a separate commercial agreement. Those terms conflict with keeping the option of Apple App Store distribution, so the models were replaced and are kept outside this repository.

The palette model (`Swapper.mlpackage`, `SwapperGPU.mlpackage` and the browser weights in `app/public/data/swapper.json`) was designed and trained for this project from scratch, and is covered by the BSD license.

The paint data in `app/public/data/paints.json` holds the project's own estimates of how each paint mixes, with the brand, color name and pigment code a painter needs to find their tube. It is provided as is, with no claim of accuracy. Brand and color names belong to their owners, and the repository license grants no rights in them.

The app's six sample pictures are three public-domain paintings (Bouguereau, Sargent, Vermeer) and three generated pictures. The charts, diagrams and screenshots in `docs/` were made for this project.

Working material for research and training is kept outside this repository. Dependencies, generated bundles and native build products are excluded by `app/.gitignore`, and the root ignore rules exclude environment files and local signing material.

The software dependencies that ship in the app are under MIT, Apache-2.0, BSD-style or MPL-2.0 terms; none is GPL or AGPL. An App Store build needs an acknowledgements screen or file that reproduces their notices. The paint data names commercial brands and their colors so a painter can find their own tubes. Those names are trademarks of their owners. A release should state that the app is not affiliated with or endorsed by any paint maker, and should use no maker's logo or artwork.
