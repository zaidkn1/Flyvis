# Local passport reading dependencies

Tesseract.js (Apache-2.0) and its Tesseract core read images. PDF.js (Apache-2.0) reads PDF text and renders scanned pages. Pinned versions and SHA-256 checksums are recorded in manifest.json; license files are included. English trained data uses the higher-accuracy floating-point LSTM model from the official Tesseract tessdata_best repository. Its source revision is recorded in manifest.json. The PDF.js legacy build supports a broader range of browser runtimes.

The application loads these files from this site on demand. Passport contents are processed in browser memory and are not sent to an OCR service. No OCR is performed by a remote API.
