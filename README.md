# Raman Studio V 0.5

Raman Studio is a Windows x64 and browser workbench for Raman spectroscopy. It processes calibrated Raman shift/intensity data, measures bands, compares sample peaks with reference libraries, and exports figures, tables and analysis reports. The Windows app includes the four reference libraries for offline analysis.

- [Project homepage](https://lahirukavinda.com/raman-studio/)
- [Launch online](https://lahirukavinda.com/raman/)
- [User guide](https://lahirukavinda.com/raman-studio/raman-studio-v0.5-user-guide.pdf)
- [Windows installer](https://lahirukavinda.com/raman/downloads/Raman-Studio-Setup-0.5.0-x64.zip?v=05)

## Build on Windows

Use Windows x64 and Node.js 24 LTS with npm. Internet access is needed the first time to obtain npm dependencies, Electron and NSIS tooling.

```powershell
npm ci
npm start
npm run build:win
```

The build writes `dist/Raman-Studio-Setup-0.5.0-x64.exe`. This configuration produces an unsigned setup executable. The application processes instrument data locally. It supports CSV, TSV and plain-text Raman spectra.

## Source layout

- `main.cjs` launches the Electron app. The renderer uses sandboxing and context isolation.
- `workbench/` contains the user interface, analysis worker and bundled reference libraries.
- `package-lock.json` pins the dependencies used by the build.

## Scientific use and citation

Similarity scores support candidate review. Evaluate spectra using instrument calibration, coverage, preprocessing and published band assignments. If you use Raman Studio in published research, please cite the software and version. Cite the reference libraries used in your analysis.

> Kavinda, J. M. L. (2026). Raman Studio (V 0.5) [Software]. Zenodo. [DOI: 10.5281/zenodo.24901115](https://doi.org/10.5281/zenodo.24901115)

See [CITATION.cff](CITATION.cff) for metadata.

## Credits and licensing

J.M. Lahiru Kavinda developed Raman Studio. Dumindu Ariyarathna contributed alpha testing and microplastics-specific design planning. Bhagya Prasadini contributed alpha testing.

The original Raman Studio code is licensed under [GNU AGPLv3 (AGPL-3.0-only)](LICENSE). Citation is requested for published research. Third-party software and reference data retain their own terms. See [Third-party notices](THIRD_PARTY_NOTICES.md).

For technical feedback, contact [jmlahiru@gmail.com](mailto:jmlahiru@gmail.com). Include the version, platform, and steps to reproduce the issue.

