# Third-party notices

The AGPLv3 license covers original Raman Studio code. The following components and data retain their upstream terms.

| Bundled component | License and source |
|---|---|
| jsPDF 4.2.1 | [MIT](workbench/vendor/LICENSE-jsPDF.txt). Copyright notices appear in the bundled script. [Upstream](https://github.com/parallax/jsPDF/tree/v4.2.1) |
| jsPDF AutoTable 5.0.8 | [MIT](workbench/vendor/LICENSE-jsPDF-AutoTable.txt). Copyright Simon Bengtsson. [Upstream](https://github.com/simonbengtsson/jsPDF-AutoTable/tree/v5.0.8) |
| Electron 45.6.1 | [MIT](https://github.com/electron/electron/blob/v45.6.1/LICENSE), with Chromium and other runtime notices shipped by Electron in the packaged app. |
| npm build dependencies | See package-lock.json and the license notices included with the installed packages. |

## Reference libraries

Records in this repository are processed derivatives of the cited datasets. See each provenance file for origin, preprocessing and exclusions.

| Collection | Terms | Attribution and changes |
|---|---|---|
| Raman Open Database | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [El Mendili et al.](https://doi.org/10.1107/S1600576719004229). Processed and bundled reference spectra. [Provenance](workbench/rod/provenance.json) |
| RamanBioLib | [ODbL 1.0](workbench/biolib/LICENSE-ODbL.txt) | [Terán et al.](https://doi.org/10.1016/j.chemolab.2025.105476). The bundled derived database is provided under ODbL 1.0 with additional processing and redetected peaks. [Provenance](workbench/biolib/provenance.json) |
| RaSPI | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Rodney Smith and coauthors. [Borealis dataset](https://doi.org/10.5683/SP3/8UQQQN). Selected and processed study spectra. [Provenance](workbench/raspi/provenance.json) |
| Xie nanoplastics | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Lifang Xie et al. [Figshare dataset](https://doi.org/10.6084/m9.figshare.22682512.v2). Blank spectra excluded and polymer spectra processed. [Provenance](workbench/nanoplastics/provenance.json) |

