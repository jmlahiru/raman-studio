# Publish V 0.5 on GitHub

1. Extract the repository ZIP. Open the extracted folder in GitHub Desktop or initialize Git in that folder. Commit the extracted files and publish to an empty repository under your GitHub account.
2. Keep the root LICENSE, README, CITATION.cff and third-party notices in the repository. Review the included data provenance before adding new reference libraries.
3. Create a GitHub Release using tag `v0.5.0`. Use [CHANGELOG.md](CHANGELOG.md) as the starting point for the release notes. Attach the Windows setup executable or its installer ZIP as a Release asset. GitHub generates its own source archives from the tag.
4. Verify that the tag contains the source corresponding to the installer, the license is visible, and the downloaded installer launches with the bundled libraries. Record an installer SHA-256 if publishing the binary.
5. After publishing, use the final repository URL for the website and citation metadata. Add a Zenodo DOI when a versioned deposit is available.

GitHub blocks tracked files over 100 MiB. A Release asset must be under 2 GiB. See [GitHub file limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) and [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases).

