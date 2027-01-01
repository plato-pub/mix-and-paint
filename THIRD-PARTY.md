# Third-party software and model weights

Mix and Paint's own code is under the [BSD 3-Clause license](LICENSE). It is built with, and ships, the following work by others. Each keeps its own license.

## Model weights

| What | From | License |
|---|---|---|
| `app/models/Tube.mlpackage`, `app/models/Swatch.mlpackage` | Fine-tuned from [timm/mobilenetv3_small_100.lamb_in1k](https://huggingface.co/timm/mobilenetv3_small_100.lamb_in1k) (MobileNetV3-Small, Ross Wightman and contributors). We removed the classification head, added a segmentation head, fine-tuned the weights and converted them to Core ML. | [Apache-2.0](app/models/LICENSE-Apache-2.0.txt); see the notice file beside each model |

## Software that ships in the app

| What | License |
|---|---|
| [React](https://react.dev), React DOM, Scheduler | MIT |
| [Tauri](https://tauri.app) (`tauri`, `@tauri-apps/api`, `tauri-runtime-wry`, `wry`, `tao`) | MIT or Apache-2.0 |
| Other Rust crates pulled in by Tauri | MIT, Apache-2.0, BSD, Zlib or Unicode terms; five (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`) are MPL-2.0 and are used unmodified |

The exact versions are in `app/package-lock.json` and `app/src-tauri/Cargo.lock`. No dependency is under GPL or AGPL terms. An App Store build must reproduce these notices in an acknowledgements screen or file.

## Build tools (not shipped)

Vite, TypeScript and `@vitejs/plugin-react` (MIT or Apache-2.0), the Tauri CLI (MIT or Apache-2.0), and Apple's Core ML compiler.

## System frameworks

Core ML, Vision and WebKit are part of iOS and are used under Apple's platform terms.

## Names

Paint brand and color names belong to their owners. Mix and Paint is not affiliated with or endorsed by any paint maker.
