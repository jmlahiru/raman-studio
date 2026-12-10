# Raman Studio 0.5.1

Raman Studio is a browser and desktop workbench for Raman spectroscopy. It processes calibrated Raman shift/intensity data, measures bands, compares sample peaks with reference libraries, and exports figures, tables and analysis reports. The Windows and Linux desktop builds include four reference libraries for offline analysis, light and dark themes, and an About page.

- [Project homepage](https://lahirukavinda.com/raman-studio/)
- [Launch online](https://lahirukavinda.com/raman/)
- [User guide](https://lahirukavinda.com/raman-studio/raman-studio-v0.5-user-guide.pdf)

## Desktop downloads

All packages below are for 64-bit Intel and AMD computers. Open the Google Drive file page and choose **Download**.

| Platform | Raman Studio 0.5.1 | Installation |
| --- | --- | --- |
| Windows x64 | [Setup wizard (.exe)](https://drive.google.com/file/d/1dJjKCY3tU-v7Pc6TljS2ZZNTeqvjdYDA/view) | Run the unsigned setup executable. |
| Linux x86-64 | [Portable AppImage](https://drive.google.com/file/d/19PIU87NtirRkkLqOVy36T3gjLCHDLtXH/view) | Make the file executable, then open it. |
| Ubuntu amd64 | [Ubuntu package (.deb)](https://drive.google.com/file/d/1NaqL6h2pxYvHW4a7-QhPdz_ZVAejc430/view) | Install with `sudo apt install ./raman-studio_0.5.1_amd64.deb`. |

On Windows, use **Reference libraries → Import library → Use for matching** to scan against your own reference spectra. The app stores personal libraries in the local Windows profile.

## Build on Windows

Use Windows x64 and Node.js 24 LTS with npm. Internet access is needed the first time to obtain npm dependencies, Electron and NSIS tooling.

```powershell
npm ci
npm start
npm run build:win
```

The build writes `dist/Raman-Studio-Setup-0.5.1-x64.exe`. This configuration produces an unsigned setup executable. The application processes instrument data locally. It supports CSV, TSV and plain-text Raman spectra.

See [Desktop build and release instructions](RELEASING.md) for Linux and Ubuntu packaging.

## Source layout

- `main.cjs` launches the Electron app. The renderer uses sandboxing and context isolation.
- `workbench/` contains the user interface, analysis worker and bundled reference libraries.
- `package-lock.json` pins the dependencies used by the build.

## Scientific use and citation

Similarity scores support candidate review. Evaluate spectra using instrument calibration, coverage, preprocessing and published band assignments. If you use Raman Studio in published research, please cite the software and version. Cite the reference libraries used in your analysis.

> Kavinda, J. M. L. (2026). Raman Studio (V 0.5) [Software]. Zenodo. [DOI: 10.5281/zenodo.24901115](https://doi.org/10.5281/zenodo.24901115)

The DOI identifies the archived V 0.5 release. If you use 0.5.1, include the version and [GitHub release link](https://github.com/jmlahiru/raman-studio/releases/tag/v0.5.1) when citing your workflow. See [CITATION.cff](CITATION.cff) for the archived release metadata.

## Credits and licensing

J.M. Lahiru Kavinda developed Raman Studio. Dumindu Ariyarathna contributed alpha testing and microplastics-specific design planning. Bhagya Prasadini contributed alpha testing.

The original Raman Studio code is licensed under [GNU AGPLv3 (AGPL-3.0-only)](LICENSE). Citation is requested for published research. Third-party software and reference data retain their own terms. See [Third-party notices](THIRD_PARTY_NOTICES.md).

For technical feedback, contact [jmlahiru@gmail.com](mailto:jmlahiru@gmail.com). Include the version, platform, and steps to reproduce the issue.

