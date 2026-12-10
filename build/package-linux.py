"""Build Linux x86-64 artifacts from the prepared desktop app and upstream runtimes."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import shutil
import struct
import subprocess
import tarfile
import tempfile
import zipfile


DESKTOP = b"""[Desktop Entry]
Name=Raman Studio
Comment=Raman spectroscopy analysis and reference matching
Exec=raman-studio
Icon=raman-studio
Terminal=false
Type=Application
Categories=Science;Education;
StartupWMClass=Raman Studio
"""
APP_RUN = b"""#!/bin/sh
set -eu
APPDIR="${APPDIR:-$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)}"
exec "$APPDIR/opt/raman-studio/raman-studio" "$@"
"""
APP_PATH = "opt/raman-studio/"
ICON_PATH = "usr/share/icons/hicolor/256x256/apps/raman-studio.png"
ENTRY_PATH = "usr/share/applications/raman-studio.desktop"


def add(tar, name, value=b"", *, mode=0o644, kind=tarfile.REGTYPE, target="", size=None):
    info = tarfile.TarInfo("./" + name)
    info.mode, info.type, info.linkname = mode, kind, target
    info.uname = info.gname = "root"
    if kind == tarfile.REGTYPE:
        info.size = len(value) if size is None else size
        tar.addfile(info, io.BytesIO(value) if size is None else value)
    else:
        tar.addfile(info)


def add_runtime(tar, electron, app, *, installed):
    for name in ("opt", APP_PATH.rstrip("/"), APP_PATH+"resources"):
        add(tar, name, mode=0o755, kind=tarfile.DIRTYPE)
    for entry in electron.infolist():
        if entry.filename == "resources/default_app.asar":
            continue
        name = APP_PATH + ("raman-studio" if entry.filename == "electron" else entry.filename)
        if entry.is_dir():
            if name != APP_PATH+"resources/":
                add(tar, name, mode=0o755, kind=tarfile.DIRTYPE)
            continue
        mode = 0o755 if entry.filename in ("electron", "chrome-sandbox", "chrome_crashpad_handler") else 0o644
        if installed and entry.filename == "chrome-sandbox":
            mode = 0o4755
        with electron.open(entry) as contents:
            add(tar, name, contents, mode=mode, size=entry.file_size)
    with app.open("rb") as contents:
        add(tar, APP_PATH+"resources/app.asar", contents, size=app.stat().st_size)


def icon_frame(path):
    icon = path.read_bytes()
    frames = struct.unpack_from("<H", icon, 4)[0]
    frame = next(6+i*16 for i in range(frames) if icon[6+i*16:8+i*16] == b"\x00\x00")
    size, offset = struct.unpack_from("<II", icon, frame+8)
    png = icon[offset:offset+size]
    assert png.startswith(b"\x89PNG\r\n\x1a\n")
    return png


def ar_member(output, name, path):
    size = path.stat().st_size
    header = f"{name+'/':16}{0:12}{0:6}{0:6}{'100644':8}{size:10}`\n"
    output.write(header.encode("ascii"))
    with path.open("rb") as src:
        shutil.copyfileobj(src, output)
    if size % 2:
        output.write(b"\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("staging", "asar", "electron", "checksums", "appimage_runtime", "tar2sqfs", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    tool = args.tar2sqfs.resolve() if args.tar2sqfs.is_file() else shutil.which(str(args.tar2sqfs))
    if tool is None:
        parser.error("Provide tar2sqfs on PATH or pass its executable path.")
    expected = next(line.split()[0] for line in args.checksums.read_text().splitlines()
                    if line.split()[-1].lstrip("*") == args.electron.name)
    with args.electron.open("rb") as binary:
        if hashlib.file_digest(binary, "sha256").hexdigest() != expected:
            raise ValueError("The Electron archive did not match its official SHA-256.")
    runtime = args.appimage_runtime.read_bytes()
    if runtime[:4] != b"\x7fELF" or runtime[8:11] != b"AI\x02":
        raise ValueError("An x86-64 AppImage Type 2 runtime is required.")
    version = json.loads((args.staging/"package.json").read_text(encoding="utf-8"))["version"]
    license_info = (args.staging/"workbench"/"LICENSE.txt").read_bytes()
    icon = icon_frame(args.staging/"build"/"icon.ico")
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="linux-package-", dir=args.staging) as temp, zipfile.ZipFile(args.electron) as electron:
        directory = Path(temp)
        installed_size = (sum(entry.file_size for entry in electron.infolist()) + args.asar.stat().st_size + 1023)//1024
        control = f"""Package: raman-studio
Version: {version}
Section: science
Priority: optional
Architecture: amd64
Installed-Size: {installed_size}
Maintainer: J. M. Lahiru Kavinda <jmlahiru@gmail.com>
Homepage: https://lahirukavinda.com/raman-studio/
Depends: libc6 (>= 2.28), libasound2t64 | libasound2, libatk1.0-0t64 | libatk1.0-0, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libatspi2.0-0t64 | libatspi2.0-0, libcairo2, libcups2t64 | libcups2, libdbus-1-3, libdrm2, libgbm1, libglib2.0-0t64 | libglib2.0-0, libgtk-3-0t64 | libgtk-3-0, libnspr4, libnss3, libpango-1.0-0, libstdc++6, libx11-6, libxcb1, libxcomposite1, libxdamage1, libxext6, libxfixes3, libxkbcommon0, libxrandr2
Description: Raman spectroscopy analysis and reference comparison
 Preprocess spectra locally, inspect peaks, compare reference spectra,
 and export measurements and reports.
"""
        with tarfile.open(directory/"control.tar.gz", "w:gz") as archive:
            add(archive, "control", control.encode())
        with tarfile.open(directory/"data.tar.gz", "w:gz", compresslevel=5) as archive:
            add_runtime(archive, electron, args.asar, installed=True)
            add(archive, "usr/bin/raman-studio", kind=tarfile.SYMTYPE, mode=0o777, target="/opt/raman-studio/raman-studio")
            add(archive, ICON_PATH, icon)
            add(archive, ENTRY_PATH, DESKTOP)
            add(archive, "usr/share/doc/raman-studio/copyright", license_info)
        (directory/"debian-binary").write_bytes(b"2.0\n")
        with (args.output/f"raman-studio_{version}_amd64.deb").open("wb") as package:
            package.write(b"!<arch>\n")
            for member in ("debian-binary", "control.tar.gz", "data.tar.gz"):
                ar_member(package, member, directory/member)

        with tarfile.open(directory/"appimage.tar", "w", format=tarfile.GNU_FORMAT) as archive:
            add_runtime(archive, electron, args.asar, installed=False)
            add(archive, "AppRun", APP_RUN, mode=0o755)
            add(archive, "raman-studio.desktop", DESKTOP)
            add(archive, "raman-studio.png", icon)
            add(archive, ".DirIcon", kind=tarfile.SYMTYPE, mode=0o777, target="raman-studio.png")
        squashfs = directory/"appimage.squashfs"
        with (directory/"appimage.tar").open("rb") as filesystem:
            subprocess.run([tool, "-c", "gzip", squashfs.resolve()], stdin=filesystem, check=True)
        with (args.output/f"Raman-Studio-{version}-x86_64.AppImage").open("wb") as package, squashfs.open("rb") as filesystem:
            package.write(runtime)
            shutil.copyfileobj(filesystem, package)


if __name__ == "__main__":
    main()
