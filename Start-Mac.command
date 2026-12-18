#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "$(uname -s)" != Darwin ]; then
    echo '请在 macOS 上启动本脚本。Windows 请使用 GradeSystem.exe。' >&2
    exit 1
fi
if [ ! -r web/index.html ] || [ ! -w data ]; then
    echo '请完整解压到可写文件夹，保留 web 和 data 目录。' >&2
    exit 1
fi
if [ -f build/GradeSystem-local ]; then
    exec ./build/GradeSystem-local
fi
case "$(uname -m)" in
    arm64) bin=./GradeSystem-arm64 ;;
    x86_64) bin=./GradeSystem-x64 ;;
    *) echo '本包支持 Apple 芯片和 Intel 64 位 Mac。' >&2; exit 1 ;;
esac
if [ ! -f "$bin" ]; then
    echo '缺少 Mac 程序。可运行 sh build-mac.sh 在本机编译。' >&2
    exit 1
fi
[ -x "$bin" ] || chmod u+x "$bin"
exec "$bin"
